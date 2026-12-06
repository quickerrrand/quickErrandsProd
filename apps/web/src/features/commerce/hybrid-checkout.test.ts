import { describe, expect, it } from "vitest";
import { determineCheckoutMode } from "./checkout-eligibility";
import {
  deriveOrderLifecycle,
  canPayOrder,
  currentOrderMessage,
} from "@/features/account/order-lifecycle";
import { buyerDemoReducer } from "@/lib/buyer/reducer";
import { initialBuyerDemoState } from "@/lib/buyer/fixtures";
import type { CartItem, DemoOrder } from "@/lib/buyer/types";
import type { Vendor } from "./catalog";

describe("Hybrid Checkout & Dynamic Order Progress", () => {
  const eligibleKitchen: Vendor = {
    id: "mamat",
    slug: "mamat",
    name: "MamaT Kitchen",
    kind: "food",
    category: "Campus kitchen",
    image: "/images/catalog/mamat-kitchen.webp",
    description: "Authentic campus kitchen",
    deliveryMinor: 50000,
    eta: "20-30 mins",
    status: "Open",
    autoAcceptOrders: true,
    rating: 4.8,
    products: [],
  };

  const sampleCart: CartItem[] = [
    {
      id: "jollof-1",
      productId: "jollof",
      vendorId: "mamat",
      vendorName: "MamaT Kitchen",
      name: "Smoky Jollof Rice",
      image: "/images/catalog/mamat-jollof.webp",
      unitPriceMinor: 250000,
      quantity: 1,
      options: ["Grilled chicken"],
    },
  ];

  describe("determineCheckoutMode", () => {
    it("selects express checkout for eligible food vendor with auto-acceptance", () => {
      const result = determineCheckoutMode({
        vendor: eligibleKitchen,
        items: sampleCart,
        fulfillment: "delivery",
        runnerCapacity: true,
      });

      expect(result.mode).toBe("express");
      expect(result.isExpress).toBe(true);
      expect(result.actionLabel).toBe("Pay");
      expect(result.badge).toBe("Express checkout");
    });

    it("falls back to manual confirmation for grocery vendors by default", () => {
      const groceryVendor: Vendor = {
        ...eligibleKitchen,
        id: "samaru-provisions",
        name: "Samaru Provisions",
        kind: "grocery",
        autoAcceptOrders: false,
      };

      const result = determineCheckoutMode({
        vendor: groceryVendor,
        items: sampleCart,
        fulfillment: "delivery",
      });

      expect(result.mode).toBe("manual");
      expect(result.isExpress).toBe(false);
      expect(result.actionLabel).toBe("Submit order request");
      expect(result.reason).toContain("Groceries and shops require");
    });

    it("falls back to manual confirmation when kitchen autoAcceptOrders is false", () => {
      const manualKitchen: Vendor = {
        ...eligibleKitchen,
        autoAcceptOrders: false,
      };

      const result = determineCheckoutMode({
        vendor: manualKitchen,
        items: sampleCart,
        fulfillment: "delivery",
      });

      expect(result.mode).toBe("manual");
      expect(result.isExpress).toBe(false);
      expect(result.actionLabel).toBe("Submit order request");
      expect(result.reason).toContain("reviews each meal order before payment");
    });

    it("falls back to manual confirmation when vendor is busy", () => {
      const busyKitchen: Vendor = {
        ...eligibleKitchen,
        status: "Busy",
      };

      const result = determineCheckoutMode({
        vendor: busyKitchen,
        items: sampleCart,
        fulfillment: "delivery",
      });

      expect(result.mode).toBe("manual");
      expect(result.isExpress).toBe(false);
      expect(result.reason).toContain("busy");
    });

    it("falls back to manual confirmation when cart item has unconfirmed/zero price", () => {
      const unpricedCart: CartItem[] = [
        {
          ...sampleCart[0],
          unitPriceMinor: 0,
        },
      ];

      const result = determineCheckoutMode({
        vendor: eligibleKitchen,
        items: unpricedCart,
        fulfillment: "delivery",
      });

      expect(result.mode).toBe("manual");
      expect(result.isExpress).toBe(false);
      expect(result.reason).toContain("price verification before payment");
    });

    it("falls back to manual confirmation when delivery runner capacity is unavailable", () => {
      const result = determineCheckoutMode({
        vendor: eligibleKitchen,
        items: sampleCart,
        fulfillment: "delivery",
        runnerCapacity: false,
      });

      expect(result.mode).toBe("manual");
      expect(result.isExpress).toBe(false);
      expect(result.reason).toContain("Delivery runner capacity is constrained");
    });

    it("allows express checkout for pickup even if runner capacity is unavailable", () => {
      const result = determineCheckoutMode({
        vendor: eligibleKitchen,
        items: sampleCart,
        fulfillment: "pickup",
        runnerCapacity: false,
      });

      expect(result.mode).toBe("express");
      expect(result.isExpress).toBe(true);
      expect(result.actionLabel).toBe("Pay");
    });
  });

  describe("Dynamic Order Progress Lifecycle", () => {
    it("derives exactly 5 stages for Express Food Delivery without waiting screens", () => {
      const expressDeliveryOrder: DemoOrder = {
        id: "QE-EXP-01",
        service: "food",
        title: "Smoky Jollof",
        vendor: "MamaT Kitchen",
        placedAt: new Date().toISOString(),
        status: "active",
        stage: "Payment confirmed",
        nextStep: "Kitchen received order",
        totalMinor: 250000,
        fulfillment: "delivery",
        checkoutMode: "express",
        lifecycleStage: "payment_confirmed",
        paymentStatus: "confirmed",
      };

      const steps = deriveOrderLifecycle(expressDeliveryOrder);

      expect(steps).toHaveLength(5);
      expect(steps.map((s) => s.label)).toEqual([
        "Payment confirmed",
        "Preparing order",
        "Runner assignment",
        "Pickup & delivery",
        "Delivered",
      ]);
      expect(steps[0].state).toBe("completed");
      expect(steps[1].state).toBe("current");
    });

    it("derives exactly 4 stages for Express Food Pickup and NEVER includes runner assignment or transit", () => {
      const expressPickupOrder: DemoOrder = {
        id: "QE-EXP-02",
        service: "food",
        title: "Fried Rice Takeaway",
        vendor: "MamaT Kitchen",
        placedAt: new Date().toISOString(),
        status: "active",
        stage: "Preparing",
        nextStep: "Kitchen is preparing meal",
        totalMinor: 200000,
        fulfillment: "pickup",
        checkoutMode: "express",
        lifecycleStage: "preparing",
        paymentStatus: "confirmed",
      };

      const steps = deriveOrderLifecycle(expressPickupOrder);

      expect(steps).toHaveLength(4);
      expect(steps.map((s) => s.label)).toEqual([
        "Payment confirmed",
        "Preparing order",
        "Ready for collection",
        "Collected",
      ]);
      expect(steps[1].state).toBe("current");

      // Verify runner steps are completely absent
      const labels = steps.map((s) => s.label.toLowerCase());
      expect(labels.some((l) => l.includes("runner"))).toBe(false);
      expect(labels.some((l) => l.includes("delivery"))).toBe(false);
    });

    it("derives 7 stages for Manual Food Delivery with explicit confirmation and payment stages", () => {
      const manualDeliveryOrder: DemoOrder = {
        id: "QE-MAN-01",
        service: "food",
        title: "Custom Stew Combo",
        vendor: "Campus Kitchen",
        placedAt: new Date().toISOString(),
        status: "active",
        stage: "Awaiting confirmation",
        nextStep: "Kitchen is reviewing request",
        totalMinor: 300000,
        fulfillment: "delivery",
        checkoutMode: "manual",
        lifecycleStage: "request_submitted",
        paymentStatus: "not_required",
      };

      const steps = deriveOrderLifecycle(manualDeliveryOrder);

      expect(steps).toHaveLength(7);
      expect(steps.map((s) => s.label)).toEqual([
        "Request submitted",
        "Kitchen confirmation",
        "Payment",
        "Preparing order",
        "Runner assignment",
        "Pickup & delivery",
        "Delivered",
      ]);
      expect(steps[0].state).toBe("current");
    });

    it("derives 7 stages for Manual Grocery Delivery with Store confirmation and Packing order", () => {
      const groceryDeliveryOrder: DemoOrder = {
        id: "QE-GROC-01",
        service: "grocery",
        title: "Provisions Top-up",
        vendor: "Samaru Provisions",
        placedAt: new Date().toISOString(),
        status: "active",
        stage: "Store confirmation",
        nextStep: "Checking stock",
        totalMinor: 450000,
        fulfillment: "delivery",
        checkoutMode: "manual",
        lifecycleStage: "vendor_confirmation",
        paymentStatus: "not_required",
      };

      const steps = deriveOrderLifecycle(groceryDeliveryOrder);

      expect(steps).toHaveLength(7);
      expect(steps.map((s) => s.label)).toEqual([
        "Request submitted",
        "Store confirmation",
        "Payment",
        "Packing order",
        "Runner assignment",
        "Pickup & delivery",
        "Delivered",
      ]);
      expect(steps[1].state).toBe("current");
    });

    it("derives 6 stages for Manual Pickup and NEVER includes runner assignment or delivery steps", () => {
      const manualPickupOrder: DemoOrder = {
        id: "QE-PICKUP-01",
        service: "grocery",
        title: "Fresh Bread & Milk",
        vendor: "Samaru Provisions",
        placedAt: new Date().toISOString(),
        status: "active",
        stage: "Ready for collection",
        nextStep: "Collect at store counter",
        totalMinor: 180000,
        fulfillment: "pickup",
        checkoutMode: "manual",
        lifecycleStage: "ready_for_pickup",
        paymentStatus: "confirmed",
      };

      const steps = deriveOrderLifecycle(manualPickupOrder);

      expect(steps).toHaveLength(6);
      expect(steps.map((s) => s.label)).toEqual([
        "Request submitted",
        "Store confirmation",
        "Payment confirmed",
        "Packing order",
        "Ready for collection",
        "Collected",
      ]);
      expect(steps[4].state).toBe("current");

      const labels = steps.map((s) => s.label.toLowerCase());
      expect(labels.some((l) => l.includes("runner"))).toBe(false);
      expect(labels.some((l) => l.includes("delivery"))).toBe(false);
    });

    it("keeps delivery progress intact when vendor marks order ready_for_pickup", () => {
      const deliveryOrderReady: DemoOrder = {
        id: "QE-DELIV-READY",
        service: "food",
        title: "Pounded Yam & Egusi",
        vendor: "Mama Iya Delicacies",
        placedAt: new Date().toISOString(),
        status: "active",
        stage: "Ready for pickup",
        nextStep: "Awaiting runner pickup",
        totalMinor: 350000,
        fulfillment: "delivery",
        checkoutMode: "manual",
        lifecycleStage: "ready_for_pickup",
        paymentStatus: "confirmed",
      };

      const steps = deriveOrderLifecycle(deliveryOrderReady);

      // 7 steps in delivery flow
      expect(steps).toHaveLength(7);
      // Steps before runner assignment must be completed with green checkmarks
      expect(steps[0].state).toBe("completed"); // Request submitted
      expect(steps[1].state).toBe("completed"); // Kitchen confirmation
      expect(steps[2].state).toBe("completed"); // Payment
      expect(steps[3].state).toBe("completed"); // Preparing order
      // Runner assignment is current
      expect(steps[4].state).toBe("current"); // Runner assignment
      expect(steps[4].label).toBe("Runner assignment");
      // Subsequent steps are upcoming
      expect(steps[5].state).toBe("upcoming"); // Pickup & delivery
      expect(steps[6].state).toBe("upcoming"); // Delivered

      // Banner message is context-aware for delivery
      const msg = currentOrderMessage(deliveryOrderReady);
      expect(msg.title).toBe("Order prepared — awaiting runner pickup");
    });

    it("displays assigned runner name and details when runner accepts delivery", () => {
      const deliveryOrderWithRunner: DemoOrder = {
        id: "QE-DELIV-RUNNER",
        service: "food",
        title: "Pounded Yam & Egusi",
        vendor: "Mama Iya Delicacies",
        placedAt: new Date().toISOString(),
        status: "active",
        stage: "Runner assigned",
        nextStep: "Runner collecting order",
        totalMinor: 350000,
        fulfillment: "delivery",
        checkoutMode: "manual",
        lifecycleStage: "runner_assignment",
        paymentStatus: "confirmed",
        runner: {
          id: "RN-101",
          name: "Sulaiman A.",
          avatar: "/avatars/runner.jpg",
          phone: "08067719021",
          rating: 4.8,
          verified: true,
          status: "Accepted",
          eta: "5–7 mins",
        },
      };

      const steps = deriveOrderLifecycle(deliveryOrderWithRunner);

      expect(steps[4].state).toBe("current");
      expect(steps[4].label).toBe("Runner assigned");
      expect(steps[4].description).toContain("Sulaiman A.");

      const msg = currentOrderMessage(deliveryOrderWithRunner);
      expect(msg.title).toBe("Sulaiman A. is on the way");
      expect(msg.body).toContain("Sulaiman A. is heading to Mama Iya Delicacies");
    });

    it("prevents double payment: canPayOrder returns false for confirmed express orders", () => {
      const expressOrder: DemoOrder = {
        id: "QE-EXP-03",
        service: "food",
        title: "Smoky Jollof",
        vendor: "MamaT Kitchen",
        placedAt: new Date().toISOString(),
        status: "active",
        stage: "Payment confirmed",
        nextStep: "Kitchen received order",
        totalMinor: 250000,
        fulfillment: "delivery",
        checkoutMode: "express",
        lifecycleStage: "payment_confirmed",
        paymentStatus: "confirmed",
      };

      expect(canPayOrder(expressOrder)).toBe(false);
    });

    it("enables payment: canPayOrder returns true when manual order enters payment_required", () => {
      const manualPayableOrder: DemoOrder = {
        id: "QE-MAN-02",
        service: "food",
        title: "Rice & Fish",
        vendor: "MamaT Kitchen",
        placedAt: new Date().toISOString(),
        status: "active",
        stage: "Payment required",
        nextStep: "Vendor confirmed. Complete payment to start cooking.",
        totalMinor: 280000,
        fulfillment: "delivery",
        checkoutMode: "manual",
        lifecycleStage: "payment_required",
        paymentStatus: "required",
      };

      expect(canPayOrder(manualPayableOrder)).toBe(true);
    });
  });

  describe("Buyer Reducer Order Creation", () => {
    it("creates Express order in payment_confirmed stage with paymentStatus confirmed", () => {
      const state = buyerDemoReducer(initialBuyerDemoState, {
        type: "CREATE_ORDER",
        input: {
          id: "QE-TEST-EXP",
          service: "food",
          title: "Smoky Jollof Rice",
          vendor: "MamaT Kitchen",
          totalMinor: 330000,
          occurredAt: "2026-10-27T12:00:00.000Z",
          fulfillment: "delivery",
          items: [
            {
              id: "jollof",
              name: "Smoky Jollof Rice",
              quantity: 1,
              unitPriceMinor: 250000,
            },
          ],
          subtotalMinor: 250000,
          deliveryFeeMinor: 50000,
          serviceFeeMinor: 20000,
          tipMinor: 10000,
          checkoutMode: "express",
          lifecycleStage: "payment_confirmed",
          paymentStatus: "confirmed",
        },
      });

      const newOrder = state.orders[0];
      expect(newOrder.checkoutMode).toBe("express");
      expect(newOrder.lifecycleStage).toBe("payment_confirmed");
      expect(newOrder.paymentStatus).toBe("confirmed");
      expect(newOrder.lifecycleHistory).toBeDefined();
      expect(newOrder.lifecycleHistory?.[0].stage).toBe("payment_confirmed");
    });

    it("creates Manual order in request_submitted stage with paymentStatus not_required", () => {
      const state = buyerDemoReducer(initialBuyerDemoState, {
        type: "CREATE_ORDER",
        input: {
          id: "QE-TEST-MAN",
          service: "grocery",
          title: "Provisions Request",
          vendor: "Samaru Provisions",
          totalMinor: 270000,
          occurredAt: "2026-10-27T12:00:00.000Z",
          fulfillment: "delivery",
          items: [
            {
              id: "bread",
              name: "Fresh Bread",
              quantity: 2,
              unitPriceMinor: 100000,
            },
          ],
          subtotalMinor: 200000,
          deliveryFeeMinor: 50000,
          serviceFeeMinor: 20000,
          tipMinor: 0,
          checkoutMode: "manual",
          lifecycleStage: "request_submitted",
          paymentStatus: "not_required",
        },
      });

      const newOrder = state.orders[0];
      expect(newOrder.checkoutMode).toBe("manual");
      expect(newOrder.lifecycleStage).toBe("request_submitted");
      expect(newOrder.paymentStatus).toBe("not_required");
      expect(newOrder.lifecycleHistory).toBeDefined();
      expect(newOrder.lifecycleHistory?.[0].stage).toBe("request_submitted");
    });
  });
});
