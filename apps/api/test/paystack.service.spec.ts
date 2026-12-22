import { describe, it, expect, beforeEach, vi } from "vitest";
import { ConfigService } from "@nestjs/config";
import { BadGatewayException, BadRequestException } from "@nestjs/common";
import * as crypto from "node:crypto";
import { PaystackService } from "../src/modules/payments/paystack.service";

describe("PaystackService", () => {
  let service: PaystackService;
  let configService: ConfigService;
  const mockSecretKey = "sk_test_secret_key_1234567890abcdef";
  const mockPublicKey = "pk_test_public_key_1234567890abcdef";

  beforeEach(() => {
    configService = {
      get: vi.fn((key: string) => {
        if (key === "PAYSTACK_SECRET_KEY") return mockSecretKey;
        if (key === "PAYSTACK_PUBLIC_KEY") return mockPublicKey;
        if (key === "PAYSTACK_WEBHOOK_SECRET") return mockSecretKey;
        if (key === "PAYSTACK_BASE_URL") return "https://api.paystack.co";
        return null;
      }),
    } as unknown as ConfigService;

    service = new PaystackService(configService);
    vi.restoreAllMocks();
  });

  describe("initializeTransaction", () => {
    it("successfully initializes transaction and returns authorization URL", async () => {
      const mockResponse = {
        status: true,
        message: "Authorization URL created",
        data: {
          authorization_url: "https://checkout.paystack.com/0peioxfhpn",
          access_code: "0peioxfhpn",
          reference: "QE-TEST-REF-1",
        },
      };

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockResponse,
      });

      const result = await service.initializeTransaction({
        email: "student@abu.edu.ng",
        amountKobo: 250000, // 2,500 NGN
        reference: "QE-TEST-REF-1",
        callbackUrl: "http://localhost:3000/orders/1",
      });

      expect(result.authorizationUrl).toBe("https://checkout.paystack.com/0peioxfhpn");
      expect(result.accessCode).toBe("0peioxfhpn");
      expect(result.reference).toBe("QE-TEST-REF-1");

      expect(global.fetch).toHaveBeenCalledWith(
        "https://api.paystack.co/transaction/initialize",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            Authorization: `Bearer ${mockSecretKey}`,
            "Content-Type": "application/json",
          }),
        }),
      );
    });

    it("throws BadRequestException when amountKobo is zero or negative", async () => {
      await expect(
        service.initializeTransaction({
          email: "student@abu.edu.ng",
          amountKobo: 0,
          reference: "QE-INVALID-1",
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it("throws BadGatewayException when Paystack returns an error message", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({
          status: false,
          message: "Invalid card or currency not supported",
        }),
      });

      await expect(
        service.initializeTransaction({
          email: "student@abu.edu.ng",
          amountKobo: 100000,
          reference: "QE-FAIL-1",
        }),
      ).rejects.toThrow(BadGatewayException);
    });
  });

  describe("verifyTransaction", () => {
    it("successfully verifies successful transaction by reference", async () => {
      const mockVerifyResponse = {
        status: true,
        message: "Verification successful",
        data: {
          status: "success",
          reference: "QE-TEST-REF-1",
          amount: 250000,
          currency: "NGN",
          channel: "card",
          paid_at: "2026-11-23T15:30:00.000Z",
          metadata: { orderId: "order-123" },
        },
      };

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockVerifyResponse,
      });

      const result = await service.verifyTransaction("QE-TEST-REF-1");

      expect(result.status).toBe("success");
      expect(result.amountKobo).toBe(250000);
      expect(result.currency).toBe("NGN");
      expect(result.reference).toBe("QE-TEST-REF-1");
      expect(result.metadata?.orderId).toBe("order-123");
    });

    it("throws BadRequestException when reference is missing", async () => {
      await expect(service.verifyTransaction("")).rejects.toThrow(BadRequestException);
    });

    it("throws BadGatewayException when network fails", async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error("Connection timeout"));

      await expect(service.verifyTransaction("QE-FAIL-REF")).rejects.toThrow(BadGatewayException);
    });
  });

  describe("verifyWebhookSignature", () => {
    it("returns true for a valid HMAC-SHA512 signature", () => {
      const rawBody = JSON.stringify({
        event: "charge.success",
        data: { reference: "QE-REF-123", amount: 500000 },
      });

      const validSignature = crypto
        .createHmac("sha512", mockSecretKey)
        .update(rawBody)
        .digest("hex");

      const isValid = service.verifyWebhookSignature(rawBody, validSignature);
      expect(isValid).toBe(true);
    });

    it("returns false for a tampered webhook body", () => {
      const rawBody = JSON.stringify({ event: "charge.success", data: { amount: 500000 } });
      const tamperedBody = JSON.stringify({ event: "charge.success", data: { amount: 100000 } });

      const signature = crypto
        .createHmac("sha512", mockSecretKey)
        .update(rawBody)
        .digest("hex");

      const isValid = service.verifyWebhookSignature(tamperedBody, signature);
      expect(isValid).toBe(false);
    });

    it("returns false for an empty signature or missing body", () => {
      expect(service.verifyWebhookSignature("", "fake_signature")).toBe(false);
      expect(service.verifyWebhookSignature("{}", "")).toBe(false);
    });
  });

  describe("fail-closed configuration and refunds", () => {
    const unconfigured = () => new PaystackService({ get: () => undefined } as unknown as ConfigService);

    it("rejects every webhook when PAYSTACK_WEBHOOK_SECRET is missing (no secret-key fallback)", () => {
      const rawBody = "{}";
      const sig = crypto.createHmac("sha512", "sk_test_demo").update(rawBody).digest("hex");
      expect(unconfigured().verifyWebhookSignature(rawBody, sig)).toBe(false);
    });

    it("refuses gateway calls without a secret key instead of using a demo key", async () => {
      global.fetch = vi.fn();
      await expect(unconfigured().verifyTransaction("QE-1")).rejects.toThrow(/not configured/);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("creates and fetches refunds", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ status: true, data: { id: 42, status: "pending", amount: 5000, currency: "NGN", transaction: { reference: "QE-1" } } }),
      });
      const created = await service.createRefund("QE-1", 5000, "cancelled");
      expect(created).toEqual({ id: "42", status: "pending", amountKobo: 5000, currency: "NGN", transactionReference: "QE-1" });
      expect(JSON.parse((global.fetch as any).mock.calls[0][1].body)).toMatchObject({ transaction: "QE-1", amount: 5000 });
      await service.fetchRefund("42");
      expect((global.fetch as any).mock.calls[1][0]).toBe("https://api.paystack.co/refund/42");
    });
  });
});
