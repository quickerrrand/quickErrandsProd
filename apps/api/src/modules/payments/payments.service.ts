import {
  Injectable,
  NotFoundException,
  BadRequestException,
  BadGatewayException,
  ForbiddenException,
  ConflictException,
  ServiceUnavailableException,
  Logger,
  Optional,
  Inject,
} from "@nestjs/common";
import type Redis from "ioredis";
import { recordWebhookVerificationFailure } from "../health/ops-counters";
import { InjectRepository } from "@nestjs/typeorm";
import { ConfigService } from "@nestjs/config";
import { Repository, DataSource, EntityManager } from "typeorm";
import { randomUUID } from "node:crypto";
import { Order, OrderStatus } from "../orders/entities/order.entity";
import { PaymentIntent, PaymentStatus } from "../orders/entities/payment-intent.entity";
import {
  InventoryReservation,
  ReservationStatus,
} from "../orders/entities/inventory-reservation.entity";
import { CatalogItem } from "../catalog/entities/catalog-item.entity";
import { Account } from "../auth/entities/account.entity";
import { OutboxMessage } from "../../common/outbox/entities/outbox-message.entity";
import { assertTransition, PAYABLE_STATUSES } from "../orders/order-state";
import { LedgerService } from "../ledger/ledger.service";
import { DispatchService } from "../dispatch/dispatch.service";
import { PaystackService, PaystackRefund } from "./paystack.service";
import { recordReconciliationItem } from "./entities/reconciliation-item.entity";
import { enqueueEmailIntent } from "../notifications/notification-intents";
import { PaymentAttempt, PaymentAttemptStatus } from "./entities/payment-attempt.entity";
import { PaymentRefund, RefundStatus } from "./entities/payment-refund.entity";
import {
  CALLBACK_PATH_PATTERN,
  InitializePaymentDto,
  PaymentInitializationResponseDto,
  PaymentVerificationResponseDto,
} from "./dto/payment.dto";

export const REFUND_REQUEST_EVENT = "payment.refund.request";

const SETTLED_ATTEMPT_STATUSES = [
  PaymentAttemptStatus.SUCCEEDED,
  PaymentAttemptStatus.CAPTURED_REFUND_REQUIRED,
  PaymentAttemptStatus.REFUNDED,
];

/**
 * Pending owner decision D7: whether a full refund after delivery takes back runner earnings already
 * recognised. Default true (current behaviour); false = the platform absorbs the runner's share.
 */
export function refundReversesRunnerEarnings(config: Pick<ConfigService, "get">): boolean {
  return String(config.get("REFUND_REVERSES_RUNNER_EARNINGS") ?? "true").toLowerCase() !== "false";
}

/** Handler for verified Paystack webhook events owned by another module (payouts, disputes). */
export type PaystackEventHandler = (event: string, data: any) => Promise<void>;

export interface SettlementResult {
  orderId: string;
  attempt: PaymentAttempt;
  /** True when this reference had already been applied or queued for refund earlier. */
  alreadySettled: boolean;
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly eventHandlers = new Map<string, PaystackEventHandler>();

  constructor(
    @InjectRepository(Order)
    private readonly orderRepo: Repository<Order>,
    @InjectRepository(PaymentAttempt)
    private readonly attemptRepo: Repository<PaymentAttempt>,
    @InjectRepository(PaymentRefund)
    private readonly refundRepo: Repository<PaymentRefund>,
    @InjectRepository(Account)
    private readonly accountRepo: Repository<Account>,
    private readonly paystackService: PaystackService,
    private readonly ledgerService: LedgerService,
    private readonly dispatchService: DispatchService,
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
    @Optional() @Inject("REDIS_CLIENT") private readonly redisClient?: Redis,
  ) {}

