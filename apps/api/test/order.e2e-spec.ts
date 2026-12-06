import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { GlobalExceptionFilter } from "../src/common/filters/http-exception.filter";

describe("Order & Deferred Payment Simulation E2E", () => {
  let app: INestApplication;
  let buyerToken: string;
  let vendorOwnerToken: string;
  let campusId: string;
  let vendorId: string;
  let catalogItemId: string;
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

    // 1. Get Campus ID
    const campusRes = await request(app.getHttpServer()).get("/api/v1/campuses");
    campusId = campusRes.body.find((c: any) => c.code === "ABU_SAMARU").id;

    // 2. Register Buyer
    const buyerRes = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: `buyer.order.${Date.now()}@abu.edu.ng`,
        phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
        password: "BuyerPassword123!",
        fullName: "Zainab Ahmed",
      });
    buyerToken = buyerRes.body.accessToken;

    // 3. Register Vendor Owner & Create Store
    const ownerRes = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: `vendor.e2e.${Date.now()}@abu.edu.ng`,
        phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
        password: "OwnerPassword123!",
        fullName: "Mama Iya",
      });
    vendorOwnerToken = ownerRes.body.accessToken;

    const vendorRes = await request(app.getHttpServer())
      .post("/api/v1/vendors")
      .set("Authorization", `Bearer ${vendorOwnerToken}`)
      .send({
        campusId,
        name: `Mama Iya Delicacies ${Date.now()}`,
        category: "FOOD_AND_DRINKS",
        addressText: "Food Court, Samaru Campus",
        latitude: 11.152,
        longitude: 7.649,
        phone: "+2348011223344",
        autoAcceptOrders: true,
      });
    vendorId = vendorRes.body.id;

    // 4. Create Catalog Item
    const itemRes = await request(app.getHttpServer())
      .post(`/api/v1/vendors/${vendorId}/catalog/items`)
      .set("Authorization", `Bearer ${vendorOwnerToken}`)
      .send({
        name: "Fried Rice & Chicken",
        priceKobo: 220000, // 2,200 NGN
        isAvailable: true,
      });
    catalogItemId = itemRes.body.id;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it("POST /api/v1/orders creates order with AWAITING_PAYMENT status and integer kobo pricing", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${buyerToken}`)
      .send({
        campusId,
        vendorId,
        serviceType: "FOOD_AND_DRINKS",
        checkoutMode: "EXPRESS",
        pickupAddressText: "Food Court, Samaru Campus",
        dropoffAddressText: "Room 10, Danfodio Hall, Samaru",
        pickupLatitude: 11.152,
        pickupLongitude: 7.649,
        dropoffLatitude: 11.154,
        dropoffLongitude: 7.646,
        items: [
          {
            catalogItemId,
            quantity: 2,
          },
        ],
        packagingFeeKobo: 10000, // 100 NGN
      })
      .expect(201);

    expect(res.body).toHaveProperty("id");
    expect(res.body.orderNumber).toMatch(/^QE-\d{6}-\d{4}$/);
    expect(res.body.status).toBe("AWAITING_PAYMENT");
    expect(res.body.subtotalKobo).toBe(440000); // 2 * 220,000
    expect(res.body.currency).toBe("NGN");
    expect(res.body.totalKobo).toBeGreaterThan(440000);
    orderId = res.body.id;
  });

  it("POST /api/v1/orders/:id/simulate-payment returns 403 in production environment", async () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";

    try {
      await request(app.getHttpServer())
        .post(`/api/v1/orders/${orderId}/simulate-payment`)
        .set("Authorization", `Bearer ${buyerToken}`)
        .expect(403);
    } finally {
      process.env.NODE_ENV = originalEnv;
    }
  });

  it("POST /api/v1/orders/:id/simulate-payment succeeds in test environment and marks order CONFIRMED", async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/orders/${orderId}/simulate-payment`)
      .set("Authorization", `Bearer ${buyerToken}`)
      .expect(200);

    expect(res.body.order.status).toBe("CONFIRMED");
    expect(res.body.paymentIntent.status).toBe("PAID");
    expect(res.body.paymentIntent.simulationMode).toBe(true);
    expect(res.body.paymentIntent.providerReference).toBeDefined();
  });

  it("GET /api/v1/vendors/:vendorId/orders shows confirmed order to vendor", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/vendors/${vendorId}/orders`)
      .set("Authorization", `Bearer ${vendorOwnerToken}`)
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    const found = res.body.find((o: any) => o.id === orderId);
    expect(found).toBeDefined();
    expect(found.status).toBe("CONFIRMED");
  });

  it("PATCH /api/v1/orders/:id/status advances order to PREPARING", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/orders/${orderId}/status`)
      .set("Authorization", `Bearer ${vendorOwnerToken}`)
      .send({ status: "PREPARING" })
      .expect(200);

    expect(res.body.status).toBe("PREPARING");
  });

  it("PATCH /api/v1/orders/:id/status rejects invalid backward transition with 400 Bad Request", async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/orders/${orderId}/status`)
      .set("Authorization", `Bearer ${vendorOwnerToken}`)
      .send({ status: "CONFIRMED" }) // Invalid backwards jump from PREPARING
      .expect(400);
  });

  it("GET /api/v1/orders/me returns buyer order history with immutable line snapshots", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/v1/orders/me")
      .set("Authorization", `Bearer ${buyerToken}`)
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    const order = res.body.find((o: any) => o.id === orderId);
    expect(order).toBeDefined();
    expect(order.lineSnapshots).toBeDefined();
    expect(order.lineSnapshots.length).toBe(1);
    expect(order.lineSnapshots[0].name).toBe("Fried Rice & Chicken");
    expect(order.lineSnapshots[0].unitPriceKobo).toBe(220000);
  });
});
