import { describe, expect, it } from "vitest";
import { hoursFromServer, hoursToServer, vendorOrderActions, vendorOrderStatusLabel, type VendorPermission } from "./vendor-state";
import { parseNairaToKobo } from "./vendor-commerce-tabs";

const staff = (p: VendorPermission) => ["orders:read", "orders:update"].includes(p);
const owner = () => true;
const none = () => false;
const labels = (status: string, can: (p: VendorPermission) => boolean = owner, fulfillmentMode: "DELIVERY" | "PICKUP" = "DELIVERY") => vendorOrderActions({ status, fulfillmentMode }, can).map((a) => a.label);

describe("vendor order actions", () => {
  it("only allows pre-payment acceptance, never preparation of unpaid orders", () => {
    expect(labels("AWAITING_VENDOR_CONFIRMATION")).toEqual(["Accept order", "Revise price", "Reject"]);
    expect(labels("PAYMENT_REQUIRED")).toEqual([]);
    expect(labels("AWAITING_PAYMENT")).toEqual([]);
  });

  it("never lets the vendor mark delivery orders delivered", () => {
    expect(labels("READY_FOR_PICKUP")).toEqual([]);
    expect(labels("IN_TRANSIT")).toEqual([]);
    expect(labels("READY_FOR_PICKUP", owner, "PICKUP")).toEqual(["Hand over (buyer PIN)"]);
    // Delivery orders: the vendor releases the order by entering the assigned runner's pickup PIN.
    expect(labels("RUNNER_ASSIGNED")).toEqual(["Hand over to runner"]);
    expect(labels("RUNNER_ASSIGNED", owner, "PICKUP")).toEqual([]);
  });

  it("respects server permissions", () => {
    expect(labels("AWAITING_VENDOR_CONFIRMATION", staff)).toEqual(["Accept order", "Reject"]);
    expect(labels("CONFIRMED", none)).toEqual([]);
  });

  it("shows unknown statuses as-is", () => {
    expect(vendorOrderStatusLabel("SOMETHING_NEW")).toBe("SOMETHING_NEW");
    expect(vendorOrderStatusLabel("PREPARING")).toBe("Preparing");
  });
});

describe("vendor helpers", () => {
  it("maps hours with Sunday = 0 round-trip", () => {
    const rows = hoursFromServer([{ dayOfWeek: 0, openTime: "10:00:00", closeTime: "18:00:00", isClosed: false }]);
    expect(rows[6]).toEqual({ day: "Sunday", enabled: true, open: "10:00", close: "18:00" });
    expect(rows[0].enabled).toBe(false);
    expect(hoursToServer(rows)[6]).toEqual({ dayOfWeek: 0, openTime: "10:00", closeTime: "18:00", isClosed: false });
  });

  it("parses naira into integer kobo", () => {
    expect(parseNairaToKobo("1,250.5")).toBe(125050);
    expect(parseNairaToKobo("₦700")).toBe(70000);
    expect(parseNairaToKobo("1.234")).toBeNull();
    expect(parseNairaToKobo("0")).toBeNull();
    expect(parseNairaToKobo("abc")).toBeNull();
  });
});
