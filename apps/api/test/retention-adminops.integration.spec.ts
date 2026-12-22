import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DataSource } from "typeorm";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import * as path from "node:path";
import { RetentionService } from "../src/modules/retention/retention.service";
import { AdminOpsService } from "../src/modules/admin/admin-ops.service";
import { AdminService } from "../src/modules/admin/admin.service";
import { DispatchService } from "../src/modules/dispatch/dispatch.service";
import { backfillMissingPinNonces } from "../src/database/backfills/pin-nonce.backfill";
import { derivePin, hashPin } from "../src/modules/dispatch/handover-pin";

/**
 * Real-Postgres tests for retention, the admin dispatch centre and the PIN backfill (migrations through
 * 0012 suffice). Set F_TEST_DB to use a database other than DB_NAME.
 */
let ds: DataSource;
let campusId: string;
let buyerId: string;
let vendorId: string;

async function loadEntities(): Promise<Function[]> {
  const srcDir = path.join(__dirname, "../src");
  const files = (readdirSync(srcDir, { recursive: true }) as string[]).filter((f) => f.endsWith(".entity.ts"));
  const modules = await Promise.all(files.map((f) => import(path.join(srcDir, f))));
  return modules.flatMap((m) => Object.values(m).filter((v): v is Function => typeof v === "function"));
}

const one = async (sql: string, params: unknown[] = []) => (await ds.query(sql, params))[0];

