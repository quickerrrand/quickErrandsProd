import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { DataSource } from "typeorm";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import * as path from "node:path";
import { PaymentsService } from "../src/modules/payments/payments.service";
import { PaystackService, PaystackVerifyResponse } from "../src/modules/payments/paystack.service";
import { PaymentAttempt, PaymentAttemptStatus } from "../src/modules/payments/entities/payment-attempt.entity";
import { PaymentRefund, RefundStatus } from "../src/modules/payments/entities/payment-refund.entity";
import { LedgerService } from "../src/modules/ledger/ledger.service";
import { LedgerAccount, LedgerAccountType } from "../src/modules/ledger/entities/ledger-account.entity";
import { JournalTransaction } from "../src/modules/ledger/entities/journal-transaction.entity";
import { JournalPosting } from "../src/modules/ledger/entities/journal-posting.entity";
import { Order, OrderStatus } from "../src/modules/orders/entities/order.entity";
import { PaymentIntent, PaymentStatus } from "../src/modules/orders/entities/payment-intent.entity";
import { Account } from "../src/modules/auth/entities/account.entity";
import { Vendor } from "../src/modules/vendors/entities/vendor.entity";
import { RunnerProfile } from "../src/modules/runners/entities/runner-profile.entity";
import { OutboxProcessorService } from "../src/modules/workers/services/outbox-processor.service";
import { InventorySweeperService } from "../src/modules/workers/services/inventory-sweeper.service";

/**
 * Real-Postgres tests for settlement, ledger, refunds and the outbox. Needs migrations through
 * 1730480000009; set PAYMENTS_TEST_DB to use a database other than DB_NAME.
 */
let ds: DataSource;

/** TypeORM cannot require .ts entity files itself, so import them through Vitest. */
async function loadEntities(): Promise<Function[]> {
  const srcDir = path.join(__dirname, "../src");
  const files = (readdirSync(srcDir, { recursive: true }) as string[]).filter((f) => f.endsWith(".entity.ts"));
  const modules = await Promise.all(files.map((f) => import(path.join(srcDir, f))));
  return modules.flatMap((m) => Object.values(m).filter((v): v is Function => typeof v === "function"));
}

let campusId: string;
let buyerId: string;
let vendorId: string;
let verified: Map<string, PaystackVerifyResponse>;
let paystack: Record<string, ReturnType<typeof vi.fn>>;
let dispatch: { initiateDispatch: ReturnType<typeof vi.fn> };
let ledger: LedgerService;
let payments: PaymentsService;

async function makeOrder(overrides: Partial<Record<string, unknown>> = {}): Promise<string> {
  const o = {
    status: OrderStatus.AWAITING_PAYMENT,
    vendor_id: vendorId,
    subtotal_kobo: 250000,
    delivery_fee_kobo: 70000,
    service_fee_kobo: 25000,
    packaging_fee_kobo: 5000,
    tip_kobo: 10000,
    total_kobo: 360000,
    ...overrides,
  };
  const [row] = await ds.query(
    `INSERT INTO orders (order_number, buyer_id, vendor_id, service_type, status, campus_id,
       pickup_address_text, dropoff_address_text, pickup_location, dropoff_location,
       subtotal_kobo, delivery_fee_kobo, service_fee_kobo, packaging_fee_kobo, tip_kobo, total_kobo)
     VALUES ($1, $2, $3, 'FOOD_AND_DRINKS', $4, $5, 'A', 'B',
       ST_SetSRID(ST_MakePoint(7.6, 11.1), 4326), ST_SetSRID(ST_MakePoint(7.61, 11.11), 4326),
       $6, $7, $8, $9, $10, $11) RETURNING id`,
    [`T-${randomUUID().slice(0, 12)}`, buyerId, o.vendor_id, o.status, campusId,
      o.subtotal_kobo, o.delivery_fee_kobo, o.service_fee_kobo, o.packaging_fee_kobo, o.tip_kobo, o.total_kobo],
  );
  return row.id;
}

async function attemptFor(orderId: string, amountKobo: number): Promise<string> {
  const reference = `QE-${randomUUID()}`;
  await ds.getRepository(PaymentAttempt).insert({ orderId, reference, amountKobo });
  verified.set(reference, { status: "success", amountKobo, currency: "NGN", reference, metadata: { orderId } });
  return reference;
}