  /**
   * Records a new payment attempt (one per Paystack reference) under the order lock, then asks
   * Paystack for a checkout URL. Never touches a PAID intent.
   */
  async initializeOrderPayment(
    buyerId: string,
    orderId: string,
    dto: InitializePaymentDto,
  ): Promise<PaymentInitializationResponseDto> {
    const buyer = await this.accountRepo.findOne({ where: { id: buyerId } });
    if (!buyer?.email) {
      throw new BadRequestException("Buyer account email is required to process payment");
    }
    const callbackUrl = this.buildCallbackUrl(orderId, dto);
    const reference = `QE-${randomUUID()}`;

    const order = await this.dataSource.transaction(async (em) => {
      const order = await em.findOne(Order, { where: { id: orderId }, lock: { mode: "pessimistic_write" } });
      if (!order) throw new NotFoundException(`Order ${orderId} not found`);
      if (order.buyerId !== buyerId) {
        throw new ForbiddenException("You are not authorized to pay for this order");
      }

      const intent = await em.findOne(PaymentIntent, {
        where: { orderId },
        lock: { mode: "pessimistic_write" },
      });
      if (intent?.status === PaymentStatus.PAID) {
        throw new ConflictException("Order has already been paid and confirmed");
      }
      if (!PAYABLE_STATUSES.includes(order.status)) {
        throw new BadRequestException(
          `Order is in status ${order.status} and cannot accept payment at this time`,
        );
      }

      await em.save(
        PaymentIntent,
        Object.assign(
          intent ?? em.create(PaymentIntent, { orderId, idempotencyKey: `pi_${orderId}` }),
          {
            amountKobo: order.totalKobo,
            currency: "NGN",
            status: PaymentStatus.PENDING,
            provider: "PAYSTACK",
            simulationMode: false,
          },
        ),
      );
      await em.insert(PaymentAttempt, {
        orderId,
        reference,
        amountKobo: order.totalKobo,
        currency: "NGN",
        status: PaymentAttemptStatus.INITIALIZED,
      });
      return order;
    });

    try {
      const initResult = await this.paystackService.initializeTransaction({
        email: buyer.email,
        amountKobo: order.totalKobo,
        reference,
        callbackUrl,
        metadata: { orderId: order.id, orderNumber: order.orderNumber },
      });
      return {
        authorizationUrl: initResult.authorizationUrl,
        reference,
        accessCode: initResult.accessCode,
        amountKobo: order.totalKobo,
        currency: "NGN",
      };
    } catch (err) {
      await this.attemptRepo.update(
        { reference, status: PaymentAttemptStatus.INITIALIZED },
        { status: PaymentAttemptStatus.FAILED, failureReason: "Gateway initialization failed" },
      );
      throw err;
    }
  }

  /** Buyer redirect verification: only the order's buyer may trigger or read it. */
  async verifyForBuyer(buyerId: string, reference: string): Promise<PaymentVerificationResponseDto> {
    const attempt = await this.attemptRepo.findOne({ where: { reference } });
    const order = attempt && (await this.orderRepo.findOne({ where: { id: attempt.orderId } }));
    if (!attempt || !order || order.buyerId !== buyerId) {
      throw new NotFoundException("Payment not found");
    }

    const result = await this.settleOrderPayment(reference);
    const statusMap: Record<PaymentAttemptStatus, PaymentVerificationResponseDto["status"]> = {
      [PaymentAttemptStatus.INITIALIZED]: "PENDING",
      [PaymentAttemptStatus.FAILED]: "FAILED",
      [PaymentAttemptStatus.SUCCEEDED]: "PAID",
      [PaymentAttemptStatus.CAPTURED_REFUND_REQUIRED]: "REFUND_PENDING",
      [PaymentAttemptStatus.REFUNDED]: "REFUNDED",
    };
    return {
      orderId: order.id,
      status: statusMap[result.attempt.status],
      reference,
      amountKobo: result.attempt.amountKobo,
      currency: result.attempt.currency,
      alreadySettled: result.alreadySettled,
    };
  }

