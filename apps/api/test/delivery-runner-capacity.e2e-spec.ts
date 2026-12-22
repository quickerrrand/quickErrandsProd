import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import {
  addCatalogItem,
  at,
  createApprovedVendor,
  createRunner,
  dropoff,
  E2E,
  placeOrder,
  quote,
  registerAdmin,
  registerUser,
  setupE2E,
  teardownE2E,
  TestRunner,
  TestUser,
} from "./helpers/e2e";

describe("Prepared Food Delivery & Runner Capacity Safety E2E", () => {
  let ctx: E2E;
  let buyer: TestUser;
  let runner: TestRunner;
  let vendorId: string;
  let catalogItemId: string;

  beforeAll(async () => {
    ctx = await setupE2E();
    const admin = await registerAdmin(ctx);
    buyer = await registerUser(ctx, "buyer.capacity", "Capacity Buyer");
    const owner = await registerUser(ctx, "vendor.capacity", "Capacity Kitchen Owner");
    vendorId = (await createApprovedVendor(ctx, owner.token, admin.token)).id;
    catalogItemId = await addCatalogItem(ctx, owner.token, vendorId, "Fresh Hot Jollof", 250000);
    // Approved runner on this (isolated) campus, but offline.
    runner = await createRunner(ctx, admin.token, "runner.capacity", { online: false });
  }, 60000);

  afterAll(() => teardownE2E(ctx));

  const capacity = (serviceType = "FOOD_AND_DRINKS") => {
    const p = at(ctx);
    return request(ctx.http).get(
      `/api/v1/dispatch/capacity?campusId=${ctx.campus.id}&latitude=${p.lat}&longitude=${p.lng}&serviceType=${serviceType}`,
    );
  };
  const deliveryQuote = () => ({
    vendorId,
    serviceType: "FOOD_AND_DRINKS",
    fulfillmentMode: "DELIVERY",
    items: [{ catalogItemId, quantity: 1 }],
    dropoff: dropoff(ctx, "Danfodio Hall Room 14"),
  });

  it("GET /api/v1/dispatch/capacity reports available: false when all runners are offline", async () => {
    const res = await capacity().expect(200);
    expect(res.body.available).toBe(false);
    expect(res.body.eligibleRunnersCount).toBe(0);
  });

  it("POST /api/v1/orders/quote rejects DELIVERY with 409 Conflict when no runner is available", async () => {
    const res = await quote(ctx, buyer.token, deliveryQuote()).expect(409);
    expect(res.body.error.message).toBe("No eligible runner capacity is available. Pickup is the only option for this request.");
  });

  it("POST /api/v1/orders succeeds with PICKUP even when all runners are offline", async () => {
    const order = await placeOrder(ctx, buyer.token, {
      vendorId,
      serviceType: "FOOD_AND_DRINKS",
      fulfillmentMode: "PICKUP",
      items: [{ catalogItemId, quantity: 1 }],
    });
    expect(order.fulfillmentMode).toBe("PICKUP");
    expect(order.deliveryFeeKobo).toBe(0);
    expect(order.tipKobo).toBe(0);
  });

  it("switches runner online and confirms DELIVERY order succeeds", async () => {
    await request(ctx.http)
      .patch("/api/v1/runners/me/status")
      .set("Authorization", `Bearer ${runner.token}`)
      .send({ isOnline: true })
      .expect(200);

    const capRes = await capacity().expect(200);
    expect(capRes.body.available).toBe(true);
    expect(capRes.body.eligibleRunnersCount).toBe(1);

    const order = await placeOrder(ctx, buyer.token, deliveryQuote());
    expect(order.fulfillmentMode).toBe("DELIVERY");
    expect(order.status).toBe("AWAITING_PAYMENT");
    expect(order.deliveryFeeKobo).toBeGreaterThan(0);
  });

  it("an ordinary online runner is never counted as Cooking Gas capacity", async () => {
    const res = await capacity("COOKING_GAS").expect(200);
    expect(res.body.available).toBe(false);
    expect(res.body.eligibleRunnersCount).toBe(0);
  });
});
