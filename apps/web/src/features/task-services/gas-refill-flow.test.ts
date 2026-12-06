import { describe, expect, it } from "vitest";
import { findVendor } from "../commerce/catalog";

const RATE_PER_KG_KOBO = 130000; // ₦1,300/kg

function calculateGasRefillTotal({
  refillKg,
  cylinderCapacityKg,
  transportFeeKobo = 70000,
}: {
  refillKg: number;
  cylinderCapacityKg: number;
  transportFeeKobo?: number;
}) {
  const safeKg = Math.min(Math.max(1, refillKg), cylinderCapacityKg);
  const refillSubtotalKobo = Math.round(safeKg * RATE_PER_KG_KOBO);
  const totalKobo = refillSubtotalKobo + transportFeeKobo;
  return {
    refillKg: safeKg,
    refillSubtotalKobo,
    transportFeeKobo,
    totalKobo,
  };
}

describe("Cooking Gas Flexible Per-Kg Pricing", () => {
  it("calculates exact partial refill cost for 2kg in a 6kg cylinder", () => {
    const quote = calculateGasRefillTotal({
      refillKg: 2,
      cylinderCapacityKg: 6,
    });

    expect(quote.refillKg).toBe(2);
    expect(quote.refillSubtotalKobo).toBe(260000); // ₦2,600
    expect(quote.transportFeeKobo).toBe(70000); // ₦700
    expect(quote.totalKobo).toBe(330000); // ₦3,300
  });

  it("calculates partial refill cost for 5kg in a 12.5kg cylinder", () => {
    const quote = calculateGasRefillTotal({
      refillKg: 5,
      cylinderCapacityKg: 12.5,
    });

    expect(quote.refillKg).toBe(5);
    expect(quote.refillSubtotalKobo).toBe(650000); // ₦6,500
    expect(quote.totalKobo).toBe(720000); // ₦7,200
  });

  it("clamps refill amount to never exceed the physical cylinder capacity", () => {
    const quote = calculateGasRefillTotal({
      refillKg: 10,
      cylinderCapacityKg: 6,
    });

    expect(quote.refillKg).toBe(6); // Clamped to 6kg
    expect(quote.refillSubtotalKobo).toBe(780000); // ₦7,800
  });

  it("enforces a minimum refill of 1kg", () => {
    const quote = calculateGasRefillTotal({
      refillKg: 0,
      cylinderCapacityKg: 6,
    });

    expect(quote.refillKg).toBe(1);
    expect(quote.refillSubtotalKobo).toBe(130000); // ₦1,300
  });

  it("resolves samaru-gas to Samaru Gas Station Refill without grocery vendor shadowing", () => {
    const gasVendor = findVendor("samaru-gas");
    expect(gasVendor).toBeDefined();
    expect(gasVendor?.name).toBe("Samaru Gas Station Refill");
    expect(gasVendor?.category).toBe("Gas Refill");
    expect(gasVendor?.deliveryMinor).toBe(70000);

    const groceryVendor = findVendor("samaru-fresh-mart");
    expect(groceryVendor).toBeDefined();
    expect(groceryVendor?.name).toBe("Samaru Provisions");
    expect(groceryVendor?.category).not.toBe("Gas Refill");
  });
});