const journal = (refId: string, kind: string) =>
  ds.getRepository(JournalTransaction).findOne({ where: { referenceId: refId, kind } });

async function netOf(txId: string): Promise<number> {
  const [r] = await ds.query(
    `SELECT COALESCE(SUM(CASE WHEN entry_type='DEBIT' THEN amount_kobo ELSE -amount_kobo END),0) AS n
     FROM journal_postings WHERE transaction_id = $1`,
    [txId],
  );
  return Number(r.n);
}

const accountBalance = async (type: LedgerAccountType, owner?: string) =>
  ledger.getAccountBalance((await ledger.getOrCreateAccount(type, owner)).id);

const webhook = (event: string, data: Record<string, unknown>) => payments.handleWebhook("raw", "sig", { event, data });

beforeAll(async () => {
  ds = new DataSource({
    type: "postgres",
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    username: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.PAYMENTS_TEST_DB ?? process.env.DB_NAME,
    entities: await loadEntities(),
    synchronize: false,
  });
  await ds.initialize();
  const [{ exists }] = await ds.query(`SELECT to_regclass('payment_attempts') IS NOT NULL AS exists`);
  if (!exists) throw new Error("Run migrations through 1730480000009 on the test database first");

  [{ id: campusId }] = await ds.query(
    `INSERT INTO campuses (name, code, boundary) VALUES ('Test', $1,
       ST_GeomFromText('POLYGON((7 11,7 12,8 12,8 11,7 11))', 4326)) RETURNING id`,
    [`T${randomUUID().slice(0, 8)}`],
  );
  [{ id: buyerId }] = await ds.query(
    `INSERT INTO accounts (email, phone, password_hash, full_name) VALUES ($1, $2, 'x', 'Buyer') RETURNING id`,
    [`b-${randomUUID()}@test.ng`, `+23480${Math.floor(Math.random() * 1e8)}`],
  );
  [{ id: vendorId }] = await ds.query(
    `INSERT INTO vendors (owner_id, campus_id, name, slug, category, location, address_text, phone)
     VALUES ($1, $2, 'V', $3, 'FOOD', ST_SetSRID(ST_MakePoint(7.6, 11.1), 4326), 'addr', '+2348000000000') RETURNING id`,
    [buyerId, campusId, `v-${randomUUID()}`],
  );
});

afterAll(async () => {
  // The test campus overlaps real campuses; deactivate it so campus/locate e2e suites are unaffected.
  if (campusId) await ds.query(`UPDATE campuses SET is_active = false WHERE id = $1`, [campusId]);
  if (ds?.isInitialized) await ds.destroy();
});

beforeEach(() => {
  verified = new Map();
  paystack = {
    verifyWebhookSignature: vi.fn().mockReturnValue(true),
    verifyTransaction: vi.fn(async (ref: string) => verified.get(ref)),
    initializeTransaction: vi.fn(async (o: { reference: string }) => ({
      authorizationUrl: "https://checkout.paystack.com/x",
      accessCode: "ac",
      reference: o.reference,
    })),
    createRefund: vi.fn(async (ref: string, amountKobo: number) => ({
      id: `rf-${ref}`,
      status: "pending",
      amountKobo,
      currency: "NGN",
      transactionReference: ref,
    })),
    fetchRefund: vi.fn(),
  };
  dispatch = { initiateDispatch: vi.fn().mockResolvedValue({}) };
  ledger = new LedgerService(
    ds.getRepository(LedgerAccount),
    ds.getRepository(JournalTransaction),
    ds.getRepository(JournalPosting),
    ds.getRepository(Order),
    ds.getRepository(Vendor),
    ds.getRepository(RunnerProfile),
    ds,
  );
  payments = new PaymentsService(
    ds.getRepository(Order),
    ds.getRepository(PaymentAttempt),
    ds.getRepository(PaymentRefund),
    ds.getRepository(Account),
    paystack as unknown as PaystackService,
    ledger,
    dispatch as any,
    { get: (k: string) => (k === "WEB_APP_URL" ? "https://app.quickerrand.ng" : undefined) } as any,
    ds,
  );
});

