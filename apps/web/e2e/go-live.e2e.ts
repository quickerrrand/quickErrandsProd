import { createHmac } from "node:crypto";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { E2E } from "./env";
import { Client, loadFixtures, nationalPhone, PASSWORD, Redis, uniqueEmail, type Fixtures } from "./fixtures";

// One buyer journey across roles, so the tests share state and run in order (a retry reruns the group).
test.describe.configure({ mode: "serial" });

let fx: Fixtures;
const buyer = { email: uniqueEmail("buyer"), phone: nationalPhone(), name: "Ada E2E-Buyer" };
let orderId = "";
let orderNumber = "";

test.beforeAll(() => {
  fx = loadFixtures();
});

const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG")}`;

/** Each role gets its own browser context; buyers/runners sit inside the throwaway campus. */
async function newPage(browser: Browser, offset = { lat: 0.003, lng: -0.002 }): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({
    geolocation: { latitude: fx.center.lat + offset.lat, longitude: fx.center.lng + offset.lng },
    permissions: ["geolocation"],
  });
  return { context, page: await context.newPage() };
}

async function login(page: Page, identifier: string, landing: RegExp) {
  await page.goto("/login");
  await page.getByLabel("Email or phone number").fill(identifier);
  await page.getByRole("textbox", { name: /^Password/ }).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL(landing);
  // Let the landing page finish its session refresh: navigating mid-rotation drops the new refresh cookie.
  await page.waitForLoadState("networkidle");
}

/**
 * Opens an order from the Orders list (client-side navigation). A hard load of /orders/[id] hangs on
 * "Checking your account…" in ~1 of 4 loads (known bug, see the fixme test below), so the flows avoid it.
 */
async function openOrder(page: Page, id: string) {
  await page.waitForLoadState("networkidle"); // see login(): never navigate mid refresh-token rotation
  await page.goto("/orders");
  await page.locator(`a[href="/orders/${id}"]`).first().click();
  await page.waitForURL(new RegExp(`/orders/${id}`));
}

/**
 * Test stand-in for Paystack's hosted checkout: the web asks the API to initialize a Paystack
 * transaction; we answer instead by paying through the API's test-only simulator (exists only with
 * ENABLE_PAYMENT_SIMULATION=true outside production) and "redirect" back to the order page.
 */
async function payWithSimulator(page: Page) {
  await page.route("**/api/v1/payments/orders/*/initialize", async (route) => {
    const id = route.request().url().split("/payments/orders/")[1].split("/")[0];
    const res = await fetch(`${E2E.apiURL}/orders/${id}/simulate-payment`, {
      method: "POST",
      headers: { Authorization: route.request().headers()["authorization"] ?? "" },
    });
    expect(res.status, await res.clone().text()).toBe(200);
    await route.fulfill({
      json: { authorizationUrl: `/orders/${id}`, reference: `e2e-sim-${id}`, accessCode: "e2e", amountKobo: 0, currency: "NGN" },
    });
  });
}

/** Signup stores the OTP only as an HMAC in Redis; overwrite it with a known code (needs the API's JWT_SECRET). */
async function setKnownOtp(phone: string, code: string) {
  const normalized = `+234${phone.slice(1)}`;
  const key = `otp:verify_phone:${normalized}`;
  const redis = new Redis(E2E.redisURL);
  try {
    await expect.poll(() => redis.exists(key), { message: "OTP was never issued" }).toBe(1);
    const hash = createHmac("sha256", E2E.jwtSecret).update(`verify_phone:${normalized}:${code}`).digest("hex");
    await redis.hset(key, "hash", hash, "attempts", "0");
  } finally {
    redis.disconnect();
  }
}

test("buyer signs up (consent + 18+), verifies phone, then logs in", async ({ browser }) => {
  const { context, page } = await newPage(browser);
  await page.goto("/signup");
  await page.getByLabel("Full name").fill(buyer.name);
  await page.getByLabel("Email address").fill(buyer.email);
  await page.getByLabel("Phone number").fill(buyer.phone);
  await page.getByRole("textbox", { name: /^Password/ }).fill(PASSWORD);

  // Under-18 and missing consent are rejected before anything is sent.
  const seventeen = new Date();
  seventeen.setFullYear(seventeen.getFullYear() - 17);
  await page.getByLabel("Date of birth").fill(seventeen.toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("You must be 18 or older to use QuickErrand.")).toBeVisible();
  await expect(page.getByText("You need to accept the Terms and Privacy Notice.")).toBeVisible();

  await page.getByLabel("Date of birth").fill("2000-01-01");
  await page.getByRole("checkbox", { name: /I agree to the Terms of Service/ }).check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("button", { name: "Verify phone" })).toBeVisible();

  await setKnownOtp(buyer.phone, "123456");
  await page.getByLabel("6-digit code").fill("123456");
  await page.getByRole("button", { name: "Verify phone" }).click();
  await page.waitForURL(/\/home/);
  await context.close();

  const fresh = await newPage(browser);
  await login(fresh.page, buyer.email, /\/home/);
  await fresh.context.close();
});

