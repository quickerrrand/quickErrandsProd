/**
 * Creates load-test fixtures against a NON-PRODUCTION API + its database (never run against production):
 * a throwaway campus, an admin, one approved 24/7 vendor with an item, BUYERS buyers and RUNNERS online runners.
 *   API_URL=http://localhost:4000 DATABASE_URL=postgres://postgres:postgres@localhost:5433/quickerrand \
 *     BUYERS=20 RUNNERS=12 node load-test/fixtures.mjs > load-test/fixtures.local.json
 * The API must run with NODE_ENV=test (rate limiter off; one IP registers many accounts) and
 * ENABLE_PAYMENT_SIMULATION=true (the dispatch race pays with the simulator).
 */
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";

const require = createRequire(new URL("../apps/api/package.json", import.meta.url));
const { Client } = require("pg");

const API = (process.env.API_URL || "http://localhost:4000") + "/api/v1";
const DATABASE_URL = process.env.DATABASE_URL || "postgres://postgres:postgres@localhost:5433/quickerrand";
if (/prod/i.test(API) || /prod/i.test(DATABASE_URL)) throw new Error("refusing to run against something that looks like production");
const BUYERS = Number(process.env.BUYERS || 20);
const RUNNERS = Number(process.env.RUNNERS || 12);
const REASON = { reasonCode: "VERIFICATION_PASSED", note: "Load-test fixture, not a real account" };

async function call(method, path, token, body, expected) {
  const res = await fetch(API + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (res.status !== expected) throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(json)}`);
  return json;
}

const phone = () => `+23480${Math.floor(10_000_000 + Math.random() * 90_000_000)}`;
async function register(label) {
  const r = await call("POST", "/auth/register", null, {
    email: `${label}.${randomUUID().slice(0, 8)}@load.quickerrand.test`, phone: phone(), password: "LoadTest123!",
    fullName: "Load Tester", acceptedTermsVersion: "2026-01", dateOfBirth: "2000-01-01",
  }, 201);
  return { token: r.accessToken, id: r.user.id };
}

const db = new Client({ connectionString: DATABASE_URL });
await db.connect();
const lat = 8.05 + Math.random() * 0.9;
const lng = 4.05 + Math.random() * 0.9;
const code = `LOAD_${randomUUID().slice(0, 8)}`;
const { rows: [campus] } = await db.query(
  `INSERT INTO campuses (name, code, boundary, is_active) VALUES ($1, $1, ST_MakeEnvelope($2, $3, $4, $5, 4326), TRUE) RETURNING id`,
  [code, lng - 0.02, lat - 0.02, lng + 0.02, lat + 0.02],
);

const admin = await register("admin");
await db.query(`INSERT INTO account_roles (id, account_id, role) VALUES (gen_random_uuid(), $1, 'SUPER_ADMIN')`, [admin.id]);
await db.end();

const owner = await register("owner");
const vendor = await call("POST", "/vendors", owner.token, {
  campusId: campus.id, name: `Load Kitchen ${code}`, category: "FOOD_AND_DRINKS", addressText: "Load Food Court",
  latitude: lat, longitude: lng, phone: "+2348011223344", autoAcceptOrders: true, acceptedTermsVersion: "2026-01",
}, 201);
await call("PATCH", `/admin/vendors/${vendor.id}/status`, admin.token, { status: "APPROVED", ...REASON }, 200);
const hours = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, openTime: "00:00:00", closeTime: "23:59:59" }));
await call("PUT", `/vendors/${vendor.id}/hours`, owner.token, { hours }, 200);
await call("PATCH", `/vendors/${vendor.id}`, owner.token, { isOpen: true }, 200);
const item = await call("POST", `/vendors/${vendor.id}/catalog/items`, owner.token, { name: "Jollof Rice", priceKobo: 150000, isAvailable: true }, 201);

const buyers = [];
for (let i = 0; i < BUYERS; i++) buyers.push((await register(`buyer${i}`)).token);

const runners = [];
for (let i = 0; i < RUNNERS; i++) {
  const r = await register(`runner${i}`);
  const profile = await call("POST", "/runners/onboard", r.token, { campusId: campus.id, vehicleType: "BICYCLE", studentIdUrl: `runners/load_${i}.pdf` }, 201);
  await call("PATCH", `/admin/runners/${profile.id}/status`, admin.token, { status: "APPROVED", ...REASON }, 200);
  await call("POST", "/runners/me/location", r.token, { latitude: lat + 0.001, longitude: lng + 0.001 }, 200);
  await call("PATCH", "/runners/me/status", r.token, { isOnline: true }, 200);
  runners.push(r.token);
}

console.log(JSON.stringify({
  campusId: campus.id, vendorId: vendor.id, catalogItemId: item.id, ownerToken: owner.token,
  dropoff: { lat: lat + 0.003, lng: lng - 0.002, landmark: "Load Hall Room 1" }, buyers, runners,
}, null, 2));