  /**
   * Authoritative settlement for a Paystack reference (webhook or buyer redirect). Always re-verifies
   * with Paystack; never trusts payload amounts. Idempotent per reference. A real capture that cannot
   * be applied (order no longer payable, amount/currency mismatch, order already paid) is recorded as
   * CAPTURED_REFUND_REQUIRED and refunded.
   */
  async settleOrderPayment(reference: string): Promise<SettlementResult> {
    const verification = await this.paystackService.verifyTransaction(reference);
    if (verification.reference !== reference) {
      throw new BadGatewayException("Gateway verification returned a different reference");
    }

    if (verification.status !== "success") {
      const attempt = await this.attemptRepo.findOne({ where: { reference } });
      if (!attempt) throw new NotFoundException(`Unknown payment reference ${reference}`);
      if (verification.status === "failed" && attempt.status === PaymentAttemptStatus.INITIALIZED) {
        await this.attemptRepo.update(
          { reference, status: PaymentAttemptStatus.INITIALIZED },
          { status: PaymentAttemptStatus.FAILED, failureReason: "Gateway reported failure" },
        );
        attempt.status = PaymentAttemptStatus.FAILED;
      }
      return { orderId: attempt.orderId, attempt, alreadySettled: false };
    }

    let refundId: string | null = null;
    let dispatchOrderId: string | null = null;
    const result = await this.dataSource.transaction(async (em) => {
      let attempt = await em.findOne(PaymentAttempt, {
        where: { reference },
        lock: { mode: "pessimistic_write" },
      });
      if (!attempt) {
        // Metadata comes from Paystack's verified record (we set it at initialization), not the webhook body.
        const orderId = verification.metadata?.orderId;
        if (!orderId || !(await em.findOne(Order, { where: { id: orderId } }))) {
          throw new NotFoundException(`Could not match payment reference ${reference} to an order`);
        }
        await em.insert(PaymentAttempt, {
          orderId,
          reference,
          amountKobo: verification.amountKobo,
          currency: verification.currency?.toUpperCase() || "NGN",
        });
        attempt = await em.findOneOrFail(PaymentAttempt, {
          where: { reference },
          lock: { mode: "pessimistic_write" },
        });
      }
      if (SETTLED_ATTEMPT_STATUSES.includes(attempt.status)) {
        return { orderId: attempt.orderId, attempt, alreadySettled: true };
      }

      const order = await em.findOneOrFail(Order, {
        where: { id: attempt.orderId },
        lock: { mode: "pessimistic_write" },
      });
      const intent = await em.findOne(PaymentIntent, {
        where: { orderId: order.id },
        lock: { mode: "pessimistic_write" },
      });
      attempt.capturedAmountKobo = verification.amountKobo;

      const problem =
        verification.currency?.toUpperCase() !== "NGN"
          ? `currency ${verification.currency} is not NGN`
          : verification.amountKobo !== attempt.amountKobo || verification.amountKobo !== order.totalKobo
            ? `amount mismatch: expected ${order.totalKobo} kobo, captured ${verification.amountKobo} kobo`
            : intent?.status === PaymentStatus.PAID
              ? "order already paid by another attempt"
              : !PAYABLE_STATUSES.includes(order.status)
                ? `order is ${order.status}`
                : null;

      if (problem) {
        this.logger.error(`Capture ${reference} for order ${order.id} cannot be applied (${problem}); refunding`);
        attempt.status = PaymentAttemptStatus.CAPTURED_REFUND_REQUIRED;
        attempt.failureReason = problem;
        await em.save(PaymentAttempt, attempt);
        await this.ledgerService.recordUnmatchedCapture(em, reference, verification.amountKobo);
        refundId = await this.enqueueRefund(em, attempt, verification.amountKobo, problem);
        return { orderId: order.id, attempt, alreadySettled: false };
      }

      attempt.status = PaymentAttemptStatus.SUCCEEDED;
      await em.save(PaymentAttempt, attempt);
      await em.save(
        PaymentIntent,
        Object.assign(
          intent ?? em.create(PaymentIntent, { orderId: order.id, idempotencyKey: `pi_${order.id}` }),
          {
            amountKobo: order.totalKobo,
            currency: "NGN",
            status: PaymentStatus.PAID,
            provider: "PAYSTACK",
            providerReference: reference,
            simulationMode: false,
          },
        ),
      );

      await this.commitReservations(em, order.id);

      assertTransition("PAYMENT", order.status, OrderStatus.CONFIRMED);
      order.status = OrderStatus.CONFIRMED;
      // Task-based delivery orders have no vendor preparation step.
      if (!order.vendorId && order.fulfillmentMode?.toUpperCase() === "DELIVERY") {
        assertTransition("SYSTEM", order.status, OrderStatus.READY_FOR_PICKUP);
        order.status = OrderStatus.READY_FOR_PICKUP;
        dispatchOrderId = order.id;
      }
      await em.update(Order, { id: order.id }, { status: order.status });

      await this.ledgerService.recordOrderPayment(this.allocationFor(order), em);
      await enqueueEmailIntent(em, "receipt", order.buyerId, { orderNumber: order.orderNumber, totalKobo: order.totalKobo, currency: "NGN" });

      if (dispatchOrderId) {
        // Savepoint: a dispatch failure must not abort the capture transaction.
        try {
          await em.transaction((inner) => this.dispatchService.initiateDispatch(order.id, undefined, inner));
        } catch (dispatchErr: any) {
          this.logger.warn(`Auto-dispatch for order ${order.id} deferred: ${dispatchErr.message}`);
        }
      }
      return { orderId: order.id, attempt, alreadySettled: false };
    });

    if (refundId) await this.tryExecuteRefund(refundId);
    return result;
  }

