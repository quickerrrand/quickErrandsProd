import { ConflictException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DataSource, EntityManager } from "typeorm";
import { PaystackRefund, PaystackService } from "./paystack.service";
import { recordReconciliationItem, ReconciliationItem } from "./entities/reconciliation-item.entity";

const PER_PAGE = 100;
const MAX_PAGES = 100;
/** Local records this recent may still be settling; they are checked on the next run. */
const SETTLE_GRACE_MS = 60 * 60 * 1000;

type LocalAttempt = { reference: string; order_id: string; status: string; amount_kobo: string; captured_amount_kobo: string | null; created_at: Date };
type LocalRefund = { id: string; order_id: string; payment_reference: string; provider_refund_id: string | null; status: string; amount_kobo: string; created_at: Date };

/**
 * Daily comparison of Paystack transactions and refunds against payment_attempts and payment_refunds.
 * Mismatches become reconciliation_items (once per kind + reference) for Finance Ops.
 */
@Injectable()
export class ReconciliationService {
  private readonly logger = new Logger(ReconciliationService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly paystack: PaystackService,
    private readonly config: ConfigService,
  ) {}

  async runDaily(now = new Date()): Promise<{ checkedTransactions: number; checkedRefunds: number; newItems: number }> {
    const days = Number(this.config.get("RECONCILIATION_LOOKBACK_DAYS") ?? 3);
    const from = new Date(now.getTime() - days * 86_400_000);
    // Provider window starts a day earlier so captures created just before `from` but settled after are seen.
    const providerFrom = new Date(from.getTime() - 86_400_000);
    const localTo = new Date(now.getTime() - SETTLE_GRACE_MS);
    const em = this.dataSource.manager;
    let newItems = 0;
    const add = async (item: Parameters<typeof recordReconciliationItem>[1]) => {
      if (await recordReconciliationItem(em, item)) newItems++;
    };

    // ---- captures
    const transactions = await this.collect((page) => this.paystack.listTransactions(providerFrom, now, page, PER_PAGE));
    const providerRefs = new Set(transactions.map((t) => t.reference));
    const attempts: LocalAttempt[] = transactions.length
      ? await em.query(
          `SELECT reference, order_id, status, amount_kobo, captured_amount_kobo, created_at FROM payment_attempts WHERE reference = ANY($1)`,
          [[...providerRefs]],
        )
      : [];
    const byRef = new Map(attempts.map((a) => [a.reference, a]));
    for (const t of transactions) {
      const local = byRef.get(t.reference);
      if (!local) {
        await add({ kind: "CAPTURE_MISSING_LOCALLY", reference: t.reference, providerAmountKobo: t.amountKobo, detail: "Paystack captured a transaction we have no attempt for" });
        continue;
      }
      if (local.status === "INITIALIZED" || local.status === "FAILED") {
        if (new Date(local.created_at) >= localTo) continue; // webhook may still be on its way
        // Unsettled captures older than the grace period were missed by both webhook and verify.
        await add({ kind: "CAPTURE_STATUS_MISMATCH", reference: t.reference, orderId: local.order_id, providerAmountKobo: t.amountKobo, detail: `Paystack success, local attempt ${local.status}` });
        continue;
      }
      const localAmount = Number(local.captured_amount_kobo ?? local.amount_kobo);
      if (localAmount !== t.amountKobo || t.currency !== "NGN") {
        await add({ kind: "CAPTURE_AMOUNT_MISMATCH", reference: t.reference, orderId: local.order_id, localAmountKobo: localAmount, providerAmountKobo: t.amountKobo, detail: `Currency ${t.currency}` });
      }
    }
    const settledLocal: LocalAttempt[] = await em.query(
      `SELECT reference, order_id, status, amount_kobo, captured_amount_kobo, created_at FROM payment_attempts
       WHERE status IN ('SUCCEEDED','CAPTURED_REFUND_REQUIRED','REFUNDED') AND created_at >= $1 AND created_at < $2`,
      [from, localTo],
    );
    for (const a of settledLocal) {
      if (!providerRefs.has(a.reference)) {
        await add({ kind: "CAPTURE_MISSING_AT_PROVIDER", reference: a.reference, orderId: a.order_id, localAmountKobo: Number(a.captured_amount_kobo ?? a.amount_kobo), detail: `Local ${a.status} capture not in Paystack's successful transactions` });
      }
    }

    // ---- refunds
    const refunds = await this.collect((page) => this.paystack.listRefunds(providerFrom, now, page, PER_PAGE));
    const localRefunds: LocalRefund[] = await em.query(
      `SELECT id, order_id, payment_reference, provider_refund_id, status, amount_kobo, created_at FROM payment_refunds
       WHERE created_at >= $1 OR provider_refund_id = ANY($2)`,
      [providerFrom, refunds.map((r) => r.id)],
    );
    const byProviderId = new Map(localRefunds.filter((r) => r.provider_refund_id).map((r) => [r.provider_refund_id!, r]));
    for (const r of refunds) {
      const local = byProviderId.get(r.id) ?? localRefunds.find((l) => !l.provider_refund_id && l.payment_reference === r.transactionReference);
      if (!local) {
        await add({ kind: "REFUND_MISSING_LOCALLY", reference: r.id, providerAmountKobo: r.amountKobo, detail: `Paystack refund (${r.status}) for ${r.transactionReference ?? "unknown transaction"}` });
        continue;
      }
      const mismatch = this.refundStatusMismatch(local, r, localTo);
      if (mismatch) await add({ kind: "REFUND_STATUS_MISMATCH", reference: r.id, orderId: local.order_id, detail: mismatch });
      if (r.status === "processed" && r.amountKobo !== Number(local.amount_kobo)) {
        await add({ kind: "REFUND_AMOUNT_MISMATCH", reference: r.id, orderId: local.order_id, localAmountKobo: Number(local.amount_kobo), providerAmountKobo: r.amountKobo, detail: "Processed amount differs" });
      }
    }
    const providerRefundIds = new Set(refunds.map((r) => r.id));
    for (const l of localRefunds) {
      if (l.status === "PROCESSED" && l.provider_refund_id && !providerRefundIds.has(l.provider_refund_id) && new Date(l.created_at) >= from) {
        await add({ kind: "REFUND_MISSING_AT_PROVIDER", reference: l.provider_refund_id, orderId: l.order_id, localAmountKobo: Number(l.amount_kobo), detail: "Local PROCESSED refund not listed by Paystack" });
      }
    }

    if (newItems > 0) {
      // Alerting (O5) keys on this log line.
      this.logger.error(`ALERT reconciliation: ${newItems} new mismatches between Paystack and local records`);
    }
    this.logger.log(`Reconciliation checked ${transactions.length} transactions, ${refunds.length} refunds; ${newItems} new items`);
    return { checkedTransactions: transactions.length, checkedRefunds: refunds.length, newItems };
  }