// Quotes need runner capacity nearby, so the runner is online before the buyer checks out.
test("runner logs in and goes online", async ({ browser }) => {
  const { context, page } = await newPage(browser, { lat: 0.001, lng: 0.001 });
  await login(page, fx.runner.email, /\/runner/);
  await page.getByRole("switch", { name: "Go online" }).click();
  await page.getByRole("button", { name: "Share location and go online" }).click();
  await expect(page.getByRole("switch", { name: "Go offline" })).toBeVisible();
  await context.close();
});

test("buyer orders food with options, sees the all-in quote and pays", async ({ browser }) => {
  const { context, page } = await newPage(browser);
  await login(page, buyer.email, /\/home/);

  await page.goto(`/store/${fx.vendor.slug}`);
  await expect(page.getByRole("heading", { name: fx.vendor.name })).toBeVisible();
  await page.getByRole("button", { name: `Add ${fx.item.name}` }).click();
  const dialog = page.getByRole("dialog");
  // Required option group: adding without a choice is blocked.
  await dialog.getByRole("button", { name: /^Add to cart/ }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByRole("radio", { name: new RegExp(fx.item.option) }).check();
  await dialog.getByRole("button", { name: `Add to cart · ${naira(fx.item.priceKobo + fx.item.optionKobo)}` }).click();

  await page.getByRole("link", { name: /View cart/ }).first().click();
  await page.waitForURL(/\/cart/);
  await page.getByRole("link", { name: "Continue to checkout" }).click();
  await page.waitForURL(/\/checkout/);

  // No saved places yet: use the device location (inside the test campus).
  const quoteResponse = page.waitForResponse((r) => r.url().includes("/orders/quote") && r.request().method() === "POST" && r.ok());
  await page.getByRole("button", { name: "GPS" }).click();
  const quote = await (await quoteResponse).json();
  const parts = ["subtotalKobo", "packagingFeeKobo", "deliveryFeeKobo", "serviceFeeKobo", "urgencyFeeKobo", "vatKobo", "tipKobo"];
  expect(parts.reduce((sum, key) => sum + (quote[key] ?? 0), 0)).toBe(quote.totalKobo);
  expect(quote.subtotalKobo).toBe(fx.item.priceKobo + fx.item.optionKobo);
  expect(quote.deliveryFeeKobo).toBeGreaterThan(0);
  const summary = page.getByRole("complementary").filter({ hasText: "Order summary" });
  await expect(summary.getByText(`${fx.item.option} +${naira(fx.item.optionKobo)}`)).toBeVisible();
  await expect(summary.locator("div", { has: page.getByText("Total", { exact: true }) }).last()).toContainText(naira(quote.totalKobo));

  await payWithSimulator(page);
  await page.getByRole("button", { name: "Place order and pay" }).click();
  await page.waitForURL(/\/orders\/[0-9a-f-]{36}/);
  orderId = page.url().split("/orders/")[1].split(/[?#]/)[0];
  await openOrder(page, orderId); // the return from "Paystack" is a hard load: see openOrder
  orderNumber = ((await page.getByText(/^Order #/i).first().textContent()) ?? "").replace(/^Order #/i, "").trim();
  await expect(page.getByRole("img", { name: /^Payment confirmed: completed/i })).toBeVisible();
  await context.close();
});

test("vendor advances the paid order to ready", async ({ browser }) => {
  const { context, page } = await newPage(browser);
  await login(page, fx.owner.email, /\/vendor/);
  await page.goto("/vendor/orders");
  await page.getByRole("button", { name: "All", exact: true }).click();
  const card = page.getByRole("listitem").filter({ hasText: `#${orderNumber} ·` });
  for (const step of ["Start preparing", "Mark ready"]) {
    await card.getByRole("button", { name: step }).click();
    await page.getByRole("dialog").getByRole("button", { name: step }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
  }
  await expect(card.getByText("Ready", { exact: false })).toBeVisible();
  await context.close();
});

test("runner claims the offer, vendor releases it with the runner's pickup PIN, runner delivers with the buyer's PIN", async ({ browser }) => {
  const runnerSide = await newPage(browser, { lat: 0.001, lng: 0.001 });
  const runner = runnerSide.page;
  await login(runner, fx.runner.email, /\/runner/);
  await runner.goto("/runner/jobs");
  await runner.waitForLoadState("networkidle");
  const offers = runner.getByRole("region", { name: /Offers/i });
  await offers.getByRole("button", { name: "Accept job" }).first().click();
  const job = runner.getByRole("article").filter({ hasText: `Order #${orderNumber}` });
  const pickupPin = (await job.getByTestId("runner-pickup-pin").textContent())?.trim() ?? "";
  expect(pickupPin).toMatch(/^\d{4,6}$/);

  // The buyer's delivery PIN appears once a runner is assigned.
  const buyerSide = await newPage(browser);
  await login(buyerSide.page, buyer.email, /\/home/);
  await openOrder(buyerSide.page, orderId);
  const deliveryPin = (await buyerSide.page.getByTestId("delivery-pin").textContent())?.trim() ?? "";
  expect(deliveryPin).toMatch(/^\d{4,6}$/);

  const vendorSide = await newPage(browser);
  await login(vendorSide.page, fx.owner.email, /\/vendor/);
  await vendorSide.page.goto("/vendor/orders");
  await vendorSide.page.getByRole("button", { name: "All", exact: true }).click();
  const card = vendorSide.page.getByRole("listitem").filter({ hasText: `#${orderNumber} ·` });
  await card.getByRole("button", { name: "Hand over to runner" }).click();
  const dialog = vendorSide.page.getByRole("dialog");
  await dialog.getByLabel("Runner's pickup PIN").fill(pickupPin);
  await dialog.getByRole("button", { name: "Hand over to runner" }).click();
  await expect(dialog).toBeHidden();
  await vendorSide.context.close();

  await expect(job.getByText("Deliver to buyer")).toBeVisible({ timeout: 20_000 });
  await job.getByLabel("Delivery PIN from the buyer").fill(deliveryPin);
  await job.getByRole("button", { name: "Confirm delivery" }).click();
  await expect(job).toBeHidden();
  await runnerSide.context.close();

  await openOrder(buyerSide.page, orderId);
  await expect(buyerSide.page.getByRole("img", { name: /^Delivered: (completed|current)/i })).toBeVisible();
  await expect(buyerSide.page.getByText("completed", { exact: true }).first()).toBeVisible(); // status pill
  await buyerSide.context.close();
});

test("admin approves a pending vendor through the reason dialog", async ({ browser }) => {
  const { context, page } = await newPage(browser);
  await login(page, fx.admin.email, /\/admin/);
  await page.getByRole("link", { name: "Vendors" }).first().click();
  const row = page.getByRole("listitem").filter({ hasText: fx.pendingVendorName });
  await row.getByRole("button", { name: "Approve" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Approve" })).toBeDisabled(); // reason + note are mandatory
  await dialog.getByLabel("Reason").selectOption("VERIFICATION_PASSED");
  await dialog.getByLabel("Note").fill("E2E: documents checked against the application.");
  await dialog.getByRole("button", { name: "Approve" }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toBeHidden(); // removed from the queue only after the server confirmed
  await context.close();
});

test("admin cancels a paid order with a refund through the confirm dialog", async ({ browser }) => {
  const { context, page } = await newPage(browser);
  await login(page, fx.admin.email, /\/admin/);
  await page.getByRole("link", { name: "Orders" }).first().click();
  await page.getByLabel("Status").selectOption("CONFIRMED");
  const row = page.getByRole("row").filter({ hasText: fx.refundOrder.orderNumber });
  await row.getByRole("button", { name: "Cancel" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("This order is paid. A refund of");
  await dialog.getByLabel("Reason").selectOption("VENDOR_UNABLE");
  await dialog.getByLabel("Note").fill("E2E: vendor ran out of stock, refund the buyer.");
  await dialog.getByRole("button", { name: "Cancel order" }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText("CANCELLED");
  await context.close();

  // The original-method refund is recorded for the full captured amount (sent to Paystack by the outbox).
  const db = new Client({ connectionString: E2E.databaseURL });
  await db.connect();
  try {
    const { rows } = await db.query(
      `SELECT r.amount_kobo, o.total_kobo, r.status FROM payment_refunds r JOIN orders o ON o.id = r.order_id WHERE o.id = $1`,
      [fx.refundOrder.id],
    );
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].amount_kobo)).toBe(Number(rows[0].total_kobo));
  } finally {
    await db.end();
  }
});

test("buyer order page renders on a hard load", async ({ browser }) => {
  // Regression: the Paystack return is a hard load of /orders/[id]. It used to stay on "Checking your account…" in
  // ~25% of loads because the session gate sat inside the page's streamed Suspense boundary (fixed in app/layout.tsx).
  const { context, page } = await newPage(browser);
  await login(page, buyer.email, /\/home/);
  for (let i = 0; i < 8; i++) {
    await page.goto(`/orders/${orderId}`);
    await expect(page.getByRole("heading", { name: "Order progress" })).toBeVisible({ timeout: 10_000 });
  }
  await context.close();
});
