import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import request from "supertest";
import cookieParser from "cookie-parser";
import { AppModule } from "../src/app.module";
import { GlobalExceptionFilter } from "../src/common/filters/http-exception.filter";

describe("Auth E2E Workflow", () => {
  let app: INestApplication;
  const testEmail = `test.user.${Date.now()}@abu.edu.ng`;
  const testPhone = `+23480${Math.floor(10000000 + Math.random() * 90000000)}`;
  const testPassword = "SecurePassword123!";

  let accessToken: string;
  let refreshToken: string;

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.DB_PORT = "5433";
    process.env.DB_PASSWORD = "postgres";
    process.env.JWT_SECRET = "super-secret-key-that-is-at-least-32-chars-long";

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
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
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it("POST /api/v1/auth/register creates a new user and returns tokens", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: testEmail,
        phone: testPhone,
        password: testPassword,
        fullName: "Amina Bello",
      })
      .expect(201);

    expect(res.body).toHaveProperty("accessToken");
    expect(res.body).toHaveProperty("refreshToken");
    expect(res.body.user).toMatchObject({
      email: testEmail,
      phone: testPhone,
      fullName: "Amina Bello",
    });
    expect(res.body.user.roles).toContain("BUYER");

    accessToken = res.body.accessToken;
    refreshToken = res.body.refreshToken;
  });

  it("POST /api/v1/auth/register rejects duplicate registration with 409 Conflict", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: testEmail,
        phone: testPhone,
        password: testPassword,
        fullName: "Duplicate User",
      })
      .expect(409);

    expect(res.body.error.message).toMatch(/already registered/i);
  });

  it("POST /api/v1/auth/login succeeds with valid credentials and sets HttpOnly refresh cookie", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({
        identifier: testEmail,
        password: testPassword,
      })
      .expect(200);

    expect(res.body).toHaveProperty("accessToken");
    expect(res.body).toHaveProperty("refreshToken");
    expect(res.headers["set-cookie"]).toBeDefined();
    const cookies = res.headers["set-cookie"] as unknown as string[];
    expect(cookies.some((c) => c.includes("quickerrand_refresh_token") && c.includes("HttpOnly"))).toBe(true);

    accessToken = res.body.accessToken;
    refreshToken = res.body.refreshToken;
  });

  it("POST /api/v1/auth/login fails with 401 on wrong password", async () => {
    await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({
        identifier: testEmail,
        password: "WrongPassword999!",
      })
      .expect(401);
  });

  it("GET /api/v1/auth/me returns current user profile when authenticated", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);

    expect(res.body).toMatchObject({
      email: testEmail,
      phone: testPhone,
      fullName: "Amina Bello",
      activeRole: "BUYER",
    });
  });

  it("GET /api/v1/auth/me returns 401 when token is missing", async () => {
    await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .expect(401);
  });

  it("POST /api/v1/auth/refresh rotates the refresh token via cookie without body payload", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Cookie", [`quickerrand_refresh_token=${refreshToken}`])
      .send({})
      .expect(200);

    expect(res.body).toHaveProperty("accessToken");
    expect(res.body).toHaveProperty("refreshToken");
    expect(res.body.refreshToken).not.toBe(refreshToken);

    const oldToken = refreshToken;
    refreshToken = res.body.refreshToken;

    // Grace period recovery: Another simultaneous tab requesting with the oldToken recovers the active token
    const graceRes = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: oldToken })
      .expect(200);

    expect(graceRes.body.refreshToken).toBe(refreshToken);
  });

  it("POST /api/v1/auth/logout revokes refresh token session and clears cookie", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/v1/auth/logout")
      .set("Authorization", `Bearer ${accessToken}`)
      .set("Cookie", [`quickerrand_refresh_token=${refreshToken}`])
      .send({})
      .expect(200);

    const cookies = res.headers["set-cookie"] as unknown as string[];
    expect(cookies).toBeDefined();
    // Cookie is cleared with max-age=0 or expired date
    expect(cookies.some((c) => c.includes("quickerrand_refresh_token") && (c.includes("Max-Age=0") || c.includes("Expires=")))).toBe(true);

    // Subsequent refresh with revoked token should fail with 401
    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .send({ refreshToken })
      .expect(401);
  });
});
