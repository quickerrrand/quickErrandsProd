import { describe, it, expect, vi } from "vitest";
import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { PricingService, PricingRates, runnerEarningsKobo } from "../src/modules/orders/pricing.service";

const policy: PricingRates = {
  baseDeliveryFeeKobo: 50000,
  perStepFeeKobo: 10000,
  stepMeters: 500,
  freeDistanceMeters: 2000,
  serviceFeeBps: 500,
  serviceFeeMinKobo: 10000,
  serviceFeeMaxKobo: 50000,
  vendorCommissionBps: 1000,
  platformDeliveryShareBps: 1500,
  vatBps: 750,
  serviceFeeAppliesToPickup: false,
  urgencyFeeKobo: 20000,
  maxTipKobo: 2000000,
  maxDeclaredItemCostKobo: 2000000,
};
const base = { subtotalKobo: 500000, packagingFeeKobo: 10000, distanceMeters: 2600, isPickup: false, urgent: false, tipKobo: 20000 };

describe("PricingService.calculate (policy-driven)", () => {
  const svc = new PricingService({} as any);

  it("computes delivery steps, clamped service fee, VAT on platform fees and total", () => {
    const q = svc.calculate(policy, base);
    expect(q.deliveryFeeKobo).toBe(50000 + 2 * 10000); // 600m over -> 2 steps
    expect(q.serviceFeeKobo).toBe(25000);
    // VAT 7.5% of (service fee 25000 + 15% of delivery 70000 = 10500)
    expect(q.vatKobo).toBe(Math.round((25000 + 10500) * 0.075));
    expect(q.totalKobo).toBe(500000 + 10000 + 70000 + 25000 + q.vatKobo + 20000);
  });

  it("pickup: no delivery fee, tip, urgency, and no service fee unless the policy says so", () => {
    const q = svc.calculate(policy, { ...base, isPickup: true, urgent: true });
    expect([q.deliveryFeeKobo, q.tipKobo, q.urgencyFeeKobo, q.serviceFeeKobo]).toEqual([0, 0, 0, 0]);
    expect(svc.calculate({ ...policy, serviceFeeAppliesToPickup: true }, { ...base, isPickup: true }).serviceFeeKobo).toBe(25000);
  });

  it("adds the urgency fee and rejects tips above the cap or negative/fractional amounts", () => {
    expect(svc.calculate(policy, { ...base, urgent: true }).urgencyFeeKobo).toBe(20000);
    expect(() => svc.calculate(policy, { ...base, tipKobo: 2000001 })).toThrow(BadRequestException);
    expect(() => svc.calculate(policy, { ...base, tipKobo: -1 })).toThrow(BadRequestException);
    expect(() => svc.calculate(policy, { ...base, subtotalKobo: 10.5 })).toThrow(BadRequestException);
  });

  it("runner earnings come from the order's snapshot share, plus the full tip", () => {
    expect(runnerEarningsKobo({ deliveryFeeKobo: 70000, urgencyFeeKobo: 0, tipKobo: 20000, platformDeliveryShareBps: 1500 })).toBe(
      70000 - 10500 + 20000,
    );
  });
});

describe("PricingService policy maker-checker", () => {
  const future = new Date(Date.now() + 86400000).toISOString();
  const input = { ...policy, effectiveAt: future } as any;

  it("rejects past effectiveAt, shares above 10000 bps and negatives", async () => {
    const svc = new PricingService({ manager: { save: vi.fn(), create: vi.fn((_c, v) => v) } } as any);
    await expect(svc.createDraft("a1", { ...input, effectiveAt: new Date(Date.now() - 1000).toISOString() })).rejects.toThrow(BadRequestException);
    await expect(svc.createDraft("a1", { ...input, vatBps: 10001 })).rejects.toThrow(BadRequestException);
    await expect(svc.createDraft("a1", { ...input, perStepFeeKobo: -5 })).rejects.toThrow(BadRequestException);
  });

  it("requires a different admin to approve", async () => {
    const draft = { id: "p1", status: "DRAFT", createdBy: "a1", effectiveAt: new Date(future) };
    const em = { findOne: vi.fn().mockResolvedValue(draft), save: vi.fn(async (a: any, b?: any) => b ?? a), create: vi.fn((_c: any, v: any) => v) };
    const svc = new PricingService({ transaction: (cb: any) => cb(em) } as any);
    await expect(svc.approve("a1", "p1")).rejects.toThrow(ForbiddenException);
    await expect(svc.approve("a2", "p1")).resolves.toMatchObject({ status: "APPROVED", approvedBy: "a2" });
  });

  it("records the admin's reason on the audit row", async () => {
    const em = { save: vi.fn(async (a: any, b?: any) => ({ id: "p9", ...(b ?? a) })), create: vi.fn((_c: any, v: any) => v) };
    const svc = new PricingService({ transaction: (cb: any) => cb(em) } as any);
    await svc.createDraft("a1", input, { reasonCode: "SCHEDULED_REVIEW", note: "Quarterly fee review" });
    const audit = em.create.mock.calls.map((c: any[]) => c[1]).find((v: any) => v.action === "PRICING_POLICY_DRAFTED");
    expect(audit).toMatchObject({ reasonCode: "SCHEDULED_REVIEW", note: "Quarterly fee review" });
    expect(em.create.mock.calls.some((c: any[]) => "reasonCode" in c[1] && !("action" in c[1]))).toBe(false);
  });
});
