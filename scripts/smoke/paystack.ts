/**
 * Paystack smoke test (runbook step O8).
 *   PAYSTACK_SECRET_KEY=sk_test_... node scripts/smoke/paystack.ts --email ops@example.com
 *   [--webhook-url https://api.staging.example.com/api/v1/payments/webhook  + PAYSTACK_WEBHOOK_SECRET]
 *   [--allow-live]  required to run against an sk_live_ key (initialize only; nothing is charged)
 * 1. initialize a ₦100 transaction, 2. verify it (expects status "abandoned"/"ongoing" until paid),
 * 3. local HMAC-SHA512 self-test, 4. optional: POST signed + unsigned events to the deployed webhook.
 */
import { createHmac, randomUUID } from "node:crypto";
import { arg, fail, ok, requireEnv } from "./common.ts";

const secret = requireEnv("PAYSTACK_SECRET_KEY");
const base = process.env.PAYSTACK_BASE_URL || "https://api.paystack.co";
const email = arg("email") || "smoke-test@example.com";
if (secret.startsWith("sk_live_") && !process.argv.includes("--allow-live")) fail("key check", "sk_live_ key given; pass --allow-live to confirm");

const headers = { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" };
const reference = `qe-smoke-${randomUUID()}`;

const init = await fetch(`${base}/transaction/initialize`, {
  method: "POST",
  headers,
  body: JSON.stringify({ email, amount: 10000, currency: "NGN", reference, metadata: { smoke: true } }),
});
const initBody = (await init.json()) as { status: boolean; message: string; data?: { authorization_url: string } };
if (!init.ok || !initBody.status) fail("initialize", initBody.message ?? init.status);
ok(`initialize (open to pay with a test card: ${initBody.data?.authorization_url})`);

const verify = await fetch(`${base}/transaction/verify/${encodeURIComponent(reference)}`, { headers });
const verifyBody = (await verify.json()) as { status: boolean; message: string; data?: { status: string; amount: number; currency: string } };
if (!verify.ok || !verifyBody.status) fail("verify", verifyBody.message ?? verify.status);
if (verifyBody.data?.amount !== 10000 || verifyBody.data?.currency !== "NGN") fail("verify amount", verifyBody.data);
ok(`verify (status=${verifyBody.data?.status})`);

const webhookSecret = process.env.PAYSTACK_WEBHOOK_SECRET || secret;
const body = JSON.stringify({ event: "smoke.test", data: { reference } });
const signature = createHmac("sha512", webhookSecret).update(body).digest("hex");
const again = createHmac("sha512", webhookSecret).update(Buffer.from(body)).digest("hex");
if (signature !== again || signature.length !== 128) fail("signature self-test", "HMAC mismatch");
ok("webhook signature self-test (HMAC-SHA512 over raw body)");

const webhookUrl = arg("webhook-url");
if (webhookUrl) {
  const signed = await fetch(webhookUrl, { method: "POST", headers: { "Content-Type": "application/json", "x-paystack-signature": signature }, body });
  if (signed.status >= 300) fail("signed webhook accepted", `${signed.status} ${await signed.text()}`);
  ok(`signed webhook accepted (${signed.status})`);
  const forged = await fetch(webhookUrl, { method: "POST", headers: { "Content-Type": "application/json", "x-paystack-signature": "0".repeat(128) }, body });
  if (forged.status < 400) fail("forged webhook rejected", forged.status);
  ok(`forged webhook rejected (${forged.status}); /health/ops webhookSignatureFailuresLastHour should increase`);
}
