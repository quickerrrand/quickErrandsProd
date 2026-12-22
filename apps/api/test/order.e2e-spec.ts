import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import {
  addCatalogItem,
  createApprovedVendor,
  createRunner,
  dropoff,
  E2E,
  quote,
  registerAdmin,
  registerUser,
  setupE2E,
  teardownE2E,
  TestUser,
} from "./helpers/e2e";

describe("Order & Deferred Payment Simulation E2E", () => {
  let ctx: E2E;
  let buyer: TestUser;
  let outsider: TestUser;
  let owner: TestUser;
  let vendorId: string;
  let catalogItemId: string;
  let quoteId: string;
  let quoteTotalKobo: number;
  let orderId: string;
  const idempotencyKey = `order-e2e-${Date.now()}`;

  beforeAll(async () => {
    ctx = await setupE2E();
    const admin = await registerAdmin(ctx);
    buyer = await registerUser(ctx, "buyer.order", "Zainab Ahmed");
    outsider = await registerUser(ctx, "outsider.order");
    owner = await registerUser(ctx, "vendor.order", "Mama Iya");
    vendorId = (await createApprovedVendor(ctx, owner.token, admin.token)).id;
    catalogItemId = await addCatalogItem(ctx, owner.token, vendorId, "Fried Rice & Chicken", 220000);
    await createRunner(ctx, admin.token, "runner.order"); // delivery quotes need live runner capacity
  }, 60000);

  afterAll(() => teardownE2E(ctx));

  const quoteBody = () => ({
    vendorId,
    serviceType: "FOOD_AND_DRINKS",
    items: [{ catalogItemId, quantity: 2 }],
    dropoff: dropoff(ctx, "Room 10, Danfodio Hall"),
  });

  it("POST /api/v1/orders/quote prices server-side in integer kobo", async () => {
    const res = await quote(ctx, buyer.token, quoteBody()).expect(200);
    expect(res.body.subtotalKobo).toBe(440000); // 2 * 220,000 from the catalog
    expect(res.body.currency).toBe("NGN");
    expect(res.body.checkoutMode).toBe("EXPRESS");
    expect(Number.isInteger(res.body.totalKobo)).toBe(true);
    expect(res.body.totalKobo).toBeGreaterThan(440000);
    quoteId = res.body.quoteId;
    quoteTotalKobo = res.body.totalKobo;
  });

  it("POST /api/v1/orders/quote rejects client-supplied prices", async () => {
    await quote(ctx, buyer.token, { ...quoteBody(), items: [{ catalogItemId, quantity: 1, unitPriceKobo: 1 }] }).expect(400);
    await quote(ctx, buyer.token, { ...quoteBody(), packagingFeeKobo: 0 }).expect(400);
  });

  it("POST /api/v1/orders requires an Idempotency-Key", async () => {
    await request(ctx.http).post("/api/v1/orders").set("Authorization", `Bearer ${buyer.token}`).send({ quoteId }).expect(400);
  });

  it("POST /api/v1/orders creates order with AWAITING_PAYMENT status from the stored quote", async () => {
    const res = await request(ctx.http)
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${buyer.token}`)
      .set("Idempotency-Key", idempotencyKey)
      .send({ quoteId })
      .expect(201);

    expect(res.body.orderNumber).toMatch(/^QE-[A-Z0-9]{8}$/);
    expect(res.body.status).toBe("AWAITING_PAYMENT");
    expect(res.body.subtotalKobo).toBe(440000);
    expect(res.body.totalKobo).toBe(quoteTotalKobo);
    expect(res.body.currency).toBe("NGN");
    orderId = res.body.id;
  });

  it("POST /api/v1/orders replays the same order for the same Idempotency-Key", async () => {
    const res = await request(ctx.http)
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${buyer.token}`)
      .set("Idempotency-Key", idempotencyKey)
      .send({ quoteId })
      .expect(201);
    expect(res.body.id).toBe(orderId);
  });

  it("POST /api/v1/orders refuses to reuse a quote under a new key, or someone else's quote", async () => {
    await request(ctx.http)
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${buyer.token}`)
      .set("Idempotency-Key", `${idempotencyKey}-again`)
      .send({ quoteId })
      .expect(409);
    await request(ctx.http)
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${outsider.token}`)
      .set("Idempotency-Key", `${idempotencyKey}-outsider`)
      .send({ quoteId })
      .expect(404);
  });

  it("GET /api/v1/orders/:id is forbidden to unrelated users", async () => {
    await request(ctx.http).get(`/api/v1/orders/${orderId}`).set("Authorization", `Bearer ${outsider.token}`).expect(403);
  });

  it("POST /api/v1/orders/:id/simulate-payment does not exist unless simulation is explicitly enabled", async () => {
    process.env.ENABLE_PAYMENT_SIMULATION = "false";
    try {
      await request(ctx.http)
        .post(`/api/v1/orders/${orderId}/simulate-payment`)
        .set("Authorization", `Bearer ${buyer.token}`)
        .expect(404);
    } finally {
      process.env.ENABLE_PAYMENT_SIMULATION = "true";
    }
  });

  it("POST /api/v1/orders/:id/simulate-payment is refused for anyone but the buyer", async () => {
    await request(ctx.http)
      .post(`/api/v1/orders/${orderId}/simulate-payment`)
      .set("Authorization", `Bearer ${owner.token}`)
      .expect(403);
  });

  it("POST /api/v1/orders/:id/simulate-payment marks the buyer's order CONFIRMED", async () => {
    const res = await request(ctx.http)
      .post(`/api/v1/orders/${orderId}/simulate-payment`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .expect(200);

    expect(res.body.status).toBe("CONFIRMED");
    expect(res.body.paymentIntent.status).toBe("PAID");
  });

  it("GET /api/v1/vendors/:vendorId/orders shows confirmed order to vendor, but not to outsiders", async () => {
    const res = await request(ctx.http)
      .get(`/api/v1/vendors/${vendorId}/orders`)
      .set("Authorization", `Bearer ${owner.token}`)
      .expect(200);

    const found = res.body.find((o: any) => o.id === orderId);
    expect(found).toBeDefined();
    expect(found.status).toBe("CONFIRMED");
    expect(found.deliveryPin).toBeUndefined();

    await request(ctx.http).get(`/api/v1/vendors/${vendorId}/orders`).set("Authorization", `Bearer ${outsider.token}`).expect(403);
  });

  it("PATCH /api/v1/vendors/:vendorId/orders/:id/status advances order to PREPARING", async () => {
    const res = await request(ctx.http)
      .patch(`/api/v1/vendors/${vendorId}/orders/${orderId}/status`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ status: "PREPARING" })
      .expect(200);

    expect(res.body.status).toBe("PREPARING");
  });

  it("vendor status endpoint rejects backward and dispatch-owned transitions with 409", async () => {
    for (const status of ["CONFIRMED", "DELIVERED", "IN_TRANSIT"]) {
      await request(ctx.http)
        .patch(`/api/v1/vendors/${vendorId}/orders/${orderId}/status`)
        .set("Authorization", `Bearer ${owner.token}`)
        .send({ status })
        .expect(409);
    }
  });

  it("GET /api/v1/orders/me returns buyer order history with immutable line snapshots", async () => {
    const res = await request(ctx.http).get("/api/v1/orders/me").set("Authorization", `Bearer ${buyer.token}`).expect(200);

    const order = res.body.find((o: any) => o.id === orderId);
    expect(order).toBeDefined();
    expect(order.lineSnapshots.length).toBe(1);
    expect(order.lineSnapshots[0].name).toBe("Fried Rice & Chicken");
    expect(order.lineSnapshots[0].unitPriceKobo).toBe(220000);
  });
});