describe("payment initialization", () => {
  it("creates one attempt per uuid reference and builds the callback from WEB_APP_URL", async () => {
    const orderId = await makeOrder();
    const res = await payments.initializeOrderPayment(buyerId, orderId, { callbackUrl: "https://evil.example/orders/x" });
    expect(res.reference).toMatch(/^QE-[0-9a-f-]{36}$/);
    expect(paystack.initializeTransaction.mock.calls[0][0].callbackUrl).toBe("https://app.quickerrand.ng/orders/x");
    const second = await payments.initializeOrderPayment(buyerId, orderId, {});
    expect(paystack.initializeTransaction.mock.calls[1][0].callbackUrl).toBe(`https://app.quickerrand.ng/orders/${orderId}`);
    expect(await ds.getRepository(PaymentAttempt).count({ where: { orderId } })).toBe(2);
    expect(second.reference).not.toBe(res.reference);
  });

  it("refuses to initialize when the intent is already PAID", async () => {
    const orderId = await makeOrder();
    await webhook("charge.success", { reference: await attemptFor(orderId, 360000) });
    await ds.query(`UPDATE orders SET status = 'AWAITING_PAYMENT' WHERE id = $1`, [orderId]);
    await expect(payments.initializeOrderPayment(buyerId, orderId, {})).rejects.toThrow(/already been paid/);
  });
});