async function account(): Promise<string> {
  return (await one(`INSERT INTO accounts (email, phone, password_hash, full_name) VALUES ($1, $2, 'x', 'Test Person') RETURNING id`, [
    `f-${randomUUID()}@test.ng`,
    `+23481${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
  ])).id;
}

async function order(status: string, updatedAgo = "0 minutes"): Promise<string> {
  return (await one(
    `INSERT INTO orders (order_number, buyer_id, vendor_id, service_type, status, campus_id, pickup_address_text, dropoff_address_text,
       pickup_location, dropoff_location, subtotal_kobo, delivery_fee_kobo, service_fee_kobo, total_kobo, updated_at)
     VALUES ($1, $2, $3, 'FOOD_AND_DRINKS', $4, $5, 'Gate', 'Hall', ST_SetSRID(ST_MakePoint(7.6, 11.1), 4326),
       ST_SetSRID(ST_MakePoint(7.61, 11.11), 4326), 1000, 500, 100, 1600, NOW() - $6::interval) RETURNING id`,
    [`F-${randomUUID().slice(0, 12)}`, buyerId, vendorId, status, campusId, updatedAgo],
  )).id;
}

async function runner(opts: { status?: string; online?: boolean; lastSeenAgo?: string; updatedAgo?: string; doc?: string } = {}) {
  const accountId = await account();
  const { id } = await one(
    `INSERT INTO runner_profiles (account_id, campus_id, vehicle_type, student_id_url, status, is_verified, eligible_services, updated_at)
     VALUES ($1, $2, 'BICYCLE', $3, $4, TRUE, '{FOOD_AND_DRINKS}', NOW() - $5::interval) RETURNING id`,
    [accountId, campusId, opts.doc ?? `RUNNER_IDENTITY/${accountId}/${randomUUID()}.pdf`, opts.status ?? "APPROVED", opts.updatedAgo ?? "0 minutes"],
  );
  await ds.query(
    `INSERT INTO runner_presence (runner_id, location, is_online, last_seen_at) VALUES ($1, ST_SetSRID(ST_MakePoint(7.6, 11.1), 4326), $2, NOW() - $3::interval)`,
    [id, opts.online ?? true, opts.lastSeenAgo ?? "0 minutes"],
  );
  return { id: id as string, accountId };
}

async function job(orderId: string, status: string, createdAgo = "0 minutes", updatedAgo = createdAgo, nonce: string | null = "n0") {
  return (await one(
    `INSERT INTO fulfillment_jobs (order_id, status, pin_nonce, created_at, updated_at) VALUES ($1, $2, $3, NOW() - $4::interval, NOW() - $5::interval) RETURNING id`,
    [orderId, status, nonce, createdAgo, updatedAgo],
  )).id as string;
}

beforeAll(async () => {
  ds = new DataSource({
    type: "postgres",
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    username: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.F_TEST_DB ?? process.env.DB_NAME,
    entities: await loadEntities(),
    synchronize: false,
  });
  await ds.initialize();
  campusId = (await one(
    // Inactive and far away, so it never shadows real campuses in campus lookups on a shared DB.
    `INSERT INTO campuses (name, code, boundary, is_active) VALUES ('F', $1, ST_GeomFromText('POLYGON((50 50,50 51,51 51,51 50,50 50))', 4326), FALSE) RETURNING id`,
    [`F${randomUUID().slice(0, 8)}`],
  )).id;
  buyerId = await account();
  vendorId = (await one(
    `INSERT INTO vendors (owner_id, campus_id, name, slug, category, location, address_text, phone)
     VALUES ($1, $2, 'V', $3, 'FOOD', ST_SetSRID(ST_MakePoint(7.6, 11.1), 4326), 'addr', '+2348000000000') RETURNING id`,
    [buyerId, campusId, `fv-${randomUUID()}`],
  )).id;
});

afterAll(async () => {
  if (ds?.isInitialized) await ds.destroy();
});

describe("RetentionService (real DB)", () => {
  it("purges each category past its window and keeps everything else", async () => {
    const stale = await runner({ online: false, lastSeenAgo: "31 days" });
    const fresh = await runner({ online: false, lastSeenAgo: "2 days" });

    const oldOrder = await order("DELIVERED", "181 days");
    const recentOrder = await order("DELIVERED", "10 days");
    const activeOldOrder = await order("IN_TRANSIT", "200 days");
    const attachment = `CHAT_ATTACHMENT/${buyerId}/${randomUUID()}.jpg`;
    await ds.query(
      `INSERT INTO chat_messages (order_id, sender_id, message_text, attachment_key) VALUES ($1,$4,'old',$5), ($2,$4,'recent',NULL), ($3,$4,'active',NULL)`,
      [oldOrder, recentOrder, activeOldOrder, buyerId, attachment],
    );

    const rejectedDoc = `RUNNER_IDENTITY/${randomUUID()}/${randomUUID()}.pdf`;
    const rejected = await runner({ status: "REJECTED", updatedAgo: "31 days", doc: rejectedDoc });
    const recentlyRejected = await runner({ status: "REJECTED", updatedAgo: "3 days" });

    const quote = (ago: string) => one(`INSERT INTO order_quotes (buyer_id, payload, total_kobo, expires_at) VALUES ($1, '{}', 100, NOW() - $2::interval) RETURNING id`, [buyerId, ago]);
    const oldQuote = await quote("8 days");
    const usedQuote = await quote("8 days");
    const newQuote = await quote("1 day");
    await ds.query(`UPDATE orders SET quote_id = $1 WHERE id = $2`, [usedQuote.id, recentOrder]);

    const storage = { deletePrivateObject: vi.fn() };
    const svc = new RetentionService(ds, storage as any);
    // Shared DB may hold other old rows; assert on ours.
    const result = await svc.runOnce();
    expect(Object.values(result).every((n) => n >= 0)).toBe(true);

    const presence = await ds.query(`SELECT runner_id FROM runner_presence WHERE runner_id = ANY($1)`, [[stale.id, fresh.id]]);
    expect(presence.map((p: any) => p.runner_id)).toEqual([fresh.id]);

    const chat = await ds.query(`SELECT message_text FROM chat_messages WHERE order_id = ANY($1) ORDER BY message_text`, [[oldOrder, recentOrder, activeOldOrder]]);
    expect(chat.map((c: any) => c.message_text)).toEqual(["active", "recent"]);
    expect(storage.deletePrivateObject).toHaveBeenCalledWith(attachment);

    const docs = await ds.query(`SELECT id, student_id_url FROM runner_profiles WHERE id = ANY($1)`, [[rejected.id, recentlyRejected.id]]);
    expect(docs.find((d: any) => d.id === rejected.id).student_id_url).toBe("");
    expect(docs.find((d: any) => d.id === recentlyRejected.id).student_id_url).not.toBe("");
    expect(storage.deletePrivateObject).toHaveBeenCalledWith(rejectedDoc);

    const quotes = await ds.query(`SELECT id FROM order_quotes WHERE id = ANY($1)`, [[oldQuote.id, usedQuote.id, newQuote.id]]);
    expect(quotes.map((q: any) => q.id).sort()).toEqual([usedQuote.id, newQuote.id].sort());
  });

  it("keeps rows whose stored objects could not be deleted (retried next run)", async () => {
    const oldOrder = await order("CANCELLED", "190 days");
    await ds.query(`INSERT INTO chat_messages (order_id, sender_id, message_text, attachment_key) VALUES ($1, $2, 'x', $3)`, [
      oldOrder, buyerId, `CHAT_ATTACHMENT/${buyerId}/${randomUUID()}.jpg`,
    ]);
    const svc = new RetentionService(ds, { deletePrivateObject: vi.fn().mockRejectedValue(new Error("R2 down")) } as any);
    await svc.purgeChatMessages();
    expect(await ds.query(`SELECT 1 FROM chat_messages WHERE order_id = $1`, [oldOrder])).toHaveLength(1);
  });
});

describe("Admin dispatch centre (real DB)", () => {
  const gateway = { evictFromOrder: vi.fn(), broadcastOrderStatus: vi.fn(), broadcastRunnerOffer: vi.fn() };
  const dispatch = () => new DispatchService(null as any, null as any, null as any, null as any, null as any, ds, null as any, gateway as any);
  const ops = () => new AdminOpsService(ds, new AdminService(null as any, null as any, null as any, null as any, null as any, null as any, null as any, null as any, null as any), dispatch(), gateway as any);
  const reason = { reasonCode: "RUNNER_UNRESPONSIVE" as const, note: "Runner not moving for 40 minutes" };

  it("flags stuck jobs and reports overview KPIs", async () => {
    const stuckSearching = await job(await order("READY_FOR_PICKUP"), "SEARCHING_RUNNER", "15 minutes");
    const freshSearching = await job(await order("READY_FOR_PICKUP"), "SEARCHING_RUNNER", "2 minutes");
    const stuckAssigned = await job(await order("RUNNER_ASSIGNED"), "RUNNER_ASSIGNED", "60 minutes", "45 minutes");

    const { data } = await ops().listDispatchJobs({ stuck: true, limit: 100 });
    const ids = data.map((j) => j.id);
    expect(ids).toEqual(expect.arrayContaining([stuckSearching, stuckAssigned]));
    expect(ids).not.toContain(freshSearching);
    expect(data.find((j) => j.id === stuckSearching)).toMatchObject({ stuck: true, status: "SEARCHING_RUNNER", pickupLandmark: "Gate", dropoffLandmark: "Hall" });

    const overview = await ops().getOverview();
    expect(overview.stuckJobs).toBeGreaterThanOrEqual(2);
    expect(overview.ordersToday).toBeGreaterThanOrEqual(3);
    expect(Object.values(overview).filter((v) => typeof v === "number").every((v) => Number.isFinite(v))).toBe(true);

    const online = await runner();
    await runner({ online: false });
    const runners = await ops().listRunners({ status: "APPROVED", online: true, limit: 100 });
    expect(runners.data.every((r) => r.isOnline)).toBe(true);
    expect(runners.data.find((r) => r.id === online.id)).toEqual(expect.objectContaining({ isOnline: true, status: "APPROVED", eligibleServices: expect.any(Array) }));
  });

  it("reassign releases the runner, rotates PINs, offers to the chosen runner and audits", async () => {
    const adminId = await account();
    const oldRunner = await runner();
    const newRunner = await runner();
    const orderId = await order("RUNNER_ASSIGNED");
    const jobId = await job(orderId, "RUNNER_ASSIGNED", "40 minutes");
    await ds.query(`INSERT INTO runner_assignments (job_id, runner_id, status) VALUES ($1, $2, 'ACCEPTED')`, [jobId, oldRunner.id]);

    const res = await ops().reassignJob(adminId, jobId, newRunner.id, reason, { ip: "127.0.0.1" });
    expect(res).toMatchObject({ jobId, offersSent: 1, releasedRunnerId: oldRunner.id });

    expect((await one(`SELECT status FROM runner_assignments WHERE job_id = $1`, [jobId])).status).toBe("UNASSIGNED");
    expect((await one(`SELECT status FROM orders WHERE id = $1`, [orderId])).status).toBe("READY_FOR_PICKUP");
    const j = await one(`SELECT status, pin_nonce, delivery_pin_hash FROM fulfillment_jobs WHERE id = $1`, [jobId]);
    expect(j.status).toBe("SEARCHING_RUNNER");
    expect(j.pin_nonce).not.toBe("n0");
    expect(j.delivery_pin_hash).toBe(hashPin(orderId, derivePin(orderId, "delivery", j.pin_nonce)));
    expect(await ds.query(`SELECT 1 FROM dispatch_offers WHERE job_id = $1 AND runner_id = $2 AND status = 'OFFERED'`, [jobId, newRunner.id])).toHaveLength(1);
    const audit = await one(`SELECT action, reason_code, actor_id FROM audit_logs WHERE resource_id = $1`, [jobId]);
    expect(audit).toMatchObject({ action: "DISPATCH_JOB_REASSIGNED", reason_code: "RUNNER_UNRESPONSIVE", actor_id: adminId });
    expect(gateway.evictFromOrder).toHaveBeenCalledWith(orderId, oldRunner.accountId);

    // After pickup an admin cannot silently reassign.
    const picked = await job(await order("IN_TRANSIT"), "PICKED_UP");
    await expect(ops().reassignJob(adminId, picked, undefined, reason, {})).rejects.toThrow(/after pickup/);
  });

  it("retry expires open offers and is audited; only searching jobs can be retried", async () => {
    const adminId = await account();
    const jobId = await job(await order("READY_FOR_PICKUP"), "SEARCHING_RUNNER", "20 minutes");
    const r = await runner();
    await ds.query(`INSERT INTO dispatch_offers (job_id, runner_id, status, expires_at) VALUES ($1, $2, 'OFFERED', NOW() + interval '1 minute')`, [jobId, r.id]);
    const d = dispatch();
    (d as any).runnerService = { findAvailableRunners: vi.fn().mockResolvedValue([]) };
    const o = new AdminOpsService(ds, new AdminService(...(Array(9).fill(null) as [any, any, any, any, any, any, any, any, any])), d, gateway as any);
    await expect(o.retryJob(adminId, jobId, reason, {})).resolves.toEqual({ jobId, offersSent: 0 });
    expect((await one(`SELECT status FROM dispatch_offers WHERE job_id = $1`, [jobId])).status).toBe("EXPIRED");
    expect((await one(`SELECT action FROM audit_logs WHERE resource_id = $1`, [jobId])).action).toBe("DISPATCH_JOB_RETRIED");

    const assigned = await job(await order("RUNNER_ASSIGNED"), "RUNNER_ASSIGNED");
    await expect(o.retryJob(adminId, assigned, reason, {})).rejects.toThrow(/still searching/);
  });
});

describe("PIN nonce backfill (migration 0014)", () => {
  it("gives open legacy jobs a nonce and matching hashes; leaves closed jobs alone", async () => {
    const openOrder = await order("RUNNER_ASSIGNED");
    const openJob = await job(openOrder, "RUNNER_ASSIGNED", "1 hour", "1 hour", null);
    const closedJob = await job(await order("DELIVERED"), "DELIVERED", "1 hour", "1 hour", null);
    const qr = ds.createQueryRunner();
    try {
      await backfillMissingPinNonces(qr);
    } finally {
      await qr.release();
    }
    const j = await one(`SELECT pin_nonce, pickup_pin_hash, delivery_pin_hash FROM fulfillment_jobs WHERE id = $1`, [openJob]);
    expect(j.pin_nonce).toMatch(/^[0-9a-f]{32}$/);
    expect(j.pickup_pin_hash).toBe(hashPin(openOrder, derivePin(openOrder, "pickup", j.pin_nonce)));
    expect(j.delivery_pin_hash).toBe(hashPin(openOrder, derivePin(openOrder, "delivery", j.pin_nonce)));
    expect((await one(`SELECT pin_nonce FROM fulfillment_jobs WHERE id = $1`, [closedJob])).pin_nonce).toBeNull();
  });
});
