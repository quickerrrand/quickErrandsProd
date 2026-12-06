import type { CartItem, CheckoutMode } from "@/lib/buyer/types";
import type { Vendor } from "./catalog";

export interface CheckoutEligibilityOptions {
  vendor?: Vendor;
  items: CartItem[];
  fulfillment: "delivery" | "pickup";
  runnerCapacity?: boolean;
  isPharmacy?: boolean;
}

export interface CheckoutEligibilityResult {
  mode: CheckoutMode;
  isExpress: boolean;
  reason?: string;
  badge?: string;
  actionLabel: string;
}

/**
 * Evaluates whether an order qualifies for Express Checkout (Pay & Auto-Accept)
 * or requires Manual Vendor Confirmation.
 *
 * Express Checkout requires:
 * 1. Approved Food & Drinks vendor (kind === "food")
 * 2. Automatic order acceptance explicitly enabled on the vendor
 * 3. Vendor status is "Open"
 * 4. All products have valid fixed pricing (> 0) and available !== false
 * 5. Not regulated/pharmacy/gas items
 * 6. Supported fulfillment method (runner capacity available if delivery)
 */
export function determineCheckoutMode(
  options: CheckoutEligibilityOptions,
): CheckoutEligibilityResult {
  const { vendor, items, fulfillment, runnerCapacity = true, isPharmacy = false } =
    options;

  // 1. Must have items and a vendor
  if (!items.length || !vendor) {
    return {
      mode: "manual",
      isExpress: false,
      reason: "No vendor or items selected.",
      actionLabel: "Submit order request",
    };
  }

  // 2. Pharmacy, gas, regulated or non-food services require manual confirmation
  if (isPharmacy || items.some((item) => item.regulated || item.service === "pharmacy" || item.service === "gas")) {
    const isGas = items.some((item) => item.service === "gas");
    return {
      mode: "manual",
      isExpress: false,
      reason: isGas
        ? "Cooking gas cylinder refill requires authorized station & safety dispatch confirmation."
        : "Pharmacy and regulated items require manual specialist confirmation.",
      actionLabel: "Submit order request",
    };
  }

  // 3. Groceries & Shops require manual confirmation by default
  if (vendor.kind !== "food") {
    return {
      mode: "manual",
      isExpress: false,
      reason: "Groceries and shops require inventory and fresh-item confirmation.",
      badge: "Manual confirmation",
      actionLabel: "Submit order request",
    };
  }

  // 4. Vendor must have automatic order acceptance enabled
  if (!vendor.autoAcceptOrders) {
    return {
      mode: "manual",
      isExpress: false,
      reason: `${vendor.name} reviews each meal order before payment.`,
      badge: "Kitchen confirmation",
      actionLabel: "Submit order request",
    };
  }

  // 5. Vendor must be currently Open
  if (vendor.status !== "Open") {
    return {
      mode: "manual",
      isExpress: false,
      reason: `${vendor.name} is currently ${vendor.status.toLowerCase()} and requires scheduled review.`,
      badge: "Manual confirmation",
      actionLabel: "Submit order request",
    };
  }

  // 6. Products must all have valid fixed pricing (> 0)
  const hasInvalidPrice = items.some((item) => {
    const price = item.unitPriceMinor ?? (item as { priceMinor?: number }).priceMinor;
    return !price || price <= 0;
  });
  if (hasInvalidPrice) {
    return {
      mode: "manual",
      isExpress: false,
      reason: "One or more items require price verification before payment.",
      badge: "Price check required",
      actionLabel: "Submit order request",
    };
  }

  // 7. If delivery, runner capacity must be available
  if (fulfillment === "delivery" && !runnerCapacity) {
    return {
      mode: "manual",
      isExpress: false,
      reason: "Delivery runner capacity is constrained right now.",
      actionLabel: "Submit order request",
    };
  }

  // All eligibility conditions satisfied!
  return {
    mode: "express",
    isExpress: true,
    badge: "Express checkout",
    actionLabel: "Pay",
  };
}
