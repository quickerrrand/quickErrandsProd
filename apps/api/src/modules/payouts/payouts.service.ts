import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DataSource, EntityManager, In } from "typeorm";
import { LedgerService } from "../ledger/ledger.service";
import { LedgerAccountType } from "../ledger/entities/ledger-account.entity";
import { PaymentsService } from "../payments/payments.service";
import { PaystackBank, PaystackNotFoundError, PaystackService, PaystackTransfer } from "../payments/paystack.service";
import { recordReconciliationItem } from "../payments/entities/reconciliation-item.entity";
import { RunnerProfile, RunnerStatus } from "../runners/entities/runner-profile.entity";
import { Account } from "../auth/entities/account.entity";
import { Vendor, VendorStatus } from "../vendors/entities/vendor.entity";
import { isPayoutHeld, resolveVendorMember } from "../vendors/vendor.service";
import { PayeeType, PayoutAccount } from "./entities/payout-account.entity";
import { OPEN_PAYOUT_STATUSES, Payout, PayoutBatch, PayoutBatchStatus, PayoutStatus } from "./entities/payout.entity";
import { UNRESOLVED_DISPUTE_STATUSES } from "./entities/dispute.entity";
import { PAYOUT_ACCOUNT_CHANGE_HOLD_MS, publicPayoutAccount, savePayoutAccount, verifyBankAccount } from "./payout-accounts";
import { AdminActionContext, auditFinanceAction } from "./audit";
import { enqueuePayoutAccountChanged } from "../notifications/notification-intents";

const BANKS_TTL_MS = 24 * 60 * 60 * 1000;
/** Batch creation is serialised so two admins cannot build overlapping batches. */
const BATCH_LOCK_KEY = 7_301_020;
/** A transfer Paystack still does not know after this long was never accepted; its balance is freed. */
const NEVER_ACCEPTED_AFTER_MS = 24 * 60 * 60 * 1000;

const PAYABLE_FOR: Record<PayeeType, LedgerAccountType.RUNNER_PAYABLE | LedgerAccountType.VENDOR_PAYABLE> = {
  RUNNER: LedgerAccountType.RUNNER_PAYABLE,
  VENDOR: LedgerAccountType.VENDOR_PAYABLE,
};

export const PAYOUTS_DISABLED_MESSAGE =
  "Payouts are disabled (ENABLE_PAYOUTS=false, ADR-0007 pending owner approval): the batch is approved but no transfers will be sent until payouts are enabled.";

export function payoutView(p: Payout) {
  return {
    id: p.id,
    ownerType: p.ownerType,
    ownerId: p.ownerId,
    batchId: p.batchId,
    amountKobo: p.amountKobo,
    currency: p.currency,
    status: p.status,
    heldReason: p.holdReason ?? null,
    scheduledFor: p.scheduledFor,
    paidAt: p.paidAt ?? null,
    failureReason: p.failureReason ?? null,
    createdAt: p.createdAt,
  };
}

@Injectable()
export class PayoutsService implements OnModuleInit {
  private readonly logger = new Logger(PayoutsService.name);
  private banksCache?: { at: number; banks: PaystackBank[] };

  constructor(
    private readonly dataSource: DataSource,
    private readonly ledger: LedgerService,
    private readonly paystack: PaystackService,
    private readonly payments: PaymentsService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    this.payments.registerWebhookHandler("transfer.", (_event, data) => this.handleTransferWebhook(data));
  }

  payoutsEnabled(): boolean {
    return String(this.config.get("ENABLE_PAYOUTS") ?? "false").toLowerCase() === "true";
  }

  private minPayoutKobo(): number {
    return Number(this.config.get("PAYOUT_MIN_KOBO") ?? 100_000);
  }

  private newRunnerHoldMs(): number {
    return Number(this.config.get("PAYOUT_HOLD_HOURS_NEW_RUNNER") ?? 72) * 3_600_000;
  }

  // ------------------------------------------------------------------ payees

