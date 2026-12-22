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
} from "./helpers/e2e";

describe("Admin Operations & Order In-App Messaging E2E", () => {
  let ctx: E2E;
  let app: any;
  let adminToken: string;
  let buyerToken: string;
  let outsiderToken: string;
  let runnerToken: string;
  let buyerId: string;
  let runnerAccountId: string;
  let orderId: string;

  beforeAll(async () => {
    ctx = await setupE2E();
    app = ctx.app;
    const admin = await registerAdmin(ctx);
    adminToken = admin.token;
    const buyer = await registerUser(ctx, "buyer.chat", "Chat Buyer");
    buyerToken = buyer.token;
    buyerId = buyer.id;
    outsiderToken = (await registerUser(ctx, "outsider.chat", "Intruder User")).token;
    const owner = await registerUser(ctx, "vendor.chat", "Store Owner");
    const storeId = (await createApprovedVendor(ctx, owner.token, adminToken)).id;
    const itemId = await addCatalogItem(ctx, owner.token, storeId, "Jollof Rice & Beef", 250000);
    const runner = await createRunner(ctx, adminToken, "runner.chat", { fullName: "Chat Runner" });
    runnerToken = runner.token;
    runnerAccountId = runner.id;

    const order = await placeOrder(ctx, buyerToken, {
      vendorId: storeId,
      serviceType: "FOOD_AND_DRINKS",
      items: [{ catalogItemId: itemId, quantity: 1 }],
      dropoff: dropoff(ctx, "Danfodio Hall Room 102"),
    });
    orderId = order.id;

    await request(app.getHttpServer())
      .post(`/api/v1/orders/${orderId}/simulate-payment`)
      .set("Authorization", `Bearer ${buyerToken}`)
      .expect(200);

    // Vendor marks the order ready, which starts dispatch; the runner claims the offer.
    await request(app.getHttpServer())
      .patch(`/api/v1/vendors/${storeId}/orders/${orderId}/status`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ status: "READY_FOR_PICKUP" })
      .expect(200);
    const offers = await request(app.getHttpServer())
      .get("/api/v1/dispatch/offers/me")
      .set("Authorization", `Bearer ${runnerToken}`)
      .expect(200);
    expect(offers.body.length).toBe(1);
    await request(app.getHttpServer())
      .post(`/api/v1/dispatch/offers/${offers.body[0].offerId}/claim`)
      .set("Authorization", `Bearer ${runnerToken}`)
      .expect(200);
  }, 60000);

  afterAll(() => teardownE2E(ctx));

  describe("Super Admin Operations & Security RBAC", () => {
    it("rejects unauthorized access without token with 401", async () => {
      await request(app.getHttpServer()).get("/api/v1/admin/stats").expect(401);
    });

    it("rejects non-admin users with 403 Forbidden", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/admin/stats")
        .set("Authorization", `Bearer ${buyerToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .get("/api/v1/admin/audit-logs")
        .set("Authorization", `Bearer ${buyerToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .get("/api/v1/admin/pending/runners")
        .set("Authorization", `Bearer ${buyerToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .get("/api/v1/admin/pending/vendors")
        .set("Authorization", `Bearer ${buyerToken}`)
        .expect(403);
    });

    it("allows Super Admin to view platform dashboard stats", async () => {
      const res = await request(app.getHttpServer())
        .get("/api/v1/admin/stats")
        .set("Authorization", `Bearer ${adminToken}`)
        .expect(200);

      expect(res.body).toHaveProperty("campusesCount");
      expect(res.body).toHaveProperty("vendorsCount");
      expect(res.body).toHaveProperty("approvedRunnersCount");
      expect(res.body).toHaveProperty("totalOrdersCount");
      expect(res.body).toHaveProperty("totalGmvKobo");
      expect(typeof res.body.campusesCount).toBe("number");
      expect(typeof res.body.totalGmvKobo).toBe("number");
    });

    it("allows Super Admin to view paginated audit logs", async () => {
      const res = await request(app.getHttpServer())
        .get("/api/v1/admin/audit-logs?page=1&limit=10")
        .set("Authorization", `Bearer ${adminToken}`)
        .expect(200);

      expect(res.body).toHaveProperty("data");
      expect(res.body).toHaveProperty("total");
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(typeof res.body.total).toBe("number");
    });

    it("allows Super Admin to view pending verification queues", async () => {
      const runnersRes = await request(app.getHttpServer())
        .get("/api/v1/admin/pending/runners")
        .set("Authorization", `Bearer ${adminToken}`)
        .expect(200);

      expect(Array.isArray(runnersRes.body)).toBe(true);

      const vendorsRes = await request(app.getHttpServer())
        .get("/api/v1/admin/pending/vendors")
        .set("Authorization", `Bearer ${adminToken}`)
        .expect(200);

      expect(Array.isArray(vendorsRes.body)).toBe(true);
    });
  });

  describe("In-App Order Messaging & Access Control", () => {
    it("allows buyer to send a message to the order channel", async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/orders/${orderId}/messages`)
        .set("Authorization", `Bearer ${buyerToken}`)
        .send({
          messageText: "Please make the stew mild, thank you!",
        })
        .expect(201);

      expect(res.body.orderId).toBe(orderId);
      expect(res.body.sender.id).toBe(buyerId);
      expect(res.body.senderRole).toBe("buyer");
      expect(res.body.messageText).toBe("Please make the stew mild, thank you!");
    });

    it("allows assigned runner to send a message to the order channel", async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/orders/${orderId}/messages`)
        .set("Authorization", `Bearer ${runnerToken}`)
        .send({
          messageText: "Got it! I am at the restaurant now waiting for pickup.",
        })
        .expect(201);

      expect(res.body.orderId).toBe(orderId);
      expect(res.body.sender.id).toBe(runnerAccountId);
      expect(res.body.senderRole).toBe("runner");
      expect(res.body.messageText).toBe("Got it! I am at the restaurant now waiting for pickup.");
    });

    it("allows participants to retrieve message history", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/orders/${orderId}/messages`)
        .set("Authorization", `Bearer ${buyerToken}`)
        .expect(200);

      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBe(2);
      expect(res.body[0].messageText).toBe("Please make the stew mild, thank you!");
      expect(res.body[1].messageText).toBe("Got it! I am at the restaurant now waiting for pickup.");
    });

    it("rejects unauthorized outsider trying to send or read messages with 403", async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/orders/${orderId}/messages`)
        .set("Authorization", `Bearer ${outsiderToken}`)
        .send({
          messageText: "I am an outsider eavesdropping",
        })
        .expect(403);

      await request(app.getHttpServer())
        .get(`/api/v1/orders/${orderId}/messages`)
        .set("Authorization", `Bearer ${outsiderToken}`)
        .expect(403);
    });

    it("rejects requests for non-existent orders with 404", async () => {
      const randomOrderId = "00000000-0000-0000-0000-000000000000";
      await request(app.getHttpServer())
        .get(`/api/v1/orders/${randomOrderId}/messages`)
        .set("Authorization", `Bearer ${buyerToken}`)
        .expect(404);
    });
  });
});
