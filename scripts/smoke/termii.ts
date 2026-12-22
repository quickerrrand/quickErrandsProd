/**
 * Termii SMS smoke test (runbook step O9). Sends ONE message; repeat per carrier (MTN, Airtel, Glo, 9mobile).
 *   TERMII_API_KEY=... TERMII_SENDER_ID=QuickErrand node scripts/smoke/termii.ts --to 2348031234567 [--channel dnd]
 * Use only numbers whose owners agreed to receive the test.
 */
import { arg, fail, ok, requireEnv } from "./common.ts";

const apiKey = requireEnv("TERMII_API_KEY");
const from = process.env.TERMII_SENDER_ID || "QuickErrand";
const base = process.env.TERMII_BASE_URL || "https://api.ng.termii.com";
const to = arg("to")?.replace(/^\+/, "");
// The API sends on "generic"; numbers on the DND register only receive on "dnd" (needs Termii approval).
const channel = arg("channel") || "generic";
if (!to || !/^234[789][01]\d{8}$/.test(to)) fail("args", "pass --to 234XXXXXXXXXX (Nigerian mobile, international format)");

const res = await fetch(`${base}/api/sms/send`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ to, from, sms: `QuickErrand delivery test ${new Date().toISOString().slice(11, 19)} UTC`, type: "plain", channel, api_key: apiKey }),
});
const body = (await res.json().catch(() => ({}))) as { message_id?: string; message?: string; balance?: number };
if (!res.ok || !body.message_id) fail("send", body.message ?? res.status);
ok(`queued message_id=${body.message_id} via ${channel} from "${from}" (balance ${body.balance ?? "?"}). Confirm receipt on the handset and note the delay.`);
