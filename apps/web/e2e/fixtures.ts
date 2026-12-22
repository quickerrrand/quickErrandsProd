import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { E2E } from "./env";

// pg and ioredis are API dependencies; reuse them instead of adding them to the web app.
const apiRequire = createRequire(join(__dirname, "../../api/package.json"));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const { Client } = apiRequire("pg") as { Client: any };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const Redis = apiRequire("ioredis") as any;

export const PASSWORD = "E2eTest123!";
const REASON = { reasonCode: "VERIFICATION_PASSED", note: "E2E fixture, not a real account" };

export interface Account { email: string; phone: string; token: string; id: string }
export interface Fixtures {
  code: string;
  campusId: string;
  center: { lat: number; lng: number };
  admin: Account;
  owner: Account;
  vendor: { id: string; slug: string; name: string };
  item: { name: string; priceKobo: number; option: string; optionKobo: number };
  pendingVendorName: string;
  runner: Account;
  refundOrder: { id: string; orderNumber: string; buyerEmail: string };
}

export function loadFixtures(): Fixtures {
  return JSON.parse(readFileSync(E2E.fixturesPath, "utf8"));
}

export async function api<T = Record<string, unknown>>(method: string, path: string, token: string | null, body?: unknown, extraHeaders: Record<string, string> = {}): Promise<T> {
  const res = await fetch(E2E.apiURL + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extraHeaders },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(json)}`);
  return json as T;
}

/** Random Nigerian mobile in national format (0803 …), as a buyer would type it. */
export const nationalPhone = () => `080${Math.floor(10_000_000 + Math.random() * 90_000_000)}`;
export const uniqueEmail = (label: string) => `${label}.${randomUUID().slice(0, 8)}@e2e.quickerrand.test`;

export async function register(label: string): Promise<Account> {
  const email = uniqueEmail(label);
  const phone = nationalPhone();
  const r = await api<{ accessToken: string; user: { id: string } }>("POST", "/auth/register", null, {
    email, phone, password: PASSWORD, fullName: `E2E ${label}`, acceptedTermsVersion: "2026-01", dateOfBirth: "2000-01-01",
  });
  return { email, phone, token: r.accessToken, id: r.user.id };
}

export async function createFixtures(): Promise<Fixtures> {
  const db = new Client({ connectionString: E2E.databaseURL });
  await db.connect();
  // Away from real campuses and from the load-test band (lat/lng 8–9 / 4–5).
  const center = { lat: 5.05 + Math.random() * 0.9, lng: 5.05 + Math.random() * 0.9 };
  const code = `WEBE2E_${randomUUID().slice(0, 8)}`;
  const { rows: [campus] } = await db.query(
    `INSERT INTO campuses (name, code, boundary, is_active) VALUES ($1, $1, ST_MakeEnvelope($2, $3, $4, $5, 4326), TRUE) RETURNING id`,
    [code, center.lng - 0.02, center.lat - 0.02, center.lng + 0.02, center.lat + 0.02],
  );
  try {
    return await populate(db, campus.id, center, code);
  } catch (error) {
    await db.query(`UPDATE campuses SET is_active = FALSE WHERE id = $1`, [campus.id]);
    throw error;
  } finally {
    await db.end();
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function populate(db: any, campusId: string, center: Fixtures["center"], code: string): Promise<Fixtures> {
  const campus = { id: campusId };
  const admin = await register("admin");
  await db.query(`INSERT INTO account_roles (id, account_id, role) VALUES (gen_random_uuid(), $1, 'SUPER_ADMIN')`, [admin.id]);

  const vendorBody = (name: string) => ({
    campusId: campus.id, name, category: "FOOD_AND_DRINKS", addressText: "E2E Food Court",
    latitude: center.lat, longitude: center.lng, phone: "+2348011223344", autoAcceptOrders: true, acceptedTermsVersion: "2026-01",
  });
  const owner = await register("owner");
  const vendor = await api<{ id: string; slug: string; name: string }>("POST", "/vendors", owner.token, vendorBody(`E2E Kitchen ${code}`));
  await api("PATCH", `/admin/vendors/${vendor.id}/status`, admin.token, { status: "APPROVED", ...REASON });
  const hours = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, openTime: "00:00:00", closeTime: "23:59:59" }));
  await api("PUT", `/vendors/${vendor.id}/hours`, owner.token, { hours });
  await api("PATCH", `/vendors/${vendor.id}`, owner.token, { isOpen: true });
  const item = { name: "E2E Jollof Rice", priceKobo: 150_000, option: "Chicken", optionKobo: 50_000 };
  const created = await api<{ id: string }>("POST", `/vendors/${vendor.id}/catalog/items`, owner.token, { name: item.name, priceKobo: item.priceKobo, isAvailable: true });
  const group = await api<{ id: string }>("POST", `/vendors/${vendor.id}/catalog/items/${created.id}/option-groups`, owner.token, { name: "Protein", minSelections: 1, maxSelections: 1 });
  const chicken = await api<{ id: string }>("POST", `/vendors/${vendor.id}/catalog/option-groups/${group.id}/options`, owner.token, { name: item.option, priceDeltaKobo: item.optionKobo });
  await api("POST", `/vendors/${vendor.id}/catalog/option-groups/${group.id}/options`, owner.token, { name: "Beef", priceDeltaKobo: 30_000 });

  const pendingOwner = await register("pending-owner");
  const pendingVendorName = `E2E Pending ${code}`;
  await api("POST", "/vendors", pendingOwner.token, vendorBody(pendingVendorName));

  const runner = await register("runner");
  const profile = await api<{ id: string }>("POST", "/runners/onboard", runner.token, { campusId: campus.id, vehicleType: "BICYCLE", studentIdUrl: "runners/e2e.pdf" });
  await api("PATCH", `/admin/runners/${profile.id}/status`, admin.token, { status: "APPROVED", ...REASON });

  // Quotes need an online runner nearby: bring the runner online only while this order is created.
  await api("POST", "/runners/me/location", runner.token, { latitude: center.lat + 0.001, longitude: center.lng + 0.001 });
  await api("PATCH", "/runners/me/status", runner.token, { isOnline: true });
  // A second buyer's paid order for the admin cancel-with-refund flow.
  const buyer2 = await register("buyer2");
  const quote = await api<{ quoteId: string }>("POST", "/orders/quote", buyer2.token, {
    vendorId: vendor.id, serviceType: "FOOD_AND_DRINKS",
    items: [{ catalogItemId: created.id, quantity: 1, optionIds: [chicken.id] }],
    dropoff: { lat: center.lat + 0.003, lng: center.lng - 0.002, landmark: "E2E Hall Room 2" },
  });
  const order = await api<{ id: string; orderNumber: string }>("POST", "/orders", buyer2.token, { quoteId: quote.quoteId }, { "Idempotency-Key": `e2e-${randomUUID()}` });
  // Paid through the real initialize + verify path (Paystack stubbed), so a captured payment exists to refund.
  const payment = await api<{ reference: string }>("POST", `/payments/orders/${order.id}/initialize`, buyer2.token, { callbackPath: `/orders/${order.id}` });
  await api("GET", `/payments/verify/${encodeURIComponent(payment.reference)}`, buyer2.token);
  await api("PATCH", "/runners/me/status", runner.token, { isOnline: false });

  return { code, campusId: campus.id, center, admin, owner, vendor, item, pendingVendorName, runner, refundOrder: { id: order.id, orderNumber: order.orderNumber, buyerEmail: buyer2.email } };
}

/** Same cleanup as the API integration specs: the throwaway campus is deactivated; the runner goes offline. */
export async function teardownFixtures(fx: Fixtures): Promise<void> {
  const db = new Client({ connectionString: E2E.databaseURL });
  await db.connect();
  try {
    await db.query(`UPDATE campuses SET is_active = FALSE WHERE id = $1`, [fx.campusId]);
    await db.query(`UPDATE vendors SET is_open = FALSE WHERE campus_id = $1`, [fx.campusId]);
  } finally {
    await db.end();
  }
  const login = await api<{ accessToken: string }>("POST", "/auth/login", null, { identifier: fx.runner.email, password: PASSWORD }).catch(() => null);
  if (login) await api("PATCH", "/runners/me/status", login.accessToken, { isOnline: false }).catch(() => undefined);
}
