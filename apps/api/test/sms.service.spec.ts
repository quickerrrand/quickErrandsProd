import { describe, it, expect, beforeEach, vi } from "vitest";
import { ConfigService } from "@nestjs/config";
import { SmsService } from "../src/modules/notifications/services/sms.service";

describe("SmsService", () => {
  let service: SmsService;
  let configService: ConfigService;

  beforeEach(() => {
    configService = {
      get: vi.fn((key: string) => {
        if (key === "TERMII_API_KEY") return "termii_test_api_key_placeholder";
        if (key === "TERMII_SENDER_ID") return "QuickErrand";
        if (key === "TERMII_BASE_URL") return "https://api.ng.termii.com";
        return null;
      }),
    } as unknown as ConfigService;

    service = new SmsService(configService);
    vi.restoreAllMocks();
  });

  describe("normalizePhoneNumber", () => {
    it("converts 11-digit local Nigerian phone number starting with 0 to 234 format", () => {
      expect(service.normalizePhoneNumber("08012345678")).toBe("2348012345678");
      expect(service.normalizePhoneNumber("09087654321")).toBe("2349087654321");
    });

    it("preserves already formatted 234 number", () => {
      expect(service.normalizePhoneNumber("2348012345678")).toBe("2348012345678");
    });

    it("strips leading plus sign from +234 format", () => {
      expect(service.normalizePhoneNumber("+2348012345678")).toBe("2348012345678");
    });

    it("removes non-digit formatting characters such as dashes and spaces", () => {
      expect(service.normalizePhoneNumber("080-1234-5678")).toBe("2348012345678");
      expect(service.normalizePhoneNumber("080 1234 5678")).toBe("2348012345678");
    });
  });

  describe("sendSms", () => {
    it("simulates SMS delivery cleanly in development/test environment", async () => {
      const result = await service.sendSms(
        "08012345678",
        "Your QuickErrand Delivery PIN for order #QE-1234 is: 5821",
      );

      expect(result.success).toBe(true);
      expect(result.simulated).toBe(true);
      expect(result.recipient).toBe("2348012345678");
      expect(result.messageId).toBeDefined();
    });

    it("returns error result for invalid phone numbers", async () => {
      const result = await service.sendSms("123", "Test message");

      expect(result.success).toBe(false);
      expect(result.error).toBe("Invalid phone number format");
    });
  });
});
