// Local Paystack stand-in for load tests ONLY (point the API's PAYSTACK_BASE_URL at it) so a webhook burst
// measures QuickErrand's processing, not Paystack's latency or rate limits.
//   node load-test/paystack-stub.mjs   (listens on 127.0.0.1:${PORT:-4066})
import { createServer } from "node:http";

const port = Number(process.env.PORT || 4066);
createServer((req, res) => {
  const ref = decodeURIComponent((req.url || "").split("/transaction/verify/")[1] || "");
  res.setHeader("Content-Type", "application/json");
  if (!ref) return res.writeHead(404).end(JSON.stringify({ status: false, message: "stub: not found" }));
  res.end(JSON.stringify({ status: true, message: "stub", data: { id: 1, reference: ref, status: "success", amount: 150000, currency: "NGN", paid_at: new Date().toISOString(), channel: "card" } }));
}).listen(port, "127.0.0.1", () => console.log(`paystack stub on http://127.0.0.1:${port}`));