  async listBanks(): Promise<PaystackBank[]> {
    if (this.banksCache && Date.now() - this.banksCache.at < BANKS_TTL_MS) return this.banksCache.banks;
    const banks = await this.paystack.listBanks();
    this.banksCache = { at: Date.now(), banks };
    return banks;
  }

  private async runnerFor(accountId: string): Promise<RunnerProfile> {
    const runner = await this.dataSource.getRepository(RunnerProfile).findOne({ where: { accountId } });
    if (!runner) throw new ForbiddenException("Runner profile required");
    return runner;
  }

  async getRunnerPayoutAccount(accountId: string) {
    const runner = await this.runnerFor(accountId);
    const account = await this.dataSource
      .getRepository(PayoutAccount)
      .findOne({ where: { ownerType: "RUNNER", ownerId: runner.id } });
    return publicPayoutAccount(account);
  }

  async setRunnerPayoutAccount(accountId: string, bankCode: string, accountNumber: string) {
    const runner = await this.runnerFor(accountId);
    const profile = await this.dataSource.getRepository(Account).findOne({ where: { id: accountId } });
    const verified = await verifyBankAccount(this.paystack, bankCode, accountNumber, profile?.fullName);
    const saved = await this.dataSource.transaction(async (em) => {
      const account = await savePayoutAccount(em, "RUNNER", runner.id, { bankCode, accountNumber, ...verified });
      await enqueuePayoutAccountChanged(em, accountId, {
        accountLast4: account.accountLast4,
        payoutsHeldUntil: new Date(new Date(account.changedAt).getTime() + PAYOUT_ACCOUNT_CHANGE_HOLD_MS).toISOString(),
      });
      return account;
    });
    return publicPayoutAccount(saved);
  }

  /** Runner's own payouts, or a vendor's payouts when vendorId is given (owner permission required). */
  async listMyPayouts(accountId: string, vendorId: string | undefined, page: number, limit: number) {
    let owner: { ownerType: PayeeType; ownerId: string };
    if (vendorId) {
      await resolveVendorMember(this.dataSource.manager, vendorId, accountId, "payouts:write");
      owner = { ownerType: "VENDOR", ownerId: vendorId };
    } else {
      owner = { ownerType: "RUNNER", ownerId: (await this.runnerFor(accountId)).id };
    }
    const [rows, total] = await this.dataSource.getRepository(Payout).findAndCount({
      where: owner,
      order: { createdAt: "DESC" },
      skip: (page - 1) * limit,
      take: limit,
    });
    return {
      data: rows.map((p) => ({
        id: p.id,
        amountKobo: p.amountKobo,
        currency: p.currency,
        status: p.status,
        scheduledFor: p.scheduledFor,
        paidAt: p.paidAt ?? null,
        failureReason: p.status === PayoutStatus.HELD ? p.holdReason ?? null : p.failureReason ?? null,
      })),
      total,
      payoutsEnabled: this.payoutsEnabled(),
    };
  }

  // ------------------------------------------------------------------ holds

  /** Why this payee's payout must be held right now, or null. */
  async holdReasonFor(em: EntityManager, ownerType: PayeeType, ownerId: string, account: PayoutAccount, now = new Date()): Promise<string | null> {
    if (now.getTime() - new Date(account.changedAt).getTime() < PAYOUT_ACCOUNT_CHANGE_HOLD_MS) {
      return "Payout account changed in the last 48h";
    }
    if (!account.nameMatches) return "Bank account name does not match the profile; verify manually";
    if (ownerType === "RUNNER") {
      const runner = await em.findOne(RunnerProfile, { where: { id: ownerId } });
      if (!runner || runner.status !== RunnerStatus.APPROVED) return "Runner is not approved";
      if (now.getTime() - new Date(runner.createdAt).getTime() < this.newRunnerHoldMs()) return "New runner payout hold";
    } else {
      const vendor = await em.findOne(Vendor, { where: { id: ownerId } });
      if (!vendor || vendor.status !== VendorStatus.APPROVED) return "Vendor is not approved";
      if (isPayoutHeld(vendor, now)) return "Vendor bank account changed in the last 48h";
    }
    if (await this.hasUnresolvedDispute(em, ownerType, ownerId)) return "Open payment dispute";
    return null;
  }