  /**
   * Contract: refunds the order's captured payment to the original method. Records a PENDING refund
   * and an outbox request in the caller's transaction; PROCESSED only on provider evidence.
   * Idempotent per order; no-op if the order was never captured.
   */
  async refundOrder(orderId: string, reason: string, em?: EntityManager): Promise<void> {
    const run = async (tx: EntityManager) => {
      const attempt = await tx.findOne(PaymentAttempt, {
        where: { orderId, status: PaymentAttemptStatus.SUCCEEDED },
        lock: { mode: "pessimistic_write" },
      });
      if (!attempt) return null;
      return this.enqueueRefund(tx, attempt, attempt.capturedAmountKobo ?? attempt.amountKobo, reason);
    };
    if (em) {
      await run(em); // the outbox worker sends it after the caller commits
      return;
    }
    const refundId = await this.dataSource.transaction(run);
    if (refundId) await this.tryExecuteRefund(refundId);
  }

  /** Lets another module handle verified webhook events whose name starts with `prefix` (e.g. "transfer."). */
  registerWebhookHandler(prefix: string, handler: PaystackEventHandler): void {
    this.eventHandlers.set(prefix, handler);
  }

  /**
   * Outbox handler: asks Paystack to refund. Safe to call repeatedly and after a crash: the
   * requested_at marker is saved before the call, and a marked refund first adopts any refund
   * Paystack already has for the transaction instead of creating a second one.
   */
  async executeRefund(refundId: string): Promise<void> {
    const refund = await this.refundRepo.findOne({ where: { id: refundId } });
    if (!refund || refund.status !== RefundStatus.PENDING || refund.providerRefundId) return;

    let providerRefund: PaystackRefund | undefined;
    if (refund.requestedAt) providerRefund = await this.findExistingProviderRefund(refund.paymentReference);
    if (!providerRefund) {
      await this.refundRepo.update({ id: refund.id }, { requestedAt: new Date() });
      providerRefund = await this.paystackService.createRefund(refund.paymentReference, refund.amountKobo, refund.reason);
    }
    await this.refundRepo.update({ id: refund.id }, { providerRefundId: providerRefund.id });
    if (providerRefund.status === "processed" || providerRefund.status === "failed") {
      await this.applyRefundOutcome(refund.id, providerRefund);
    }
  }

