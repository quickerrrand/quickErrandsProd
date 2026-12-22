import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { DataSource } from "typeorm";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import * as path from "node:path";
import { PaymentsService } from "../src/modules/payments/payments.service";
import { PaystackNotFoundError, PaystackService, PaystackVerifyResponse } from "../src/modules/payments/paystack.service";
import { ReconciliationService } from "../src/modules/payments/reconciliation.service";
import { PaymentAttempt } from "../src/modules/payments/entities/payment-attempt.entity";
import { PaymentRefund } from "../src/modules/payments/entities/payment-refund.entity";
import { ReconciliationItem } from "../src/modules/payments/entities/reconciliation-item.entity";
import { LedgerService } from "../src/modules/ledger/ledger.service";
import { LedgerAccount, LedgerAccountType } from "../src/modules/ledger/entities/ledger-account.entity";
import { JournalTransaction } from "../src/modules/ledger/entities/journal-transaction.entity";
import { JournalPosting } from "../src/modules/ledger/entities/journal-posting.entity";
import { Order } from "../src/modules/orders/entities/order.entity";
import { Account } from "../src/modules/auth/entities/account.entity";
import { Vendor } from "../src/modules/vendors/entities/vendor.entity";
import { RunnerProfile } from "../src/modules/runners/entities/runner-profile.entity";
import { PayoutsService } from "../src/modules/payouts/payouts.service";
import { DisputesService } from "../src/modules/payouts/disputes.service";
import { savePayoutAccount } from "../src/modules/payouts/payout-accounts";
import { Payout, PayoutStatus } from "../src/modules/payouts/entities/payout.entity";
import { Dispute, DisputeStatus } from "../src/modules/payouts/entities/dispute.entity";

/**
 * Real-Postgres tests for refund crash safety, D7, reconciliation, payouts and disputes.
 * Needs migrations through 1730480000013; set PAYMENTS_TEST_DB to use a database other than DB_NAME.
 */
let ds: DataSource;

async function loadEntities(): Promise<Function[]> {
  const srcDir = path.join(__dirname, "../src");
  const files = (readdirSync(srcDir, { recursive: true }) as string[]).filter((f) => f.endsWith(".entity.ts"));
  const modules = await Promise.all(files.map((f) => import(path.join(srcDir, f))));
  return modules.flatMap((m) => Object.values(m).filter((v): v is Function => typeof v === "function"));
}

let campusId: string;
let buyerId: string;
let vendorId: string;
let adminA: string;
let adminB: string;
let env: Record<string, unknown>;
let verified: Map<string, PaystackVerifyResponse>;
let paystack: Record<string, ReturnType<typeof vi.fn>>;
let ledger: LedgerService;
let payments: PaymentsService;
let payouts: PayoutsService;
let disputes: DisputesService;
let reconciliation: ReconciliationService;

const config = { get: (k: string) => env[k] };
const admin = (adminId: string) => ({ adminId, reasonCode: "OTHER", note: "integration test action" });
const webhook = (event: string, data: Record<string, unknown>) => payments.handleWebhook("raw", "sig", { event, data });
const balance = async (type: LedgerAccountType, owner?: string) =>
  ledger.getAccountBalance((await ledger.getOrCreateAccount(type, owner)).id);

async function account(name: string): Promise<string> {
  const [{ id }] = await ds.query(
    `INSERT INTO accounts (email, phone, password_hash, full_name) VALUES ($1, $2, 'x', $3) RETURNING id`,
    [`${randomUUID()}@test.ng`, `+23481${Math.floor(Math.random() * 1e8)}`, name],
  );
  return id;
}

async function runner(opts: { ageHours?: number } = {}): Promise<string> {
  const accountId = await account("Ada Runner");
  const [{ id }] = await ds.query(
    `INSERT INTO runner_profiles (account_id, campus_id, vehicle_type, student_id_url, status, created_at)
     VALUES ($1, $2, 'BICYCLE', 'k', 'APPROVED', NOW() - ($3 || ' hours')::interval) RETURNING id`,
    [accountId, campusId, String(opts.ageHours ?? 500)],
  );
  return id;
}

