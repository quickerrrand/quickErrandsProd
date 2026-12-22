import { randomUUID } from "node:crypto";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { DataSource } from "typeorm";
import { AppModule } from "../../src/app.module";
import { GlobalExceptionFilter } from "../../src/common/filters/http-exception.filter";
import { AccountRoleType } from "../../src/modules/auth/entities/account-role.entity";

/** Shared e2e fixtures. Each suite gets its own throwaway campus so runners/vendors from other runs never interfere. */
export interface E2E {
  app: INestApplication;
  http: any;
  ds: DataSource;
  campus: { id: string; code: string; lat: number; lng: number };
}

export const ADMIN_REASON = { reasonCode: "VERIFICATION_PASSED", note: "Verified by the automated e2e suite" };

export async function setupE2E(): Promise<E2E> {
  process.env.ENABLE_PAYMENT_SIMULATION = "true";
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.setGlobalPrefix("api/v1");
  await app.init();
  const ds = app.get(DataSource);

  // Random 0.04° square well away from the seeded campuses (lat 8-9, lng 4-5) so boundaries never overlap theirs.
  const lat = 8.05 + Math.random() * 0.9;
  const lng = 4.05 + Math.random() * 0.9;
  const code = `E2E_${randomUUID().slice(0, 8)}`;
  const [{ id }] = await ds.query(
    `INSERT INTO campuses (name, code, boundary, is_active)
     VALUES ($1, $1, ST_MakeEnvelope($2, $3, $4, $5, 4326), TRUE) RETURNING id`,
    [code, lng - 0.02, lat - 0.02, lng + 0.02, lat + 0.02],
  );
  return { app, http: app.getHttpServer(), ds, campus: { id, code, lat, lng } };
}

export async function teardownE2E(ctx?: E2E): Promise<void> {
  if (!ctx) return;
  // Orders reference the campus (ON DELETE RESTRICT), so retire it instead of deleting; take its runners offline.
  await ctx.ds.query(`UPDATE campuses SET is_active = FALSE WHERE id = $1`, [ctx.campus.id]);
  await ctx.ds.query(
    `UPDATE runner_presence SET is_online = FALSE WHERE runner_id IN (SELECT id FROM runner_profiles WHERE campus_id = $1)`,
    [ctx.campus.id],
  );
  await ctx.app.close();
}

export const at = (ctx: E2E, dLat = 0, dLng = 0) => ({ lat: ctx.campus.lat + dLat, lng: ctx.campus.lng + dLng });

export const uniquePhone = () => `+23480${Math.floor(10_000_000 + Math.random() * 90_000_000)}`;

export interface TestUser {
  token: string;
  id: string;
  email: string;
  phone: string;
}

export async function registerUser(ctx: E2E, label: string, fullName = "E2E Tester"): Promise<TestUser> {
  const email = `${label}.${randomUUID().slice(0, 8)}@e2e.quickerrand.test`;
  const phone = uniquePhone();
  const res = await request(ctx.http).post("/api/v1/auth/register").send({
    email,
    phone,
    password: "E2ePassword123!",
    fullName,
    acceptedTermsVersion: "2026-01",
    dateOfBirth: "2000-01-01",
  });
  if (res.status !== 201) throw new Error(`register ${label} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { token: res.body.accessToken, id: res.body.user.id, email, phone };
}

export async function registerAdmin(ctx: E2E, label = "admin"): Promise<TestUser> {
  const user = await registerUser(ctx, label, "E2E Super Admin");
  await ctx.ds.query(`INSERT INTO account_roles (id, account_id, role) VALUES (gen_random_uuid(), $1, $2)`, [
    user.id,
    AccountRoleType.SUPER_ADMIN,
  ]);
  return user;
}

const ok = (res: request.Response, expected: number, what: string) => {
  if (res.status !== expected) throw new Error(`${what}: expected ${expected}, got ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
};

export function vendorPayload(ctx: E2E, overrides: Record<string, unknown> = {}) {
  const p = at(ctx);
  return {
    campusId: ctx.campus.id,
    name: `E2E Kitchen ${randomUUID().slice(0, 8)}`,
    category: "FOOD_AND_DRINKS",
    addressText: "E2E Food Court",
    latitude: p.lat,
    longitude: p.lng,
    phone: "+2348011223344",
    autoAcceptOrders: true,
    acceptedTermsVersion: "2026-01",
    ...overrides,
  };
}

/** Applies, gets admin approval, opens 24/7 (tests must not depend on wall-clock opening hours). */
export async function createApprovedVendor(
  ctx: E2E,
  ownerToken: string,
  adminToken: string,
  overrides: Record<string, unknown> = {},
): Promise<{ id: string; slug: string }> {
  const vendor = ok(
    await request(ctx.http).post("/api/v1/vendors").set("Authorization", `Bearer ${ownerToken}`).send(vendorPayload(ctx, overrides)),
    201,
    "create vendor",
  );
  ok(
    await request(ctx.http)
      .patch(`/api/v1/admin/vendors/${vendor.id}/status`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ status: "APPROVED", ...ADMIN_REASON }),
    200,
    "approve vendor",
  );
  await openAllDay(ctx, ownerToken, vendor.id);
  return { id: vendor.id, slug: vendor.slug };
}

