import { describe, expect, it } from "vitest";
import { deriveOrderLifecycle } from "@/features/account/order-lifecycle";
import { initialBuyerDemoState } from "@/lib/buyer/fixtures";
import { buyerDemoReducer } from "@/lib/buyer/reducer";
import type { DemoOrder } from "@/lib/buyer/types";
import {
  MAX_TIP_KOBO,
  packageSnapshotOptions,
  resolveLandmark,
  tipKobo,
  validatePackageRequest,
  type PackageRequestValues,
} from "./package-request";

const validValues: PackageRequestValues = {
  packageType: "Documents",
  description: "Sealed study notes",
  sizeWeight: "Small · up to 2 kg",
  photoName: "notes.jpg",
  fragile: true,
  pickup: "Room B12",
  senderName: "Amina Yusuf",
  senderPhone: "+234 803 123 4567",
  recipientName: "Tunde Bello",
  recipientPhone: "0803 555 0199",
  dropoff: "Lab 3",
  pickupLandmark: "Suleiman Hall",
  dropoffLandmark: "Faculty of Science",
  instructions: "Call the recipient at the faculty gate",
  timing: "asap",
  scheduleDate: "",
  scheduleTime: "",
  scheduleEndTime: "",
  urgent: false,
  tipChoice: "none",
  customTip: "",
  safetyAccepted: true,
};

describe("package request rules", () => {
  it("computes only the tip on the client, capped", () => {
    expect(tipKobo({ tipChoice: "500", customTip: "" })).toBe(50_000);
    expect(tipKobo({ tipChoice: "custom", customTip: "725.50" })).toBe(72_550);
    expect(validatePackageRequest({ ...validValues, tipChoice: "custom", customTip: String(MAX_TIP_KOBO / 100 + 1) })).toMatch(/capped/i);
  });

  it("validates contacts, landmarks, scheduling, tips and safety", () => {
    expect(validatePackageRequest(validValues)).toBeNull();
    expect(validatePackageRequest({ ...validValues, recipientPhone: "123" })).toMatch(/phone numbers/i);
    expect(validatePackageRequest({ ...validValues, pickupLandmark: "behind the big tree" })).toMatch(/pickup landmark/i);
    expect(
      validatePackageRequest({ ...validValues, timing: "scheduled", scheduleDate: "2026-11-02" }),
    ).toMatch(/pickup window/i);
    expect(validatePackageRequest({ ...validValues, tipChoice: "custom", customTip: "0" })).toMatch(/valid custom tip/i);
    expect(validatePackageRequest({ ...validValues, safetyAccepted: false })).toMatch(/prohibited-item and package safety/i);
  });

  it("never silently maps unknown text to a default landmark", () => {
    expect(resolveLandmark("somewhere")).toBeUndefined();
    expect(resolveLandmark("suleiman hall")?.name).toBe("Suleiman Hall");
  });

  it("requires scheduled pickups to be a future WAT window", () => {
    const now = new Date("2026-10-29T10:30:00.000Z"); // 11:30 WAT
    const scheduled = { ...validValues, timing: "scheduled" as const, scheduleDate: "2026-10-29", scheduleEndTime: "13:00" };
    expect(validatePackageRequest({ ...scheduled, scheduleTime: "11:00" }, now)).toMatch(/future pickup date and time in WAT/i);
    expect(validatePackageRequest({ ...scheduled, scheduleTime: "13:30" }, now)).toMatch(/end after/i);
    expect(validatePackageRequest({ ...scheduled, scheduleTime: "12:00" }, now)).toBeNull();
  });

  it("retains the reviewed package, route and contact details in the snapshot", () => {
    expect(packageSnapshotOptions(validValues)).toEqual(
      expect.arrayContaining(["Type: Documents", "Fragile: Yes", "Recipient: Tunde Bello"]),
    );
    expect(packageSnapshotOptions(validValues).join(" ")).not.toMatch(/0803/
    );
  });
});

