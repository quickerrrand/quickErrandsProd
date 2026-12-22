import { describe, it, expect, beforeEach, vi } from "vitest";
import { BadGatewayException, BadRequestException, NotFoundException } from "@nestjs/common";
import { PaymentsService } from "../src/modules/payments/payments.service";
import { PaymentAttemptStatus } from "../src/modules/payments/entities/payment-attempt.entity";
import { CALLBACK_PATH_PATTERN } from "../src/modules/payments/dto/payment.dto";

/** Fast unit checks for trust boundaries; DB behaviour lives in payments-ledger.integration.spec.ts. */
describe("PaymentsService trust boundaries", () => {
  let paystack: Record<string, ReturnType<typeof vi.fn>>;
  let attemptRepo: Record<string, ReturnType<typeof vi.fn>>;
  let orderRepo: Record<string, ReturnType<typeof vi.fn>>;
  let dataSource: { transaction: ReturnType<typeof vi.fn>; manager: { query: ReturnType<typeof vi.fn> } };
  let service: PaymentsService;

  beforeEach(() => {
    paystack = {
      verifyWebhookSignature: vi.fn().mockReturnValue(true),
      verifyTransaction: vi.fn(),
    };
    attemptRepo = { findOne: vi.fn().mockResolvedValue(null), update: vi.fn() };
    orderRepo = { findOne: vi.fn() };
    dataSource = { transaction: vi.fn(), manager: { query: vi.fn().mockResolvedValue([{ id: "r1" }]) } };
    service = new PaymentsService(
      orderRepo as any,
      attemptRepo as any,
      {} as any,
      {} as any,
      paystack as any,
      {} as any,
      {} as any,
      { get: () => "https://app.quickerrand.ng" } as any,
      dataSource as any,
    );
  });

  it("rejects webhooks with an invalid signature", async () => {
    paystack.verifyWebhookSignature.mockReturnValue(false);
    await expect(service.handleWebhook("raw", "bad", { event: "charge.success" })).rejects.toThrow(BadRequestException);
    expect(paystack.verifyTransaction).not.toHaveBeenCalled();
  });

  it("re-verifies with Paystack and ignores webhook payload amounts", async () => {
    paystack.verifyTransaction.mockResolvedValue({ status: "success", amountKobo: 5, currency: "NGN", reference: "QE-x" });
    dataSource.transaction.mockRejectedValue(new NotFoundException("unknown"));
    await expect(
      service.handleWebhook("raw", "sig", { event: "charge.success", data: { reference: "QE-x", amount: 999999 } }),
    ).resolves.toEqual({ received: true });
    expect(paystack.verifyTransaction).toHaveBeenCalledWith("QE-x");
    // The unmatched capture becomes a reconciliation item instead of only a log line.
    expect(dataSource.manager.query.mock.calls[0][1].slice(0, 2)).toEqual(["CAPTURE_UNMATCHED", "QE-x"]);
  });

  it("refuses a verification response for a different reference", async () => {
    paystack.verifyTransaction.mockResolvedValue({ status: "success", amountKobo: 5, currency: "NGN", reference: "QE-other" });
    await expect(service.settleOrderPayment("QE-x")).rejects.toThrow(BadGatewayException);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it("marks an initialized attempt FAILED when Paystack reports failure", async () => {
    attemptRepo.findOne.mockResolvedValue({ reference: "QE-x", orderId: "o1", status: PaymentAttemptStatus.INITIALIZED });
    paystack.verifyTransaction.mockResolvedValue({ status: "failed", amountKobo: 5, currency: "NGN", reference: "QE-x" });
    const result = await service.settleOrderPayment("QE-x");
    expect(result.attempt.status).toBe(PaymentAttemptStatus.FAILED);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it("hides other buyers' payments on redirect verification", async () => {
    attemptRepo.findOne.mockResolvedValue({ reference: "QE-x", orderId: "o1" });
    orderRepo.findOne.mockResolvedValue({ id: "o1", buyerId: "someone-else" });
    await expect(service.verifyForBuyer("me", "QE-x")).rejects.toThrow(NotFoundException);
    expect(paystack.verifyTransaction).not.toHaveBeenCalled();
  });

  it("allowlists callback paths", () => {
    expect(CALLBACK_PATH_PATTERN.test("/orders/abc-123")).toBe(true);
    expect(CALLBACK_PATH_PATTERN.test("//evil.example/orders")).toBe(false);
    expect(CALLBACK_PATH_PATTERN.test("/orders/../admin")).toBe(false);
    expect(CALLBACK_PATH_PATTERN.test("/admin")).toBe(false);
  });
});
