import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ForbiddenException,
  Logger,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, DataSource } from "typeorm";
import { EntityManager } from "typeorm";
import { Order } from "../orders/entities/order.entity";
import { PaymentIntent, PaymentStatus } from "../orders/entities/payment-intent.entity";
import { Vendor } from "../vendors/entities/vendor.entity";
import { RunnerProfile } from "../runners/entities/runner-profile.entity";
import {
  LedgerAccount,
  LedgerAccountType,
} from "./entities/ledger-account.entity";
import { JournalTransaction } from "./entities/journal-transaction.entity";
import { JournalPosting, EntryType } from "./entities/journal-posting.entity";

export interface OrderPaymentAllocation {
  orderId: string;
  subtotalKobo: number;
  deliveryFeeKobo: number;
  serviceFeeKobo: number;
  packagingFeeKobo: number;
  tipKobo: number;
  totalKobo: number;
  vendorId?: string;
  runnerId?: string;
}

@Injectable()
export class LedgerService {
  private readonly logger = new Logger(LedgerService.name);

  // Default commission rates: 10% vendor commission, 15% platform delivery cut
  private readonly VENDOR_COMMISSION_PERCENT = 0.10;
  private readonly PLATFORM_DELIVERY_CUT_PERCENT = 0.15;

  constructor(
    @InjectRepository(LedgerAccount)
    private readonly accountRepo: Repository<LedgerAccount>,
    @InjectRepository(JournalTransaction)
    private readonly transactionRepo: Repository<JournalTransaction>,
    @InjectRepository(JournalPosting)
    private readonly postingRepo: Repository<JournalPosting>,
    @InjectRepository(Order)
    private readonly orderRepo: Repository<Order>,
    @InjectRepository(Vendor)
    private readonly vendorRepo: Repository<Vendor>,
    @InjectRepository(RunnerProfile)
    private readonly runnerRepo: Repository<RunnerProfile>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Retrieves or creates a ledger account for a specific type and owner.
   */
  async getOrCreateAccount(
    accountType: LedgerAccountType,
    ownerId?: string,
    entityManager?: EntityManager,
  ): Promise<LedgerAccount> {
    const accountRepo = entityManager
      ? entityManager.getRepository(LedgerAccount)
      : this.accountRepo;

    let account = await accountRepo.findOne({
      where: { accountType, ownerId: ownerId ?? undefined },
    });

    if (!account) {
      account = accountRepo.create({
        accountType,
        ownerId,
        currency: "NGN",
        balanceKobo: 0,
      });
      account = await accountRepo.save(account);
    }

    return account;
  }

  /**
   * Records payment settlement in double-entry ledger.
   * Total Debits must exactly match Total Credits in minor kobo units.
   */
  async recordOrderPayment(
    allocation: OrderPaymentAllocation,
    entityManager?: EntityManager,
  ): Promise<JournalTransaction> {
    const recordPayment = async (em: EntityManager): Promise<JournalTransaction> => {
      // 1. Calculate splits in integer Kobo
      const vendorCommissionKobo = allocation.vendorId
        ? Math.round(allocation.subtotalKobo * this.VENDOR_COMMISSION_PERCENT)
        : 0;

      const vendorNetKobo =
        allocation.subtotalKobo + allocation.packagingFeeKobo - vendorCommissionKobo;

      const platformDeliveryCutKobo = Math.round(
        allocation.deliveryFeeKobo * this.PLATFORM_DELIVERY_CUT_PERCENT,
      );

      const runnerNetDeliveryKobo = allocation.deliveryFeeKobo - platformDeliveryCutKobo;
      const runnerNetKobo = runnerNetDeliveryKobo + allocation.tipKobo;

      const platformNetKobo =
        allocation.serviceFeeKobo + vendorCommissionKobo + platformDeliveryCutKobo;

      // 2. Fetch or create the involved accounts
      const cashAccount = await this.getOrCreateAccount(
        LedgerAccountType.CASH_GATEWAY_RECEIVABLE,
        undefined,
        em,
      );
      const platformAccount = await this.getOrCreateAccount(
        LedgerAccountType.PLATFORM_REVENUE,
        undefined,
        em,
      );
      const vendorAccount = allocation.vendorId
        ? await this.getOrCreateAccount(LedgerAccountType.VENDOR_PAYABLE, allocation.vendorId, em)
        : null;
      const runnerAccount = allocation.runnerId
        ? await this.getOrCreateAccount(LedgerAccountType.RUNNER_PAYABLE, allocation.runnerId, em)
        : null;

      // 3. Prepare balanced postings
      const postings: Partial<JournalPosting>[] = [];

      // DEBIT Cash/Gateway Receivable (+asset)
      postings.push({
        accountId: cashAccount.id,
        entryType: EntryType.DEBIT,
        amountKobo: allocation.totalKobo,
        currency: "NGN",
      });

      // CREDIT Vendor Payable (+liability)
      if (vendorAccount && vendorNetKobo > 0) {
        postings.push({
          accountId: vendorAccount.id,
          entryType: EntryType.CREDIT,
          amountKobo: vendorNetKobo,
          currency: "NGN",
        });
      }

      // CREDIT Runner Payable (+liability)
      if (runnerAccount && runnerNetKobo > 0) {
        postings.push({
          accountId: runnerAccount.id,
          entryType: EntryType.CREDIT,
          amountKobo: runnerNetKobo,
          currency: "NGN",
        });
      }

      // CREDIT Platform Revenue (+equity/revenue)
      postings.push({
        accountId: platformAccount.id,
        entryType: EntryType.CREDIT,
        amountKobo: platformNetKobo,
        currency: "NGN",
      });

      // 4. Verify Double-Entry Balance Invariant: Sum(DEBITS) === Sum(CREDITS)
      const totalDebits = postings
        .filter((p) => p.entryType === EntryType.DEBIT)
        .reduce((sum, p) => sum + (p.amountKobo || 0), 0);

      const totalCredits = postings
        .filter((p) => p.entryType === EntryType.CREDIT)
        .reduce((sum, p) => sum + (p.amountKobo || 0), 0);

      if (totalDebits !== totalCredits) {
        throw new InternalServerErrorException(
          `Unbalanced journal postings: Debits (${totalDebits} kobo) != Credits (${totalCredits} kobo)`,
        );
      }

      // 5. Persist Transaction
      const transaction = em.create(JournalTransaction, {
        referenceType: "ORDER_PAYMENT",
        referenceId: allocation.orderId,
        description: `Payment split for order ${allocation.orderId}`,
      });
      const savedTx = await em.save(transaction);

      // 6. Persist Postings & update account balances atomically
      for (const p of postings) {
        const posting = em.create(JournalPosting, {
          transactionId: savedTx.id,
          accountId: p.accountId!,
          entryType: p.entryType!,
          amountKobo: p.amountKobo!,
          currency: "NGN",
        });
        await em.save(posting);

        // Update Account Balance
        const acc = await em.findOne(LedgerAccount, {
          where: { id: p.accountId },
          lock: { mode: "pessimistic_write" },
        });

        if (acc) {
          // For Asset/Receivable accounts (DEBIT increases balance)
          // For Liability/Revenue accounts (CREDIT increases balance)
          if (acc.accountType === LedgerAccountType.CASH_GATEWAY_RECEIVABLE) {
            acc.balanceKobo += p.entryType === EntryType.DEBIT ? p.amountKobo! : -p.amountKobo!;
          } else {
            acc.balanceKobo += p.entryType === EntryType.CREDIT ? p.amountKobo! : -p.amountKobo!;
          }
          await em.save(acc);
        }
      }

      this.logger.log(
        `Recorded balanced double-entry transaction ${savedTx.id} for order ${allocation.orderId} (total: ${totalDebits} kobo)`,
      );

      return savedTx;
    };

    return entityManager
      ? recordPayment(entityManager)
      : this.dataSource.transaction(recordPayment);
  }

  async getAccountBalance(accountId: string): Promise<number> {
    const acc = await this.accountRepo.findOne({ where: { id: accountId } });
    if (!acc) throw new NotFoundException(`Ledger account ${accountId} not found`);
    return acc.balanceKobo;
  }

  async getBuyerActivity(actorId: string): Promise<{
    currency: "NGN";
    activities: Array<{
      orderId: string;
      orderNumber: string;
      amountKobo: number;
      status: "paid" | "pending" | "failed";
      occurredAt: Date;
    }>;
  }> {
    const orders = await this.orderRepo.find({
      where: { buyerId: actorId },
      relations: ["paymentIntent"],
      order: { createdAt: "DESC" },
      take: 30,
    });

    return {
      currency: "NGN",
      activities: orders.map((order) => ({
        orderId: order.id,
        orderNumber: order.orderNumber,
        amountKobo: order.paymentIntent?.amountKobo ?? order.totalKobo,
        status: this.toActivityPaymentStatus(order.paymentIntent?.status),
        occurredAt: order.paymentIntent?.updatedAt ?? order.createdAt,
      })),
    };
  }

  async getVendorPayableActivity(actorId: string, vendorId: string): Promise<{
    currency: string;
    balanceKobo: number;
    entries: Array<{
      transactionId: string;
      referenceId: string;
      amountKobo: number;
      occurredAt: Date;
      description: string;
    }>;
  }> {
    const vendor = await this.vendorRepo.findOne({ where: { id: vendorId } });
    if (!vendor || vendor.ownerId !== actorId) {
      // Do not disclose whether a vendor exists or who owns it.
      throw new ForbiddenException("Forbidden");
    }

    return this.getPayableActivity(LedgerAccountType.VENDOR_PAYABLE, vendorId);
  }

  async getRunnerPayableActivity(actorId: string): Promise<{
    currency: string;
    balanceKobo: number;
    entries: Array<{
      transactionId: string;
      referenceId: string;
      amountKobo: number;
      occurredAt: Date;
      description: string;
    }>;
  }> {
    const runner = await this.runnerRepo.findOne({ where: { accountId: actorId } });
    if (!runner) {
      return { currency: "NGN", balanceKobo: 0, entries: [] };
    }

    return this.getPayableActivity(LedgerAccountType.RUNNER_PAYABLE, runner.id);
  }

  private async getPayableActivity(accountType: LedgerAccountType, ownerId: string): Promise<{
    currency: string;
    balanceKobo: number;
    entries: Array<{
      transactionId: string;
      referenceId: string;
      amountKobo: number;
      occurredAt: Date;
      description: string;
    }>;
  }> {
    const account = await this.accountRepo.findOne({ where: { accountType, ownerId } });
    if (!account) {
      return { currency: "NGN", balanceKobo: 0, entries: [] };
    }

    const postings = await this.postingRepo.find({
      where: { accountId: account.id },
      relations: ["transaction"],
      order: { createdAt: "DESC" },
      take: 30,
    });

    return {
      currency: account.currency,
      balanceKobo: account.balanceKobo,
      entries: postings.map((posting) => ({
        transactionId: posting.transactionId,
        referenceId: posting.transaction.referenceId,
        amountKobo: posting.amountKobo,
        occurredAt: posting.createdAt,
        description: posting.transaction.description,
      })),
    };
  }

  private toActivityPaymentStatus(
    status?: PaymentStatus,
  ): "paid" | "pending" | "failed" {
    if (status === PaymentStatus.PAID) return "paid";
    if (status === PaymentStatus.FAILED) return "failed";
    return "pending";
  }
}
