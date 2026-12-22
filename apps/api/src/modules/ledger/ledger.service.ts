import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ForbiddenException,
  Logger,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, DataSource, IsNull, In } from "typeorm";
import { EntityManager } from "typeorm";
import { Order } from "../orders/entities/order.entity";
import { PaymentStatus } from "../orders/entities/payment-intent.entity";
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
  urgencyFeeKobo?: number;
  vatKobo?: number;
  vendorId?: string;
  /** Rates from the order's pricing-policy snapshot; DEFAULT_SPLIT_RATES when the order has none. */
  vendorCommissionBps?: number;
  platformDeliveryShareBps?: number;
}

/** Fallback only for legacy orders created before the pricing-policy snapshot existed. */
export const DEFAULT_SPLIT_RATES = { vendorCommissionBps: 1000, platformDeliveryShareBps: 1500 } as const;

export const ORDER_REF = "ORDER";
export const PAYMENT_ATTEMPT_REF = "PAYMENT_ATTEMPT";
export const PAYOUT_REF = "PAYOUT";
export const DISPUTE_REF = "DISPUTE";

type Line = { accountId: string; signedKobo: number }; // + debit, - credit
const NULL_OWNER = "00000000-0000-0000-0000-000000000000";

@Injectable()
export class LedgerService {
  private readonly logger = new Logger(LedgerService.name);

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

  /** Race-safe get-or-create backed by the unique (account_type, owner) index. */
  async getOrCreateAccount(
    accountType: LedgerAccountType,
    ownerId?: string,
    entityManager?: EntityManager,
  ): Promise<LedgerAccount> {
    const em = entityManager ?? this.dataSource.manager;
    await em.query(
      `INSERT INTO ledger_accounts (account_type, owner_id, currency) VALUES ($1, $2, 'NGN')
       ON CONFLICT (account_type, (COALESCE(owner_id, '${NULL_OWNER}'::uuid))) DO NOTHING`,
      [accountType, ownerId ?? null],
    );
    const account = await em.findOne(LedgerAccount, {
      where: { accountType, ownerId: ownerId ?? IsNull() },
    });
    if (!account) throw new InternalServerErrorException(`Ledger account ${accountType} unavailable`);
    return account;
  }

  /**
   * Posts the capture of an order payment. No runner is known yet, so the runner share is
   * credited to RUNNER_CLEARING; errand/package purchase money to ERRAND_PURCHASE_CLEARING.
   * Idempotent per order.
   */
  async recordOrderPayment(
    allocation: OrderPaymentAllocation,
    entityManager?: EntityManager,
  ): Promise<JournalTransaction> {
    const run = async (em: EntityManager) => {
      const commissionBps = allocation.vendorCommissionBps ?? DEFAULT_SPLIT_RATES.vendorCommissionBps;
      const deliveryShareBps =
        allocation.platformDeliveryShareBps ?? DEFAULT_SPLIT_RATES.platformDeliveryShareBps;

      const goodsKobo = allocation.subtotalKobo + allocation.packagingFeeKobo;
      const vendorCommissionKobo = allocation.vendorId
        ? Math.round((allocation.subtotalKobo * commissionBps) / 10_000)
        : 0;
      const platformDeliveryCutKobo = Math.round((allocation.deliveryFeeKobo * deliveryShareBps) / 10_000);
      const runnerShareKobo = allocation.deliveryFeeKobo - platformDeliveryCutKobo + allocation.tipKobo;
      const platformKobo =
        allocation.serviceFeeKobo +
        (allocation.urgencyFeeKobo ?? 0) +
        vendorCommissionKobo +
        platformDeliveryCutKobo;
      const vatKobo = allocation.vatKobo ?? 0;

      const acc = (type: LedgerAccountType, owner?: string) => this.getOrCreateAccount(type, owner, em);
      const goodsAccount = allocation.vendorId
        ? await acc(LedgerAccountType.VENDOR_PAYABLE, allocation.vendorId)
        : await acc(LedgerAccountType.ERRAND_PURCHASE_CLEARING);

      const lines: Line[] = [
        { accountId: (await acc(LedgerAccountType.CASH_GATEWAY_RECEIVABLE)).id, signedKobo: allocation.totalKobo },
        { accountId: goodsAccount.id, signedKobo: -(goodsKobo - vendorCommissionKobo) },
        { accountId: (await acc(LedgerAccountType.RUNNER_CLEARING)).id, signedKobo: -runnerShareKobo },
        { accountId: (await acc(LedgerAccountType.PLATFORM_REVENUE)).id, signedKobo: -platformKobo },
        { accountId: (await acc(LedgerAccountType.TAX_PAYABLE)).id, signedKobo: -vatKobo },
      ];
      // A total that disagrees with its breakdown (e.g. a vendor-revised total) is parked in
      // suspense for Finance Ops instead of failing a capture the buyer already paid.
      const difference = lines.reduce((sum, l) => sum + l.signedKobo, 0);
      if (difference !== 0) {
        this.logger.error(
          `Order ${allocation.orderId} total differs from fee breakdown by ${difference} kobo; posted to UNRECONCILED_DIFFERENCE`,
        );
        lines.push({
          accountId: (await acc(LedgerAccountType.UNRECONCILED_DIFFERENCE)).id,
          signedKobo: -difference,
        });
      }

      return this.post(em, ORDER_REF, allocation.orderId, "CAPTURE", `Payment capture for order ${allocation.orderId}`, lines);
    };
    return entityManager ? run(entityManager) : this.dataSource.transaction(run);
  }