export async function openAllDay(ctx: E2E, ownerToken: string, vendorId: string): Promise<void> {
  const hours = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, openTime: "00:00:00", closeTime: "23:59:59" }));
  ok(
    await request(ctx.http).put(`/api/v1/vendors/${vendorId}/hours`).set("Authorization", `Bearer ${ownerToken}`).send({ hours }),
    200,
    "set hours",
  );
  ok(
    await request(ctx.http).patch(`/api/v1/vendors/${vendorId}`).set("Authorization", `Bearer ${ownerToken}`).send({ isOpen: true }),
    200,
    "open vendor",
  );
}

export async function addCatalogItem(ctx: E2E, token: string, vendorId: string, name: string, priceKobo: number): Promise<string> {
  return ok(
    await request(ctx.http)
      .post(`/api/v1/vendors/${vendorId}/catalog/items`)
      .set("Authorization", `Bearer ${token}`)
      .send({ name, priceKobo, isAvailable: true }),
    201,
    "add catalog item",
  ).id;
}

export interface TestRunner extends TestUser {
  profileId: string;
}

/** Onboards, approves and (optionally) puts a runner online at an offset from the campus centre. */
export async function createRunner(
  ctx: E2E,
  adminToken: string,
  label: string,
  opts: { online?: boolean; dLat?: number; dLng?: number; fullName?: string } = {},
): Promise<TestRunner> {
  const user = await registerUser(ctx, label, opts.fullName ?? "E2E Runner");
  const profile = ok(
    await request(ctx.http)
      .post("/api/v1/runners/onboard")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ campusId: ctx.campus.id, vehicleType: "BICYCLE", studentIdUrl: `runners/${label}_student_id.pdf` }),
    201,
    "onboard runner",
  );
  ok(
    await request(ctx.http)
      .patch(`/api/v1/admin/runners/${profile.id}/status`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ status: "APPROVED", ...ADMIN_REASON }),
    200,
    "approve runner",
  );
  const p = at(ctx, opts.dLat ?? 0.001, opts.dLng ?? 0.001);
  ok(
    await request(ctx.http)
      .post("/api/v1/runners/me/location")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ latitude: p.lat, longitude: p.lng }),
    200,
    "runner location",
  );
  if (opts.online !== false) {
    ok(
      await request(ctx.http).patch("/api/v1/runners/me/status").set("Authorization", `Bearer ${user.token}`).send({ isOnline: true }),
      200,
      "runner online",
    );
  }
  return { ...user, profileId: profile.id };
}

export const dropoff = (ctx: E2E, landmark = "E2E Hall Room 10") => ({ ...at(ctx, 0.003, -0.002), landmark });

export function quote(ctx: E2E, buyerToken: string, body: Record<string, unknown>) {
  return request(ctx.http).post("/api/v1/orders/quote").set("Authorization", `Bearer ${buyerToken}`).send(body);
}

/** Quote then order, as the web checkout does. */
export async function placeOrder(ctx: E2E, buyerToken: string, quoteBody: Record<string, unknown>) {
  const q = ok(await quote(ctx, buyerToken, quoteBody), 200, "quote");
  return ok(
    await request(ctx.http)
      .post("/api/v1/orders")
      .set("Authorization", `Bearer ${buyerToken}`)
      .set("Idempotency-Key", `e2e-${randomUUID()}`)
      .send({ quoteId: q.quoteId }),
    201,
    "create order",
  );
}
