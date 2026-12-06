import { describe, it, expect, vi, beforeEach } from "vitest";
import { paymentApi } from "./payment.api";
import { apiClient } from "./api-client";

vi.mock("./api-client", () => ({
  apiClient: vi.fn(),
}));

describe("paymentApi Client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("initializePayment", () => {
    it("calls POST /payments/initialize/:orderId with callbackUrl", async () => {
      const mockResult = {
        authorizationUrl: "https://checkout.paystack.com/0peioxfhpn",
        reference: "QE-ORD-12345",
        accessCode: "0peioxfhpn",
        amountKobo: 350000,
        currency: "NGN",
      };

      vi.mocked(apiClient).mockResolvedValue(mockResult);

      const res = await paymentApi.initializePayment("order-123", "http://localhost:3000/orders/1");

      expect(apiClient).toHaveBeenCalledWith(
        "/payments/initialize/order-123",
        {
          method: "POST",
          body: JSON.stringify({ callbackUrl: "http://localhost:3000/orders/1" }),
        },
      );
      expect(res.authorizationUrl).toBe("https://checkout.paystack.com/0peioxfhpn");
      expect(res.amountKobo).toBe(350000);
    });
  });

  describe("verifyPayment", () => {
    it("calls GET /payments/verify/:reference and returns verification state", async () => {
      const mockVerifyResult = {
        orderId: "order-123",
        status: "PAID" as const,
        reference: "QE-ORD-12345",
        amountKobo: 350000,
        currency: "NGN",
        alreadySettled: false,
      };

      vi.mocked(apiClient).mockResolvedValue(mockVerifyResult);

      const res = await paymentApi.verifyPayment("QE-ORD-12345");

      expect(apiClient).toHaveBeenCalledWith("/payments/verify/QE-ORD-12345");
      expect(res.status).toBe("PAID");
      expect(res.alreadySettled).toBe(false);
    });
  });
});
