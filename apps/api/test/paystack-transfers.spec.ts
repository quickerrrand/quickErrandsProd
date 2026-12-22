import { describe, it, expect, vi, afterEach } from "vitest";
import { PaystackNotFoundError, PaystackService } from "../src/modules/payments/paystack.service";
import { namesMatch } from "../src/modules/payouts/payout-accounts";

const service = (env: Record<string, string> = {}) =>
  new PaystackService({ get: (k: string) => ({ PAYSTACK_SECRET_KEY: "sk_test", ...env })[k] } as any);
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe("PaystackService payouts API", () => {
  afterEach(() => vi.restoreAllMocks());

  it("sends a transfer only when ENABLE_PAYOUTS=true, with the caller's reference", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(reply(200, { status: true, data: { status: "pending", amount: 500, reference: "qe_payout_1", transfer_code: "TRF" } }));
    await expect(service().initiateTransfer({ amountKobo: 500, recipientCode: "RCP", reference: "qe_payout_1", reason: "x" })).rejects.toThrow(/disabled/);
    expect(fetchSpy).not.toHaveBeenCalled();

    const t = await service({ ENABLE_PAYOUTS: "true" }).initiateTransfer({ amountKobo: 500, recipientCode: "RCP", reference: "qe_payout_1", reason: "x" });
    expect(t).toMatchObject({ status: "pending", transferCode: "TRF" });
    expect(JSON.parse(fetchSpy.mock.calls[0][1]!.body as string)).toMatchObject({ source: "balance", amount: 500, recipient: "RCP", reference: "qe_payout_1" });
  });

  it("maps a 404 verify to PaystackNotFoundError (transfer never received)", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(reply(404, { status: false, message: "Transfer not found" }));
    await expect(service().verifyTransfer("qe_payout_1")).rejects.toBeInstanceOf(PaystackNotFoundError);
  });

  it("looks up existing refunds by transaction reference", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      reply(200, { status: true, data: [{ id: 9, status: "pending", amount: 100, currency: "NGN", transaction: { reference: "QE-1" } }] }),
    );
    const refunds = await service().listRefundsForTransaction("QE-1");
    expect(String(fetchSpy.mock.calls[0][0])).toContain("/refund?reference=QE-1");
    expect(refunds).toEqual([{ id: "9", status: "pending", amountKobo: 100, currency: "NGN", transactionReference: "QE-1" }]);
  });
});

describe("namesMatch", () => {
  it("needs one shared word between the bank name and a profile name", () => {
    expect(namesMatch("OKAFOR ADAEZE CHIOMA", "Adaeze Okafor")).toBe(true);
    expect(namesMatch("JOHN DOE", "Adaeze Okafor", null)).toBe(false);
    expect(namesMatch("MAMA PUT KITCHEN LTD", "Mama Put", "Ada")).toBe(true);
  });
});
