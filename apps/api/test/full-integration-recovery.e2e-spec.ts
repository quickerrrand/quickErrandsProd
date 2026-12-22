import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import {
  ADMIN_REASON,
  addCatalogItem,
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
  TestUser,
  vendorPayload,
} from "./helpers/e2e";

/** End-to-end walk through every actor using only fixtures this suite creates (no seed demo accounts or slugs). */
describe("QuickErrand — Full-System Integration & Functional Recovery E2E", () => {
  let ctx: E2E;
  let admin: TestUser;
  let buyer: TestUser;
  let owner: TestUser;
  let runner: TestUser;
  let vendorId: string;
  let vendorSlug: string;
  let jollofId: string;
  let groceryVendorId: string;
  let groceryItemId: string;
  let manualOrderId: string;

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    ctx = await setupE2E();
    admin = await registerAdmin(ctx);
    buyer = await registerUser(ctx, "buyer.full", "Full Buyer");
    owner = await registerUser(ctx, "vendor.full", "Mama Iya");
    ({ id: vendorId, slug: vendorSlug } = await createApprovedVendor(ctx, owner.token, admin.token, { name: `Mama Iya ${Date.now()}` }));
    jollofId = await addCatalogItem(ctx, owner.token, vendorId, "Jollof Rice with Fried Chicken", 250000);
    groceryVendorId = (
      await createApprovedVendor(ctx, owner.token, admin.token, { name: `Fresh Mart ${Date.now()}`, category: "GROCERIES_AND_SHOPS" })
    ).id;
    groceryItemId = await addCatalogItem(ctx, owner.token, groceryVendorId, "Provision Basket", 400000);
    runner = await createRunner(ctx, admin.token, "runner.full", { fullName: "Full Runner" });
  }, 90000);

  afterAll(() => teardownE2E(ctx));

  describe("Scenario A: Guest Access & Authentication Enforcement", () => {
    it("rejects unauthenticated quotes and order placement with 401", async () => {
      await request(ctx.http).post("/api/v1/orders/quote").send({}).expect(401);
      await request(ctx.http).post("/api/v1/orders").send({}).expect(401);
    });

    it("rejects unauthenticated buyer order history retrieval with 401", async () => {
      await request(ctx.http).get("/api/v1/orders/me").expect(401);
    });

    it("rejects unauthenticated access to vendor order list with 401", async () => {
      await request(ctx.http).get(`/api/v1/vendors/${vendorId}/orders`).expect(401);
    });

    it("rejects unauthenticated admin endpoints with 401 and non-admins with 403", async () => {
      await request(ctx.http).get("/api/v1/admin/pending/vendors").expect(401);
      await request(ctx.http).get("/api/v1/admin/pending/vendors").set(auth(buyer.token)).expect(403);
    });

    it("allows public guest access to approved vendors and their catalog (by id or slug)", async () => {
      const list = await request(ctx.http).get(`/api/v1/campuses/${ctx.campus.id}/vendors`).expect(200);
      expect(list.body.map((v: any) => v.id)).toContain(vendorId);

      const detail = await request(ctx.http).get(`/api/v1/vendors/${vendorSlug}`).expect(200);
      expect(detail.body.id).toBe(vendorId);

      const catalog = await request(ctx.http).get(`/api/v1/vendors/${vendorSlug}/catalog`).expect(200);
      expect(catalog.body.map((i: any) => i.id)).toContain(jollofId);
    });

    it("does not issue the refresh token in the JSON body (HttpOnly cookie only)", async () => {
      const res = await request(ctx.http)
        .post("/api/v1/auth/login")
        .send({ identifier: buyer.email, password: "E2ePassword123!" })
        .expect(200);
      expect(res.body.accessToken).toBeDefined();
      expect(res.body.refreshToken).toBeUndefined();
      const cookie = String(res.headers["set-cookie"] ?? "");
      expect(cookie).toMatch(/quickerrand_refresh_token=/);
      expect(cookie).toMatch(/HttpOnly/i);
    });

    it("rejects registration without terms acceptance or by a minor", async () => {
      const base = {
        email: `minor.${Date.now()}@e2e.quickerrand.test`,
        phone: "+2348011112222",
        password: "E2ePassword123!",
        fullName: "Young Person",
        acceptedTermsVersion: "2026-01",
      };
      const sixteen = new Date(Date.now() - 16.5 * 365.25 * 24 * 3600_000).toISOString().slice(0, 10);
      await request(ctx.http).post("/api/v1/auth/register").send({ ...base, dateOfBirth: sixteen }).expect(400);
      const { acceptedTermsVersion: _t, ...noTerms } = base;
      await request(ctx.http).post("/api/v1/auth/register").send({ ...noTerms, dateOfBirth: "2000-01-01" }).expect(400);
    });
  });

  describe("Scenario B: Buyer → Vendor Order Synchronization", () => {
    let placedOrderId: string;

    it("rejects client-supplied prices and vendor slugs on the quote", async () => {
      await quote(ctx, buyer.token, {
        vendorId,
        serviceType: "FOOD_AND_DRINKS",
        items: [{ name: "Jollof Rice", quantity: 1, unitPriceKobo: 1 }],
        dropoff: dropoff(ctx),
      }).expect(400);
      await quote(ctx, buyer.token, {
        vendorId: vendorSlug,
        serviceType: "FOOD_AND_DRINKS",
        items: [{ catalogItemId: jollofId, quantity: 1 }],
        dropoff: dropoff(ctx),
      }).expect(400);
    });

    it("buyer creates an express order priced from the catalog", async () => {
      const order = await placeOrder(ctx, buyer.token, {
        vendorId,
        serviceType: "FOOD_AND_DRINKS",
        items: [{ catalogItemId: jollofId, quantity: 2 }],
        tipKobo: 50000,
        dropoff: dropoff(ctx, "Danfodio Hall Room 4B"),
      });
      expect(order.vendorId).toBe(vendorId);
      expect(order.checkoutMode).toBe("EXPRESS");
      expect(order.subtotalKobo).toBe(500000);
      expect(order.tipKobo).toBe(50000);
      expect(order.status).toBe("AWAITING_PAYMENT");
      placedOrderId = order.id;
    });

    it("simulates payment confirmation as the buyer", async () => {
      const res = await request(ctx.http).post(`/api/v1/orders/${placedOrderId}/simulate-payment`).set(auth(buyer.token)).expect(200);
      expect(res.body.paymentIntent.status).toBe("PAID");
      expect(res.body.status).toBe("CONFIRMED");
    });

    it("vendor fetches vendor orders and observes the newly placed buyer order", async () => {
      const res = await request(ctx.http).get(`/api/v1/vendors/${vendorId}/orders`).set(auth(owner.token)).expect(200);
      const found = res.body.find((o: any) => o.id === placedOrderId);
      expect(found).toBeDefined();
      expect(found.status).toBe("CONFIRMED");
      expect(found.deliveryPin).toBeUndefined();
    });

    it("vendor advances order status to PREPARING but may never mark it DELIVERED", async () => {
      const res = await request(ctx.http)
        .patch(`/api/v1/vendors/${vendorId}/orders/${placedOrderId}/status`)
        .set(auth(owner.token))
        .send({ status: "PREPARING" })
        .expect(200);
      expect(res.body.status).toBe("PREPARING");

      await request(ctx.http)
        .patch(`/api/v1/vendors/${vendorId}/orders/${placedOrderId}/status`)
        .set(auth(owner.token))
        .send({ status: "DELIVERED" })
        .expect(409);
    });

    it("buyer retrieves order details and observes updated PREPARING status", async () => {
      const res = await request(ctx.http).get(`/api/v1/orders/${placedOrderId}`).set(auth(buyer.token)).expect(200);
      expect(res.body.status).toBe("PREPARING");
    });
  });

  describe("Scenario C: Vendor Catalog → Storefront Synchronization", () => {
    let newItemId: string;
    const testItemName = `Suya Platter Special ${Date.now()}`;

    it("vendor adds new item via vendor owner token", async () => {
      newItemId = await addCatalogItem(ctx, owner.token, vendorId, testItemName, 300000);
    });

    it("public buyer catalog query reflects the newly added item", async () => {
      const res = await request(ctx.http).get(`/api/v1/vendors/${vendorId}/catalog`).expect(200);
      const item = res.body.find((i: any) => i.id === newItemId);
      expect(item.name).toBe(testItemName);
      expect(item.priceKobo).toBe(300000);
    });

    it("vendor toggles availability to false", async () => {
      const res = await request(ctx.http)
        .patch(`/api/v1/vendors/${vendorId}/catalog/items/${newItemId}`)
        .set(auth(owner.token))
        .send({ isAvailable: false })
        .expect(200);
      expect(res.body.isAvailable).toBe(false);
    });

    it("public buyer catalog omits unavailable item and it cannot be quoted", async () => {
      const res = await request(ctx.http).get(`/api/v1/vendors/${vendorId}/catalog`).expect(200);
      expect(res.body.find((i: any) => i.id === newItemId)).toBeUndefined();
      const q = await quote(ctx, buyer.token, {
        vendorId,
        serviceType: "FOOD_AND_DRINKS",
        items: [{ catalogItemId: newItemId, quantity: 1 }],
        dropoff: dropoff(ctx),
      });
      expect(q.status).toBeGreaterThanOrEqual(400);
      expect(q.status).toBeLessThan(500);
    });
  });

  describe("Scenario D: Vendor Application → Super Admin Approval", () => {
    let applicant: TestUser;
    let newVendorId: string;

    it("new user registers and submits vendor application (PENDING)", async () => {
      applicant = await registerUser(ctx, "vendor.applicant", "Halima Bello");
      const res = await request(ctx.http)
        .post("/api/v1/vendors")
        .set(auth(applicant.token))
        .send(vendorPayload(ctx, { name: `Halima's Fresh Juices ${Date.now()}` }))
        .expect(201);
      expect(res.body.status).toBe("PENDING");
      expect(res.body.isVerified).toBe(false);
      newVendorId = res.body.id;
    });

    it("a pending vendor cannot be ordered from", async () => {
      const itemId = await addCatalogItem(ctx, applicant.token, newVendorId, "Orange Juice", 50000);
      await quote(ctx, buyer.token, {
        vendorId: newVendorId,
        serviceType: "FOOD_AND_DRINKS",
        items: [{ catalogItemId: itemId, quantity: 1 }],
        dropoff: dropoff(ctx),
      }).expect(403);
    });

    it("super admin views pending vendors and finds the applicant", async () => {
      const res = await request(ctx.http).get("/api/v1/admin/pending/vendors").set(auth(admin.token)).expect(200);
      expect(res.body.find((v: any) => v.id === newVendorId)).toBeDefined();
    });

    it("super admin approval requires a reason code and note", async () => {
      await request(ctx.http)
        .patch(`/api/v1/admin/vendors/${newVendorId}/status`)
        .set(auth(admin.token))
        .send({ status: "APPROVED", reasonCode: "VERIFICATION_PASSED" })
        .expect(400);
      const res = await request(ctx.http)
        .patch(`/api/v1/admin/vendors/${newVendorId}/status`)
        .set(auth(admin.token))
        .send({ status: "APPROVED", ...ADMIN_REASON })
        .expect(200);
      expect(res.body.status).toBe("APPROVED");
      expect(res.body.isVerified).toBe(true);
    });

    it("vendor approval is recorded in admin audit logs with actor and reason", async () => {
      const res = await request(ctx.http).get("/api/v1/admin/audit-logs?resourceType=VENDOR&limit=100").set(auth(admin.token)).expect(200);
      const log = res.body.data.find((l: any) => l.action === "VENDOR_STATUS_APPROVED" && l.resourceId === newVendorId);
      expect(log).toBeDefined();
      expect(log.actor.id).toBe(admin.id);
      expect(log.reasonCode).toBe(ADMIN_REASON.reasonCode);
      expect(log.note).toBe(ADMIN_REASON.note);
    });
  });

  describe("Scenario E: Runner Application → Super Admin Approval → Gas Eligibility", () => {
    let applicant: TestUser;
    let newRunnerId: string;

    it("new user registers and applies to become a runner", async () => {
      applicant = await registerUser(ctx, "runner.applicant", "Musa Danladi");
      const res = await request(ctx.http)
        .post("/api/v1/runners/onboard")
        .set(auth(applicant.token))
        .send({ campusId: ctx.campus.id, vehicleType: "BICYCLE", studentIdUrl: "runners/student_id_u20cs1050.pdf" })
        .expect(201);
      expect(res.body.status).toBe("PENDING_REVIEW");
      expect(res.body.isGasEligible).toBe(false);
      newRunnerId = res.body.id;
    });

    it("super admin sees runner in pending queue without identity document keys", async () => {
      const res = await request(ctx.http).get("/api/v1/admin/pending/runners").set(auth(admin.token)).expect(200);
      const pending = res.body.find((r: any) => r.id === newRunnerId);
      expect(pending).toBeDefined();
      expect(pending.hasStudentIdDocument).toBe(true);
      expect(pending.studentIdUrl).toBeUndefined();
    });

    it("super admin approves runner status (gas eligibility must stay false by default)", async () => {
      const res = await request(ctx.http)
        .patch(`/api/v1/admin/runners/${newRunnerId}/status`)
        .set(auth(admin.token))
        .send({ status: "APPROVED", ...ADMIN_REASON })
        .expect(200);
      expect(res.body.status).toBe("APPROVED");
      // Safety Invariant: Gas runner signup interest is NOT qualification.
      expect(res.body.isGasEligible).toBe(false);
      expect(res.body.eligibleServices).not.toContain("COOKING_GAS");
    });

    it("super admin grants explicit, evidence-backed, expiring gas eligibility", async () => {
      const res = await request(ctx.http)
        .put(`/api/v1/admin/runners/${newRunnerId}/eligibility`)
        .set(auth(admin.token))
        .send({
          services: ["FOOD_AND_DRINKS"],
          gas: { evidenceKey: `GAS_EVIDENCE/${admin.id}/training.pdf`, expiresAt: new Date(Date.now() + 30 * 86400_000).toISOString() },
          ...ADMIN_REASON,
        })
        .expect(200);
      expect(res.body.isGasEligible).toBe(true);
      expect(res.body.eligibleServices).toContain("COOKING_GAS");
    });
  });

  describe("Scenario F: Runner Shift Status & Location Heartbeat", () => {
    it("runner emits live location heartbeat", async () => {
      const res = await request(ctx.http)
        .post("/api/v1/runners/me/location")
        .set(auth(runner.token))
        .send({ latitude: ctx.campus.lat + 0.001, longitude: ctx.campus.lng })
        .expect(200);
      expect(res.body).toHaveProperty("success", true);
    });

    it("runner toggles shift off and back online", async () => {
      await request(ctx.http).patch("/api/v1/runners/me/status").set(auth(runner.token)).send({ isOnline: false }).expect(200);
      const res = await request(ctx.http).patch("/api/v1/runners/me/status").set(auth(runner.token)).send({ isOnline: true }).expect(200);
      expect(res.body.isOnline).toBe(true);
    });
  });

  describe("Scenario G: Price Revision Flow (Manual Confirmation)", () => {
    it("buyer creates manual confirmation order at a grocery store", async () => {
      const order = await placeOrder(ctx, buyer.token, {
        vendorId: groceryVendorId,
        serviceType: "GROCERIES_AND_SHOPS",
        items: [{ catalogItemId: groceryItemId, quantity: 1 }],
        dropoff: dropoff(ctx, "Ribadu Hall Block C"),
      });
      expect(order.checkoutMode).toBe("MANUAL");
      expect(order.status).toBe("AWAITING_VENDOR_CONFIRMATION");
      manualOrderId = order.id;
    });

    it("cannot be paid before the vendor confirms", async () => {
      await request(ctx.http).post(`/api/v1/orders/${manualOrderId}/simulate-payment`).set(auth(buyer.token)).expect(409);
    });

    it("vendor proposes a line-level price revision", async () => {
      const order = await request(ctx.http).get(`/api/v1/orders/${manualOrderId}`).set(auth(buyer.token)).expect(200);
      const res = await request(ctx.http)
        .post(`/api/v1/vendors/${groceryVendorId}/orders/${manualOrderId}/revise-price`)
        .set(auth(owner.token))
        .send({ lines: [{ lineId: order.body.lineSnapshots[0].id, unitPriceKobo: 450000, quantity: 1 }], reason: "Added item weight difference" })
        .expect(200);
      expect(res.body.status).toBe("PRICE_REVISION_REQUESTED");
      expect(res.body.subtotalKobo).toBe(450000);
    });

    it("only the buyer may accept; acceptance advances to AWAITING_PAYMENT", async () => {
      await request(ctx.http).post(`/api/v1/orders/${manualOrderId}/confirm-price`).set(auth(owner.token)).send({ approved: true }).expect(403);
      const res = await request(ctx.http)
        .post(`/api/v1/orders/${manualOrderId}/confirm-price`)
        .set(auth(buyer.token))
        .send({ approved: true })
        .expect(200);
      expect(res.body.status).toBe("AWAITING_PAYMENT");
    });
  });

  describe("Scenario H: Vendor Menu Creation & Buyer Storefront Sync", () => {
    let newCatalogItemId: string;

    it("vendor creates a new menu item on the backend", async () => {
      const res = await request(ctx.http)
        .post(`/api/v1/vendors/${vendorId}/catalog/items`)
        .set(auth(owner.token))
        .send({ name: "Fresh Egusi Soup with Goat Meat", priceKobo: 350000, isAvailable: true })
        .expect(201);
      expect(res.body.priceKobo).toBe(350000);
      expect(res.body.isAvailable).toBe(true);
      newCatalogItemId = res.body.id;
    });

    it("buyer resolves vendor profile and catalog via its slug", async () => {
      const profile = await request(ctx.http).get(`/api/v1/vendors/${vendorSlug}`).expect(200);
      expect(profile.body.id).toBe(vendorId);
      const catalog = await request(ctx.http).get(`/api/v1/vendors/${vendorSlug}/catalog`).expect(200);
      const found = catalog.body.find((item: any) => item.id === newCatalogItemId);
      expect(found.name).toBe("Fresh Egusi Soup with Goat Meat");
      expect(found.priceKobo).toBe(350000);
    });
  });

  describe("Scenario I: Payment Simulation Idempotency & Safety", () => {
    it("refuses simulated payment from someone other than the buyer", async () => {
      await request(ctx.http).post(`/api/v1/orders/${manualOrderId}/simulate-payment`).set(auth(owner.token)).expect(403);
    });

    it("simulates payment successfully on payable order", async () => {
      const res = await request(ctx.http).post(`/api/v1/orders/${manualOrderId}/simulate-payment`).set(auth(buyer.token)).expect(200);
      expect(res.body.status).toBe("CONFIRMED");
      expect(res.body.paymentIntent.status).toBe("PAID");
      expect(res.body.paymentIntent.amountKobo).toBe(res.body.totalKobo);
    });

    it("handles duplicate payment simulation idempotently", async () => {
      const res = await request(ctx.http).post(`/api/v1/orders/${manualOrderId}/simulate-payment`).set(auth(buyer.token)).expect(200);
      expect(res.body.status).toBe("CONFIRMED");
      expect(res.body.paymentIntent.status).toBe("PAID");
    });
  });

  describe("Scenario J: Vendor Status Transition Idempotency", () => {
    const setStatus = (status: string) =>
      request(ctx.http)
        .patch(`/api/v1/vendors/${groceryVendorId}/orders/${manualOrderId}/status`)
        .set(auth(owner.token))
        .send({ status });

    it("transitions order status to PACKING", async () => {
      expect((await setStatus("PACKING").expect(200)).body.status).toBe("PACKING");
    });

    it("handles duplicate transition to PACKING idempotently", async () => {
      expect((await setStatus("PACKING").expect(200)).body.status).toBe("PACKING");
    });

    it("advances order to READY_FOR_PICKUP and starts dispatch", async () => {
      expect((await setStatus("READY_FOR_PICKUP").expect(200)).body.status).toBe("READY_FOR_PICKUP");
      const offers = await request(ctx.http).get("/api/v1/dispatch/offers/me").set(auth(runner.token)).expect(200);
      expect(offers.body.length).toBeGreaterThan(0);
    });
  });
});
