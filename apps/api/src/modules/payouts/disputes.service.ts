import { ConflictException, Injectable, Logger, NotFoundException, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DataSource } from "typeorm";
import { LedgerService } from "../ledger/ledger.service";
import { PaymentsService, refundReversesRunnerEarnings } from "../payments/payments.service";
import { PaystackService } from "../payments/paystack.service";
import { PaymentAttempt } from "../payments/entities/payment-attempt.entity";
import { recordReconciliationItem } from "../payments/entities/reconciliation-item.entity";
import { Dispute, DisputeStatus } from "./entities/dispute.entity";
import { PayoutsService } from "./payouts.service";
import { AdminActionContext, auditFinanceAction } from "./audit";

const FINAL = [DisputeStatus.WON, DisputeStatus.LOST];

/**
 * Paystack chargebacks. Webhooks only trigger a re-read of the dispute from the Paystack API.
 * Opening a dispute freezes not-yet-sent payouts of the order's vendor and runner; a lost dispute
 * posts the money Paystack took back (LedgerService.recordDisputeLoss).
 */
@Injectable()
export class DisputesService implements OnModuleInit {
  private readonly logger = new Logger(DisputesService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly paystack: PaystackService,
    private readonly payments: PaymentsService,
    private readonly payouts: PayoutsService,
    private readonly ledger: LedgerService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    this.payments.registerWebhookHandler("charge.dispute.", async (_event, data) => {
      if (data?.id != null) await this.syncFromProvider(String(data.id));
    });
  }

  async syncFromProvider(providerDisputeId: string): Promise<Dispute> {
    const d = await this.paystack.fetchDispute(providerDisputeId);
    const attempt = d.transactionReference
      ? await this.dataSource.getRepository(PaymentAttempt).findOne({ where: { reference: d.transactionReference } })
      : null;

    return this.dataSource.transaction(async (em) => {
      const inserted: unknown[] = await em.query(
        `INSERT INTO disputes (provider_dispute_id, order_id, payment_reference, amount_kobo, currency)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (provider_dispute_id) DO NOTHING RETURNING id`,
        [d.id, attempt?.orderId ?? null, d.transactionReference ?? null, d.refundAmountKobo, d.currency],
      );
      const dispute = await em.findOneOrFail(Dispute, {
        where: { providerDisputeId: d.id },
        lock: { mode: "pessimistic_write" },
      });

      if (inserted.length > 0) {
        if (dispute.orderId) {
          const held = await this.payouts.holdPayoutsForOrder(em, dispute.orderId, `Open payment dispute ${d.id}`);
          this.logger.warn(`Dispute ${d.id} opened on order ${dispute.orderId}; ${held} payouts held`);
        } else {
          await recordReconciliationItem(em, {
            kind: "DISPUTE_UNMATCHED",
            reference: d.id,
            providerAmountKobo: d.refundAmountKobo,
            detail: `Dispute on unknown transaction ${d.transactionReference ?? "(none)"}`,
          });
        }
      }

      dispute.providerStatus = d.status ?? null;
      dispute.providerResolution = d.resolution ?? null;
      dispute.dueAt = d.dueAt ? new Date(d.dueAt) : null;
      if (!FINAL.includes(dispute.status)) {
        if (d.refundAmountKobo > 0) dispute.amountKobo = d.refundAmountKobo;
        if (d.status === "resolved" && d.resolution === "merchant-accepted") {
          dispute.status = DisputeStatus.LOST;
          await this.ledger.recordDisputeLoss(em, dispute.id, dispute.orderId ?? null, dispute.amountKobo, {
            keepRunnerEarnings: !refundReversesRunnerEarnings(this.config),
          });
        } else if (d.status === "resolved" && d.resolution === "declined") {
          dispute.status = DisputeStatus.WON;
        }
      }
      return em.save(Dispute, dispute);
    });
  }

  async list(status: DisputeStatus | undefined, page: number, limit: number) {
    const [data, total] = await this.dataSource.getRepository(Dispute).findAndCount({
      where: status ? { status } : {},
      order: { createdAt: "DESC" },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { data, total };
  }

  /**
   * Records ops' response. shortcut: evidence upload and the accept/decline call are made on the
   * Paystack dashboard; automate with Paystack's dispute evidence/resolve API once the flow is agreed.
   * The final WON/LOST outcome only comes from Paystack (charge.dispute.resolve, re-verified).
   */
  async resolve(ctx: AdminActionContext, id: string, outcome: "ACCEPTED" | "CONTESTED") {
    return this.dataSource.transaction(async (em) => {
      const dispute = await em.findOne(Dispute, { where: { id }, lock: { mode: "pessimistic_write" } });
      if (!dispute) throw new NotFoundException("Dispute not found");
      if (FINAL.includes(dispute.status)) throw new ConflictException(`Dispute is already ${dispute.status}`);
      const before = { status: dispute.status };
      dispute.status = outcome === "ACCEPTED" ? DisputeStatus.ACCEPTED : DisputeStatus.CONTESTED;
      dispute.evidenceNote = ctx.note.trim();
      dispute.resolvedBy = ctx.adminId;
      dispute.resolvedAt = new Date();
      await em.save(Dispute, dispute);
      await auditFinanceAction(em, ctx, "DISPUTE_RESPOND", "dispute", dispute.id, before, { status: dispute.status });
      return dispute;
    });
  }
}