  /** A non-failed Paystack refund for this transaction, confirmed against the refund's own record. */
  private async findExistingProviderRefund(reference: string): Promise<PaystackRefund | undefined> {
    const candidates = await this.paystackService.listRefundsForTransaction(reference);
    for (const c of candidates) {
      if (c.status === "failed") continue;
      if (c.transactionReference === reference) return c;
      if (!c.transactionReference) {
        const full = await this.paystackService.fetchRefund(c.id);
        if (full.transactionReference === reference && full.status !== "failed") return full;
      }
    }
    return undefined;
  }

  async handleWebhook(rawBody: Buffer | string, signature: string, eventPayload: any): Promise<{ received: boolean }> {
    if (!this.paystackService.verifyWebhookSignature(rawBody, signature)) {
      this.logger.warn("Received Paystack webhook with invalid signature");
      await recordWebhookVerificationFailure(this.redisClient);
      throw new BadRequestException("Invalid webhook signature");
    }

    const event: string | undefined = eventPayload?.event;
    const data = eventPayload?.data ?? {};
    this.logger.log(`Processing verified Paystack webhook: event=${event}`);

    switch (event) {
      case "charge.success":
        if (data.reference) {
          try {
            await this.settleOrderPayment(String(data.reference));
          } catch (err) {
            // Unknown references cannot become known by retrying; surface for reconciliation instead.
            if (!(err instanceof NotFoundException)) throw err;
            this.logger.error(`Unmatched Paystack capture ${data.reference}; needs reconciliation`);
            await recordReconciliationItem(this.dataSource.manager, {
              kind: "CAPTURE_UNMATCHED",
              reference: String(data.reference),
              detail: "charge.success for a reference that matches no order",
            });
          }
        }
        break;

      case "charge.failed":
        if (data.reference) {
          await this.attemptRepo.update(
            { reference: String(data.reference), status: PaymentAttemptStatus.INITIALIZED },
            { status: PaymentAttemptStatus.FAILED, failureReason: "Gateway reported failure" },
          );
        }
        break;

      case "refund.processed":
      case "refund.failed":
      case "refund.pending":
      case "refund.processing":
        await this.handleRefundWebhook(data);
        break;

      default: {
        const prefix = [...this.eventHandlers.keys()].find((p) => event?.startsWith(p));
        if (prefix && event) await this.eventHandlers.get(prefix)!(event, data);
        else this.logger.log(`Ignored unhandled Paystack webhook event: ${event}`);
      }
    }
    return { received: true };
  }

  private async handleRefundWebhook(data: any): Promise<void> {
    const providerId = data.id != null ? String(data.id) : undefined;
    const refund =
      (providerId && (await this.refundRepo.findOne({ where: { providerRefundId: providerId } }))) ||
      (data.transaction_reference &&
        (await this.refundRepo.findOne({ where: { paymentReference: String(data.transaction_reference) } })));
    if (!refund) {
      this.logger.error(`Refund webhook for unknown refund ${providerId ?? data.transaction_reference}; needs reconciliation`);
      await recordReconciliationItem(this.dataSource.manager, {
        kind: "REFUND_UNKNOWN_WEBHOOK",
        reference: String(providerId ?? data.transaction_reference ?? "unknown"),
        detail: "Refund webhook matches no local refund",
      });
      return;
    }
    const refundProviderId = refund.providerRefundId ?? providerId;
    if (!refundProviderId) return;

    // Re-read status from Paystack instead of trusting the webhook body.
    const providerRefund = await this.paystackService.fetchRefund(refundProviderId);
    if (providerRefund.transactionReference && providerRefund.transactionReference !== refund.paymentReference) {
      this.logger.error(`Refund ${refundProviderId} belongs to ${providerRefund.transactionReference}, not ${refund.paymentReference}`);
      await recordReconciliationItem(this.dataSource.manager, {
        kind: "REFUND_STATUS_MISMATCH",
        reference: refundProviderId,
        orderId: refund.orderId,
        detail: `Provider refund belongs to ${providerRefund.transactionReference}, local refund is for ${refund.paymentReference}`,
      });
      return;
    }
    if (!refund.providerRefundId) {
      await this.refundRepo.update({ id: refund.id }, { providerRefundId: refundProviderId });
    }
    await this.applyRefundOutcome(refund.id, providerRefund);
  }