  /** A dispute on an order this vendor sold or this runner earned from. */
  async hasUnresolvedDispute(em: EntityManager, ownerType: PayeeType, ownerId: string): Promise<boolean> {
    const sql =
      ownerType === "VENDOR"
        ? `SELECT 1 FROM disputes d JOIN orders o ON o.id = d.order_id
           WHERE o.vendor_id = $1 AND d.status = ANY($2) LIMIT 1`
        : `SELECT 1 FROM disputes d
           JOIN journal_transactions t ON t.reference_type = 'ORDER' AND t.reference_id = d.order_id::text AND t.kind = 'RUNNER_EARNING'
           JOIN journal_postings p ON p.transaction_id = t.id
           JOIN ledger_accounts a ON a.id = p.account_id AND a.account_type = 'RUNNER_PAYABLE'
           WHERE a.owner_id = $1 AND d.status = ANY($2) LIMIT 1`;
    const rows = await em.query(sql, [ownerId, UNRESOLVED_DISPUTE_STATUSES]);
    return rows.length > 0;
  }

  /** Freezes not-yet-sent payouts of the vendor and runner tied to a disputed order. */
  async holdPayoutsForOrder(em: EntityManager, orderId: string, reason: string): Promise<number> {
    const owners: Array<{ owner_type: PayeeType; owner_id: string }> = await em.query(
      `SELECT 'VENDOR' AS owner_type, vendor_id AS owner_id FROM orders WHERE id = $1 AND vendor_id IS NOT NULL
       UNION
       SELECT 'RUNNER', a.owner_id FROM journal_transactions t
       JOIN journal_postings p ON p.transaction_id = t.id
       JOIN ledger_accounts a ON a.id = p.account_id AND a.account_type = 'RUNNER_PAYABLE'
       WHERE t.reference_type = 'ORDER' AND t.reference_id = $1::text AND t.kind = 'RUNNER_EARNING'`,
      [orderId],
    );
    let held = 0;
    for (const o of owners) {
      const res = await em.update(
        Payout,
        { ownerType: o.owner_type, ownerId: o.owner_id, status: PayoutStatus.PENDING },
        { status: PayoutStatus.HELD, holdReason: reason },
      );
      held += res.affected ?? 0;
    }
    return held;
  }

  // ------------------------------------------------------------------ admin

  async listPayouts(status: PayoutStatus | undefined, page: number, limit: number) {
    const [rows, total] = await this.dataSource.getRepository(Payout).findAndCount({
      where: status ? { status } : {},
      order: { createdAt: "DESC" },
      skip: (page - 1) * limit,
      take: limit,
    });
    const names = await this.ownerNames(rows);
    return {
      data: rows.map((p) => ({ ...payoutView(p), ownerName: names.get(p.ownerId) ?? null })),
      total,
      payoutsEnabled: this.payoutsEnabled(),
    };
  }

  /** Display names: runner account full name or vendor name, keyed by owner id. */
  private async ownerNames(rows: Array<Pick<Payout, "ownerType" | "ownerId">>): Promise<Map<string, string>> {
    const runnerIds = rows.filter((r) => r.ownerType === "RUNNER").map((r) => r.ownerId);
    const vendorIds = rows.filter((r) => r.ownerType === "VENDOR").map((r) => r.ownerId);
    const found: Array<{ id: string; name: string }> = await this.dataSource.query(
      `SELECT rp.id, a.full_name AS name FROM runner_profiles rp JOIN accounts a ON a.id = rp.account_id WHERE rp.id = ANY($1)
       UNION ALL SELECT v.id, v.name FROM vendors v WHERE v.id = ANY($2)`,
      [runnerIds, vendorIds],
    );
    return new Map(found.map((f) => [f.id, f.name]));
  }

