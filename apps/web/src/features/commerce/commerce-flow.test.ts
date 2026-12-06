import { describe, expect, it } from "vitest";
import { initialBuyerDemoState } from "@/lib/buyer/fixtures";
import { buyerDemoReducer } from "@/lib/buyer/reducer";
import {
  availableMenuPreview,
  findVendor,
  productSearchText,
  vendorMatchesFoodCategory,
} from "./catalog";

describe("buyer commerce flow", () => {
  it("keeps MackD discoverable as an ABU quick bite with separate sizes and add-ons", () => {
    const vendor = findVendor("campus-shawarma");
    const mackd = vendor?.products.find((item) => item.id === "mackd");

    expect(vendorMatchesFoodCategory(vendor!, "quick-bites")).toBe(true);
    expect(
      availableMenuPreview(vendor!, "quick-bites").map((item) => item.id),
    ).toEqual(["mackd", "shawarma"]);
    expect(mackd).toMatchObject({
      categoryId: "quick-bites",
      aliases: expect.arrayContaining(["MackD", "loaded bread", "suya bread"]),
    });
    expect(productSearchText(mackd!)).toContain("suya bread");
    expect(mackd?.variants).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "Large", required: true }),
      ]),
    );
    expect(mackd?.addOns).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "Suya filling" }),
      ]),
    );
  });

  it("prices a customized item and adds it to the single-vendor cart", () => {
    const vendor = findVendor("mamat-kitchen");
    const product = vendor?.products.find((item) => item.id === "jollof");
    const chicken = product?.options?.find(
      (option) => option.name === "Grilled chicken",
    );
    expect(vendor).toBeDefined();
    expect(product).toBeDefined();
    const state = buyerDemoReducer(initialBuyerDemoState, {
      type: "ADD_CART_ITEM",
      item: {
        id: "jollof-Grilled chicken",
        productId: product!.id,
        vendorId: vendor!.id,
        vendorName: vendor!.name,
        name: product!.name,
        image: product!.image,
        unitPriceMinor: product!.priceMinor + chicken!.priceMinor,
        quantity: 2,
        options: [chicken!.name],
      },
    });
    expect(state.cart).toHaveLength(1);
    expect(
      state.cart.reduce(
        (sum, item) => sum + item.unitPriceMinor * item.quantity,
        0,
      ),
    ).toBe(800_000);
  });

  it("creates an active order and clears the cart at checkout", () => {
    const withCart = buyerDemoReducer(initialBuyerDemoState, {
      type: "ADD_CART_ITEM",
      item: {
        id: "milk-standard",
        productId: "milk",
        vendorId: "samaru",
        vendorName: "Samaru Provisions",
        name: "Peak milk",
        image: "/images/catalog/catalog-milk.webp",
        unitPriceMinor: 230_000,
        quantity: 1,
        options: [],
      },
    });
    const checkedOut = buyerDemoReducer(withCart, {
      type: "CREATE_ORDER",
      input: {
        id: "QE-TEST",
        service: "grocery",
        title: "1 item from Samaru Provisions",
        vendor: "Samaru Provisions",
        totalMinor: 300_000,
        occurredAt: "2026-10-24T10:00:00.000Z",
      },
      clearCart: true,
    });
    expect(checkedOut.cart).toEqual([]);
    expect(checkedOut.orders[0]).toMatchObject({
      id: "QE-TEST",
      status: "active",
    });
  });

  it("creates a vendor-confirmation request without recording payment activity", () => {
    const beforeCount = initialBuyerDemoState.walletActivities.length;
    const requested = buyerDemoReducer(initialBuyerDemoState, {
      type: "CREATE_ORDER",
      input: {
        id: "QE-REQUEST",
        service: "food",
        title: "1 item from MamaT Kitchen",
        vendor: "MamaT Kitchen",
        totalMinor: 410_000,
        recordPaymentActivity: false,
        occurredAt: "2026-10-27T09:00:00.000Z",
      },
    });

    expect(requested.orders[0]).toMatchObject({
      id: "QE-REQUEST",
      stage: "Awaiting confirmation",
    });
    expect(requested.walletActivities).toHaveLength(beforeCount);

    const cancelled = buyerDemoReducer(requested, {
      type: "CANCEL_ORDER",
      orderId: "QE-REQUEST",
      occurredAt: "2026-10-27T09:05:00.000Z",
    });
    expect(cancelled.orders[0]).toMatchObject({
      status: "cancelled",
      refundStatus: undefined,
    });
    expect(cancelled.walletActivities).toHaveLength(beforeCount);
  });
});