  private refundStatusMismatch(local: LocalRefund, r: PaystackRefund, settledBefore: Date): string | null {
    if (r.status === "processed" && local.status !== "PROCESSED" && new Date(local.created_at) < settledBefore) {
      return `Paystack processed, local ${local.status}`;
    }
    if (r.status === "failed" && local.status === "PROCESSED") return "Paystack failed, local PROCESSED";
    if ((r.status === "pending" || r.status === "processing") && local.status === "PROCESSED") return `Paystack ${r.status}, local PROCESSED`;
    return null;
  }

  private async collect<T>(fetchPage: (page: number) => Promise<T[]>): Promise<T[]> {
    const all: T[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const rows = await fetchPage(page);
      all.push(...rows);
      if (rows.length < PER_PAGE) return all;
    }
    this.logger.warn(`Reconciliation stopped after ${MAX_PAGES} pages; shorten RECONCILIATION_LOOKBACK_DAYS`);
    return all;
  }

  async list(status: "OPEN" | "RESOLVED" | undefined, page: number, limit: number) {
    const [data, total] = await this.dataSource.getRepository(ReconciliationItem).findAndCount({
      where: status ? { status } : {},
      order: { createdAt: "DESC" },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { data, total };
  }

  /** Marks an item handled; `audit` writes the admin audit row in the same transaction. */
  async resolve(id: string, adminId: string, note: string, audit: (em: EntityManager, before: unknown) => Promise<void>) {
    return this.dataSource.transaction(async (em) => {
      const item = await em.findOne(ReconciliationItem, { where: { id }, lock: { mode: "pessimistic_write" } });
      if (!item) throw new NotFoundException("Reconciliation item not found");
      if (item.status === "RESOLVED") throw new ConflictException("Already resolved");
      const before = { status: item.status };
      item.status = "RESOLVED";
      item.resolvedBy = adminId;
      item.resolutionNote = note.trim();
      item.resolvedAt = new Date();
      await em.save(ReconciliationItem, item);
      await audit(em, before);
      return item;
    });
  }
}