  async listBatches(status: PayoutBatchStatus | undefined, page: number, limit: number) {
    const [rows, total] = await this.dataSource.getRepository(PayoutBatch).findAndCount({
      where: status ? { status } : {},
      order: { createdAt: "DESC" },
      skip: (page - 1) * limit,
      take: limit,
    });
    const admins: Array<{ id: string; full_name: string }> = rows.length
      ? await this.dataSource.query(`SELECT id, full_name FROM accounts WHERE id = ANY($1)`, [
          rows.flatMap((b) => [b.createdBy, b.approvedBy].filter(Boolean)),
        ])
      : [];
    const name = (id?: string | null) => (id ? admins.find((a) => a.id === id)?.full_name ?? null : null);
    return {
      data: rows.map((b) => ({
        id: b.id,
        status: b.status,
        totalKobo: b.totalKobo,
        count: b.payoutCount,
        createdBy: b.createdBy,
        createdByName: name(b.createdBy),
        approvedBy: b.approvedBy ?? null,
        approvedByName: name(b.approvedBy),
        approvedAt: b.approvedAt ?? null,
        executedAt: b.executedAt ?? null,
        createdAt: b.createdAt,
      })),
      total,
      payoutsEnabled: this.payoutsEnabled(),
    };
  }

  /** Bank-verified account holder name, so the payee can confirm before saving. Moves no money. */
  async resolveBankAccount(bankCode: string, accountNumber: string): Promise<{ accountName: string }> {
    return this.paystack.resolveAccount(accountNumber, bankCode).catch(() => {
      throw new BadRequestException("Could not verify this bank account; check the bank and account number");
    });
  }

  async holdPayout(ctx: AdminActionContext, payoutId: string) {
    return this.dataSource.transaction(async (em) => {
      const payout = await this.lockPayout(em, payoutId);
      if (payout.status !== PayoutStatus.PENDING) throw new ConflictException(`Only PENDING payouts can be held (is ${payout.status})`);
      const before = payoutView(payout);
      payout.status = PayoutStatus.HELD;
      payout.holdReason = `Admin hold: ${ctx.note.trim()}`.slice(0, 500);
      await em.save(Payout, payout);
      await auditFinanceAction(em, ctx, "PAYOUT_HOLD", "payout", payout.id, before, payoutView(payout));
      return payoutView(payout);
    });
  }

  async releasePayout(ctx: AdminActionContext, payoutId: string) {
    return this.dataSource.transaction(async (em) => {
      const payout = await this.lockPayout(em, payoutId);
      if (payout.status !== PayoutStatus.HELD) throw new ConflictException(`Only HELD payouts can be released (is ${payout.status})`);
      if (await this.hasUnresolvedDispute(em, payout.ownerType, payout.ownerId)) {
        throw new ConflictException("This payee has an unresolved payment dispute; resolve it first");
      }
      const before = payoutView(payout);
      payout.status = PayoutStatus.PENDING;
      payout.holdReason = null;
      await em.save(Payout, payout);
      await auditFinanceAction(em, ctx, "PAYOUT_RELEASE", "payout", payout.id, before, payoutView(payout));
      return payoutView(payout);
    });
  }