  /** Moves the order's runner share from RUNNER_CLEARING to the runner's payable. Idempotent. */
  async recognizeRunnerEarnings(em: EntityManager, orderId: string, runnerId: string): Promise<void> {
    if (await this.findTransaction(em, ORDER_REF, orderId, "CAPTURE_REVERSAL")) return;
    const clearing = await this.getOrCreateAccount(LedgerAccountType.RUNNER_CLEARING, undefined, em);
    const captured = await this.netByAccount(em, orderId, ["CAPTURE"]);
    const runnerShareKobo = -(captured.get(clearing.id) ?? 0);
    if (runnerShareKobo <= 0) return;

    const payable = await this.getOrCreateAccount(LedgerAccountType.RUNNER_PAYABLE, runnerId, em);
    await this.post(em, ORDER_REF, orderId, "RUNNER_EARNING", `Runner earnings for order ${orderId}`, [
      { accountId: clearing.id, signedKobo: runnerShareKobo },
      { accountId: payable.id, signedKobo: -runnerShareKobo },
    ]);
  }

  /**
   * Mirrors the order's capture (and any recognized runner earnings). Idempotent; no-op if never captured.
   * keepRunnerEarnings (owner decision D7): the runner keeps recognised earnings and PLATFORM_REVENUE
   * absorbs that share instead of the runner's payable.
   */
  async reverseOrderCapture(
    em: EntityManager,
    orderId: string,
    reason: string,
    opts: { keepRunnerEarnings?: boolean } = {},
  ): Promise<void> {
    const net = await this.netByAccount(em, orderId, ["CAPTURE", "RUNNER_EARNING"]);
    if (net.size === 0) return;
    const lines = [...net].map(([accountId, signedKobo]) => ({ accountId, signedKobo: -signedKobo }));
    if (opts.keepRunnerEarnings) {
      const runnerPayables = await em.find(LedgerAccount, {
        where: { id: In(lines.map((l) => l.accountId)), accountType: LedgerAccountType.RUNNER_PAYABLE },
      });
      const platform = await this.getOrCreateAccount(LedgerAccountType.PLATFORM_REVENUE, undefined, em);
      for (const line of lines) {
        if (runnerPayables.some((a) => a.id === line.accountId)) line.accountId = platform.id;
      }
    }
    await this.post(em, ORDER_REF, orderId, "CAPTURE_REVERSAL", `Refund of order ${orderId}: ${reason}`, lines);
  }

  /**
   * Lost chargeback (ADR-0006 extension). Paystack takes `amountKobo` from our balance.
   * Choice: a full-amount loss is treated like a refund (capture portions reversed: vendor, runner per D7,
   * platform, tax); a partial loss is absorbed by PLATFORM_REVENUE, because claiming a partial amount back
   * from a vendor or runner is a policy decision ops makes manually. Idempotent per dispute.
   */
  async recordDisputeLoss(
    em: EntityManager,
    disputeId: string,
    orderId: string | null,
    amountKobo: number,
    opts: { keepRunnerEarnings?: boolean } = {},
  ): Promise<void> {
    if (amountKobo <= 0) return;
    const cash = await this.getOrCreateAccount(LedgerAccountType.CASH_GATEWAY_RECEIVABLE, undefined, em);
    const captured = orderId ? await this.netByAccount(em, orderId, ["CAPTURE"]) : new Map<string, number>();
    const capturedKobo = captured.get(cash.id) ?? 0;
    if (orderId && capturedKobo > 0 && amountKobo === capturedKobo) {
      if (await this.findTransaction(em, ORDER_REF, orderId, "CAPTURE_REVERSAL")) {
        this.logger.error(`Dispute ${disputeId} lost on already-refunded order ${orderId}; absorbing as platform loss`);
      } else {
        await this.reverseOrderCapture(em, orderId, `chargeback ${disputeId} lost`, opts);
        return;
      }
    }
    const platform = await this.getOrCreateAccount(LedgerAccountType.PLATFORM_REVENUE, undefined, em);
    await this.post(em, DISPUTE_REF, disputeId, "DISPUTE_LOSS", `Chargeback ${disputeId} lost`, [
      { accountId: platform.id, signedKobo: amountKobo },
      { accountId: cash.id, signedKobo: -amountKobo },
    ]);
  }