  /** Applies authoritative provider refund status; ledger reversal only once processed. */
  private async applyRefundOutcome(refundId: string, providerRefund: PaystackRefund): Promise<void> {
    if (providerRefund.status !== "processed" && providerRefund.status !== "failed") return;

    await this.dataSource.transaction(async (em) => {
      const refund = await em.findOne(PaymentRefund, {
        where: { id: refundId },
        lock: { mode: "pessimistic_write" },
      });
      if (!refund || refund.status !== RefundStatus.PENDING) return;

      if (providerRefund.status === "failed") {
        refund.status = RefundStatus.FAILED;
        refund.failureReason = "Provider reported refund failure";
        await em.save(PaymentRefund, refund);
        this.logger.error(`Refund ${refund.id} for ${refund.paymentReference} failed at provider`);
        return;
      }

      if (providerRefund.amountKobo !== refund.amountKobo) {
        this.logger.error(
          `Refund ${refund.id} processed ${providerRefund.amountKobo} kobo, expected ${refund.amountKobo}; needs reconciliation`,
        );
        await recordReconciliationItem(em, {
          kind: "REFUND_AMOUNT_MISMATCH",
          reference: providerRefund.id,
          orderId: refund.orderId,
          localAmountKobo: refund.amountKobo,
          providerAmountKobo: providerRefund.amountKobo,
          detail: "Processed refund amount differs from the requested amount",
        });
      }
      refund.status = RefundStatus.PROCESSED;
      refund.processedAt = new Date();
      await em.save(PaymentRefund, refund);

      const attempt = await em.findOneOrFail(PaymentAttempt, {
        where: { reference: refund.paymentReference },
        lock: { mode: "pessimistic_write" },
      });
      if (attempt.status === PaymentAttemptStatus.SUCCEEDED) {
        await this.ledgerService.reverseOrderCapture(em, refund.orderId, refund.reason, {
          keepRunnerEarnings: !refundReversesRunnerEarnings(this.configService),
        });
        await em.update(
          PaymentIntent,
          { orderId: refund.orderId, status: PaymentStatus.PAID },
          { status: PaymentStatus.REFUNDED },
        );
      } else {
        await this.ledgerService.recordUnmatchedRefund(em, refund.paymentReference, refund.amountKobo);
      }
      attempt.status = PaymentAttemptStatus.REFUNDED;
      await em.save(PaymentAttempt, attempt);
      const order = await em.findOne(Order, { where: { id: refund.orderId }, select: ["id", "buyerId", "orderNumber"] });
      if (order) {
        await enqueueEmailIntent(em, "refund", order.buyerId, { orderNumber: order.orderNumber, amountKobo: refund.amountKobo, currency: "NGN" });
      }
    });
  }