  /**
   * Builds a batch from every payee's available payable balance (ledger postings; balances already
   * paid out are debited by PAYOUT postings). Payees with an open payout, no verified account, or a
   * balance under PAYOUT_MIN_KOBO are skipped; payees with a hold reason get a HELD payout.
   */
  async createBatch(ctx: AdminActionContext) {
    return this.dataSource.transaction(async (em) => {
      await em.query("SELECT pg_advisory_xact_lock($1)", [BATCH_LOCK_KEY]);
      const now = new Date();
      const min = this.minPayoutKobo();
      const accounts = await em.find(PayoutAccount);
      const byOwner = new Map(accounts.map((a) => [`${a.ownerType}:${a.ownerId}`, a]));
      const open = await em.find(Payout, { where: { status: In(OPEN_PAYOUT_STATUSES) } });
      const hasOpen = new Set(open.map((p) => `${p.ownerType}:${p.ownerId}`));

      const batch = await em.save(PayoutBatch, em.create(PayoutBatch, { createdBy: ctx.adminId }));
      const skipped: Array<{ ownerType: PayeeType; ownerId: string; balanceKobo: number; reason: string }> = [];
      const created: Payout[] = [];
      for (const ownerType of ["RUNNER", "VENDOR"] as PayeeType[]) {
        const balances = await this.ledger.payableBalances(em, PAYABLE_FOR[ownerType]);
        for (const [ownerId, balanceKobo] of balances) {
          if (balanceKobo <= 0) continue;
          const key = `${ownerType}:${ownerId}`;
          const account = byOwner.get(key);
          const skip = hasOpen.has(key)
            ? "Previous payout still open"
            : !account
              ? "No verified payout account"
              : balanceKobo < min
                ? `Below minimum payout of ${min} kobo`
                : null;
          if (skip) {
            skipped.push({ ownerType, ownerId, balanceKobo, reason: skip });
            continue;
          }
          const holdReason = await this.holdReasonFor(em, ownerType, ownerId, account!, now);
          const id = randomUUID();
          const payout = em.create(Payout, {
            id,
            batchId: batch.id,
            ownerType,
            ownerId,
            amountKobo: balanceKobo,
            currency: "NGN",
            status: holdReason ? PayoutStatus.HELD : PayoutStatus.PENDING,
            holdReason,
            recipientCode: account!.recipientCode,
            // Paystack references allow lowercase alphanumerics, '-' and '_'; fixed per payout, so retries are idempotent.
            transferReference: `qe_payout_${id.replace(/-/g, "")}`,
            scheduledFor: now,
          });
          created.push(await em.save(Payout, payout));
        }
      }
      batch.payoutCount = created.length;
      batch.totalKobo = created.reduce((s, p) => s + p.amountKobo, 0);
      await em.save(PayoutBatch, batch);
      await auditFinanceAction(em, ctx, "PAYOUT_BATCH_CREATE", "payout_batch", batch.id, undefined, {
        payoutCount: batch.payoutCount,
        totalKobo: batch.totalKobo,
      });
      return { batch, payouts: created.map(payoutView), skipped, payoutsEnabled: this.payoutsEnabled() };
    });
  }

  /** Checker step: a different SUPER_ADMIN approves; transfers then run from the worker if ENABLE_PAYOUTS. */
  async approveBatch(ctx: AdminActionContext, batchId: string) {
    const batch = await this.dataSource.transaction(async (em) => {
      const batch = await em.findOne(PayoutBatch, { where: { id: batchId }, lock: { mode: "pessimistic_write" } });
      if (!batch) throw new NotFoundException("Payout batch not found");
      if (batch.status !== PayoutBatchStatus.PENDING_APPROVAL) throw new ConflictException(`Batch is ${batch.status}`);
      if (batch.createdBy === ctx.adminId) throw new ForbiddenException("A different admin must approve this batch");
      batch.status = PayoutBatchStatus.APPROVED;
      batch.approvedBy = ctx.adminId;
      batch.approvedAt = new Date();
      await em.save(PayoutBatch, batch);
      await auditFinanceAction(em, ctx, "PAYOUT_BATCH_APPROVE", "payout_batch", batch.id, { status: "PENDING_APPROVAL" }, { status: "APPROVED" });
      return batch;
    });
    const enabled = this.payoutsEnabled();
    return {
      batch,
      payoutsEnabled: enabled,
      message: enabled ? "Approved; transfers will be sent by the payout worker within minutes." : PAYOUTS_DISABLED_MESSAGE,
    };
  }

  // ------------------------------------------------------------------ execution (worker)

  /** One worker tick: send due transfers (only if enabled) and confirm in-flight ones with Paystack. */
  async runPayoutCycle(): Promise<{ initiated: number; synced: number }> {
    const initiated = await this.executeApprovedPayouts();
    const synced = await this.syncProcessingPayouts();
    return { initiated, synced };
  }

