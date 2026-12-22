import { describe, expect, it } from "vitest";
import {
  vendorWorkspaceReducer,
  vendorWorkspaceSeed,
  mapOwnedVendor,
  type VendorWorkspaceAction,
} from "./vendor-state";
import type { VendorWorkspaceState } from "./vendor-types";

function reduce(state: VendorWorkspaceState, action: VendorWorkspaceAction) {
  return vendorWorkspaceReducer(state, action);
}

describe("vendor workspace safeguards", () => {
  it("does not let a vendor complete a QuickErrand delivery", () => {
    const readyForRunner = {
      ...vendorWorkspaceSeed,
      orders: vendorWorkspaceSeed.orders.map((order) =>
        order.id === "VO-24008"
          ? { ...order, status: "Ready for pickup" as const }
          : order,
      ),
    };

    const handedToQuickErrand = reduce(readyForRunner, {
      type: "ORDER_TRANSITION",
      orderId: "VO-24008",
      status: "In fulfilment",
    });
    const attemptedCompletion = reduce(handedToQuickErrand, {
      type: "ORDER_TRANSITION",
      orderId: "VO-24008",
      status: "Completed",
    });

    expect(
      handedToQuickErrand.orders.find((order) => order.id === "VO-24008")
        ?.status,
    ).toBe("In fulfilment");
    expect(
      attemptedCompletion.orders.find((order) => order.id === "VO-24008")
        ?.status,
    ).toBe("In fulfilment");
  });

  it("allows an authorized vendor to record a buyer's pickup", () => {
    const pickupReady = {
      ...vendorWorkspaceSeed,
      orders: vendorWorkspaceSeed.orders.map((order) =>
        order.id === "VO-24008"
          ? {
              ...order,
              fulfillment: "Pickup" as const,
              status: "Ready for pickup" as const,
            }
          : order,
      ),
    };

    const next = reduce(pickupReady, {
      type: "ORDER_TRANSITION",
      orderId: "VO-24008",
      status: "Completed",
    });

    expect(next.orders.find((order) => order.id === "VO-24008")?.status).toBe(
      "Completed",
    );
  });

  it("rejects catalog changes outside the active business", () => {
    const grocery = vendorWorkspaceSeed.businesses.find(
      (business) => business.id === "samaru-provisions",
    )!;
    const next = reduce(vendorWorkspaceSeed, {
      type: "SAVE_PRODUCT",
      businessId: grocery.id,
      product: grocery.products[0],
    });

    expect(next).toBe(vendorWorkspaceSeed);
  });

  it("scopes an authenticated owner workspace to their businesses and clears fixture records", () => {
    const ownedBusiness = {
      ...vendorWorkspaceSeed.businesses[0],
      id: "f4d1a6a0-2b01-4b6c-9d17-5e8d6b3c1a11",
      products: [],
    };
    const next = reduce(vendorWorkspaceSeed, {
      type: "HYDRATE_OWNER_BUSINESSES",
      businesses: [ownedBusiness],
    });

    expect(next.selectedBusinessId).toBe(ownedBusiness.id);
    expect(next.businesses).toEqual([ownedBusiness]);
    expect(next.orders).toEqual([]);
    expect(next.inquiries).toEqual([]);
    expect(next.notifications).toEqual([]);
  });

  it("does not expose fixture businesses after a successful empty owner response", () => {
    const next = reduce(vendorWorkspaceSeed, {
      type: "HYDRATE_OWNER_BUSINESSES",
      businesses: [],
    });

    expect(next.selectedBusinessId).toBe("no-owned-business");
    expect(next.businesses).toHaveLength(1);
    expect(next.businesses[0].settings.profile.name).toBe("No business registered");
    expect(next.businesses[0].products).toEqual([]);
    expect(next.orders).toEqual([]);
  });

  it("does not carry fixture settings into live backend businesses", () => {
    const liveBusiness = mapOwnedVendor({
      id: "f4d1a6a0-2b01-4b6c-9d17-5e8d6b3c1a12",
      ownerId: "owner-1",
      campusId: "campus-1",
      name: "Owner's store",
      slug: "owners-store",
      category: "GROCERIES_AND_SHOPS",
      addressText: "Campus gate",
      phone: "08000000000",
      isVerified: false,
      isOpen: true,
      autoAcceptOrders: false,
      location: { type: "Point", coordinates: [7.6, 11.1] },
    });

    expect(liveBusiness.settings.staff).toEqual([]);
    expect(liveBusiness.settings.documents).toEqual([]);
    expect(liveBusiness.categories).toEqual([]);
    expect(liveBusiness.settings.profile.logo).toBe("/brand/quickerrand-icon.png");
  });

  it("lets an approved gas station set storefront status without enabling ordinary runner delivery", () => {
    const gasWorkspace = reduce(vendorWorkspaceSeed, {
      type: "SELECT_BUSINESS",
      id: "safe-gas",
    });
    const next = reduce(gasWorkspace, {
      type: "SET_STORE_STATUS",
      businessId: "safe-gas",
      status: "Busy",
    });

    const gas = next.businesses.find((business) => business.id === "safe-gas");
    expect(gas?.status).toBe("Busy");
    expect(gas?.capabilities.supportsRunnerDelivery).toBe(false);
  });

  it("keeps restricted pharmacy products hidden", () => {
    const pharmacy = vendorWorkspaceSeed.businesses.find(
      (business) => business.id === "wellcare-pharmacy",
    )!;
    const next = reduce(
      { ...vendorWorkspaceSeed, selectedBusinessId: pharmacy.id },
      {
        type: "SET_PRODUCT_STATUS",
        businessId: pharmacy.id,
        productId: "restricted-medicine",
        status: "Available",
      },
    );

    expect(
      next.businesses
        .find((business) => business.id === pharmacy.id)
        ?.products.find((item) => item.id === "restricted-medicine")?.status,
    ).toBe("Hidden");
  });

  it("keeps approved-provider gas handover outside vendor completion", () => {
    const gasReadyForReturn = {
      ...vendorWorkspaceSeed,
      selectedBusinessId: "safe-gas",
      orders: vendorWorkspaceSeed.orders.map((order) =>
        order.id === "VO-24056"
          ? {
              ...order,
              status: "Ready for return" as const,
              payment: "Payment confirmed" as const,
            }
          : order,
      ),
    };
    const next = reduce(gasReadyForReturn, {
      type: "ORDER_TRANSITION",
      orderId: "VO-24056",
      status: "Completed",
    });

    expect(next.orders.find((order) => order.id === "VO-24056")?.status).toBe(
      "Ready for return",
    );
  });

  it("prevents order staff from changing operating hours", () => {
    const orderStaffWorkspace = reduce(vendorWorkspaceSeed, {
      type: "SET_ACTIVE_ROLE",
      role: "Order Staff",
    });
    const hours = vendorWorkspaceSeed.businesses[0].hours.map((day) => ({
      ...day,
      open: "06:00",
    }));
    const next = reduce(orderStaffWorkspace, {
      type: "SAVE_HOURS",
      businessId: "mamat",
      hours,
    });

    expect(
      next.businesses.find((business) => business.id === "mamat")?.hours,
    ).toEqual(vendorWorkspaceSeed.businesses[0].hours);
  });

  it("keeps one food business menu organised across food categories with MackD sizes and extras", () => {
    const kitchen = vendorWorkspaceSeed.businesses.find(
      (business) => business.id === "mamat",
    )!;
    const mackd = kitchen.products.find(
      (product) => product.id === "mackd-suya",
    );

    expect(kitchen.type).toBe("food");
    expect(kitchen.categories.map((category) => category.id)).toEqual(
      expect.arrayContaining([
        "quick-bites",
        "bread-bakery",
        "snacks",
        "drinks",
        "ice-cream-desserts",
      ]),
    );
    expect(mackd).toMatchObject({
      categoryId: "quick-bites",
      status: "Available",
      variantSelection: { required: true },
      addOnSelection: { required: false, minSelections: 0, maxSelections: 3 },
    });
    expect(mackd?.variants?.map((variant) => variant.name)).toEqual([
      "Small",
      "Medium",
      "Large",
    ]);
    expect(mackd?.addOns?.map((addOn) => addOn.name)).toContain("Extra suya");
  });

  it("identifies express checkout orders with confirmed payment in preparing status", () => {
    const expressOrder = vendorWorkspaceSeed.orders.find(
      (order) => order.id === "VO-24008",
    );
    expect(expressOrder).toBeDefined();
    expect(expressOrder?.checkoutMode).toBe("express");
    expect(expressOrder?.payment).toBe("Payment confirmed");
    expect(expressOrder?.status).toBe("Preparing");
  });

  it("identifies manual confirmation orders with awaiting response status", () => {
    const manualOrder = vendorWorkspaceSeed.orders.find(
      (order) => order.id === "VO-24021",
    );
    expect(manualOrder).toBeDefined();
    expect(manualOrder?.checkoutMode).toBe("manual");
    expect(manualOrder?.payment).toBe("Awaiting buyer payment");
    expect(manualOrder?.status).toBe("Awaiting response");
  });
});
