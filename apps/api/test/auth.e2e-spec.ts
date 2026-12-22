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

  const refreshCookie = (res: request.Response) =>
    ((res.headers["set-cookie"] as unknown as string[]) ?? [])
      .find((c) => c.startsWith("quickerrand_refresh_token="))
      ?.split(";")[0]
      .split("=")[1] ?? "";

  const registration = {
    email: testEmail,
    phone: testPhone,
    password: testPassword,
    fullName: "Amina Bello",
    acceptedTermsVersion: "2026-01",
    dateOfBirth: "2001-03-04",
  };

  it("POST /api/v1/auth/register creates a user; refresh token only in an HttpOnly cookie", async () => {
    const res = await request(app.getHttpServer()).post("/api/v1/auth/register").send(registration).expect(201);

    expect(res.body).toHaveProperty("accessToken");
    expect(res.body).not.toHaveProperty("refreshToken");
    expect(res.body.user).toMatchObject({ email: testEmail, phone: testPhone, fullName: "Amina Bello", activeRole: "BUYER" });
    expect(res.body.user.roles).toContain("BUYER");
    const cookies = res.headers["set-cookie"] as unknown as string[];
    expect(cookies.some((c) => c.includes("quickerrand_refresh_token") && c.includes("HttpOnly") && c.includes("SameSite=Lax"))).toBe(true);

    accessToken = res.body.accessToken;
    refreshToken = refreshCookie(res);
  });

  it("POST /api/v1/auth/register requires terms + 18+ and rejects duplicates with a generic 409", async () => {
    await request(app.getHttpServer()).post("/api/v1/auth/register").send({ ...registration, email: `x${testEmail}`, phone: "+2348099999990", acceptedTermsVersion: undefined }).expect(400);
    await request(app.getHttpServer()).post("/api/v1/auth/register").send({ ...registration, email: `y${testEmail}`, phone: "+2348099999991", dateOfBirth: "2015-01-01" }).expect(400);
    const res = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({ ...registration, fullName: "Duplicate User", phone: testPhone.replace("+234", "0") })
      .expect(409);
    expect(res.body.error.message).toBe("An account with these details already exists");
  });

  it("POST /api/v1/auth/login succeeds with email or local phone format", async () => {
    await request(app.getHttpServer()).post("/api/v1/auth/login").send({ identifier: testPhone.replace("+234", "0"), password: testPassword }).expect(200);
    const res = await request(app.getHttpServer()).post("/api/v1/auth/login").send({ identifier: testEmail.toUpperCase(), password: testPassword }).expect(200);
    expect(res.body).not.toHaveProperty("refreshToken");
    accessToken = res.body.accessToken;
    refreshToken = refreshCookie(res);
  });

  it("POST /api/v1/auth/login gives the same 401 for wrong password and unknown account", async () => {
    const wrong = await request(app.getHttpServer()).post("/api/v1/auth/login").send({ identifier: testEmail, password: "WrongPassword999!" }).expect(401);
    const unknown = await request(app.getHttpServer()).post("/api/v1/auth/login").send({ identifier: `nobody.${testEmail}`, password: "x" }).expect(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  it("GET /api/v1/auth/me returns current user profile when authenticated", async () => {
    const res = await request(app.getHttpServer()).get("/api/v1/auth/me").set("Authorization", `Bearer ${accessToken}`).expect(200);
    expect(res.body).toMatchObject({ email: testEmail, phone: testPhone, fullName: "Amina Bello", activeRole: "BUYER" });
  });

  it("GET /api/v1/auth/me returns 401 when token is missing", async () => {
    await request(app.getHttpServer()).get("/api/v1/auth/me").expect(401);
  });

  it("POST /api/v1/auth/refresh rotates via cookie; reusing the old token beyond one resend revokes the session", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Cookie", [`quickerrand_refresh_token=${refreshToken}`])
      .expect(200);
    const rotated = refreshCookie(res);
    expect(rotated).toBeTruthy();
    expect(rotated).not.toBe(refreshToken);

    // One immediate resend is tolerated (a navigation can abort the response that carried the new cookie)...
    await request(app.getHttpServer()).post("/api/v1/auth/refresh").set("Cookie", [`quickerrand_refresh_token=${refreshToken}`]).expect(200);
    // ...any further reuse is treated as theft and ends the whole session.
    await request(app.getHttpServer()).post("/api/v1/auth/refresh").set("Cookie", [`quickerrand_refresh_token=${refreshToken}`]).expect(401);
    await request(app.getHttpServer()).post("/api/v1/auth/refresh").set("Cookie", [`quickerrand_refresh_token=${rotated}`]).expect(401);
    // The access token of the revoked session stops working immediately.
    await request(app.getHttpServer()).get("/api/v1/auth/me").set("Authorization", `Bearer ${res.body.accessToken}`).expect(401);
  });

  it("POST /api/v1/auth/logout revokes the session and clears the cookie", async () => {
    const login = await request(app.getHttpServer()).post("/api/v1/auth/login").send({ identifier: testEmail, password: testPassword }).expect(200);
    const token = refreshCookie(login);
    const res = await request(app.getHttpServer())
      .post("/api/v1/auth/logout")
      .set("Cookie", [`quickerrand_refresh_token=${token}`])
      .send({})
      .expect(200);

    const cookies = res.headers["set-cookie"] as unknown as string[];
    expect(cookies.some((c) => c.includes("quickerrand_refresh_token") && (c.includes("Max-Age=0") || c.includes("Expires=")))).toBe(true);
    await request(app.getHttpServer()).post("/api/v1/auth/refresh").set("Cookie", [`quickerrand_refresh_token=${token}`]).expect(401);
    await request(app.getHttpServer()).get("/api/v1/auth/me").set("Authorization", `Bearer ${login.body.accessToken}`).expect(401);
  });

  it("GET /api/v1/auth/me/export and DELETE /api/v1/auth/me anonymise the account", async () => {
    const login = await request(app.getHttpServer()).post("/api/v1/auth/login").send({ identifier: testEmail, password: testPassword }).expect(200);
    const auth = `Bearer ${login.body.accessToken}`;
    const exported = await request(app.getHttpServer()).get("/api/v1/auth/me/export").set("Authorization", auth).expect(200);
    expect(exported.body.account).toMatchObject({ email: testEmail, acceptedTermsVersion: "2026-01" });
    expect(JSON.stringify(exported.body)).not.toContain("argon2");

    await request(app.getHttpServer()).delete("/api/v1/auth/me").set("Authorization", auth).send({ password: "wrong" }).expect(401);
    await request(app.getHttpServer()).delete("/api/v1/auth/me").set("Authorization", auth).send({ password: testPassword }).expect(204);
    await request(app.getHttpServer()).post("/api/v1/auth/login").send({ identifier: testEmail, password: testPassword }).expect(401);
  });
});