async function makeOrder(total = 360000): Promise<string> {
  const [row] = await ds.query(
    `INSERT INTO orders (order_number, buyer_id, vendor_id, service_type, status, campus_id,
       pickup_address_text, dropoff_address_text, pickup_location, dropoff_location,
       subtotal_kobo, delivery_fee_kobo, service_fee_kobo, packaging_fee_kobo, tip_kobo, total_kobo)
     VALUES ($1, $2, $3, 'FOOD_AND_DRINKS', 'AWAITING_PAYMENT', $4, 'A', 'B',
       ST_SetSRID(ST_MakePoint(7.6, 11.1), 4326), ST_SetSRID(ST_MakePoint(7.61, 11.11), 4326),
       250000, 70000, 25000, 5000, 10000, $5) RETURNING id`,
    [`T-${randomUUID().slice(0, 12)}`, buyerId, vendorId, campusId, total],
  );
  return row.id;
}

/** Captures an order and recognises a runner's earnings; returns the payment reference. */
async function deliveredOrder(orderId: string, runnerId: string): Promise<string> {
  const reference = `QE-${randomUUID()}`;
  await ds.getRepository(PaymentAttempt).insert({ orderId, reference, amountKobo: 360000 });
  verified.set(reference, { status: "success", amountKobo: 360000, currency: "NGN", reference, metadata: { orderId } });
  await webhook("charge.success", { reference });
  await ds.transaction((em) => ledger.recognizeRunnerEarnings(em, orderId, runnerId));
  return reference;
}

const RUNNER_SHARE = 70000 - Math.round(70000 * 0.15) + 10000;

async function payoutAccountFor(ownerType: "RUNNER" | "VENDOR", ownerId: string, changedHoursAgo = 100) {
  await ds.transaction((em) =>
    savePayoutAccount(em, ownerType, ownerId, {
      bankCode: "058", accountNumber: "0123456789", accountName: "ADA RUNNER", recipientCode: `RCP_${ownerId.slice(0, 8)}`, nameMatches: true,
    }),
  );
  await ds.query(`UPDATE payout_accounts SET changed_at = NOW() - ($3 || ' hours')::interval WHERE owner_type = $1 AND owner_id = $2`, [
    ownerType, ownerId, String(changedHoursAgo),
  ]);
}

const myPayout = (ownerId: string) => ds.getRepository(Payout).findOne({ where: { ownerId }, order: { createdAt: "DESC" } });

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
  const [{ exists }] = await ds.query(`SELECT to_regclass('payouts') IS NOT NULL AS exists`);
  if (!exists) throw new Error("Run migrations through 1730480000013 on the test database first");

  [{ id: campusId }] = await ds.query(
    `INSERT INTO campuses (name, code, boundary) VALUES ('Test', $1,
       ST_GeomFromText('POLYGON((7 11,7 12,8 12,8 11,7 11))', 4326)) RETURNING id`,
    [`T${randomUUID().slice(0, 8)}`],
  );
  buyerId = await account("Buyer");
  adminA = await account("Admin A");
  adminB = await account("Admin B");
  [{ id: vendorId }] = await ds.query(
    `INSERT INTO vendors (owner_id, campus_id, name, slug, category, location, address_text, phone, status)
     VALUES ($1, $2, 'V', $3, 'FOOD', ST_SetSRID(ST_MakePoint(7.6, 11.1), 4326), 'addr', '+2348000000000', 'APPROVED') RETURNING id`,
    [buyerId, campusId, `v-${randomUUID()}`],
  );
});

afterAll(async () => {
  // The test campus overlaps real campuses; deactivate it so campus/locate e2e suites are unaffected.
  if (campusId) await ds.query(`UPDATE campuses SET is_active = false WHERE id = $1`, [campusId]);
  if (ds?.isInitialized) await ds.destroy();
});