  /** Paid transfer: the payee's payable is settled from gateway cash. Idempotent per payout. */
  async recordPayout(
    em: EntityManager,
    payoutId: string,
    payable: LedgerAccountType.RUNNER_PAYABLE | LedgerAccountType.VENDOR_PAYABLE,
    ownerId: string,
    amountKobo: number,
  ): Promise<void> {
    const account = await this.getOrCreateAccount(payable, ownerId, em);
    const cash = await this.getOrCreateAccount(LedgerAccountType.CASH_GATEWAY_RECEIVABLE, undefined, em);
    await this.post(em, PAYOUT_REF, payoutId, "PAYOUT", `Payout ${payoutId}`, [
      { accountId: account.id, signedKobo: amountKobo },
      { accountId: cash.id, signedKobo: -amountKobo },
    ]);
  }

  /** Failed/reversed transfer after it was posted: the money is owed to the payee again. No-op if never posted. */
  async reversePayout(em: EntityManager, payoutId: string, reason: string): Promise<void> {
    const payout = await this.findTransaction(em, PAYOUT_REF, payoutId, "PAYOUT");
    if (!payout) return;
    const postings = await em.find(JournalPosting, { where: { transactionId: payout.id } });
    await this.post(
      em,
      PAYOUT_REF,
      payoutId,
      "PAYOUT_REVERSAL",
      `Payout ${payoutId} ${reason}`,
      postings.map((p) => ({ accountId: p.accountId, signedKobo: p.entryType === EntryType.DEBIT ? -p.amountKobo : p.amountKobo })),
    );
  }

  /** Credit-normal balances of every payable account of a type, keyed by owner id. */
  async payableBalances(em: EntityManager, accountType: LedgerAccountType): Promise<Map<string, number>> {
    const rows: Array<{ owner_id: string; balance: string }> = await em.query(
      `SELECT a.owner_id, COALESCE(SUM(CASE WHEN p.entry_type = 'CREDIT' THEN p.amount_kobo ELSE -p.amount_kobo END), 0) AS balance
       FROM ledger_accounts a JOIN journal_postings p ON p.account_id = a.id
       WHERE a.account_type = $1 AND a.owner_id IS NOT NULL
       GROUP BY a.owner_id`,
      [accountType],
    );
    return new Map(rows.map((r) => [r.owner_id, Number(r.balance)]));
  }

  /** Sum of credit-normal balances per account type (debit-normal for CASH_GATEWAY_RECEIVABLE). */
  async totalsByType(): Promise<Record<string, number>> {
    const rows: Array<{ account_type: string; net: string }> = await this.dataSource.query(
      `SELECT a.account_type, COALESCE(SUM(CASE WHEN p.entry_type = 'CREDIT' THEN p.amount_kobo ELSE -p.amount_kobo END), 0) AS net
       FROM ledger_accounts a JOIN journal_postings p ON p.account_id = a.id GROUP BY a.account_type`,
    );
    const out: Record<string, number> = {};
    for (const r of rows) {
      out[r.account_type] = r.account_type === LedgerAccountType.CASH_GATEWAY_RECEIVABLE ? -Number(r.net) : Number(r.net);
    }
    return out;
  }

  /** Captured money that cannot be applied to its order is owed back to the buyer. */
  async recordUnmatchedCapture(em: EntityManager, reference: string, amountKobo: number): Promise<void> {
    await this.post(em, PAYMENT_ATTEMPT_REF, reference, "UNMATCHED_CAPTURE", `Unapplied capture ${reference}`, [
      { accountId: (await this.getOrCreateAccount(LedgerAccountType.CASH_GATEWAY_RECEIVABLE, undefined, em)).id, signedKobo: amountKobo },
      { accountId: (await this.getOrCreateAccount(LedgerAccountType.REFUND_PAYABLE, undefined, em)).id, signedKobo: -amountKobo },
    ]);
  }

