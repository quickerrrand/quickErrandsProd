/**
 * Web Push smoke test (runbook step O10). Sends one notification to a subscription JSON
 * copied from the push_subscriptions table (endpoint + keys) for a test device you own.
 *   VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:ops@example.com \
 *     node scripts/smoke/push.ts --subscription ./sub.json
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { arg, fail, ok, requireEnv } from "./common.ts";

// web-push is an API dependency; resolve it from there so the repo root needs no install.
const webpush = createRequire(new URL("../../apps/api/package.json", import.meta.url))("web-push");

const file = arg("subscription") || fail("args", "pass --subscription <file.json>");
const subscription = JSON.parse(readFileSync(file, "utf8"));
webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:ops@quickerrand.ng", requireEnv("VAPID_PUBLIC_KEY"), requireEnv("VAPID_PRIVATE_KEY"));
try {
  const res = await webpush.sendNotification(subscription, JSON.stringify({ title: "QuickErrand test", body: "Push delivery works", url: "/" }), { TTL: 60 });
  ok(`push accepted by ${new URL(subscription.endpoint).host} (${res.statusCode}). Confirm it shows on the device (screen locked too).`);
} catch (err) {
  const e = err as { statusCode?: number; body?: string; message: string };
  fail("send", `${e.statusCode ?? ""} ${e.body ?? e.message}`);
}
