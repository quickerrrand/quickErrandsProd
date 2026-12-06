import { describe, it, expect, beforeEach, vi } from "vitest";
import { Repository } from "typeorm";
import { NotificationService } from "../src/modules/notifications/notification.service";
import { PushSubscription } from "../src/modules/notifications/entities/push-subscription.entity";
import { Account } from "../src/modules/auth/entities/account.entity";
import { OutboxMessage } from "../src/common/outbox/entities/outbox-message.entity";
import { WebPushService } from "../src/modules/notifications/services/web-push.service";
import { SmsService } from "../src/modules/notifications/services/sms.service";
import { TrackingGateway } from "../src/modules/dispatch/tracking.gateway";

describe("NotificationService", () => {
  let service: NotificationService;
  let pushRepo: Partial<Repository<PushSubscription>>;
  let accountRepo: Partial<Repository<Account>>;
  let outboxRepo: Partial<Repository<OutboxMessage>>;
  let webPushService: Partial<WebPushService>;
  let smsService: Partial<SmsService>;
  let trackingGateway: Partial<TrackingGateway>;

  const mockUserId = "user-123";

  beforeEach(() => {
    pushRepo = {
      findOne: vi.fn().mockResolvedValue(null),
      find: vi.fn().mockResolvedValue([
        {
          id: "sub-1",
          userId: mockUserId,
          endpoint: "https://fcm.googleapis.com/fcm/send/test-endpoint",
          p256dhKey: "p256dh-key",
          authSecret: "auth-secret",
          isActive: true,
        } as PushSubscription,
      ]),
      create: vi.fn().mockImplementation((dto) => ({ ...dto, id: "sub-new" })),
      save: vi.fn().mockImplementation(async (entity) => entity),
      update: vi.fn().mockResolvedValue({ affected: 1 } as any),
    };

    accountRepo = {
      findOne: vi.fn().mockResolvedValue({
        id: mockUserId,
        email: "student@abu.edu.ng",
        phone: "08012345678",
        fullName: "Fatima Aliyu",
      } as Account),
    };

    outboxRepo = {
      create: vi.fn().mockImplementation((dto) => dto),
      save: vi.fn().mockImplementation(async (entity) => entity),
    };

    webPushService = {
      sendNotification: vi.fn().mockResolvedValue({ success: true, statusCode: 201 }),
    };

    smsService = {
      sendSms: vi.fn().mockResolvedValue({ success: true, simulated: true }),
    };

    trackingGateway = {
      broadcastRunnerOffer: vi.fn(),
      broadcastUserNotification: vi.fn(),
    };

    service = new NotificationService(
      pushRepo as Repository<PushSubscription>,
      accountRepo as Repository<Account>,
      outboxRepo as Repository<OutboxMessage>,
      webPushService as WebPushService,
      smsService as SmsService,
      trackingGateway as TrackingGateway,
    );
  });

  describe("saveSubscription", () => {
    it("creates a new active push subscription when not previously registered", async () => {
      const result = await service.saveSubscription(mockUserId, {
        endpoint: "https://fcm.googleapis.com/fcm/send/new-device",
        p256dhKey: "p256dh-sample",
        authSecret: "auth-sample",
        platform: "android",
      });

      expect(result.userId).toBe(mockUserId);
      expect(result.isActive).toBe(true);
      expect(pushRepo.save).toHaveBeenCalled();
    });

    it("reactivates existing subscription if endpoint already exists", async () => {
      vi.mocked(pushRepo.findOne!).mockResolvedValue({
        id: "existing-sub",
        userId: mockUserId,
        endpoint: "https://fcm.googleapis.com/fcm/send/existing",
        p256dhKey: "old-key",
        authSecret: "old-secret",
        isActive: false,
      } as PushSubscription);

      const result = await service.saveSubscription(mockUserId, {
        endpoint: "https://fcm.googleapis.com/fcm/send/existing",
        p256dhKey: "new-key",
        authSecret: "new-secret",
      });

      expect(result.isActive).toBe(true);
      expect(result.p256dhKey).toBe("new-key");
    });
  });

  describe("sendRunnerOfferAlert", () => {
    it("broadcasts live WebSocket offer alert and dispatches Web Push with 45s urgency", async () => {
      await service.sendRunnerOfferAlert(mockUserId, {
        offerId: "offer-1",
        jobId: "job-1",
        orderNumber: "QE-12345",
        serviceType: "FOOD",
        pickupAddress: "MamaT Kitchen, Samaru",
        dropoffAddress: "Suleiman Hall",
        estimatedEarningsKobo: 120000,
        expiresAt: new Date(Date.now() + 45000).toISOString(),
      });

      expect(trackingGateway.broadcastRunnerOffer).toHaveBeenCalledWith(
        mockUserId,
        expect.objectContaining({
          offerId: "offer-1",
          orderNumber: "QE-12345",
        }),
      );

      expect(webPushService.sendNotification).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          title: expect.stringContaining("New Delivery Offer"),
          vibrate: [300, 100, 300, 100, 300],
        }),
      );

      expect(outboxRepo.save).toHaveBeenCalled();
    });
  });

  describe("sendHandoverPinAlert", () => {
    it("sends in-app notification, transactional SMS, and push notification with 4-digit PIN", async () => {
      await service.sendHandoverPinAlert(mockUserId, "QE-9999", "4821", "DELIVERY");

      expect(trackingGateway.broadcastUserNotification).toHaveBeenCalledWith(
        mockUserId,
        expect.objectContaining({
          pin: "4821",
          orderNumber: "QE-9999",
        }),
      );

      expect(smsService.sendSms).toHaveBeenCalledWith(
        "08012345678",
        expect.stringContaining("4821"),
      );

      expect(webPushService.sendNotification).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          body: expect.stringContaining("4821"),
        }),
      );
    });
  });
});
