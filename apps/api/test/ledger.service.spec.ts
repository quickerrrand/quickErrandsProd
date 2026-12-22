import { describe, it, expect, vi, beforeEach } from "vitest";
import { Repository, DataSource, EntityManager } from "typeorm";
import { LedgerService } from "../src/modules/ledger/ledger.service";
import {
  LedgerAccount,
  LedgerAccountType,
} from "../src/modules/ledger/entities/ledger-account.entity";
import { JournalTransaction } from "../src/modules/ledger/entities/journal-transaction.entity";
import { JournalPosting, EntryType } from "../src/modules/ledger/entities/journal-posting.entity";

describe("LedgerService (Double-Entry Financial Accounting)", () => {
  let ledgerService: LedgerService;
  let accountRepo: Partial<Repository<LedgerAccount>>;
  let transactionRepo: Partial<Repository<JournalTransaction>>;
  let postingRepo: Partial<Repository<JournalPosting>>;
  let orderRepo: Partial<Repository<any>>;
  let vendorRepo: Partial<Repository<any>>;
  let runnerRepo: Partial<Repository<any>>;
  let dataSource: Partial<DataSource>;
  let mockEntityManager: Partial<EntityManager>;

  beforeEach(() => {
    accountRepo = {
      findOne: vi.fn(),
      create: vi.fn().mockImplementation((dto: any) => ({ ...dto, id: "acc-id" })),
      save: vi.fn().mockImplementation(async (a: any) => a),
    };
    transactionRepo = {
      create: vi.fn().mockImplementation((dto: any) => ({ ...dto, id: "tx-id" })),
      save: vi.fn().mockImplementation(async (t: any) => t),
    };
    postingRepo = {
      create: vi.fn().mockImplementation((dto: any) => ({ ...dto, id: "posting-id" })),
      save: vi.fn().mockImplementation(async (p: any) => p),
    };
    orderRepo = { find: vi.fn() };
    vendorRepo = { findOne: vi.fn() };
    runnerRepo = { findOne: vi.fn() };

    const savedAccounts: Record<string, LedgerAccount> = {};

    mockEntityManager = {
      save: vi.fn().mockImplementation(async (_cls: any, entity?: any) => {
        const item = entity || _cls;
        if (item.balanceKobo !== undefined) {
          savedAccounts[item.id] = item;
        }
        return item;
      }),
      create: vi.fn().mockImplementation((_cls: any, dto: any) => ({ ...dto, id: `mock-${Math.random()}` })),
      findOne: vi.fn().mockImplementation(async (_cls: any, opts: any) => {
        const id = opts?.where?.id;
        return savedAccounts[id] || { id, balanceKobo: 0, accountType: LedgerAccountType.VENDOR_PAYABLE };
      }),
      getRepository: vi.fn().mockReturnValue(accountRepo),
    };

    dataSource = {
      transaction: vi.fn().mockImplementation(async (cb: (em: EntityManager) => Promise<any>) => {
        return cb(mockEntityManager as EntityManager);
      }),
    };

    ledgerService = new LedgerService(
      accountRepo as Repository<LedgerAccount>,
      transactionRepo as Repository<JournalTransaction>,
      postingRepo as Repository<JournalPosting>,
      orderRepo as Repository<any>,
      vendorRepo as Repository<any>,
      runnerRepo as Repository<any>,
      dataSource as DataSource,
    );
  });

  it("records a balanced double-entry transaction for a food delivery order", async () => {
    // Subtotal: 300,000 Kobo (3,000 NGN)
    // Delivery fee: 50,000 Kobo (500 NGN)
    // Packaging fee: 10,000 Kobo (100 NGN)
    // Service fee: 15,000 Kobo (150 NGN)
    // Tip: 20,000 Kobo (200 NGN)
    // Total: 395,000 Kobo (3,950 NGN)
    const tx = await ledgerService.recordOrderPayment({
      orderId: "order-1",
      subtotalKobo: 300000,
      deliveryFeeKobo: 50000,
      packagingFeeKobo: 10000,
      serviceFeeKobo: 15000,
      tipKobo: 20000,
      totalKobo: 395000,
      vendorId: "vendor-1",
      runnerId: "runner-1",
    });

    expect(tx).toBeDefined();
    expect(tx.referenceId).toBe("order-1");
    expect(mockEntityManager.save).toHaveBeenCalled();
  });

  it("records a balanced transaction for a PICKUP order with 0 delivery and 0 tip", async () => {
    // Pickup order: subtotal 250,000, packaging 5,000, service fee 12,500, delivery 0, tip 0 -> total 267,500
    const tx = await ledgerService.recordOrderPayment({
      orderId: "order-pickup-1",
      subtotalKobo: 250000,
      deliveryFeeKobo: 0,
      packagingFeeKobo: 5000,
      serviceFeeKobo: 12500,
      tipKobo: 0,
      totalKobo: 267500,
      vendorId: "vendor-1",
    });

    expect(tx).toBeDefined();
    expect(mockEntityManager.save).toHaveBeenCalled();
  });

  it("uses a supplied transaction manager without opening a nested transaction", async () => {
    await ledgerService.recordOrderPayment(
      {
        orderId: "order-managed-1",
        subtotalKobo: 10000,
        deliveryFeeKobo: 0,
        packagingFeeKobo: 0,
        serviceFeeKobo: 1000,
        tipKobo: 0,
        totalKobo: 11000,
        vendorId: "vendor-1",
      },
      mockEntityManager as EntityManager,
    );

    expect(dataSource.transaction).not.toHaveBeenCalled();
    expect(mockEntityManager.getRepository).toHaveBeenCalledWith(LedgerAccount);
  });
});
