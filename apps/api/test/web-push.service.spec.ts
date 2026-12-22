import { describe, it, expect, beforeEach, vi } from "vitest";
import { ConfigService } from "@nestjs/config";
import { WebPushService, isAllowedPushEndpoint } from "../src/modules/notifications/services/web-push.service";

describe("WebPushService", () => {
  let service: WebPushService;
  let configService: ConfigService;

  beforeEach(() => {
    configService = {
      get: vi.fn((key: string) => {
        if (key === "VAPID_PUBLIC_KEY") return "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSPOSnf3jfGl8FjXV16n-UjgZNf0hEcON27o";
        if (key === "VAPID_PRIVATE_KEY") return "UUxlPoKGFrjhUivxIkv69yViEuiBIa-Ib9-SkvMeAtA";
        if (key === "VAPID_SUBJECT") return "mailto:ops@quickerrand.ng";
        return null;
      }),
    } as unknown as ConfigService;

    service = new WebPushService(configService);
    vi.restoreAllMocks();
  });

  describe("sendNotification", () => {
    it("safely simulates push notification in development/test environment", async () => {
      const subscription = {
        endpoint: "https://fcm.googleapis.com/fcm/send/sample-token-123",
        p256dhKey: "BMhL7G8...",
        authSecret: "r2Yd...",
      };

      const payload = {
        title: "🚨 New Delivery Offer: ₦1,200",
        body: "Food delivery near Ribadu Hall. Accept within 45s.",
        sound: "/sounds/runner-alert.mp3",
      };

      const result = await service.sendNotification(subscription, payload);

      expect(result.success).toBe(true);
      expect(result.statusCode).toBe(201);
      expect(result.endpoint).toBe(subscription.endpoint);
    });

    it("returns error result when subscription keys are missing", async () => {
      const subscription = {
        endpoint: "",
        p256dhKey: "",
        authSecret: "",
      };

      const result = await service.sendNotification(subscription, {
        title: "Test",
        body: "Test",
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe("Invalid subscription keys");
    });
  

    it("refuses endpoints that are not known push services", async () => {
      const result = await service.sendNotification(
        { endpoint: "https://169.254.169.254/internal", p256dhKey: "k", authSecret: "a" },
        { title: "t", body: "b" },
      );
      expect(result.success).toBe(false);
      expect(result.expired).toBe(true);
    });
  });

  describe("isAllowedPushEndpoint", () => {
    it("accepts only https URLs on the browser push hosts", () => {
      expect(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
      expect(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe(true);
      expect(isAllowedPushEndpoint("https://wns2-par02p.notify.windows.com/w/?token=abc")).toBe(true);
      expect(isAllowedPushEndpoint("https://web.push.apple.com/abc")).toBe(true);
      expect(isAllowedPushEndpoint("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
      expect(isAllowedPushEndpoint("https://fcm.googleapis.com.evil.com/x")).toBe(false);
      expect(isAllowedPushEndpoint("https://notify.windows.com.evil.com/x")).toBe(false);
      expect(isAllowedPushEndpoint("https://fcm.googleapis.com:8443/x")).toBe(false);
      expect(isAllowedPushEndpoint("not a url")).toBe(false);
    });
  });
});
