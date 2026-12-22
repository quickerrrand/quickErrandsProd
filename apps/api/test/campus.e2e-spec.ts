import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { GlobalExceptionFilter } from "../src/common/filters/http-exception.filter";

describe("Campus & Saved Locations E2E", () => {
  let app: INestApplication;
  let accessToken: string;
  let campusId: string;
  let savedLocationId: string;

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

    // Register a test user to get a valid JWT for address tests
    const authRes = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: `campus.tester.${Date.now()}@abu.edu.ng`,
        phone: `+23481${Math.floor(10000000 + Math.random() * 90000000)}`,
        password: "CampusTesterPassword123!",
        fullName: "Usman Danfodio",
        acceptedTermsVersion: "2026-01",
        dateOfBirth: "2000-01-01",
      });

    accessToken = authRes.body.accessToken;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it("GET /api/v1/campuses returns active campuses", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/v1/campuses")
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(2);

    const samaru = res.body.find((c: any) => c.code === "ABU_SAMARU");
    expect(samaru).toBeDefined();
    expect(samaru.name).toBe("ABU Samaru Main Campus");
    campusId = samaru.id;
  });

  it("GET /api/v1/campuses/ABU_SAMARU/landmarks returns landmarks", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/v1/campuses/ABU_SAMARU/landmarks")
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
    const landmark = res.body[0];
    expect(landmark).toHaveProperty("name");
    expect(landmark).toHaveProperty("category");
    expect(landmark).toHaveProperty("latitude");
    expect(landmark).toHaveProperty("longitude");
  });

  it("GET /api/v1/campuses/locate with coordinates inside Samaru returns campus", async () => {
    // 11.1520 N, 7.6490 E is inside ABU Samaru boundary
    const res = await request(app.getHttpServer())
      .get("/api/v1/campuses/locate?lat=11.1520&lng=7.6490")
      .expect(200);

    expect(res.body.campus).toBeDefined();
    expect(res.body.campus.code).toBe("ABU_SAMARU");
  });

  it("GET /api/v1/campuses/locate with distant coordinates returns null", async () => {
    // Abuja coordinates outside ABU Zaria
    const res = await request(app.getHttpServer())
      .get("/api/v1/campuses/locate?lat=9.0765&lng=7.3986")
      .expect(200);

    expect(res.body.campus).toBeNull();
  });

  it("POST /api/v1/users/me/addresses creates a saved location", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/v1/users/me/addresses")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({
        label: "Hostel Room",
        campusId,
        addressText: "Room 14, Suleiman Hall, Samaru",
        latitude: 11.1525,
        longitude: 7.6485,
        accessNotes: "Ground floor, enter through east wing",
        isDefault: true,
      })
      .expect(201);

    expect(res.body).toHaveProperty("id");
    expect(res.body.label).toBe("Hostel Room");
    expect(res.body.isDefault).toBe(true);
    savedLocationId = res.body.id;
  });

  it("GET /api/v1/users/me/addresses returns list of user saved locations", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/v1/users/me/addresses")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(1);
    expect(res.body[0].id).toBe(savedLocationId);
  });

  it("DELETE /api/v1/users/me/addresses/:id deletes saved location", async () => {
    await request(app.getHttpServer())
      .delete(`/api/v1/users/me/addresses/${savedLocationId}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(204);

    const res = await request(app.getHttpServer())
      .get("/api/v1/users/me/addresses")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);

    expect(res.body.length).toBe(0);
  });
});