describe("settlement and ledger", () => {
  it("posts a balanced capture with no runner, parking the runner share in RUNNER_CLEARING", async () => {
    const orderId = await makeOrder();
    const reference = await attemptFor(orderId, 360000);

    await webhook("charge.success", { reference, amount: 1 }); // payload amount is ignored

    const capture = await journal(orderId, "CAPTURE");
    expect(capture).toBeTruthy();
    expect(await netOf(capture!.id)).toBe(0);
    const runnerShare = 70000 - Math.round(70000 * 0.15) + 10000;
    // Measure this capture's own postings: RUNNER_CLEARING is shared with test files running in parallel.
    const clearing = await ledger.getOrCreateAccount(LedgerAccountType.RUNNER_CLEARING);
    const [{ credit }] = await ds.query(
      `SELECT COALESCE(SUM(CASE WHEN entry_type='CREDIT' THEN amount_kobo ELSE -amount_kobo END),0) AS credit
       FROM journal_postings WHERE transaction_id = $1 AND account_id = $2`,
      [capture!.id, clearing.id],
    );
    expect(Number(credit)).toBe(runnerShare);
    expect(await accountBalance(LedgerAccountType.VENDOR_PAYABLE, vendorId)).toBeGreaterThan(0);
    const order = await ds.getRepository(Order).findOneByOrFail({ id: orderId });
    expect(order.status).toBe(OrderStatus.CONFIRMED);

    const runnerId = randomUUID();
    await ds.transaction((em) => ledger.recognizeRunnerEarnings(em, orderId, runnerId));
    await ds.transaction((em) => ledger.recognizeRunnerEarnings(em, orderId, runnerId));
    expect(await accountBalance(LedgerAccountType.RUNNER_PAYABLE, runnerId)).toBe(runnerShare);
    // Earnings recognition empties this order's share of RUNNER_CLEARING.
    const [{ net }] = await ds.query(
      `SELECT COALESCE(SUM(CASE WHEN p.entry_type='DEBIT' THEN p.amount_kobo ELSE -p.amount_kobo END),0) AS net
       FROM journal_postings p JOIN journal_transactions t ON t.id = p.transaction_id
       WHERE t.reference_id = $1 AND p.account_id = $2`,
      [orderId, clearing.id],
    );
    expect(Number(net)).toBe(0);
  });

  it("routes errand purchase money to ERRAND_PURCHASE_CLEARING, moves to READY_FOR_PICKUP and dispatches", async () => {
    const orderId = await makeOrder({ vendor_id: null, packaging_fee_kobo: 0, total_kobo: 355000 });
    await webhook("charge.success", { reference: await attemptFor(orderId, 355000) });
    const capture = await journal(orderId, "CAPTURE");
    expect(await netOf(capture!.id)).toBe(0);
    expect((await ds.getRepository(Order).findOneByOrFail({ id: orderId })).status).toBe(OrderStatus.READY_FOR_PICKUP);
    expect(dispatch.initiateDispatch).toHaveBeenCalledOnce();
  });

  it("keeps the capture when dispatch fails inside its savepoint", async () => {
    dispatch.initiateDispatch.mockImplementation(async (_id: string, _a: unknown, inner: any) => {
      await inner.query("SELECT 1/0");
    });
    const orderId = await makeOrder({ vendor_id: null, packaging_fee_kobo: 0, total_kobo: 355000 });
    await webhook("charge.success", { reference: await attemptFor(orderId, 355000) });
    expect(await journal(orderId, "CAPTURE")).toBeTruthy();
    expect((await ds.getRepository(Order).findOneByOrFail({ id: orderId })).status).toBe(OrderStatus.READY_FOR_PICKUP);
  });

  it("balances a pickup order with no delivery fee or tip", async () => {
    const orderId = await makeOrder({ delivery_fee_kobo: 0, tip_kobo: 0, total_kobo: 280000 });
    await webhook("charge.success", { reference: await attemptFor(orderId, 280000) });
    expect(await netOf((await journal(orderId, "CAPTURE"))!.id)).toBe(0);
  });

  it("balances a total that differs from its breakdown via UNRECONCILED_DIFFERENCE", async () => {
    const orderId = await makeOrder({ total_kobo: 300000 }); // e.g. vendor-revised total
    await webhook("charge.success", { reference: await attemptFor(orderId, 300000) });
    const capture = await journal(orderId, "CAPTURE");
    expect(await netOf(capture!.id)).toBe(0);
  });

  it("is idempotent under replayed and concurrent webhooks", async () => {
    const orderId = await makeOrder();
    const reference = await attemptFor(orderId, 360000);
    await Promise.all([webhook("charge.success", { reference }), webhook("charge.success", { reference })]);
    await webhook("charge.success", { reference });

    expect(paystack.verifyTransaction).toHaveBeenCalledTimes(3);
    const [{ n }] = await ds.query(
      `SELECT COUNT(*)::int AS n FROM journal_transactions WHERE reference_id = $1 AND kind = 'CAPTURE'`,
      [orderId],
    );
    expect(n).toBe(1);
    const [{ reserved }] = await ds.query(`SELECT COUNT(*)::int AS reserved FROM payment_intents WHERE order_id = $1 AND status = 'PAID'`, [orderId]);
    expect(reserved).toBe(1);
  });

  it("refunds a capture whose amount does not match and leaves the order unpaid", async () => {
    const orderId = await makeOrder();
    const reference = await attemptFor(orderId, 360000);
    verified.set(reference, { ...verified.get(reference)!, amountKobo: 100000 });

    await expect(webhook("charge.success", { reference })).resolves.toEqual({ received: true });

    const attempt = await ds.getRepository(PaymentAttempt).findOneByOrFail({ reference });
    expect(attempt.status).toBe(PaymentAttemptStatus.CAPTURED_REFUND_REQUIRED);
    expect((await ds.getRepository(Order).findOneByOrFail({ id: orderId })).status).toBe(OrderStatus.AWAITING_PAYMENT);
    expect(paystack.createRefund).toHaveBeenCalledWith(reference, 100000, expect.stringContaining("amount mismatch"));
    expect(await journal(orderId, "CAPTURE")).toBeNull();
    expect(await journal(reference, "UNMATCHED_CAPTURE")).toBeTruthy();
  });

  it("refunds a capture that arrives after the order was cancelled", async () => {
    const orderId = await makeOrder({ status: OrderStatus.CANCELLED });
    const reference = await attemptFor(orderId, 360000);
    await webhook("charge.success", { reference });

    const refund = await ds.getRepository(PaymentRefund).findOneByOrFail({ paymentReference: reference });
    expect(refund.status).toBe(RefundStatus.PENDING);
    expect(refund.providerRefundId).toBe(`rf-${reference}`);
    expect((await ds.getRepository(Order).findOneByOrFail({ id: orderId })).status).toBe(OrderStatus.CANCELLED);

    // refund.processed is only trusted after re-reading the refund from Paystack.
    paystack.fetchRefund.mockResolvedValue({ id: `rf-${reference}`, status: "processed", amountKobo: 360000, currency: "NGN", transactionReference: reference });
    await webhook("refund.processed", { id: `rf-${reference}`, transaction_reference: reference });
    expect(await journal(reference, "REFUND")).toBeTruthy();
    expect((await ds.getRepository(PaymentAttempt).findOneByOrFail({ reference })).status).toBe(PaymentAttemptStatus.REFUNDED);
  });

  it("refunds a second capture on an already-paid order", async () => {
    const orderId = await makeOrder();
    await webhook("charge.success", { reference: await attemptFor(orderId, 360000) });
    const second = await attemptFor(orderId, 360000);
    await webhook("charge.success", { reference: second });
    expect((await ds.getRepository(PaymentAttempt).findOneByOrFail({ reference: second })).status).toBe(
      PaymentAttemptStatus.CAPTURED_REFUND_REQUIRED,
    );
  });
});