beforeEach(() => {
  env = { WEB_APP_URL: "https://app.quickerrand.ng", ENABLE_PAYOUTS: false, PAYOUT_MIN_KOBO: 1000, PAYOUT_HOLD_HOURS_NEW_RUNNER: 72 };
  verified = new Map();
  paystack = {
    verifyWebhookSignature: vi.fn().mockReturnValue(true),
    verifyTransaction: vi.fn(async (ref: string) => verified.get(ref)),
    createRefund: vi.fn(async (ref: string, amountKobo: number) => ({ id: `rf-${ref}`, status: "pending", amountKobo, currency: "NGN", transactionReference: ref })),
    fetchRefund: vi.fn(),
    listRefundsForTransaction: vi.fn(async () => []),
    listTransactions: vi.fn(async () => []),
    listRefunds: vi.fn(async () => []),
    initiateTransfer: vi.fn(async (i: { reference: string; amountKobo: number }) => ({ reference: i.reference, status: "pending", amountKobo: i.amountKobo, transferCode: "TRF_1" })),
    verifyTransfer: vi.fn(),
    fetchDispute: vi.fn(),
  };
  ledger = new LedgerService(
    ds.getRepository(LedgerAccount), ds.getRepository(JournalTransaction), ds.getRepository(JournalPosting),
    ds.getRepository(Order), ds.getRepository(Vendor), ds.getRepository(RunnerProfile), ds,
  );
  payments = new PaymentsService(
    ds.getRepository(Order), ds.getRepository(PaymentAttempt), ds.getRepository(PaymentRefund), ds.getRepository(Account),
    paystack as unknown as PaystackService, ledger, { initiateDispatch: vi.fn() } as any, config as any, ds,
  );
  payouts = new PayoutsService(ds, ledger, paystack as unknown as PaystackService, payments, config as any);
  payouts.onModuleInit();
  disputes = new DisputesService(ds, paystack as unknown as PaystackService, payments, payouts, ledger, config as any);
  disputes.onModuleInit();
  reconciliation = new ReconciliationService(ds, paystack as unknown as PaystackService, config as any);
});

describe("refund crash safety (E4)", () => {
  it("adopts the refund Paystack already has instead of creating a second one after a crash", async () => {
    const runnerId = await runner();
    const orderId = await makeOrder();
    const reference = await deliveredOrder(orderId, runnerId);

    // Crash: Paystack accepted the refund but we never saved its id.
    paystack.createRefund.mockRejectedValueOnce(new Error("socket hang up"));
    await payments.refundOrder(orderId, "buyer cancel");
    const refund = await ds.getRepository(PaymentRefund).findOneByOrFail({ paymentReference: reference });
    expect(refund.requestedAt).toBeTruthy();
    expect(refund.providerRefundId).toBeNull();

    const existingId = `rf-${randomUUID()}`;
    paystack.listRefundsForTransaction.mockResolvedValue([
      { id: "rf-old-failed", status: "failed", amountKobo: 360000, currency: "NGN", transactionReference: reference },
      { id: existingId, status: "pending", amountKobo: 360000, currency: "NGN", transactionReference: reference },
    ]);
    await payments.executeRefund(refund.id);
    expect(paystack.createRefund).toHaveBeenCalledOnce();
    expect(paystack.listRefundsForTransaction).toHaveBeenCalledWith(reference);
    expect((await ds.getRepository(PaymentRefund).findOneByOrFail({ id: refund.id })).providerRefundId).toBe(existingId);
  });

  it("creates the refund on retry when Paystack has none", async () => {
    const orderId = await makeOrder();
    const reference = await deliveredOrder(orderId, await runner());
    paystack.createRefund.mockRejectedValueOnce(new Error("timeout"));
    await payments.refundOrder(orderId, "buyer cancel");
    const refund = await ds.getRepository(PaymentRefund).findOneByOrFail({ paymentReference: reference });
    await payments.executeRefund(refund.id);
    expect(paystack.createRefund).toHaveBeenCalledTimes(2);
    expect((await ds.getRepository(PaymentRefund).findOneByOrFail({ id: refund.id })).providerRefundId).toBe(`rf-${reference}`);
  });
});

