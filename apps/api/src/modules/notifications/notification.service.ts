import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { IsNull, Repository } from "typeorm";
import { PushSubscription } from "./entities/push-subscription.entity";
import { Notification } from "./entities/notification.entity";
import { Account } from "../auth/entities/account.entity";
import { OutboxMessage } from "../../common/outbox/entities/outbox-message.entity";
import { WebPushService, PushNotificationPayload } from "./services/web-push.service";
import { SmsService } from "./services/sms.service";
import { TrackingGateway } from "../dispatch/tracking.gateway";
import { SubscribePushDto } from "./dto/notification.dto";

export interface RunnerOfferAlertData {
  offerId: string;
  jobId: string;
  orderNumber: string;
  serviceType: string;
  pickupAddress: string;
  dropoffAddress: string;
  estimatedEarningsKobo: number;
  expiresAt: string;
}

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
  ) {}

  /**
   * Registers or updates a client Web Push subscription
   */
  async saveSubscription(userId: string, dto: SubscribePushDto): Promise<PushSubscription> {
    let sub = await this.pushRepo.findOne({
      where: { userId, endpoint: dto.endpoint },
    });

    if (!sub) {
      sub = this.pushRepo.create({
        userId,
        endpoint: dto.endpoint,
        p256dhKey: dto.p256dhKey,
        authSecret: dto.authSecret,
        platform: dto.platform || "web",
        isActive: true,
      });
    } else {
      sub.p256dhKey = dto.p256dhKey;
      sub.authSecret = dto.authSecret;
      sub.isActive = true;
    }

    const saved = await this.pushRepo.save(sub);
    this.logger.log(`Registered Web Push subscription for user ${userId}`);
    return saved;
  }

  /**
   * Deactivates a client Web Push subscription
   */
  async deactivateSubscription(userId: string, endpoint: string): Promise<void> {
    await this.pushRepo.update({ userId, endpoint }, { isActive: false });
    this.logger.log(`Deactivated Web Push subscription for user ${userId}`);
  }

  async listForUser(userId: string, limit = 30): Promise<{ data: Notification[]; unreadCount: number }> {
    const [data, unreadCount] = await Promise.all([
      this.notificationRepo.find({ where: { userId }, order: { createdAt: "DESC" }, take: limit }),
      this.notificationRepo.count({ where: { userId, readAt: IsNull() } }),
    ]);
    return { data, unreadCount };
  }

  async markRead(userId: string, notificationId: string): Promise<Notification> {
    const notification = await this.notificationRepo.findOne({ where: { id: notificationId, userId } });
    if (!notification) throw new NotFoundException("Notification not found");
    if (!notification.readAt) {
      notification.readAt = new Date();
      await this.notificationRepo.save(notification);
    }
    return notification;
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
  ): Promise<Notification> {
    return this.notificationRepo.save(this.notificationRepo.create({ userId, ...payload }));
  }

  /**
   * Dispatches a high-priority runner alert when a new dispatch offer arrives.
   * Delivers via WebSocket room and Web Push (sound, vibration, 45s timer).
   */
  async sendRunnerOfferAlert(runnerId: string, offer: RunnerOfferAlertData): Promise<void> {
    const earningsNaira = (offer.estimatedEarningsKobo / 100).toLocaleString("en-NG", {
      style: "currency",
      currency: "NGN",
      maximumFractionDigits: 0,
    });

    const title = `🚨 New Delivery Offer: ${earningsNaira}`;
    const body = `${offer.serviceType} near ${offer.pickupAddress}. Accept within 45s.`;

    // 1. Broadcast immediate WebSocket alert
    this.trackingGateway.broadcastRunnerOffer(runnerId, {
      ...offer,
      title,
      body,
    });

    // 2. Transmit Web Push to active device subscriptions
    const subscriptions = await this.pushRepo.find({
      where: { userId: runnerId, isActive: true },
    });

    const pushPayload: PushNotificationPayload = {
      title,
      body,
      tag: `runner-offer-${offer.offerId}`,
      sound: "/sounds/runner-alert.mp3",
      vibrate: [300, 100, 300, 100, 300],
      data: {
        type: "RUNNER_OFFER",
        offerId: offer.offerId,
        jobId: offer.jobId,
        expiresAt: offer.expiresAt,
      },
      actions: [
        { action: "accept", title: "Accept" },
        { action: "decline", title: "Decline" },
      ],
    };

    for (const sub of subscriptions) {
      const res = await this.webPushService.sendNotification(sub, pushPayload);
      if (res.expired) {
        sub.isActive = false;
        await this.pushRepo.save(sub);
      }
    }

    // 3. Atomically record outbox event
    try {
      const outboxMsg = this.outboxRepo.create({
        eventType: "NOTIFICATION_RUNNER_OFFER",
        aggregateType: "DISPATCH_OFFER",
        aggregateId: offer.offerId,
        payload: { runnerId, ...offer },
        status: "PROCESSED",
        processedAt: new Date(),
      });
      await this.outboxRepo.save(outboxMsg);
    } catch (err: any) {
      this.logger.warn(`Could not save outbox message for runner offer alert: ${err.message}`);
    }
  }

  /**
   * Sends secure 4-digit Handover PIN to student via SMS and Push Notification.
   */
  async sendHandoverPinAlert(
    buyerId: string,
    orderNumber: string,
    pin: string,
    type: "PICKUP" | "DELIVERY",
  ): Promise<void> {
    const buyer = await this.accountRepo.findOne({ where: { id: buyerId } });
    if (!buyer) return;

    const title = `QuickErrand ${type} Handover PIN`;
    const message = `Your QuickErrand ${type} PIN for order #${orderNumber} is: ${pin}. Give this 4-digit code to your runner upon arrival. Never share beforehand.`;

    // 1. In-App Notification via WebSocket
    this.trackingGateway.broadcastUserNotification(buyerId, {
      type: `PIN_${type}`,
      orderNumber,
      pin,
      message,
    });

    // 2. Transactional SMS
    if (buyer.phone) {
      await this.smsService.sendSms(buyer.phone, message);
    }

    // 3. Web Push Notification
    const subscriptions = await this.pushRepo.find({
      where: { userId: buyerId, isActive: true },
    });

    const pushPayload: PushNotificationPayload = {
      title,
      body: `Your 4-digit ${type.toLowerCase()} PIN is ${pin}`,
      tag: `pin-${type}-${orderNumber}`,
      data: { type: `PIN_${type}`, orderNumber, pin },
    };

    for (const sub of subscriptions) {
      const res = await this.webPushService.sendNotification(sub, pushPayload);
      if (res.expired) {
        sub.isActive = false;
        await this.pushRepo.save(sub);
      }
    }
  }

  /**
   * Sends general order status update notifications.
   */
  async sendOrderStatusAlert(
    userId: string,
    orderNumber: string,
    title: string,
    body: string,
    data?: Record<string, any>,
  ): Promise<void> {
    await this.createInAppNotification(userId, {
      type: "ORDER_STATUS",
      title,
      body,
      data: { orderNumber, ...data },
    });
    this.trackingGateway.broadcastUserNotification(userId, {
      title,
      body,
      orderNumber,
      ...data,
    });

    const subscriptions = await this.pushRepo.find({
      where: { userId, isActive: true },
    });

    const pushPayload: PushNotificationPayload = {
      title,
      body,
      tag: `order-${orderNumber}`,
      data: { orderNumber, ...data },
    };

    for (const sub of subscriptions) {
      const res = await this.webPushService.sendNotification(sub, pushPayload);
      if (res.expired) {
        sub.isActive = false;
        await this.pushRepo.save(sub);
      }
    }
  }
}
