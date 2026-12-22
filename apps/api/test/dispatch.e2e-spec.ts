import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import {
  addCatalogItem,
  createApprovedVendor,
  createRunner,
  dropoff,
  E2E,
  placeOrder,
  registerAdmin,
  registerUser,
  setupE2E,
  teardownE2E,
  TestRunner,
  TestUser,
} from "./helpers/e2e";

describe("Dispatch Engine, Atomic Matching & PIN Verification E2E", () => {
  let ctx: E2E;
  let buyer: TestUser;
  let owner: TestUser;
  let runner1: TestRunner;
  let runner2: TestRunner;
  let vendorId: string;
  let catalogItemId: string;
  let orderId: string;
  let jobId: string;
  let offerId: string;
  let runner2OfferId: string | undefined;
  let pickupPin: string;

  beforeAll(async () => {
    ctx = await setupE2E();
    const admin = await registerAdmin(ctx);
    buyer = await registerUser(ctx, "dispatch.buyer", "Khadija Mustapha");
    owner = await registerUser(ctx, "dispatch.vendor", "Mama Chidi");
    vendorId = (await createApprovedVendor(ctx, owner.token, admin.token)).id;
    catalogItemId = await addCatalogItem(ctx, owner.token, vendorId, "Catfish Pepper Soup", 300000);
    runner1 = await createRunner(ctx, admin.token, "runner.one", { fullName: "Runner Ibrahim", dLat: 0.001, dLng: 0.001 });
    runner2 = await createRunner(ctx, admin.token, "runner.two", { fullName: "Runner Sani", dLat: 0.002, dLng: -0.001 });
  }, 60000);

  afterAll(() => teardownE2E(ctx));

  const orderView = (token: string) => request(ctx.http).get(`/api/v1/orders/${orderId}`).set("Authorization", `Bearer ${token}`);
  const offersFor = async (r: TestRunner) =>
    (await request(ctx.http).get("/api/v1/dispatch/offers/me").set("Authorization", `Bearer ${r.token}`).expect(200)).body;

  it("Step 1: Buyer creates order and simulates payment", async () => {
    const order = await placeOrder(ctx, buyer.token, {
      vendorId,
      serviceType: "FOOD_AND_DRINKS",
      items: [{ catalogItemId, quantity: 1 }],
      dropoff: dropoff(ctx, "Ribadu Hall Room 4"),
    });
    orderId = order.id;

    const paid = await request(ctx.http)
      .post(`/api/v1/orders/${orderId}/simulate-payment`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .expect(200);
    expect(paid.body.status).toBe("CONFIRMED");
  });

  it("Step 2a: dispatch cannot start before the vendor marks the order ready, nor by the buyer", async () => {
    await request(ctx.http).post(`/api/v1/dispatch/orders/${orderId}/initiate`).set("Authorization", `Bearer ${buyer.token}`).expect(403);
    await request(ctx.http).post(`/api/v1/dispatch/orders/${orderId}/initiate`).set("Authorization", `Bearer ${owner.token}`).expect(400);
  });

  it("Step 2b: vendor marking READY_FOR_PICKUP starts dispatch with offers to nearby eligible runners", async () => {
    const ready = await request(ctx.http)
      .patch(`/api/v1/vendors/${vendorId}/orders/${orderId}/status`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ status: "READY_FOR_PICKUP" })
      .expect(200);
    expect(ready.body.status).toBe("READY_FOR_PICKUP");

    // Idempotent re-initiate by the vendor returns the same job and never exposes PINs.
    const res = await request(ctx.http)
      .post(`/api/v1/dispatch/orders/${orderId}/initiate`)
      .set("Authorization", `Bearer ${owner.token}`)
      .expect(201);
    expect(res.body.offers.length).toBe(2);
    expect(res.body.pickupPin).toBeUndefined();
    expect(res.body.deliveryPin).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toMatch(/PinHash|pinNonce/);
    jobId = res.body.job.id;

    const [r1Offer] = await offersFor(runner1);
    const r2Offers = await offersFor(runner2);
    expect(r1Offer.jobId).toBe(jobId);
    // Offers carry only pickup landmark, distance and pay until accepted.
    expect(r1Offer.pickupLandmark).toBeDefined();
    expect(r1Offer.estimatedEarningsKobo).toBeGreaterThan(0);
    expect(JSON.stringify(r1Offer)).not.toMatch(/Ribadu Hall|dropoff|buyer/i);
    offerId = r1Offer.offerId;
    runner2OfferId = r2Offers.find((o: any) => o.jobId === jobId)?.offerId;
    expect(runner2OfferId).toBeDefined();
  });

  it("Step 2c: only the buyer sees the delivery PIN", async () => {
    const buyerView = await orderView(buyer.token).expect(200);
    expect(buyerView.body.deliveryPin).toMatch(/^\d{4}$/);
    expect(buyerView.body.pickupPin).toBeUndefined();

    const vendorView = await orderView(owner.token).expect(200);
    expect(vendorView.body.deliveryPin).toBeUndefined();

    const vendorJob = await request(ctx.http)
      .get(`/api/v1/dispatch/orders/${orderId}/job`)
      .set("Authorization", `Bearer ${owner.token}`)
      .expect(200);
    expect(vendorJob.body.deliveryPin).toBeUndefined();
    expect(vendorJob.body.pickupPin).toBeUndefined();
  });

  it("Step 3: Runner 1 claims offer atomically and becomes assigned runner", async () => {
    const res = await request(ctx.http)
      .post(`/api/v1/dispatch/offers/${offerId}/claim`)
      .set("Authorization", `Bearer ${runner1.token}`)
      .expect(200);

    expect(res.body.assignment.status).toBe("ACCEPTED");
    expect(res.body.job.jobStatus).toBe("RUNNER_ASSIGNED");
    expect(res.body.job.pickupPin).toMatch(/^\d{4}$/);
    expect(res.body.job.deliveryPin).toBeUndefined();
    pickupPin = res.body.job.pickupPin;

    const orderRes = await orderView(buyer.token).expect(200);
    expect(orderRes.body.status).toBe("RUNNER_ASSIGNED");
    expect(orderRes.body.runner.name).toBe("Runner I.");
  });

  it("Step 4: Atomic Single-Winner Invariant rejects re-claiming with 409 Conflict", async () => {
    await request(ctx.http).post(`/api/v1/dispatch/offers/${offerId}/claim`).set("Authorization", `Bearer ${runner1.token}`).expect(409);
    await request(ctx.http).post(`/api/v1/dispatch/offers/${runner2OfferId}/claim`).set("Authorization", `Bearer ${runner2.token}`).expect(409);
    // A runner cannot claim someone else's offer.
    await request(ctx.http).post(`/api/v1/dispatch/offers/${offerId}/claim`).set("Authorization", `Bearer ${runner2.token}`).expect(403);
  });

  it("Step 5: vendor confirms pickup at the counter with the runner's pickup PIN", async () => {
    // For vendor orders the runner cannot self-confirm pickup.
    await request(ctx.http)
      .post(`/api/v1/dispatch/jobs/${jobId}/verify-pickup`)
      .set("Authorization", `Bearer ${runner1.token}`)
      .send({ pin: pickupPin })
      .expect(409);

    const res = await request(ctx.http)
      .post(`/api/v1/vendors/${vendorId}/orders/${orderId}/handover`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ pin: pickupPin })
      .expect(200);
    expect(res.body.status).toBe("IN_TRANSIT");

    const orderRes = await orderView(buyer.token).expect(200);
    expect(orderRes.body.status).toBe("IN_TRANSIT");
  });

  it("Step 6: wrong delivery PIN is rejected; buyer's PIN completes delivery", async () => {
    const buyerView = await orderView(buyer.token).expect(200);
    const deliveryPin: string = buyerView.body.deliveryPin;
    const wrong = deliveryPin === "0000" ? "1111" : "0000";

    await request(ctx.http)
      .post(`/api/v1/dispatch/jobs/${jobId}/verify-delivery`)
      .set("Authorization", `Bearer ${runner1.token}`)
      .send({ pin: wrong })
      .expect(400);
    // Another runner cannot complete this job even with the right PIN.
    await request(ctx.http)
      .post(`/api/v1/dispatch/jobs/${jobId}/verify-delivery`)
      .set("Authorization", `Bearer ${runner2.token}`)
      .send({ pin: deliveryPin })
      .expect(403);

    const res = await request(ctx.http)
      .post(`/api/v1/dispatch/jobs/${jobId}/verify-delivery`)
      .set("Authorization", `Bearer ${runner1.token}`)
      .send({ pin: deliveryPin })
      .expect(200);
    expect(res.body.success).toBe(true);

    const orderRes = await orderView(buyer.token).expect(200);
    expect(orderRes.body.status).toBe("DELIVERED");
  });
});