describe("D7 REFUND_REVERSES_RUNNER_EARNINGS", () => {
  it("keeps runner earnings and charges the platform when false", async () => {
    env.REFUND_REVERSES_RUNNER_EARNINGS = false;
    const runnerId = await runner();
    const orderId = await makeOrder();
    const reference = await deliveredOrder(orderId, runnerId);
    await payments.refundOrder(orderId, "late complaint");
    paystack.fetchRefund.mockResolvedValue({ id: `rf-${reference}`, status: "processed", amountKobo: 360000, currency: "NGN", transactionReference: reference });
    await webhook("refund.processed", { id: `rf-${reference}` });

    expect(await balance(LedgerAccountType.RUNNER_PAYABLE, runnerId)).toBe(RUNNER_SHARE);
    // Platform revenue (shared across concurrent tests) is checked on this order's reversal postings only.
    const [{ debit }] = await ds.query(
      `SELECT p.amount_kobo AS debit FROM journal_postings p JOIN journal_transactions t ON t.id = p.transaction_id
       JOIN ledger_accounts a ON a.id = p.account_id
       WHERE t.reference_id = $1 AND t.kind = 'CAPTURE_REVERSAL' AND a.account_type = 'PLATFORM_REVENUE' AND p.entry_type = 'DEBIT'`,
      [orderId],
    );
    const platformCut = 25000 + Math.round(250000 * 0.1) + Math.round(70000 * 0.15);
    expect(Number(debit)).toBe(platformCut + RUNNER_SHARE);
  });
});

describe("reconciliation (E3)", () => {
  it("records each kind of mismatch once", async () => {
    const orderId = await makeOrder();
    const settledRef = `QE-${randomUUID()}`;
    await ds.query(
      `INSERT INTO payment_attempts (order_id, reference, amount_kobo, status, captured_amount_kobo, created_at)
       VALUES ($1, $2, 360000, 'SUCCEEDED', 360000, NOW() - interval '5 hours')`,
      [orderId, settledRef],
    );
    const ghostLocal = `QE-${randomUUID()}`;
    await ds.query(
      `INSERT INTO payment_attempts (order_id, reference, amount_kobo, status, captured_amount_kobo, created_at)
       VALUES ($1, $2, 360000, 'REFUNDED', 360000, NOW() - interval '5 hours')`,
      [await makeOrder(), ghostLocal],
    );
    const unknownRef = `QE-${randomUUID()}`;
    paystack.listTransactions.mockResolvedValue([
      { reference: settledRef, status: "success", amountKobo: 350000, currency: "NGN" },
      { reference: unknownRef, status: "success", amountKobo: 1000, currency: "NGN" },
    ]);
    paystack.listRefunds.mockResolvedValue([{ id: `rf-${randomUUID()}`, status: "processed", amountKobo: 1, currency: "NGN" }]);

    const first = await reconciliation.runDaily();
    const items = await ds.getRepository(ReconciliationItem).find({ where: [{ reference: settledRef }, { reference: unknownRef }, { reference: ghostLocal }] });
    expect(items.map((i) => i.kind).sort()).toEqual(["CAPTURE_AMOUNT_MISMATCH", "CAPTURE_MISSING_AT_PROVIDER", "CAPTURE_MISSING_LOCALLY"]);
    expect(first.newItems).toBeGreaterThanOrEqual(4);
    // A second run records nothing new for these references (other test files may add their own items meanwhile).
    await reconciliation.runDaily();
    const again = await ds.getRepository(ReconciliationItem).find({ where: [{ reference: settledRef }, { reference: unknownRef }, { reference: ghostLocal }] });
    expect(again.map((i) => i.id).sort()).toEqual(items.map((i) => i.id).sort());
  });
});

