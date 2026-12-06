import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { GlobalExceptionFilter } from "../src/common/filters/http-exception.filter";
import { DataSource } from "typeorm";
import { AccountRoleType } from "../src/modules/auth/entities/account-role.entity";

describe("Admin Operations & Order In-App Messaging E2E", () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let adminToken: string;
  let buyerToken: string;
  let outsiderToken: string;
  let runnerToken: string;
  let buyerId: string;
  let runnerAccountId: string;
  let campusId: string;
  let orderId: string;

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

    dataSource = app.get(DataSource);

    // 1. Fetch campus
    const campusRes = await request(app.getHttpServer()).get("/api/v1/campuses");
    campusId = campusRes.body.find((c: any) => c.code === "ABU_SAMARU").id;

    // 2. Register Super Admin
    const adminRes = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: `admin.e2e.${Date.now()}@abu.edu.ng`,
        phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
        password: "AdminPassword123!",
        fullName: "System Super Admin",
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
        email: `buyer.chat.${Date.now()}@abu.edu.ng`,
        phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
        password: "BuyerPassword123!",
        fullName: "Chat Buyer",
      });
    buyerToken = buyerRes.body.accessToken;
    buyerId = buyerRes.body.user.id;

    // 4. Register Outsider
    const outsiderRes = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: `outsider.${Date.now()}@abu.edu.ng`,
        phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
        password: "OutsiderPassword123!",
        fullName: "Intruder User",
      });
    outsiderToken = outsiderRes.body.accessToken;

    // 5. Register Vendor & Store & Item
    const vendorOwnerRes = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: `vendor.chat.${Date.now()}@abu.edu.ng`,
        phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
        password: "VendorPassword123!",
        fullName: "Store Owner",
      });
    const vendorToken = vendorOwnerRes.body.accessToken;

    const storeRes = await request(app.getHttpServer())
      .post("/api/v1/vendors")
      .set("Authorization", `Bearer ${vendorToken}`)
      .send({
        campusId,
        name: `Chat Store ${Date.now()}`,
        category: "FOOD_AND_DRINKS",
        addressText: "Food Court, Samaru",
        latitude: 11.154,
        longitude: 7.653,
        phone: "+2348011223344",
        autoAcceptOrders: true,
      });
    const storeId = storeRes.body.id;

    const itemRes = await request(app.getHttpServer())
      .post(`/api/v1/vendors/${storeId}/catalog/items`)
      .set("Authorization", `Bearer ${vendorToken}`)
      .send({
        name: "Jollof Rice & Beef",
        priceKobo: 250000,
        isAvailable: true,
      });
    const itemId = itemRes.body.id;

    // 6. Register & Approve Runner
    const runnerRes = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: `runner.chat.${Date.now()}@abu.edu.ng`,
        phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
        password: "RunnerPassword123!",
        fullName: "Chat Runner",
      });
    runnerToken = runnerRes.body.accessToken;
    runnerAccountId = runnerRes.body.user.id;

    const runnerProfileRes = await request(app.getHttpServer())
      .post("/api/v1/runners/onboard")
      .set("Authorization", `Bearer ${runnerToken}`)
      .send({
        campusId,
        vehicleType: "BICYCLE",
        studentIdUrl: "runners/chat_student_id.pdf",
      });
    const runnerProfileId = runnerProfileRes.body.id;

    // Approve runner via admin
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/runners/${runnerProfileId}/status`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ status: "APPROVED" });

    // Set online & update location in Samaru
    await request(app.getHttpServer())
      .patch("/api/v1/runners/me/status")
      .set("Authorization", `Bearer ${runnerToken}`)
      .send({ isOnline: true });

    await request(app.getHttpServer())
      .post("/api/v1/runners/me/location")
      .set("Authorization", `Bearer ${runnerToken}`)
      .send({ latitude: 11.153, longitude: 7.651 });

    // 7. Create Order
    const orderRes = await request(app.getHttpServer())
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${buyerToken}`)
      .send({
        campusId,
        vendorId: storeId,
        serviceType: "FOOD_AND_DRINKS",
        checkoutMode: "EXPRESS",
        pickupAddressText: "Food Court, Samaru",
        dropoffAddressText: "Danfodio Hall Room 102",
        pickupLatitude: 11.154,
        pickupLongitude: 7.653,
        dropoffLatitude: 11.152,
        dropoffLongitude: 7.651,
        items: [{ catalogItemId: itemId, quantity: 1 }],
      })
      .expect(201);
    orderId = orderRes.body.id;

    // Simulate payment
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${orderId}/simulate-payment`)
      .set("Authorization", `Bearer ${buyerToken}`)
      .expect(200);

    // Initiate dispatch matching
    const dispatchRes = await request(app.getHttpServer())
      .post(`/api/v1/dispatch/orders/${orderId}/initiate`)
      .set("Authorization", `Bearer ${buyerToken}`)
      .expect(201);

    const myRunnerProfile = await request(app.getHttpServer())
      .get("/api/v1/runners/me/profile")
      .set("Authorization", `Bearer ${runnerToken}`);

    const offer = dispatchRes.body.offers.find((o: any) => o.runnerId === myRunnerProfile.body.id);
    expect(offer).toBeDefined();

    // Claim offer by runner
    await request(app.getHttpServer())
      .post(`/api/v1/dispatch/offers/${offer.id}/claim`)
      .set("Authorization", `Bearer ${runnerToken}`)
      .expect(200);
  }, 45000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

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
      expect(res.body.senderId).toBe(buyerId);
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
      expect(res.body.senderId).toBe(runnerAccountId);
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
