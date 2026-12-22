import { describe, it, expect, beforeEach, vi } from "vitest";
import { BadRequestException } from "@nestjs/common";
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
  let notificationRepo: any;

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

    notificationRepo = {
      manager: { save: vi.fn(async (_e: unknown, v: unknown) => v), create: vi.fn((_e: unknown, v: unknown) => v) },
    } as any;

    service = new NotificationService(
      pushRepo as Repository<PushSubscription>,
      notificationRepo,
      accountRepo as Repository<Account>,
      outboxRepo as Repository<OutboxMessage>,
      webPushService as WebPushService,
      smsService as SmsService,
      trackingGateway as TrackingGateway,
    );
  });

  describe("saveSubscription", () => {
    it("upserts by endpoint so a new login on the device takes the subscription over", async () => {
      (pushRepo as any).upsert = vi.fn().mockResolvedValue({});
      await service.saveSubscription(mockUserId, {
        endpoint: "https://fcm.googleapis.com/fcm/send/new-device",
        p256dhKey: "p256dh-sample",
        authSecret: "auth-sample",
        platform: "android",
      });
      expect((pushRepo as any).upsert).toHaveBeenCalledWith(
        expect.objectContaining({ userId: mockUserId, isActive: true }),
        { conflictPaths: ["endpoint"] },
      );
    });

    it("rejects endpoints that are not known push services (SSRF guard)", async () => {
      (pushRepo as any).upsert = vi.fn();
      for (const endpoint of ["https://169.254.169.254/latest", "http://fcm.googleapis.com/x", "https://evil.example/notify.windows.com"]) {
        await expect(service.saveSubscription(mockUserId, { endpoint, p256dhKey: "k", authSecret: "a" })).rejects.toThrow(BadRequestException);
      }
      expect((pushRepo as any).upsert).not.toHaveBeenCalled();
    });
  });

  const offer = {
    offerId: "offer-1",
    jobId: "job-1",
    orderNumber: "QE-12345",
    serviceType: "FOOD",
    pickupAddress: "Samaru Market",
    dropoffAddress: "Suleiman Hall",
    estimatedEarningsKobo: 120000,
    expiresAt: new Date(Date.now() + 45000).toISOString(),
  };

  describe("sendRunnerOfferAlert", () => {
    it("delivers socket + push directly when there is no domain transaction", async () => {
      await service.sendRunnerOfferAlert(mockUserId, offer);

      expect(trackingGateway.broadcastRunnerOffer).toHaveBeenCalledWith(
        mockUserId,
        expect.objectContaining({ offerId: "offer-1", orderNumber: "QE-12345" }),
      );
      expect(webPushService.sendNotification).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ title: expect.stringContaining("New Delivery Offer"), vibrate: [300, 100, 300, 100, 300] }),
      );
      expect(outboxRepo.save).not.toHaveBeenCalled();
    });

    it("writes a PENDING notification outbox row inside the caller's transaction and sends nothing inline", async () => {
      const em = { create: vi.fn((_e: unknown, v: unknown) => v), save: vi.fn(async (_e: unknown, v: unknown) => v) };
      await service.sendRunnerOfferAlert(mockUserId, offer, em as any);

      expect(em.save).toHaveBeenCalledWith(OutboxMessage, expect.objectContaining({
        eventType: "notification.runner_offer",
        status: "PENDING",
        aggregateId: mockUserId,
      }));
      expect(webPushService.sendNotification).not.toHaveBeenCalled();
      expect(trackingGateway.broadcastRunnerOffer).not.toHaveBeenCalled();

      // The outbox processor later hands the row back for delivery.
      const row = em.save.mock.calls[0][1] as any;
      await service.deliverOutboxMessage(row.eventType, row.payload);
      expect(trackingGateway.broadcastRunnerOffer).toHaveBeenCalled();
    });

    it("deactivates expired subscriptions", async () => {
      vi.mocked(webPushService.sendNotification!).mockResolvedValue({ endpoint: "x", success: false, expired: true });
      await service.sendRunnerOfferAlert(mockUserId, offer);
      expect(pushRepo.update).toHaveBeenCalledWith({ id: "sub-1" }, { isActive: false });
    });
  });

  describe("sendHandoverPinAlert", () => {
    it("sends the PIN by SMS and socket but never in the push body", async () => {
      await service.sendHandoverPinAlert(mockUserId, "QE-9999", "4821", "DELIVERY");

      expect(trackingGateway.broadcastUserNotification).toHaveBeenCalledWith(
        mockUserId,
        expect.objectContaining({ pin: "4821", orderNumber: "QE-9999" }),
      );
      expect(smsService.sendSms).toHaveBeenCalledWith("08012345678", expect.stringContaining("4821"));
      const pushPayload = vi.mocked(webPushService.sendNotification!).mock.calls[0][1];
      expect(JSON.stringify(pushPayload)).not.toContain("4821");
    });

    it("throws (so the outbox retries) when the SMS provider rejects the PIN", async () => {
      vi.mocked(smsService.sendSms!).mockResolvedValue({ recipient: "x", success: false });
      await expect(
        service.deliverOutboxMessage("notification.handover_pin", { buyerId: mockUserId, orderNumber: "QE-1", pin: "1111", type: "PICKUP" }),
      ).rejects.toThrow();
    });
  });

  it("rejects unknown outbox types", async () => {
    await expect(service.deliverOutboxMessage("notification.nope", {})).rejects.toThrow("Unknown notification");
  });
});
