import { BadRequestException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, IsNull, Repository } from "typeorm";
import { PushSubscription } from "./entities/push-subscription.entity";
import { Notification } from "./entities/notification.entity";
import { Account } from "../auth/entities/account.entity";
import { OutboxMessage } from "../../common/outbox/entities/outbox-message.entity";
import { WebPushService, PushNotificationPayload, isAllowedPushEndpoint } from "./services/web-push.service";
import { SmsService } from "./services/sms.service";
import { EmailService } from "./services/email.service";
import { EmailKind, NOTIFICATION_OUTBOX_PREFIX, enqueueEmailIntent } from "./notification-intents";

export { enqueueEmailIntent, enqueuePayoutAccountChanged } from "./notification-intents";
export type { EmailKind } from "./notification-intents";
import { TrackingGateway } from "../dispatch/tracking.gateway";
import { SubscribePushDto } from "./dto/notification.dto";

export interface RunnerOfferAlertData {
  offerId: string;
  jobId: string;
  orderNumber: string;
  serviceType: string;
  /** Landmark only; precise addresses are revealed after acceptance. */
  pickupAddress: string;
  dropoffAddress: string;
  estimatedEarningsKobo: number;
  expiresAt: string;
}

export { NOTIFICATION_OUTBOX_PREFIX } from "./notification-intents";

type NotificationKind = "runner_offer" | "handover_pin" | "order_status";

function naira(kobo: unknown): string {
  return `NGN ${(Number(kobo) / 100).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const EMAIL_TEMPLATES: Record<EmailKind, (d: Record<string, unknown>) => { subject: string; text: string }> = {
  receipt: (d) => ({
    subject: `Receipt for order #${d.orderNumber}`,
    text: `Thanks for your QuickErrand order #${d.orderNumber}.\nAmount paid: ${naira(d.totalKobo)}.\nYou can view the full breakdown in the app.`,
  }),
  refund: (d) => ({
    subject: `Refund processed for order #${d.orderNumber}`,
    text: `Your refund of ${naira(d.amountKobo)} for order #${d.orderNumber} has been processed to your original payment method. Banks can take a few working days to show it.`,
  }),
  payout_account_changed: (d) => ({
    subject: "Your QuickErrand payout account was changed",
    text: `Your payout bank account was changed to one ending in ${d.accountLast4}. Payouts are held until ${d.payoutsHeldUntil}. If this was not you, contact support immediately.`,
  }),
  password_changed: () => ({
    subject: "Your QuickErrand password was changed",
    text: "Your QuickErrand password was just changed and all devices were signed out. If this was not you, contact support immediately.",
  }),
};

export interface NotificationView {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  readAt: Date | null;
  createdAt: Date;
}

function toView(n: Notification): NotificationView {
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    data: n.data ?? null,
    readAt: n.readAt ?? null,
    createdAt: n.createdAt,
  };
}

