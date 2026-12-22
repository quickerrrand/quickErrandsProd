// Paystack webhook burst: signed events (half are duplicates of the same event id) plus forged ones.
// Signed events for unknown references must be acknowledged quickly; forged ones must be rejected (4xx).
//   k6 run -e API_URL=http://localhost:4000 -e PAYSTACK_WEBHOOK_SECRET=<test secret> load-test/webhook-burst.js
import http from "k6/http";
import crypto from "k6/crypto";
import { check } from "k6";
import { uuid } from "./lib.js";

const URL = (__ENV.API_URL || "http://localhost:4000") + "/api/v1/payments/webhook";
const SECRET = __ENV.PAYSTACK_WEBHOOK_SECRET;
if (!SECRET) throw new Error("PAYSTACK_WEBHOOK_SECRET (the API's test value) is required");

export const options = {
  scenarios: { burst: { executor: "constant-arrival-rate", rate: Number(__ENV.RATE || 50), timeUnit: "1s", duration: __ENV.DURATION || "20s", preAllocatedVUs: 30, maxVUs: 100 } },
  thresholds: { "http_req_duration{name:signed}": ["p(95)<500"], checks: ["rate>0.99"] },
};

const shared = JSON.stringify({ event: "charge.success", data: { id: 990001, reference: `load-dup-${uuid()}`, amount: 150000, currency: "NGN", status: "success" } });

export default function () {
  const forged = Math.random() < 0.1;
  const body = Math.random() < 0.5 ? shared : JSON.stringify({ event: "charge.success", data: { id: Math.floor(Math.random() * 1e9), reference: `load-${uuid()}`, amount: 150000, currency: "NGN", status: "success" } });
  const sig = forged ? "0".repeat(128) : crypto.hmac("sha512", SECRET, body, "hex");
  const res = http.post(URL, body, { headers: { "Content-Type": "application/json", "x-paystack-signature": sig }, tags: { name: forged ? "forged" : "signed" } });
  if (forged) check(res, { "forged rejected": (r) => r.status >= 400 && r.status < 500 });
  else check(res, { "signed acknowledged": (r) => r.status >= 200 && r.status < 300 });
}
