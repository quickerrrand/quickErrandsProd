import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { GlobalExceptionFilter } from "../src/common/filters/http-exception.filter";

describe("QuickErrand — Full-System Integration & Functional Recovery E2E", () => {
  let app: INestApplication;
  let campusId: string;
  let adminToken: string;
  let buyerToken: string;
  let buyerId: string;
  let vendorOwnerToken: string;
  let vendorId: string;
  let runnerToken: string;
  let runnerId: string;
  let manualOrderId: string;

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.DB_PORT = "5433";
    process.env.DB_PASSWORD = "postgres";
    process.env.JWT_SECRET = "super-secret-key-that-is-at-least-32-chars-long";

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.setGlobalPrefix("api/v1");
    await app.init();

    // Fetch Seed Campus
    const campusRes = await request(app.getHttpServer()).get("/api/v1/campuses");
    const campus = campusRes.body.find((c: any) => c.code === "ABU_SAMARU") || campusRes.body[0];
    campusId = campus.id;

    // Login Super Admin
    const adminLoginRes = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ identifier: "admin@quickerrand.app", password: "AdminPassword123!" });
    expect(adminLoginRes.status).toBe(200);
    adminToken = adminLoginRes.body.accessToken;

    // Login Seed Buyer
    const buyerLoginRes = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ identifier: "buyer@quickerrand.app", password: "Password123!" });
    expect(buyerLoginRes.status).toBe(200);
    buyerToken = buyerLoginRes.body.accessToken;
    buyerId = buyerLoginRes.body.user.id;

    // Login Seed Vendor Owner
    const vendorLoginRes = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ identifier: "vendor@quickerrand.app", password: "Password123!" });
    expect(vendorLoginRes.status).toBe(200);
    vendorOwnerToken = vendorLoginRes.body.accessToken;

    // Resolve Mama Iya Delicacies Vendor ID
    const mamaRes = await request(app.getHttpServer()).get("/api/v1/vendors/mama-iya-delicacies");
    expect(mamaRes.status).toBe(200);
    vendorId = mamaRes.body.id;

    // Login Seed Runner
    const runnerLoginRes = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ identifier: "runner@quickerrand.app", password: "Password123!" });
    expect(runnerLoginRes.status).toBe(200);
    runnerToken = runnerLoginRes.body.accessToken;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  describe("Scenario A: Guest Access & Authentication Enforcement", () => {
    it("rejects unauthenticated order placement with 401", async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/orders")
        .send({
          campusId,
          vendorId,
          serviceType: "FOOD_AND_DRINKS",
          checkoutMode: "EXPRESS",
          fulfillmentMode: "DELIVERY",
          pickupAddressText: "Mama Iya Kitchen",
          dropoffAddressText: "Danfodio Hall Room 12",
          pickupLatitude: 11.152,
          pickupLongitude: 7.649,
          dropoffLatitude: 11.154,
          dropoffLongitude: 7.646,
          packagingFeeKobo: 0,
          tipKobo: 0,
          items: [{ name: "Jollof Rice", quantity: 1, unitPriceKobo: 250000 }],
        });
      expect(res.status).toBe(401);
    });

    it("rejects unauthenticated buyer order history retrieval with 401", async () => {
      const res = await request(app.getHttpServer()).get("/api/v1/orders/buyer");
      expect(res.status).toBe(401);
    });

    it("rejects unauthenticated access to vendor order list with 401", async () => {
      const res = await request(app.getHttpServer()).get(`/api/v1/vendors/${vendorId}/orders`);
      expect(res.status).toBe(401);
    });

    it("rejects unauthenticated admin endpoints with 401", async () => {
      const res = await request(app.getHttpServer()).get("/api/v1/admin/pending/vendors");
      expect(res.status).toBe(401);
    });

    it("rejects authenticated non-admin user accessing admin endpoints with 403 Forbidden", async () => {
      const res = await request(app.getHttpServer())
        .get("/api/v1/admin/pending/vendors")
        .set("Authorization", `Bearer ${buyerToken}`);
      expect(res.status).toBe(403);
    });

    it("allows public guest access to marketplace vendors and catalog", async () => {
      const vendorListRes = await request(app.getHttpServer()).get(`/api/v1/campuses/${campusId}/vendors`);
      expect(vendorListRes.status).toBe(200);
      expect(Array.isArray(vendorListRes.body)).toBe(true);

      const vendorDetailRes = await request(app.getHttpServer()).get("/api/v1/vendors/mama-iya-delicacies");
      expect(vendorDetailRes.status).toBe(200);
      expect(vendorDetailRes.body.slug).toBe("mama-iya-delicacies");

      const catalogRes = await request(app.getHttpServer()).get("/api/v1/vendors/mama-iya-delicacies/catalog");
      expect(catalogRes.status).toBe(200);
      expect(Array.isArray(catalogRes.body)).toBe(true);
    });
  });

  describe("Scenario B: Buyer → Vendor Order Synchronization", () => {
    let placedOrderId: string;

    it("buyer creates database-persisted express order with dual ID resolution", async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/orders")
        .set("Authorization", `Bearer ${buyerToken}`)
        .send({
          campusId,
          vendorId: "mama-iya-delicacies", // Tests slug resolution on order creation
          serviceType: "FOOD_AND_DRINKS",
          checkoutMode: "EXPRESS",
          fulfillmentMode: "DELIVERY",
          pickupAddressText: "Samaru Food Court",
          dropoffAddressText: "Danfodio Hall Room 4B",
          pickupLatitude: 11.152,
          pickupLongitude: 7.649,
          dropoffLatitude: 11.154,
          dropoffLongitude: 7.646,
          packagingFeeKobo: 0,
          tipKobo: 50000,
          items: [{ name: "Jollof Rice with Fried Chicken", quantity: 2, unitPriceKobo: 250000 }],
        });

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty("id");
      expect(res.body.vendorId).toBe(vendorId);
      placedOrderId = res.body.id;
    });

    it("simulates payment confirmation on express order", async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/orders/${placedOrderId}/simulate-payment`)
        .set("Authorization", `Bearer ${buyerToken}`);
      expect(res.status).toBe(200);
      expect(res.body.paymentIntent.status).toBe("PAID");
      expect(res.body.order.status).toBe("CONFIRMED");
    });

    it("vendor fetches vendor orders and observes the newly placed buyer order", async () => {
      // Vendor queries via slug
      const res = await request(app.getHttpServer())
        .get("/api/v1/vendors/mama-iya-delicacies/orders")
        .set("Authorization", `Bearer ${vendorOwnerToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      const found = res.body.find((o: any) => o.id === placedOrderId);
      expect(found).toBeDefined();
      expect(found.buyerId).toBe(buyerId);
    });

    it("vendor advances order status to PREPARING", async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/orders/${placedOrderId}/status`)
        .set("Authorization", `Bearer ${vendorOwnerToken}`)
        .send({ status: "PREPARING" });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("PREPARING");
    });

    it("buyer retrieves order details and observes updated PREPARING status", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/orders/${placedOrderId}`)
        .set("Authorization", `Bearer ${buyerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("PREPARING");
    });
  });

  describe("Scenario C: Vendor Catalog → Storefront Synchronization", () => {
    let newItemId: string;
    const testItemName = `Suya Platter Special ${Date.now()}`;

    it("vendor adds new item via vendor owner token", async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/vendors/mama-iya-delicacies/catalog/items")
        .set("Authorization", `Bearer ${vendorOwnerToken}`)
        .send({
          name: testItemName,
          description: "Freshly grilled beef suya with onions and spicy pepper",
          priceKobo: 300000,
          imageUrl: "https://cdn.quickerrand.app/suya.png",
        });

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty("id");
      expect(res.body.name).toBe(testItemName);
      newItemId = res.body.id;
    });

    it("public buyer catalog query reflects the newly added item", async () => {
      const res = await request(app.getHttpServer()).get("/api/v1/vendors/mama-iya-delicacies/catalog");
      expect(res.status).toBe(200);
      const item = res.body.find((i: any) => i.id === newItemId);
      expect(item).toBeDefined();
      expect(item.name).toBe(testItemName);
      expect(item.priceKobo).toBe(300000);
    });

    it("vendor toggles availability to false", async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/vendors/mama-iya-delicacies/catalog/items/${newItemId}`)
        .set("Authorization", `Bearer ${vendorOwnerToken}`)
        .send({ isAvailable: false });

      expect(res.status).toBe(200);
      expect(res.body.isAvailable).toBe(false);
    });

    it("public buyer catalog omits unavailable item by default", async () => {
      const res = await request(app.getHttpServer()).get("/api/v1/vendors/mama-iya-delicacies/catalog");
      expect(res.status).toBe(200);
      const item = res.body.find((i: any) => i.id === newItemId);
      expect(item).toBeUndefined();
    });
  });

  describe("Scenario D: Vendor Application → Super Admin Approval", () => {
    let applicantToken: string;
    let newVendorId: string;
    const applicantEmail = `vendor.applicant.${Date.now()}@abu.edu.ng`;

    it("new user registers and submits vendor application", async () => {
      const regRes = await request(app.getHttpServer())
        .post("/api/v1/auth/register")
        .send({
          email: applicantEmail,
          phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
          password: "ApplicantPassword123!",
          fullName: "Halima Bello",
        });
      expect(regRes.status).toBe(201);
      applicantToken = regRes.body.accessToken;

      const appRes = await request(app.getHttpServer())
        .post("/api/v1/vendors")
        .set("Authorization", `Bearer ${applicantToken}`)
        .send({
          campusId,
          name: "Halima's Fresh Juices",
          category: "FOOD_AND_DRINKS",
          description: "Fresh cold-pressed fruits and smoothies",
          addressText: "Kongo Campus Student Centre",
          latitude: 11.145,
          longitude: 7.652,
          phone: "+2348099887766",
        });

      expect(appRes.status).toBe(201);
      expect(appRes.body.isVerified).toBe(false);
      newVendorId = appRes.body.id;
    });

    it("super admin views pending vendors and finds the applicant", async () => {
      const res = await request(app.getHttpServer())
        .get("/api/v1/admin/pending/vendors")
        .set("Authorization", `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const pending = res.body.find((v: any) => v.id === newVendorId);
      expect(pending).toBeDefined();
      expect(pending.name).toBe("Halima's Fresh Juices");
    });

    it("super admin verifies and approves the vendor", async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/admin/vendors/${newVendorId}/verify`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ isVerified: true, note: "Documents verified by Ops" });

      expect(res.status).toBe(200);
      expect(res.body.isVerified).toBe(true);
    });

    it("verifies vendor approval is recorded in admin audit logs", async () => {
      const res = await request(app.getHttpServer())
        .get("/api/v1/admin/audit-logs")
        .set("Authorization", `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const logs = res.body.data || res.body;
      const log = logs.find((l: any) => l.action === "VENDOR_VERIFIED" && l.resourceId === newVendorId);
      expect(log).toBeDefined();
    });
  });

  describe("Scenario E: Runner Application → Super Admin Approval → Gas Eligibility", () => {
    let applicantToken: string;
    let newRunnerId: string;
    const applicantEmail = `runner.applicant.${Date.now()}@abu.edu.ng`;

    it("new user registers and applies to become a runner", async () => {
      const regRes = await request(app.getHttpServer())
        .post("/api/v1/auth/register")
        .send({
          email: applicantEmail,
          phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
          password: "RunnerApplicant123!",
          fullName: "Musa Danladi",
        });
      expect(regRes.status).toBe(201);
      applicantToken = regRes.body.accessToken;

      const onboardRes = await request(app.getHttpServer())
        .post("/api/v1/runners/onboard")
        .set("Authorization", `Bearer ${applicantToken}`)
        .send({
          campusId,
          vehicleType: "BICYCLE",
          studentIdUrl: "runners/student_id_u20cs1050.pdf",
        });

      expect(onboardRes.status).toBe(201);
      expect(onboardRes.body.status).toBe("PENDING_REVIEW");
      expect(onboardRes.body.isGasEligible).toBe(false);
      newRunnerId = onboardRes.body.id;
    });

    it("super admin sees runner in pending queue", async () => {
      const res = await request(app.getHttpServer())
        .get("/api/v1/admin/pending/runners")
        .set("Authorization", `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const pending = res.body.find((r: any) => r.id === newRunnerId);
      expect(pending).toBeDefined();
    });

    it("super admin approves runner status (gas eligibility must stay false by default)", async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/admin/runners/${newRunnerId}/status`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ status: "APPROVED" });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("APPROVED");
      // Safety Invariant: Gas runner signup interest is NOT qualification.
      expect(res.body.isGasEligible).toBe(false);
    });

    it("super admin grants explicit, separately approved gas eligibility", async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/admin/runners/${newRunnerId}/gas-eligibility`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ isEligible: true });

      expect(res.status).toBe(200);
      expect(res.body.isGasEligible).toBe(true);
    });
  });

  describe("Scenario F: Runner Shift Status & Location Heartbeat", () => {
    it("runner toggles shift to online", async () => {
      const res = await request(app.getHttpServer())
        .patch("/api/v1/runners/me/status")
        .set("Authorization", `Bearer ${runnerToken}`)
        .send({ isOnline: true });

      expect(res.status).toBe(200);
      expect(res.body.isOnline).toBe(true);
    });

    it("runner emits live location heartbeat", async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/runners/me/location")
        .set("Authorization", `Bearer ${runnerToken}`)
        .send({ latitude: 11.152, longitude: 7.649 });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("success", true);
    });
  });

  describe("Scenario G: Price Revision Flow (Manual Confirmation)", () => {
    it("buyer creates manual confirmation order at Samaru Fresh Mart", async () => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/orders")
        .set("Authorization", `Bearer ${buyerToken}`)
        .send({
          campusId,
          vendorId: "samaru-fresh-mart",
          serviceType: "GROCERIES_AND_SHOPS",
          checkoutMode: "MANUAL",
          fulfillmentMode: "DELIVERY",
          pickupAddressText: "Samaru Market Stall 12",
          dropoffAddressText: "Ribadu Hall Block C",
          pickupLatitude: 11.152,
          pickupLongitude: 7.649,
          dropoffLatitude: 11.154,
          dropoffLongitude: 7.646,
          packagingFeeKobo: 0,
          tipKobo: 0,
          items: [{ name: "Custom Provision Basket", quantity: 1, unitPriceKobo: 400000 }],
        });

      expect(res.status).toBe(201);
      expect(res.body.checkoutMode).toBe("MANUAL");
      expect(res.body.status).toBe("AWAITING_VENDOR_CONFIRMATION");
      manualOrderId = res.body.id;
    });

    it("vendor proposes price revision", async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/vendors/samaru-fresh-mart/orders/${manualOrderId}/revise-price`)
        .set("Authorization", `Bearer ${vendorOwnerToken}`)
        .send({ revisedSubtotalKobo: 450000, reason: "Added item weight difference" });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("PRICE_REVISION_REQUESTED");
      expect(res.body.subtotalKobo).toBe(450000);
    });

    it("buyer accepts price revision and advances to AWAITING_PAYMENT", async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/orders/${manualOrderId}/confirm-price`)
        .set("Authorization", `Bearer ${buyerToken}`)
        .send({ approved: true });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("AWAITING_PAYMENT");
    });
  });

  describe("Scenario H: Vendor Menu Creation & Buyer Storefront Sync", () => {
    let newCatalogItemId: string;

    it("vendor creates a new menu item on the backend", async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/vendors/${vendorId}/catalog/items`)
        .set("Authorization", `Bearer ${vendorOwnerToken}`)
        .send({
          name: "Fresh Egusi Soup with Goat Meat",
          description: "Rich melon seed soup with tender goat meat and pumpkin leaves",
          priceKobo: 350000,
          isAvailable: true,
        });

      expect(res.status).toBe(201);
      expect(res.body.name).toBe("Fresh Egusi Soup with Goat Meat");
      expect(res.body.priceKobo).toBe(350000);
      expect(res.body.isAvailable).toBe(true);
      newCatalogItemId = res.body.id;
    });

    it("buyer resolves vendor profile using canonical slug or alias", async () => {
      const canonicalRes = await request(app.getHttpServer()).get("/api/v1/vendors/mama-iya-delicacies");
      expect(canonicalRes.status).toBe(200);
      expect(canonicalRes.body.id).toBe(vendorId);

      const aliasRes = await request(app.getHttpServer()).get("/api/v1/vendors/mamat-kitchen");
      expect(aliasRes.status).toBe(200);
      expect(aliasRes.body.id).toBe(vendorId);
    });

    it("buyer fetches catalog and sees the newly published vendor item", async () => {
      const catalogRes = await request(app.getHttpServer()).get(`/api/v1/vendors/mamat-kitchen/catalog`);
      expect(catalogRes.status).toBe(200);
      expect(Array.isArray(catalogRes.body)).toBe(true);

      const found = catalogRes.body.find((item: any) => item.id === newCatalogItemId);
      expect(found).toBeDefined();
      expect(found.name).toBe("Fresh Egusi Soup with Goat Meat");
      expect(found.priceKobo).toBe(350000);
    });
  });

  describe("Scenario I: Payment Simulation Idempotency & Safety", () => {
    it("simulates payment successfully on payable order", async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/orders/${manualOrderId}/simulate-payment`)
        .set("Authorization", `Bearer ${buyerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.order.status).toBe("CONFIRMED");
      expect(res.body.paymentIntent.status).toBe("PAID");
    });

    it("handles duplicate payment simulation idempotently without throwing HTTP 400", async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/orders/${manualOrderId}/simulate-payment`)
        .set("Authorization", `Bearer ${buyerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.order.status).toBe("CONFIRMED");
      expect(res.body.paymentIntent.status).toBe("PAID");
    });
  });

  describe("Scenario J: Vendor Status Transition Idempotency", () => {
    it("transitions order status to PACKING", async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/orders/${manualOrderId}/status`)
        .set("Authorization", `Bearer ${vendorOwnerToken}`)
        .send({ status: "PACKING" });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("PACKING");
    });

    it("handles duplicate transition to PACKING idempotently without throwing HTTP 400", async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/orders/${manualOrderId}/status`)
        .set("Authorization", `Bearer ${vendorOwnerToken}`)
        .send({ status: "PACKING" });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("PACKING");
    });

    it("advances order to READY_FOR_PICKUP", async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/orders/${manualOrderId}/status`)
        .set("Authorization", `Bearer ${vendorOwnerToken}`)
        .send({ status: "READY_FOR_PICKUP" });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("READY_FOR_PICKUP");
    });
  });
});