describe("package tracking contract", () => {
  it("shows runner acceptance before payment, then pickup, transit and verified handover", () => {
    const order: DemoOrder = {
      id: "QE-PACKAGE",
      service: "package",
      title: "Documents delivery",
      placedAt: "2026-10-29T10:00:00.000Z",
      status: "active",
      stage: "On the way",
      nextStep: "Heading to the recipient",
      totalMinor: 135_000,
      lifecycleStage: "pickup_delivery",
      fulfillment: "delivery",
    };
    const steps = deriveOrderLifecycle(order);
    const labels = steps.map((step) => step.label);

    expect(labels.indexOf("Runner accepted")).toBeLessThan(
      labels.indexOf("Final fee & payment"),
    );
    expect(labels).toEqual(
      expect.arrayContaining([
        "Package pickup",
        "In transit",
        "Recipient handover",
      ]),
    );
    expect(
      steps.find((step) => step.label === "Recipient handover")?.description,
    ).toMatch(/PIN or approved proof/i);
  });
});

describe("package payment transition", () => {
  it("does not charge or advance a package before a runner is accepted", () => {
    const unassignedPackage: DemoOrder = {
      id: "QE-PAY-UNASSIGNED",
      service: "package",
      title: "Unassigned package request",
      placedAt: "2026-10-29T10:00:00.000Z",
      status: "active",
      stage: "Payment required",
      nextStep: "Wait for runner acceptance",
      totalMinor: 135_000,
      lifecycleStage: "payment_required",
      paymentStatus: "required",
      fulfillment: "delivery",
    };
    const state = {
      ...initialBuyerDemoState,
      orders: [unassignedPackage],
      walletActivities: [],
    };

    const result = buyerDemoReducer(state, {
      type: "PAY_ORDER",
      orderId: unassignedPackage.id,
      occurredAt: "2026-10-29T10:05:00.000Z",
    });

    expect(result).toBe(state);
    expect(result.orders).toEqual([unassignedPackage]);
    expect(result.walletActivities).toEqual([]);
  });

  it("makes an accepted package ready for pickup while preserving its runner", () => {
    const runner = initialBuyerDemoState.orders.find(
      (order) => order.service === "package",
    )?.runner;
    expect(runner).toBeDefined();
    const packageOrder: DemoOrder = {
      id: "QE-PAY-PACKAGE",
      service: "package",
      title: "Package request",
      placedAt: "2026-10-29T10:00:00.000Z",
      status: "active",
      stage: "Payment required",
      nextStep: "Pay before collection",
      totalMinor: 135_000,
      lifecycleStage: "payment_required",
      paymentStatus: "required",
      fulfillment: "delivery",
      runner,
    };
    const foodOrder: DemoOrder = {
      ...packageOrder,
      id: "QE-PAY-FOOD",
      service: "food",
      title: "Food order",
    };
    const state = {
      ...initialBuyerDemoState,
      orders: [packageOrder, foodOrder],
      walletActivities: [],
    };

    const packageResult = buyerDemoReducer(state, {
      type: "PAY_ORDER",
      orderId: packageOrder.id,
      occurredAt: "2026-10-29T10:05:00.000Z",
    });
    const paidPackage = packageResult.orders.find(
      (order) => order.id === packageOrder.id,
    );
    expect(paidPackage).toMatchObject({
      paymentStatus: "confirmed",
      lifecycleStage: "ready_for_pickup",
      runner,
    });

    const genericResult = buyerDemoReducer(state, {
      type: "PAY_ORDER",
      orderId: foodOrder.id,
      occurredAt: "2026-10-29T10:05:00.000Z",
    });
    expect(
      genericResult.orders.find((order) => order.id === foodOrder.id),
    ).toMatchObject({
      paymentStatus: "confirmed",
      lifecycleStage: "preparing",
    });
  });
});