describe("refundOrder", () => {
  it("is idempotent and reverses the capture only once the provider confirms", async () => {
    const orderId = await makeOrder();
    const reference = await attemptFor(orderId, 360000);
    await webhook("charge.success", { reference });
    const runnerId = randomUUID();
    await ds.transaction((em) => ledger.recognizeRunnerEarnings(em, orderId, runnerId));

    await payments.refundOrder(orderId, "admin cancel");
    await payments.refundOrder(orderId, "admin cancel");
    expect(paystack.createRefund).toHaveBeenCalledOnce();
    expect(await ds.getRepository(PaymentRefund).count({ where: { orderId } })).toBe(1);
    expect(await journal(orderId, "CAPTURE_REVERSAL")).toBeNull();

    paystack.fetchRefund.mockResolvedValue({ id: `rf-${reference}`, status: "processed", amountKobo: 360000, currency: "NGN", transactionReference: reference });
    await webhook("refund.processed", { id: `rf-${reference}` });
    await webhook("refund.processed", { id: `rf-${reference}` });

    const reversal = await journal(orderId, "CAPTURE_REVERSAL");
    expect(reversal).toBeTruthy();
    expect(await netOf(reversal!.id)).toBe(0);
    expect(await accountBalance(LedgerAccountType.RUNNER_PAYABLE, runnerId)).toBe(0);
    expect(await accountBalance(LedgerAccountType.VENDOR_PAYABLE, vendorId)).toBeGreaterThanOrEqual(0);
    const intent = await ds.getRepository(PaymentIntent).findOneByOrFail({ orderId });
    expect(intent.status).toBe(PaymentStatus.REFUNDED);
  });

  it("marks a refund FAILED on provider failure and is a no-op for never-captured orders", async () => {
    const orderId = await makeOrder();
    const reference = await attemptFor(orderId, 360000);
    await webhook("charge.success", { reference });
    await payments.refundOrder(orderId, "test");
    paystack.fetchRefund.mockResolvedValue({ id: `rf-${reference}`, status: "failed", amountKobo: 360000, currency: "NGN" });
    await webhook("refund.failed", { id: `rf-${reference}` });
    expect((await ds.getRepository(PaymentRefund).findOneByOrFail({ orderId })).status).toBe(RefundStatus.FAILED);
    expect(await journal(orderId, "CAPTURE_REVERSAL")).toBeNull();

    const unpaid = await makeOrder();
    await payments.refundOrder(unpaid, "nothing captured");
    expect(await ds.getRepository(PaymentRefund).count({ where: { orderId: unpaid } })).toBe(0);
  });
});

describe("ledger integrity", () => {
  it("rejects updates and deletes on journal tables", async () => {
    const orderId = await makeOrder();
    await webhook("charge.success", { reference: await attemptFor(orderId, 360000) });
    const capture = await journal(orderId, "CAPTURE");
    await expect(ds.query(`UPDATE journal_postings SET amount_kobo = 1 WHERE transaction_id = $1`, [capture!.id])).rejects.toThrow(/append-only/);
    await expect(ds.query(`DELETE FROM journal_transactions WHERE id = $1`, [capture!.id])).rejects.toThrow(/append-only/);
  });

  it("has exactly one platform account per type", async () => {
    const [a, b] = await Promise.all([
      ledger.getOrCreateAccount(LedgerAccountType.PLATFORM_REVENUE),
      ledger.getOrCreateAccount(LedgerAccountType.PLATFORM_REVENUE),
    ]);
    expect(a.id).toBe(b.id);
  });
});