describe("payouts (E1/E2)", () => {
  it("runs a runner payout through maker-checker, the ENABLE_PAYOUTS gate and a verified transfer", async () => {
    const runnerId = await runner();
    await deliveredOrder(await makeOrder(), runnerId);
    await payoutAccountFor("RUNNER", runnerId);

    const { batch } = await payouts.createBatch(admin(adminA));
    let payout = (await myPayout(runnerId))!;
    expect(payout).toMatchObject({ status: PayoutStatus.PENDING, amountKobo: RUNNER_SHARE, batchId: batch.id });
    expect(payout.transferReference).toMatch(/^qe_payout_[0-9a-f]{32}$/);

    await expect(payouts.approveBatch(admin(adminA), batch.id)).rejects.toThrow(/different admin/);
    const approved = await payouts.approveBatch(admin(adminB), batch.id);
    expect(approved.payoutsEnabled).toBe(false);
    expect(approved.message).toMatch(/ENABLE_PAYOUTS=false/);

    await payouts.runPayoutCycle();
    expect(paystack.initiateTransfer).not.toHaveBeenCalled();
    expect((await myPayout(runnerId))!.status).toBe(PayoutStatus.PENDING);

    env.ENABLE_PAYOUTS = true;
    await payouts.runPayoutCycle();
    expect(paystack.initiateTransfer).toHaveBeenCalledWith(expect.objectContaining({ reference: payout.transferReference, amountKobo: RUNNER_SHARE }));
    expect((await myPayout(runnerId))!.status).toBe(PayoutStatus.PROCESSING);
    expect(await balance(LedgerAccountType.RUNNER_PAYABLE, runnerId)).toBe(RUNNER_SHARE); // not paid until verified

    paystack.verifyTransfer.mockResolvedValue({ reference: payout.transferReference, status: "success", amountKobo: RUNNER_SHARE });
    await webhook("transfer.success", { reference: payout.transferReference, status: "success" });
    await webhook("transfer.success", { reference: payout.transferReference });
    payout = (await myPayout(runnerId))!;
    expect(payout.status).toBe(PayoutStatus.PAID);
    expect(await balance(LedgerAccountType.RUNNER_PAYABLE, runnerId)).toBe(0);

    // A bank reversal puts the money back on the payable.
    paystack.verifyTransfer.mockResolvedValue({ reference: payout.transferReference, status: "reversed", amountKobo: RUNNER_SHARE });
    await webhook("transfer.reversed", { reference: payout.transferReference });
    expect((await myPayout(runnerId))!.status).toBe(PayoutStatus.REVERSED);
    expect(await balance(LedgerAccountType.RUNNER_PAYABLE, runnerId)).toBe(RUNNER_SHARE);
  });

  it("holds new runners and recently changed accounts, and admin release needs no open dispute", async () => {
    const fresh = await runner({ ageHours: 1 });
    await deliveredOrder(await makeOrder(), fresh);
    await payoutAccountFor("RUNNER", fresh);
    const changed = await runner();
    await deliveredOrder(await makeOrder(), changed);
    await payoutAccountFor("RUNNER", changed, 1);
    const noAccount = await runner();
    await deliveredOrder(await makeOrder(), noAccount);

    const { skipped } = await payouts.createBatch(admin(adminA));
    expect(await myPayout(fresh)).toMatchObject({ status: PayoutStatus.HELD, holdReason: "New runner payout hold" });
    expect(await myPayout(changed)).toMatchObject({ status: PayoutStatus.HELD, holdReason: "Payout account changed in the last 48h" });
    expect(await myPayout(noAccount)).toBeNull();
    expect(skipped).toContainEqual(expect.objectContaining({ ownerId: noAccount, reason: "No verified payout account" }));

    const released = await payouts.releasePayout(admin(adminB), (await myPayout(fresh))!.id);
    expect(released.status).toBe(PayoutStatus.PENDING);
    const [audit] = await ds.query(`SELECT action FROM audit_logs WHERE resource_id = $1`, [released.id]);
    expect(audit.action).toBe("PAYOUT_RELEASE");

    // A second batch never double-pays an owner with an open payout.
    await payouts.createBatch(admin(adminA));
    expect(await ds.getRepository(Payout).count({ where: { ownerId: fresh } })).toBe(1);
  });

  it("fails closed in PaystackService when ENABLE_PAYOUTS is not true", async () => {
    const real = new PaystackService({ get: (k: string) => (k === "PAYSTACK_SECRET_KEY" ? "sk_test" : undefined) } as any);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await expect(real.initiateTransfer({ amountKobo: 100, recipientCode: "R", reference: "qe_payout_x", reason: "t" })).rejects.toThrow(/disabled/);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("frees a transfer Paystack never received after 24h, and re-sends before that", async () => {
    env.ENABLE_PAYOUTS = true;
    const runnerId = await runner();
    await deliveredOrder(await makeOrder(), runnerId);
    await payoutAccountFor("RUNNER", runnerId);
    const { batch } = await payouts.createBatch(admin(adminA));
    await payouts.approveBatch(admin(adminB), batch.id);
    paystack.initiateTransfer.mockRejectedValueOnce(new Error("network"));
    await payouts.executeApprovedPayouts();
    const payout = (await myPayout(runnerId))!;
    paystack.verifyTransfer.mockRejectedValue(new PaystackNotFoundError("not found"));

    await ds.query(`UPDATE payouts SET processing_started_at = NOW() - interval '5 minutes' WHERE id = $1`, [payout.id]);
    await payouts.syncProcessingPayouts();
    expect(paystack.initiateTransfer).toHaveBeenLastCalledWith(expect.objectContaining({ reference: payout.transferReference }));

    await ds.query(`UPDATE payouts SET processing_started_at = NOW() - interval '25 hours' WHERE id = $1`, [payout.id]);
    await payouts.syncProcessingPayouts();
    expect((await myPayout(runnerId))!.status).toBe(PayoutStatus.FAILED);
    expect(await balance(LedgerAccountType.RUNNER_PAYABLE, runnerId)).toBe(RUNNER_SHARE);
  });
});

describe("disputes (E5)", () => {
  it("freezes related payouts on a verified dispute and reverses the capture when lost", async () => {
    const runnerId = await runner();
    const orderId = await makeOrder();
    const reference = await deliveredOrder(orderId, runnerId);
    await payoutAccountFor("RUNNER", runnerId);
    await payouts.createBatch(admin(adminA));
    expect((await myPayout(runnerId))!.status).toBe(PayoutStatus.PENDING);

    const providerId = String(Math.floor(Math.random() * 1e9));
    paystack.fetchDispute.mockResolvedValue({
      id: providerId, status: "awaiting-merchant-feedback", resolution: null, refundAmountKobo: 360000, currency: "NGN", transactionReference: reference,
    });
    await webhook("charge.dispute.create", { id: providerId, refund_amount: 1 });
    await webhook("charge.dispute.remind", { id: providerId });
    expect(paystack.fetchDispute).toHaveBeenCalledWith(providerId);
    const dispute = await ds.getRepository(Dispute).findOneByOrFail({ providerDisputeId: providerId });
    expect(dispute).toMatchObject({ orderId, status: DisputeStatus.OPEN, amountKobo: 360000 });
    expect(await myPayout(runnerId)).toMatchObject({ status: PayoutStatus.HELD, holdReason: `Open payment dispute ${providerId}` });
    await expect(payouts.releasePayout(admin(adminB), (await myPayout(runnerId))!.id)).rejects.toThrow(/dispute/);

    await disputes.resolve(admin(adminA), dispute.id, "ACCEPTED");
    paystack.fetchDispute.mockResolvedValue({
      id: providerId, status: "resolved", resolution: "merchant-accepted", refundAmountKobo: 360000, currency: "NGN", transactionReference: reference,
    });
    await webhook("charge.dispute.resolve", { id: providerId });
    await webhook("charge.dispute.resolve", { id: providerId });
    expect((await ds.getRepository(Dispute).findOneByOrFail({ id: dispute.id })).status).toBe(DisputeStatus.LOST);
    const [{ n }] = await ds.query(
      `SELECT COUNT(*)::int AS n FROM journal_transactions WHERE reference_id = $1 AND kind = 'CAPTURE_REVERSAL'`,
      [orderId],
    );
    expect(n).toBe(1);
    expect(await balance(LedgerAccountType.RUNNER_PAYABLE, runnerId)).toBe(0); // default D7: earnings reversed
  });

  it("absorbs a partial chargeback loss in platform revenue", async () => {
    const orderId = await makeOrder();
    const reference = await deliveredOrder(orderId, await runner());
    const providerId = String(Math.floor(Math.random() * 1e9));
    paystack.fetchDispute.mockResolvedValue({
      id: providerId, status: "resolved", resolution: "merchant-accepted", refundAmountKobo: 5000, currency: "NGN", transactionReference: reference,
    });
    const dispute = await disputes.syncFromProvider(providerId);
    const rows = await ds.query(
      `SELECT a.account_type, p.entry_type, p.amount_kobo FROM journal_postings p JOIN journal_transactions t ON t.id = p.transaction_id
       JOIN ledger_accounts a ON a.id = p.account_id WHERE t.reference_id = $1 AND t.kind = 'DISPUTE_LOSS' ORDER BY p.entry_type`,
      [dispute.id],
    );
    expect(rows.map((r: any) => [r.account_type, r.entry_type, Number(r.amount_kobo)])).toEqual([
      ["CASH_GATEWAY_RECEIVABLE", "CREDIT", 5000],
      ["PLATFORM_REVENUE", "DEBIT", 5000],
    ]);
  });
});