  /** One refund per captured reference; a FAILED refund is re-queued. Returns the refund id. */
  private async enqueueRefund(
    em: EntityManager,
    attempt: PaymentAttempt,
    amountKobo: number,
    reason: string,
  ): Promise<string> {
    const existing = await em.findOne(PaymentRefund, {
      where: { paymentReference: attempt.reference },
      lock: { mode: "pessimistic_write" },
    });
    if (existing && existing.status !== RefundStatus.FAILED) return existing.id;

    let refundId: string;
    if (existing) {
      await em.update(PaymentRefund, { id: existing.id }, {
        status: RefundStatus.PENDING,
        providerRefundId: null,
        failureReason: null,
        requestedAt: null,
      });
      refundId = existing.id;
    } else {
      const inserted = await em.insert(PaymentRefund, {
        orderId: attempt.orderId,
        paymentReference: attempt.reference,
        amountKobo,
        currency: attempt.currency,
        status: RefundStatus.PENDING,
        reason,
      });
      refundId = inserted.identifiers[0].id;
    }
    await em.save(
      em.create(OutboxMessage, {
        eventType: REFUND_REQUEST_EVENT,
        aggregateType: "ORDER",
        aggregateId: attempt.orderId,
        payload: { refundId },
      }),
    );
    return refundId;
  }

  /** Best-effort immediate send after commit; the outbox retries on failure. */
  private async tryExecuteRefund(refundId: string): Promise<void> {
    try {
      await this.executeRefund(refundId);
    } catch (err: any) {
      this.logger.warn(`Refund ${refundId} request deferred to outbox: ${err.message}`);
    }
  }

  /** Confirms only ACTIVE reservations under lock, so a retried settlement cannot decrement stock twice. */
  private async commitReservations(em: EntityManager, orderId: string): Promise<void> {
    const reservations = await em.find(InventoryReservation, {
      where: { orderId, status: ReservationStatus.ACTIVE },
      lock: { mode: "pessimistic_write" },
    });
    for (const res of reservations) {
      const item = await em.findOne(CatalogItem, {
        where: { id: res.catalogItemId },
        lock: { mode: "pessimistic_write" },
      });
      if (item) {
        if (item.stock !== undefined && item.stock !== null) {
          item.stock = Math.max(0, item.stock - res.quantity);
        }
        item.reservedStock = Math.max(0, (item.reservedStock || 0) - res.quantity);
        await em.save(CatalogItem, item);
      }
      await em.update(InventoryReservation, { id: res.id }, { status: ReservationStatus.CONFIRMED });
    }
  }

  private allocationFor(order: Order) {
    return {
      orderId: order.id,
      subtotalKobo: order.subtotalKobo,
      deliveryFeeKobo: order.deliveryFeeKobo,
      serviceFeeKobo: order.serviceFeeKobo,
      packagingFeeKobo: order.packagingFeeKobo ?? 0,
      tipKobo: order.tipKobo ?? 0,
      totalKobo: order.totalKobo,
      urgencyFeeKobo: order.urgencyFeeKobo ?? 0,
      vatKobo: order.vatKobo ?? 0,
      // Pricing-policy snapshot stored on the order; null for legacy orders -> ledger defaults.
      vendorCommissionBps: order.vendorCommissionBps ?? undefined,
      platformDeliveryShareBps: order.platformDeliveryShareBps ?? undefined,
      vendorId: order.vendorId ?? undefined,
    };
  }

  /** Callback origin always comes from WEB_APP_URL; only allowlisted paths are accepted. */
  private buildCallbackUrl(orderId: string, dto: InitializePaymentDto): string {
    const webAppUrl = this.configService.get<string>("WEB_APP_URL");
    if (!webAppUrl) throw new ServiceUnavailableException("WEB_APP_URL is not configured");

    let path = dto.callbackPath;
    if (!path && dto.callbackUrl) {
      // Deprecated: only the path of a legacy callbackUrl is used; its origin is ignored.
      try {
        path = new URL(dto.callbackUrl).pathname;
      } catch {
        path = undefined;
      }
    }
    if (!path || !CALLBACK_PATH_PATTERN.test(path)) path = `/orders/${orderId}`;
    return new URL(path, webAppUrl).toString();
  }
}