/**
 * Notification intents are written as PENDING outbox rows (type `notification.<kind>`) inside the
 * caller's transaction when an EntityManager is passed; the outbox processor then calls
 * deliverOutboxMessage. Without a domain transaction the message is delivered directly.
 */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @InjectRepository(PushSubscription)
    private readonly pushRepo: Repository<PushSubscription>,
    @InjectRepository(Notification)
    private readonly notificationRepo: Repository<Notification>,
    @InjectRepository(Account)
    private readonly accountRepo: Repository<Account>,
    @InjectRepository(OutboxMessage)
    private readonly outboxRepo: Repository<OutboxMessage>,
    private readonly webPushService: WebPushService,
    private readonly smsService: SmsService,
    private readonly trackingGateway: TrackingGateway,
    private readonly emailService?: EmailService,
  ) {}

  /** Queues a transactional email (see enqueueEmailIntent). */
  enqueueEmail(em: EntityManager, kind: EmailKind, accountId: string, data: Record<string, unknown> = {}): Promise<void> {
    return enqueueEmailIntent(em, kind, accountId, data);
  }

  // ---------------------------------------------------------------- subscriptions

  /** Registers a browser subscription. An endpoint has one owner: a new login on the device takes it over. */
  async saveSubscription(userId: string, dto: SubscribePushDto): Promise<void> {
    if (!isAllowedPushEndpoint(dto.endpoint)) {
      throw new BadRequestException("Unsupported push service endpoint");
    }
    await this.pushRepo.upsert(
      {
        userId,
        endpoint: dto.endpoint,
        p256dhKey: dto.p256dhKey,
        authSecret: dto.authSecret,
        platform: dto.platform || "web",
        isActive: true,
      },
      { conflictPaths: ["endpoint"] },
    );
  }

  async deactivateSubscription(userId: string, endpoint: string): Promise<void> {
    await this.pushRepo.update({ userId, endpoint }, { isActive: false });
  }

  // ---------------------------------------------------------------- in-app inbox

  async listForUser(userId: string, limit = 30): Promise<{ data: NotificationView[]; unreadCount: number }> {
    const [data, unreadCount] = await Promise.all([
      this.notificationRepo.find({ where: { userId }, order: { createdAt: "DESC" }, take: limit }),
      this.notificationRepo.count({ where: { userId, readAt: IsNull() } }),
    ]);
    return { data: data.map(toView), unreadCount };
  }

  async markRead(userId: string, notificationId: string): Promise<NotificationView> {
    const notification = await this.notificationRepo.findOne({ where: { id: notificationId, userId } });
    if (!notification) throw new NotFoundException("Notification not found");
    if (!notification.readAt) {
      notification.readAt = new Date();
      await this.notificationRepo.save(notification);
    }
    return toView(notification);
  }

  async markAllRead(userId: string): Promise<void> {
    await this.notificationRepo
      .createQueryBuilder()
      .update(Notification)
      .set({ readAt: new Date() })
      .where("user_id = :userId AND read_at IS NULL", { userId })
      .execute();
  }

  async createInAppNotification(
    userId: string,
    payload: Pick<Notification, "type" | "title" | "body"> & { data?: Record<string, unknown> },
    em?: EntityManager,
  ): Promise<Notification> {
    const manager = em ?? this.notificationRepo.manager;
    return manager.save(Notification, manager.create(Notification, { userId, ...payload }));
  }

  // ---------------------------------------------------------------- intents

  /** High-priority runner alert for a new dispatch offer (socket + push). */
  async sendRunnerOfferAlert(runnerId: string, offer: RunnerOfferAlertData, em?: EntityManager): Promise<void> {
    await this.dispatch("runner_offer", runnerId, { runnerId, offer }, em);
  }

  /** Handover PIN to the buyer by SMS (and socket); push only says a PIN is ready, never the PIN itself. */
  async sendHandoverPinAlert(
    buyerId: string,
    orderNumber: string,
    pin: string,
    type: "PICKUP" | "DELIVERY",
    em?: EntityManager,
  ): Promise<void> {
    await this.dispatch("handover_pin", buyerId, { buyerId, orderNumber, pin, type }, em);
  }

  /** Order status update: the in-app row is written with the caller's change; socket + push follow. */
  async sendOrderStatusAlert(
    userId: string,
    orderNumber: string,
    title: string,
    body: string,
    data?: Record<string, unknown>,
    em?: EntityManager,
  ): Promise<void> {
    await this.createInAppNotification(userId, { type: "ORDER_STATUS", title, body, data: { orderNumber, ...data } }, em);
    await this.dispatch("order_status", userId, { userId, orderNumber, title, body, data: data ?? {} }, em);
  }

  /** Performs the actual delivery for a `notification.*` outbox message. Throws to let the processor retry. */
  async deliverOutboxMessage(type: string, payload: Record<string, unknown>): Promise<void> {
    const kind = type.startsWith(NOTIFICATION_OUTBOX_PREFIX) ? type.slice(NOTIFICATION_OUTBOX_PREFIX.length) : type;
    if (kind.startsWith("email.")) return this.deliverEmail(kind.slice("email.".length) as EmailKind, payload);
    // Vendor bank changes were queued as vendor_bank_account_changed before the generic type existed.
    if (kind === "payout_account_changed" || kind === "vendor_bank_account_changed") return this.deliverPayoutAccountChanged(payload);
    switch (kind as NotificationKind) {
      case "runner_offer":
        return this.deliverRunnerOffer(payload.runnerId as string, payload.offer as RunnerOfferAlertData);
      case "handover_pin":
        return this.deliverHandoverPin(
          payload.buyerId as string,
          payload.orderNumber as string,
          payload.pin as string,
          payload.type as "PICKUP" | "DELIVERY",
        );
      case "order_status":
        return this.deliverOrderStatus(
          payload.userId as string,
          payload.orderNumber as string,
          payload.title as string,
          payload.body as string,
          (payload.data as Record<string, unknown>) ?? {},
        );
      default:
        throw new Error(`Unknown notification outbox type: ${type}`);
    }
  }

  private async dispatch(
    kind: NotificationKind,
    recipientId: string,
    payload: Record<string, unknown>,
    em?: EntityManager,
  ): Promise<void> {
    if (!em) {
      await this.deliverOutboxMessage(`${NOTIFICATION_OUTBOX_PREFIX}${kind}`, payload);
      return;
    }
    await em.save(
      OutboxMessage,
      em.create(OutboxMessage, {
        eventType: `${NOTIFICATION_OUTBOX_PREFIX}${kind}`,
        aggregateType: "ACCOUNT",
        aggregateId: recipientId,
        payload,
        status: "PENDING",
      }),
    );
  }

  // ---------------------------------------------------------------- delivery

  private async deliverRunnerOffer(runnerId: string, offer: RunnerOfferAlertData): Promise<void> {
    const earningsNaira = (offer.estimatedEarningsKobo / 100).toLocaleString("en-NG", {
      style: "currency",
      currency: "NGN",
      maximumFractionDigits: 0,
    });
    const title = `New Delivery Offer: ${earningsNaira}`;
    const body = `${offer.serviceType} near ${offer.pickupAddress}. Accept within 45s.`;

    this.trackingGateway.broadcastRunnerOffer(runnerId, { ...offer, title, body });
    await this.pushToUser(runnerId, {
      title,
      body,
      tag: `runner-offer-${offer.offerId}`,
      sound: "/sounds/runner-alert.mp3",
      vibrate: [300, 100, 300, 100, 300],
      data: { type: "RUNNER_OFFER", offerId: offer.offerId, jobId: offer.jobId, expiresAt: offer.expiresAt },
      actions: [
        { action: "accept", title: "Accept" },
        { action: "decline", title: "Decline" },
      ],
    });
  }

  private async deliverHandoverPin(
    buyerId: string,
    orderNumber: string,
    pin: string,
    type: "PICKUP" | "DELIVERY",
  ): Promise<void> {
    const buyer = await this.accountRepo.findOne({ where: { id: buyerId } });
    if (!buyer) return;

    const message = `Your QuickErrand ${type} PIN for order #${orderNumber} is: ${pin}. Give this code to your runner on arrival. Never share it beforehand.`;
    this.trackingGateway.broadcastUserNotification(buyerId, { type: `PIN_${type}`, orderNumber, pin, message });

    if (buyer.phone) {
      const res = await this.smsService.sendSms(buyer.phone, message);
      if (!res.success) throw new Error("Handover PIN SMS was not accepted by the provider");
    }

    await this.pushToUser(buyerId, {
      title: `QuickErrand ${type.toLowerCase()} PIN ready`,
      body: `Open QuickErrand to see your handover PIN for order #${orderNumber}.`,
      tag: `pin-${type}-${orderNumber}`,
      data: { type: `PIN_${type}`, orderNumber },
    });
  }

  private async deliverOrderStatus(
    userId: string,
    orderNumber: string,
    title: string,
    body: string,
    data: Record<string, unknown>,
  ): Promise<void> {
    this.trackingGateway.broadcastUserNotification(userId, { title, body, orderNumber, ...data });
    await this.pushToUser(userId, { title, body, tag: `order-${orderNumber}`, data: { orderNumber, ...data } });
  }

  private async deliverPayoutAccountChanged(payload: Record<string, unknown>): Promise<void> {
    const userId = payload.userId as string;
    const account = await this.accountRepo.findOne({ where: { id: userId } });
    if (!account) return;
    const message = `QuickErrand security alert: your payout bank account was changed to one ending in ${payload.accountLast4}. Payouts are held for 48 hours. Not you? Contact support now.`;
    if (account.phone) {
      const res = await this.smsService.sendSms(account.phone, message);
      if (!res.success) throw new Error("Payout-account alert SMS was not accepted by the provider");
    }
    await this.pushToUser(userId, {
      title: "Payout account changed",
      body: `Payouts now go to the account ending ${payload.accountLast4}. Not you? Contact support.`,
      tag: `payout-account-${userId}`,
      data: { type: "PAYOUT_ACCOUNT_CHANGED" },
    });
    // Email is best effort here: SMS already reached the owner, so an email outage must not resend the SMS on retry.
    await this.deliverEmail("payout_account_changed", { ...payload, accountId: userId }).catch((err) =>
      this.logger.warn(`Payout-account alert email failed: ${(err as Error).message}`),
    );
  }

  private async deliverEmail(kind: EmailKind, payload: Record<string, unknown>): Promise<void> {
    const template = EMAIL_TEMPLATES[kind];
    if (!template) throw new Error(`Unknown email kind: ${kind}`);
    const account = await this.accountRepo.findOne({ where: { id: payload.accountId as string } });
    // Only verified, live addresses get mail; anything else is a deliberate no-op, not a retryable failure.
    if (!account?.email || !account.isEmailVerified || account.status === "DELETED") return;
    if (!this.emailService) throw new Error("EmailService is not configured");
    await this.emailService.send({ to: account.email, ...template(payload) });
  }

  private async pushToUser(userId: string, payload: PushNotificationPayload): Promise<void> {
    const subscriptions = await this.pushRepo.find({ where: { userId, isActive: true } });
    for (const sub of subscriptions) {
      const res = await this.webPushService.sendNotification(sub, payload);
      if (res.expired) {
        await this.pushRepo.update({ id: sub.id }, { isActive: false });
      } else if (!res.success) {
        this.logger.warn(`Push delivery failed for subscription ${sub.id}`);
      }
    }
  }
}