  async executeApprovedPayouts(limit = 50): Promise<number> {
    if (!this.payoutsEnabled()) return 0;
    const due: Array<{ id: string }> = await this.dataSource.query(
      `SELECT p.id FROM payouts p JOIN payout_batches b ON b.id = p.batch_id
       WHERE p.status = 'PENDING' AND b.status IN ('APPROVED','EXECUTED') AND p.scheduled_for <= NOW()
       ORDER BY p.created_at LIMIT $1`,
      [limit],
    );
    let initiated = 0;
    for (const { id } of due) {
      // Claim first and commit: from here on the deterministic reference makes any retry idempotent.
      const [claimed]: [Array<{ id: string }>, number] = await this.dataSource.query(
        `UPDATE payouts SET status = 'PROCESSING', processing_started_at = NOW(), updated_at = NOW()
         WHERE id = $1 AND status = 'PENDING' RETURNING id`,
        [id],
      );
      if (!claimed?.length) continue;
      const payout = await this.dataSource.getRepository(Payout).findOneByOrFail({ id });
      await this.initiate(payout);
      initiated++;
    }
    await this.dataSource.query(
      `UPDATE payout_batches b SET status = 'EXECUTED', executed_at = NOW(), updated_at = NOW()
       WHERE b.status = 'APPROVED' AND NOT EXISTS (SELECT 1 FROM payouts p WHERE p.batch_id = b.id AND p.status = 'PENDING')`,
    );
    return initiated;
  }

  /** Sends the transfer. Success is never inferred from this response; sync/webhook confirm it. */
  private async initiate(payout: Payout): Promise<void> {
    try {
      const t = await this.paystack.initiateTransfer({
        amountKobo: payout.amountKobo,
        recipientCode: payout.recipientCode,
        reference: payout.transferReference,
        reason: `QuickErrand payout ${payout.id.slice(0, 8)}`,
      });
      await this.dataSource.getRepository(Payout).update(
        { id: payout.id },
        { transferCode: t.transferCode ?? null, failureReason: t.status === "otp" ? "Paystack requires OTP; disable transfer OTP" : null },
      );
    } catch (err: any) {
      this.logger.warn(`Payout ${payout.id} transfer request not confirmed: ${err?.message}; will verify`);
      await this.dataSource.getRepository(Payout).update({ id: payout.id }, { failureReason: String(err?.message ?? err).slice(0, 500) });
    }
  }

  /** Confirms PROCESSING payouts with Paystack's verify endpoint; re-sends ones Paystack never received. */
  async syncProcessingPayouts(limit = 50): Promise<number> {
    const rows = await this.dataSource.getRepository(Payout).find({
      where: { status: PayoutStatus.PROCESSING },
      order: { processingStartedAt: "ASC" },
      take: limit,
    });
    let synced = 0;
    for (const payout of rows) {
      const age = Date.now() - new Date(payout.processingStartedAt ?? payout.updatedAt).getTime();
      if (age < 60_000) continue; // give the webhook a chance first
      try {
        await this.applyTransferStatus(payout.id, await this.paystack.verifyTransfer(payout.transferReference));
        synced++;
      } catch (err) {
        if (!(err instanceof PaystackNotFoundError)) {
          this.logger.warn(`Payout ${payout.id} verify failed: ${(err as Error).message}`);
          continue;
        }
        if (age >= NEVER_ACCEPTED_AFTER_MS) {
          await this.dataSource.getRepository(Payout).update(
            { id: payout.id, status: PayoutStatus.PROCESSING },
            { status: PayoutStatus.FAILED, failureReason: "Transfer was never accepted by Paystack" },
          );
        } else if (this.payoutsEnabled()) {
          await this.initiate(payout); // same reference: Paystack rejects duplicates
        }
      }
    }
    return synced;
  }

  /** Verified `transfer.*` webhook: re-reads the transfer from Paystack before changing anything. */
  async handleTransferWebhook(data: any): Promise<void> {
    const reference = data?.reference ? String(data.reference) : undefined;
    if (!reference) return;
    const payout = await this.dataSource.getRepository(Payout).findOne({ where: { transferReference: reference } });
    if (!payout) {
      this.logger.error(`Transfer webhook for unknown reference ${reference}`);
      return;
    }
    await this.applyTransferStatus(payout.id, await this.paystack.verifyTransfer(reference));
  }