describe("OutboxProcessorService", () => {
  it("claims rows with SKIP LOCKED so concurrent workers deliver each row once", async () => {
    const delivered: string[] = [];
    const notifications = {
      deliverOutboxMessage: vi.fn(async (_type: string, payload: { tag: string }) => {
        await new Promise((r) => setTimeout(r, 5));
        delivered.push(payload.tag);
      }),
    };
    const tag = randomUUID();
    for (let i = 0; i < 10; i++) {
      await ds.query(
        `INSERT INTO outbox_messages (event_type, aggregate_type, aggregate_id, payload) VALUES ('notification.test', 'T', $1, $2)`,
        [randomUUID(), JSON.stringify({ tag: `${tag}-${i}` })],
      );
    }
    const unknownId = randomUUID();
    await ds.query(
      `INSERT INTO outbox_messages (event_type, aggregate_type, aggregate_id, payload) VALUES ('mystery.event', 'T', $1, '{}')`,
      [unknownId],
    );
    const stuckId = randomUUID();
    await ds.query(
      `INSERT INTO outbox_messages (event_type, aggregate_type, aggregate_id, payload, status, locked_at)
       VALUES ('notification.test', 'T', $1, $2, 'PROCESSING', NOW() - interval '1 hour')`,
      [stuckId, JSON.stringify({ tag: `${tag}-stuck` })],
    );

    const make = () => new OutboxProcessorService(ds, notifications as any, payments);
    await Promise.all([make().processPendingMessages(500), make().processPendingMessages(500), make().processPendingMessages(500)]);

    const mine = delivered.filter((t) => t?.startsWith(tag)).sort();
    expect(mine).toHaveLength(11);
    expect(new Set(mine).size).toBe(11);
    const [unknown] = await ds.query(`SELECT status, last_error FROM outbox_messages WHERE aggregate_id = $1`, [unknownId]);
    expect(unknown.status).toBe("FAILED");
    expect(unknown.last_error).toMatch(/No outbox handler/);
  });

  it("retries a failed delivery with backoff and keeps it PENDING", async () => {
    const id = randomUUID();
    await ds.query(
      `INSERT INTO outbox_messages (event_type, aggregate_type, aggregate_id, payload, scheduled_for)
       VALUES ('notification.fail', 'T', $1, '{}', NOW() - interval '10 years')`,
      [id],
    );
    const notifications = { deliverOutboxMessage: vi.fn().mockRejectedValue(new Error("sms down")) };
    await new OutboxProcessorService(ds, notifications as any, payments).processPendingMessages(500);
    const [row] = await ds.query(
      `SELECT status, retry_count, scheduled_for > NOW() AS later FROM outbox_messages WHERE aggregate_id = $1`,
      [id],
    );
    expect(row).toMatchObject({ status: "PENDING", retry_count: 1, later: true });
  });
});

describe("InventorySweeperService", () => {
  it("expires unpaid orders past their hold but never orders awaiting the vendor", async () => {
    const [{ id: itemId }] = await ds.query(
      `INSERT INTO catalog_items (vendor_id, name, price_kobo, reserved_stock) VALUES ($1, 'Jollof', 1000, 4) RETURNING id`,
      [vendorId],
    );
    const unpaid = await makeOrder();
    const waiting = await makeOrder({ status: OrderStatus.AWAITING_VENDOR_CONFIRMATION });
    for (const orderId of [unpaid, waiting]) {
      await ds.query(
        `INSERT INTO inventory_reservations (order_id, catalog_item_id, quantity, reserved_until) VALUES ($1, $2, 2, NOW() - interval '1 minute')`,
        [orderId, itemId],
      );
    }

    await new InventorySweeperService(ds).sweepExpiredReservations();

    const statuses = await ds.query(`SELECT id, status FROM orders WHERE id = ANY($1)`, [[unpaid, waiting]]);
    expect(statuses.find((o: any) => o.id === unpaid).status).toBe(OrderStatus.EXPIRED);
    expect(statuses.find((o: any) => o.id === waiting).status).toBe(OrderStatus.AWAITING_VENDOR_CONFIRMATION);
    const [{ reserved_stock }] = await ds.query(`SELECT reserved_stock FROM catalog_items WHERE id = $1`, [itemId]);
    expect(reserved_stock).toBe(2);
  });
});