  async recordUnmatchedRefund(em: EntityManager, reference: string, amountKobo: number): Promise<void> {
    await this.post(em, PAYMENT_ATTEMPT_REF, reference, "REFUND", `Refund of unapplied capture ${reference}`, [
      { accountId: (await this.getOrCreateAccount(LedgerAccountType.REFUND_PAYABLE, undefined, em)).id, signedKobo: amountKobo },
      { accountId: (await this.getOrCreateAccount(LedgerAccountType.CASH_GATEWAY_RECEIVABLE, undefined, em)).id, signedKobo: -amountKobo },
    ]);
  }

  /** Balance derived from postings (the balance_kobo column is not a source of truth). */
  async getAccountBalance(accountId: string, entityManager?: EntityManager): Promise<number> {
    const em = entityManager ?? this.dataSource.manager;
    const acc = await em.findOne(LedgerAccount, { where: { id: accountId } });
    if (!acc) throw new NotFoundException(`Ledger account ${accountId} not found`);
    const [row] = await em.query(
      `SELECT COALESCE(SUM(CASE WHEN entry_type = 'DEBIT' THEN amount_kobo ELSE -amount_kobo END), 0) AS net
       FROM journal_postings WHERE account_id = $1`,
      [accountId],
    );
    const debitNet = Number(row.net);
    return acc.accountType === LedgerAccountType.CASH_GATEWAY_RECEIVABLE ? debitNet : 0 - debitNet;
  }

  /** Inserts a balanced, append-only journal transaction once per (referenceType, referenceId, kind). */
  private async post(
    em: EntityManager,
    referenceType: string,
    referenceId: string,
    kind: string,
    description: string,
    lines: Line[],
  ): Promise<JournalTransaction> {
    const merged = new Map<string, number>();
    for (const l of lines) merged.set(l.accountId, (merged.get(l.accountId) ?? 0) + l.signedKobo);
    const postings = [...merged].filter(([, v]) => v !== 0);
    for (const [, v] of postings) {
      if (!Number.isSafeInteger(v)) throw new InternalServerErrorException("Ledger amounts must be integer kobo");
    }
    const net = postings.reduce((sum, [, v]) => sum + v, 0);
    if (net !== 0 || postings.length === 0) {
      throw new InternalServerErrorException(`Unbalanced journal postings for ${referenceType}:${referenceId}:${kind} (net ${net})`);
    }

    const inserted: Array<{ id: string }> = await em.query(
      `INSERT INTO journal_transactions (reference_type, reference_id, kind, description)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (reference_type, reference_id, kind) DO NOTHING RETURNING id`,
      [referenceType, referenceId, kind, description],
    );
    if (inserted.length === 0) {
      return (await this.findTransaction(em, referenceType, referenceId, kind))!;
    }
    const txId = inserted[0].id;
    for (const [accountId, v] of postings) {
      await em.insert(JournalPosting, {
        transactionId: txId,
        accountId,
        entryType: v > 0 ? EntryType.DEBIT : EntryType.CREDIT,
        amountKobo: Math.abs(v),
        currency: "NGN",
      });
    }
    this.logger.log(`Posted ${kind} journal ${txId} for ${referenceType} ${referenceId}`);
    return (await em.findOne(JournalTransaction, { where: { id: txId } }))!;
  }

  private findTransaction(em: EntityManager, referenceType: string, referenceId: string, kind: string) {
    return em.findOne(JournalTransaction, { where: { referenceType, referenceId, kind } });
  }

  /** Signed (+debit/-credit) net per account over the order's journal transactions of the given kinds. */
  private async netByAccount(em: EntityManager, orderId: string, kinds: string[]): Promise<Map<string, number>> {
    const rows: Array<{ account_id: string; net: string }> = await em.query(
      `SELECT p.account_id,
              SUM(CASE WHEN p.entry_type = 'DEBIT' THEN p.amount_kobo ELSE -p.amount_kobo END) AS net
       FROM journal_postings p JOIN journal_transactions t ON t.id = p.transaction_id
       WHERE t.reference_type = $1 AND t.reference_id = $2 AND t.kind = ANY($3)
       GROUP BY p.account_id`,
      [ORDER_REF, orderId, kinds],
    );
    return new Map(rows.filter((r) => Number(r.net) !== 0).map((r) => [r.account_id, Number(r.net)]));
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
      balanceKobo: await this.getAccountBalance(account.id),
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