  /** Applies an authoritative Paystack transfer status. Ledger: PAID posts Payable→Cash; FAILED/REVERSED reverse it. */
  async applyTransferStatus(payoutId: string, t: PaystackTransfer): Promise<void> {
    await this.dataSource.transaction(async (em) => {
      const payout = await this.lockPayout(em, payoutId);
      if (t.reference !== payout.transferReference) return;
      if (Number.isFinite(t.amountKobo) && t.amountKobo !== payout.amountKobo) {
        this.logger.error(`Payout ${payout.id} transfer amount ${t.amountKobo} != ${payout.amountKobo}; needs reconciliation`);
        await recordReconciliationItem(em, {
          kind: "PAYOUT_AMOUNT_MISMATCH",
          reference: payout.transferReference,
          localAmountKobo: payout.amountKobo,
          providerAmountKobo: t.amountKobo,
          detail: `Transfer status ${t.status}; payout left unchanged`,
        });
        return;
      }
      if (t.transferCode && !payout.transferCode) payout.transferCode = t.transferCode;

      if (t.status === "success" && payout.status === PayoutStatus.PROCESSING) {
        payout.status = PayoutStatus.PAID;
        payout.paidAt = new Date();
        payout.failureReason = null;
        await this.ledger.recordPayout(em, payout.id, PAYABLE_FOR[payout.ownerType], payout.ownerId, payout.amountKobo);
      } else if (t.status === "reversed" && (payout.status === PayoutStatus.PROCESSING || payout.status === PayoutStatus.PAID)) {
        payout.status = PayoutStatus.REVERSED;
        payout.failureReason = t.failureReason ?? "Transfer reversed by the bank";
        await this.ledger.reversePayout(em, payout.id, "reversed");
      } else if (["failed", "abandoned", "blocked", "rejected"].includes(t.status) && payout.status === PayoutStatus.PROCESSING) {
        payout.status = PayoutStatus.FAILED;
        payout.failureReason = t.failureReason ?? `Transfer ${t.status}`;
        await this.ledger.reversePayout(em, payout.id, "failed"); // no-op unless it had been posted
      } else if (t.status === "otp") {
        payout.failureReason = "Paystack requires OTP; disable transfer OTP";
      } else {
        return;
      }
      await em.save(Payout, payout);
    });
  }

  private async lockPayout(em: EntityManager, id: string): Promise<Payout> {
    const payout = await em.findOne(Payout, { where: { id }, lock: { mode: "pessimistic_write" } });
    if (!payout) throw new NotFoundException("Payout not found");
    return payout;
  }

  // ------------------------------------------------------------------ finance summary

  async financeSummary() {
    const [[cap], [ref], [recon], [disp], totals] = await Promise.all([
      this.dataSource.query(
        `SELECT COALESCE(SUM(COALESCE(captured_amount_kobo, amount_kobo)), 0) AS v FROM payment_attempts
         WHERE status IN ('SUCCEEDED','CAPTURED_REFUND_REQUIRED','REFUNDED')`,
      ),
      this.dataSource.query(`SELECT COALESCE(SUM(amount_kobo), 0) AS v FROM payment_refunds WHERE status = 'PROCESSED'`),
      this.dataSource.query(`SELECT COUNT(*)::int AS v FROM reconciliation_items WHERE status = 'OPEN'`),
      this.dataSource.query(`SELECT COUNT(*)::int AS v FROM disputes WHERE status = ANY($1)`, [UNRESOLVED_DISPUTE_STATUSES]),
      this.ledger.totalsByType(),
    ]);
    return {
      currency: "NGN",
      capturedKobo: Number(cap.v),
      refundedKobo: Number(ref.v),
      runnerPayableKobo: totals[LedgerAccountType.RUNNER_PAYABLE] ?? 0,
      vendorPayableKobo: totals[LedgerAccountType.VENDOR_PAYABLE] ?? 0,
      platformRevenueKobo: totals[LedgerAccountType.PLATFORM_REVENUE] ?? 0,
      taxPayableKobo: totals[LedgerAccountType.TAX_PAYABLE] ?? 0,
      unreconciledCount: Number(recon.v),
      openDisputes: Number(disp.v),
      payoutsEnabled: this.payoutsEnabled(),
    };
  }
}
