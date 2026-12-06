import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { GlobalExceptionFilter } from "../src/common/filters/http-exception.filter";
import { DataSource } from "typeorm";
import { RunnerProfile, RunnerStatus } from "../src/modules/runners/entities/runner-profile.entity";
import { RunnerPresence } from "../src/modules/runners/entities/runner-presence.entity";

describe("Prepared Food Delivery & Runner Capacity Safety E2E", () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let buyerToken: string;
  let vendorOwnerToken: string;
  let runnerToken: string;
  let campusId: string;
  let vendorId: string;
  let catalogItemId: string;
  let runnerProfileId: string;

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

    // 1. Campus
    const campusRes = await request(app.getHttpServer()).get("/api/v1/campuses");
    campusId = campusRes.body.find((c: any) => c.code === "ABU_SAMARU").id;

    // 2. Register Buyer
    const buyerRes = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: `buyer.capacity.${Date.now()}@abu.edu.ng`,
        phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
        password: "BuyerPassword123!",
        fullName: "Capacity Buyer",
      });
    buyerToken = buyerRes.body.accessToken;

    // 3. Register Vendor Owner & Create Store
    const ownerRes = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: `vendor.capacity.${Date.now()}@abu.edu.ng`,
        phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
        password: "OwnerPassword123!",
        fullName: "Capacity Kitchen Owner",
      });
    vendorOwnerToken = ownerRes.body.accessToken;

    const vendorRes = await request(app.getHttpServer())
      .post("/api/v1/vendors")
      .set("Authorization", `Bearer ${vendorOwnerToken}`)
      .send({
        campusId,
        name: `Express Meals Kitchen ${Date.now()}`,
        category: "FOOD_AND_DRINKS",
        addressText: "Food Court, Samaru Campus",
        latitude: 11.152,
        longitude: 7.649,
        phone: "+2348011223399",
        autoAcceptOrders: true,
      });
    vendorId = vendorRes.body.id;

    // 4. Create Prepared Food Catalog Item
    const itemRes = await request(app.getHttpServer())
      .post(`/api/v1/vendors/${vendorId}/catalog/items`)
      .set("Authorization", `Bearer ${vendorOwnerToken}`)
      .send({
        name: "Fresh Hot Jollof",
        priceKobo: 250000,
        isAvailable: true,
      });
    catalogItemId = itemRes.body.id;

    // 5. Register & Onboard Runner
    const runnerRes = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: `runner.capacity.${Date.now()}@abu.edu.ng`,
        phone: `+23480${Math.floor(10000000 + Math.random() * 90000000)}`,
        password: "RunnerPassword123!",
        fullName: "Capacity Runner",
      });
    runnerToken = runnerRes.body.accessToken;

    const onboardRes = await request(app.getHttpServer())
      .post("/api/v1/runners/onboard")
      .set("Authorization", `Bearer ${runnerToken}`)
      .send({
        campusId,
        vehicleType: "BICYCLE",
        studentIdUrl: "https://cdn.quickerrand.app/runners/id.jpg",
      });
    runnerProfileId = onboardRes.body.id;

    // Approve runner profile
    await dataSource
      .getRepository(RunnerProfile)
      .update(runnerProfileId, { status: RunnerStatus.APPROVED, isVerified: true });

    // Set all runners on this campus offline for initial tests
    await dataSource
      .getRepository(RunnerPresence)
      .createQueryBuilder()
      .update(RunnerPresence)
      .set({ isOnline: false })
      .execute();
  });

  afterAll(async () => {
    // Restore default seed runner online status
    await dataSource
      .getRepository(RunnerPresence)
      .createQueryBuilder()
      .update(RunnerPresence)
      .set({ isOnline: true })
      .execute();

    if (app) {
      await app.close();
    }
  });

  it("GET /api/v1/dispatch/capacity reports available: false when all runners are offline", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/dispatch/capacity?campusId=${campusId}&latitude=11.152&longitude=7.649&serviceType=FOOD_AND_DRINKS`)
      .expect(200);

    expect(res.body.available).toBe(false);
    expect(res.body.eligibleRunnersCount).toBe(0);
  });

  it("POST /api/v1/orders rejects DELIVERY order with 409 Conflict when no runner is available", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${buyerToken}`)
      .send({
        campusId,
        vendorId,
        serviceType: "FOOD_AND_DRINKS",
        checkoutMode: "EXPRESS",
        fulfillmentMode: "DELIVERY",
        pickupAddressText: "Food Court",
        dropoffAddressText: "Danfodio Hall Room 14",
        pickupLatitude: 11.152,
        pickupLongitude: 7.649,
        dropoffLatitude: 11.154,
        dropoffLongitude: 7.646,
        items: [{ catalogItemId, quantity: 1 }],
      })
      .expect(409);

    expect(res.body.error.message).toBe(
      "No eligible runner capacity is available. Pickup is the only option for this request.",
    );
  });

  it("POST /api/v1/orders succeeds with PICKUP even when all runners are offline", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${buyerToken}`)
      .send({
        campusId,
        vendorId,
        serviceType: "FOOD_AND_DRINKS",
        checkoutMode: "EXPRESS",
        fulfillmentMode: "PICKUP",
        pickupAddressText: "Food Court",
        dropoffAddressText: "Counter Collection",
        pickupLatitude: 11.152,
        pickupLongitude: 7.649,
        dropoffLatitude: 11.152,
        dropoffLongitude: 7.649,
        items: [{ catalogItemId, quantity: 1 }],
      })
      .expect(201);

    expect(res.body.fulfillmentMode).toBe("PICKUP");
    expect(res.body.deliveryFeeKobo).toBe(0);
  });

  it("switches runner online and confirms DELIVERY order succeeds", async () => {
    // 1. Runner goes online
    await request(app.getHttpServer())
      .patch("/api/v1/runners/me/status")
      .set("Authorization", `Bearer ${runnerToken}`)
      .send({ isOnline: true })
      .expect(200);

    // 2. Capacity check now reports available: true
    const capRes = await request(app.getHttpServer())
      .get(`/api/v1/dispatch/capacity?campusId=${campusId}&latitude=11.152&longitude=7.649&serviceType=FOOD_AND_DRINKS`)
      .expect(200);

    expect(capRes.body.available).toBe(true);
    expect(capRes.body.eligibleRunnersCount).toBeGreaterThanOrEqual(1);

    // 3. Delivery order placement now succeeds
    const orderRes = await request(app.getHttpServer())
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${buyerToken}`)
      .send({
        campusId,
        vendorId,
        serviceType: "FOOD_AND_DRINKS",
        checkoutMode: "EXPRESS",
        fulfillmentMode: "DELIVERY",
        pickupAddressText: "Food Court",
        dropoffAddressText: "Danfodio Hall Room 14",
        pickupLatitude: 11.152,
        pickupLongitude: 7.649,
        dropoffLatitude: 11.154,
        dropoffLongitude: 7.646,
        items: [{ catalogItemId, quantity: 1 }],
      })
      .expect(201);

    expect(orderRes.body.fulfillmentMode).toBe("DELIVERY");
    expect(orderRes.body.status).toBe("AWAITING_PAYMENT");
  });
});
