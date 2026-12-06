import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { GlobalExceptionFilter } from "../src/common/filters/http-exception.filter";
import { DataSource } from "typeorm";
import { AccountRoleType } from "../src/modules/auth/entities/account-role.entity";

describe("Dispatch Engine, Atomic Matching & PIN Verification E2E", () => {
  let app: INestApplication;
  let buyerToken: string;
  let runner1Token: string;
  let runner2Token: string;
  let adminToken: string;
  let campusId: string;
  let vendorId: string;
  let catalogItemId: string;
  let orderId: string;
  let jobId: string;
  let offerId: string;
  let runner2OfferId: string | undefined;
  let pickupPin: string;
  let deliveryPin: string;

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

    const dataSource = app.get(DataSource);

    // 1. Campus
    const campusRes = await request(app.getHttpServer()).get("/api/v1/campuses");
    campusId = campusRes.body.find((c: any) => c.code === "ABU_SAMARU").id;

    // 2. Register Admin
    const adminRes = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: `dispatch.admin.${Date.now()}@abu.edu.ng`,
        phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
        password: "AdminPassword123!",
        fullName: "Dispatch Admin",
      });
    adminToken = adminRes.body.accessToken;
    await dataSource.query(
      `INSERT INTO account_roles (id, account_id, role) VALUES (gen_random_uuid(), $1, $2)`,
      [adminRes.body.user.id, AccountRoleType.SUPER_ADMIN],
    );

    // 3. Register Buyer
    const buyerRes = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: `dispatch.buyer.${Date.now()}@abu.edu.ng`,
        phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
        password: "BuyerPassword123!",
        fullName: "Khadija Mustapha",
      });
    buyerToken = buyerRes.body.accessToken;

    // 4. Register Vendor Owner & Vendor Store
    const vendorRes = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: `dispatch.vendor.${Date.now()}@abu.edu.ng`,
        phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
        password: "VendorPassword123!",
        fullName: "Mama Chidi",
      });
    const vendorToken = vendorRes.body.accessToken;

    const storeRes = await request(app.getHttpServer())
      .post("/api/v1/vendors")
      .set("Authorization", `Bearer ${vendorToken}`)
      .send({
        campusId,
        name: `Mama Chidi Kitchen ${Date.now()}`,
        category: "FOOD_AND_DRINKS",
        addressText: "Near Gym, Samaru Campus",
        latitude: 11.154,
        longitude: 7.653,
        phone: "+2348011223399",
        autoAcceptOrders: true,
      });
    vendorId = storeRes.body.id;

    const itemRes = await request(app.getHttpServer())
      .post(`/api/v1/vendors/${vendorId}/catalog/items`)
      .set("Authorization", `Bearer ${vendorToken}`)
      .send({
        name: "Catfish Pepper Soup",
        priceKobo: 300000,
        isAvailable: true,
      });
    catalogItemId = itemRes.body.id;

    // 5. Register & Approve Runner 1
    const r1Res = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: `runner.one.${Date.now()}@abu.edu.ng`,
        phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
        password: "Runner1Password123!",
        fullName: "Runner Ibrahim",
      });
    runner1Token = r1Res.body.accessToken;

    const r1Profile = await request(app.getHttpServer())
      .post("/api/v1/runners/onboard")
      .set("Authorization", `Bearer ${runner1Token}`)
      .send({
        campusId,
        vehicleType: "MOTORCYCLE",
        studentIdUrl: "runners/r1_student_id.pdf",
      });

    // Approve runner 1 & put online inside Samaru
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/runners/${r1Profile.body.id}/status`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ status: "APPROVED" });

    await request(app.getHttpServer())
      .patch("/api/v1/runners/me/status")
      .set("Authorization", `Bearer ${runner1Token}`)
      .send({ isOnline: true });

    await request(app.getHttpServer())
      .post("/api/v1/runners/me/location")
      .set("Authorization", `Bearer ${runner1Token}`)
      .send({ latitude: 11.153, longitude: 7.651 });

    // 6. Register & Approve Runner 2
    const r2Res = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: `runner.two.${Date.now()}@abu.edu.ng`,
        phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
        password: "Runner2Password123!",
        fullName: "Runner Sani",
      });
    runner2Token = r2Res.body.accessToken;

    const r2Profile = await request(app.getHttpServer())
      .post("/api/v1/runners/onboard")
      .set("Authorization", `Bearer ${runner2Token}`)
      .send({
        campusId,
        vehicleType: "BICYCLE",
        studentIdUrl: "runners/r2_student_id.pdf",
      });

    await request(app.getHttpServer())
      .patch(`/api/v1/admin/runners/${r2Profile.body.id}/status`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ status: "APPROVED" });

    await request(app.getHttpServer())
      .patch("/api/v1/runners/me/status")
      .set("Authorization", `Bearer ${runner2Token}`)
      .send({ isOnline: true });

    await request(app.getHttpServer())
      .post("/api/v1/runners/me/location")
      .set("Authorization", `Bearer ${runner2Token}`)
      .send({ latitude: 11.155, longitude: 7.649 });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it("Step 1: Buyer creates order and simulates payment", async () => {
    const orderRes = await request(app.getHttpServer())
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${buyerToken}`)
      .send({
        campusId,
        vendorId,
        serviceType: "FOOD_AND_DRINKS",
        checkoutMode: "EXPRESS",
        pickupAddressText: "Near Gym, Samaru Campus",
        dropoffAddressText: "Ribadu Hall Room 4",
        pickupLatitude: 11.154,
        pickupLongitude: 7.653,
        dropoffLatitude: 11.156,
        dropoffLongitude: 7.648,
        items: [{ catalogItemId, quantity: 1 }],
      })
      .expect(201);

    orderId = orderRes.body.id;

    // Simulate payment
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${orderId}/simulate-payment`)
      .set("Authorization", `Bearer ${buyerToken}`)
      .expect(200);
  });

  it("Step 2: Initiate dispatch matching generates job, PINs, and candidate offers", async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/dispatch/orders/${orderId}/initiate`)
      .set("Authorization", `Bearer ${buyerToken}`)
      .expect(201);

    expect(res.body).toHaveProperty("job");
    expect(res.body).toHaveProperty("offers");
    expect(res.body.offers.length).toBeGreaterThan(0);
    expect(res.body.pickupPin).toMatch(/^\d{4}$/);
    expect(res.body.deliveryPin).toMatch(/^\d{4}$/);

    jobId = res.body.job.id;
    // Find the offer belonging to runner 1 and runner 2
    const runner1Profile = await request(app.getHttpServer())
      .get("/api/v1/runners/me/profile")
      .set("Authorization", `Bearer ${runner1Token}`);
    const runner2Profile = await request(app.getHttpServer())
      .get("/api/v1/runners/me/profile")
      .set("Authorization", `Bearer ${runner2Token}`);

    const r1Offer = res.body.offers.find((o: any) => o.runnerId === runner1Profile.body.id);
    const r2Offer = res.body.offers.find((o: any) => o.runnerId === runner2Profile.body.id);

    offerId = r1Offer.id;
    runner2OfferId = r2Offer?.id;
    pickupPin = res.body.pickupPin;
    deliveryPin = res.body.deliveryPin;
  });

  it("Step 3: Runner 1 claims offer atomically and becomes assigned runner", async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/dispatch/offers/${offerId}/claim`)
      .set("Authorization", `Bearer ${runner1Token}`)
      .expect(200);

    expect(res.body.assignment.status).toBe("ACCEPTED");
    expect(res.body.job.status).toBe("RUNNER_ASSIGNED");

    // Order status should now be updated to RUNNER_ASSIGNED with runner details attached
    const orderRes = await request(app.getHttpServer())
      .get(`/api/v1/orders/${orderId}`)
      .set("Authorization", `Bearer ${buyerToken}`)
      .expect(200);

    expect(orderRes.body.status).toBe("RUNNER_ASSIGNED");
    expect(orderRes.body.runner).toBeDefined();
    expect(orderRes.body.runner.name).toBe("Runner I.");
  });

  it("Step 4: Atomic Single-Winner Invariant rejects re-claiming accepted offer with 409 Conflict", async () => {
    // Re-claiming already accepted offer with Runner 1 yields 409 Conflict
    await request(app.getHttpServer())
      .post(`/api/v1/dispatch/offers/${offerId}/claim`)
      .set("Authorization", `Bearer ${runner1Token}`)
      .expect(409);

    // Runner 2 attempting to claim their expired offer yields 409 Conflict
    if (runner2OfferId) {
      await request(app.getHttpServer())
        .post(`/api/v1/dispatch/offers/${runner2OfferId}/claim`)
        .set("Authorization", `Bearer ${runner2Token}`)
        .expect(409);
    }
  });

  it("Step 5: Runner verifies pickup PIN at vendor store", async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/dispatch/jobs/${jobId}/verify-pickup`)
      .set("Authorization", `Bearer ${runner1Token}`)
      .send({ pin: pickupPin })
      .expect(200);

    expect(res.body.success).toBe(true);

    // Order status should now be IN_TRANSIT
    const orderRes = await request(app.getHttpServer())
      .get(`/api/v1/orders/${orderId}`)
      .set("Authorization", `Bearer ${buyerToken}`)
      .expect(200);

    expect(orderRes.body.status).toBe("IN_TRANSIT");
  });

  it("Step 6: Runner verifies delivery PIN with customer and completes delivery", async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/dispatch/jobs/${jobId}/verify-delivery`)
      .set("Authorization", `Bearer ${runner1Token}`)
      .send({ pin: deliveryPin })
      .expect(200);

    expect(res.body.success).toBe(true);

    // Order status should now be DELIVERED
    const orderRes = await request(app.getHttpServer())
      .get(`/api/v1/orders/${orderId}`)
      .set("Authorization", `Bearer ${buyerToken}`)
      .expect(200);

    expect(orderRes.body.status).toBe("DELIVERED");
  });
});
