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

  describe("email intents", () => {
    it("enqueueEmail writes a notification.email.* outbox row without the address", async () => {
      const em = { create: vi.fn((_e: unknown, v: unknown) => v), save: vi.fn() } as any;
      await service.enqueueEmail(em, "receipt", mockUserId, { orderNumber: "QE-1", totalKobo: 250000, currency: "NGN" });
      const row = em.save.mock.calls[0][1];
      expect(row).toMatchObject({ eventType: "notification.email.receipt", aggregateId: mockUserId, status: "PENDING" });
      expect(JSON.stringify(row.payload)).not.toContain("@");
    });

    it("delivers only to verified, live addresses", async () => {
      const email = { send: vi.fn() };
      const svc = new NotificationService(pushRepo as any, notificationRepo, accountRepo as any, outboxRepo as any, webPushService as any, smsService as any, trackingGateway as any, email as any);
      await svc.deliverOutboxMessage("notification.email.receipt", { accountId: mockUserId, orderNumber: "QE-1", totalKobo: 250000 });
      expect(email.send).not.toHaveBeenCalled(); // unverified

      accountRepo.findOne = vi.fn().mockResolvedValue({ id: mockUserId, email: "a@b.ng", isEmailVerified: true, status: "ACTIVE" });
      await svc.deliverOutboxMessage("notification.email.refund", { accountId: mockUserId, orderNumber: "QE-1", amountKobo: 150050 });
      expect(email.send).toHaveBeenCalledWith(expect.objectContaining({ to: "a@b.ng", subject: expect.stringContaining("QE-1"), text: expect.stringContaining("1,500.50") }));
    });

    it("rejects unknown email kinds so the processor surfaces them", async () => {
      await expect(service.deliverOutboxMessage("notification.email.nope", { accountId: mockUserId })).rejects.toThrow("Unknown email kind");
    });
  });

  describe("payout account change alerts", () => {
    it("delivers SMS + push for both the generic and the legacy vendor type, email only when verified", async () => {
      const email = { send: vi.fn() };
      (pushRepo as any).find = vi.fn().mockResolvedValue([]);
      accountRepo.findOne = vi.fn().mockResolvedValue({ id: mockUserId, phone: "08012345678", email: "a@b.ng", isEmailVerified: true, status: "ACTIVE" });
      const svc = new NotificationService(pushRepo as any, notificationRepo, accountRepo as any, outboxRepo as any, webPushService as any, smsService as any, trackingGateway as any, email as any);
      const payload = { userId: mockUserId, accountLast4: "4321", payoutsHeldUntil: "2026-12-24T10:00:00.000Z" };
      await svc.deliverOutboxMessage("notification.payout_account_changed", payload);
      await svc.deliverOutboxMessage("notification.vendor_bank_account_changed", { ...payload, vendorId: "v1" });
      expect(smsService.sendSms).toHaveBeenCalledTimes(2);
      expect((smsService.sendSms as any).mock.calls[0][1]).toContain("4321");
      expect(email.send).toHaveBeenCalledWith(expect.objectContaining({ to: "a@b.ng", text: expect.stringContaining("4321") }));
    });

    it("retries (throws) when the SMS provider rejects", async () => {
      (pushRepo as any).find = vi.fn().mockResolvedValue([]);
      smsService.sendSms = vi.fn().mockResolvedValue({ success: false });
      await expect(service.deliverOutboxMessage("notification.payout_account_changed", { userId: mockUserId, accountLast4: "1" })).rejects.toThrow(/SMS/);
    });

    it("enqueuePayoutAccountChanged writes the outbox row in the caller's transaction", async () => {
      const { enqueuePayoutAccountChanged } = await import("../src/modules/notifications/notification.service");
      const em = { create: vi.fn((_e: unknown, v: unknown) => v), save: vi.fn() } as any;
      await enqueuePayoutAccountChanged(em, mockUserId, { accountLast4: "4321", payoutsHeldUntil: "x" });
      expect(em.save.mock.calls[0][1]).toMatchObject({ eventType: "notification.payout_account_changed", aggregateId: mockUserId, payload: { userId: mockUserId, accountLast4: "4321" } });
    });
  });
});
