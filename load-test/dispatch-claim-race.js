// Dispatch claim race: every offered runner claims the same job at the same instant; exactly one may win.
// Each iteration consumes one runner (the winner stays busy), so ITERATIONS must be < number of fixture runners.
//   k6 run -e API_URL=http://localhost:4000 -e ITERATIONS=8 load-test/dispatch-claim-race.js
import http from "k6/http";
import { check, fail } from "k6";
import { Counter } from "k6/metrics";
import { API, auth, fx, placeOrder } from "./lib.js";

const doubleWins = new Counter("claim_double_wins");
const zeroWins = new Counter("claim_zero_wins");

export const options = {
  scenarios: { race: { executor: "per-vu-iterations", vus: 1, iterations: Number(__ENV.ITERATIONS || 8) } },
  thresholds: { claim_double_wins: ["count==0"], "http_req_duration{name:claim}": ["p(95)<1000"] },
};

export default function () {
  const buyer = fx.buyers[__ITER % fx.buyers.length];
  const { quote, order } = placeOrder(buyer);
  if (!order || order.status !== 201) fail(`order failed: quote ${quote.status} ${quote.body} / order ${order && order.status} ${order && order.body}`);
  const orderId = order.json("id");
  const paid = http.post(`${API}/orders/${orderId}/simulate-payment`, null, auth(buyer));
  if (paid.status !== 200) fail(`simulate-payment failed: ${paid.status} ${paid.body}`);
  const ready = http.patch(`${API}/vendors/${fx.vendorId}/orders/${orderId}/status`, JSON.stringify({ status: "READY_FOR_PICKUP" }), auth(fx.ownerToken));
  if (ready.status !== 200) fail(`ready failed: ${ready.status} ${ready.body}`);
  const job = http.post(`${API}/dispatch/orders/${orderId}/initiate`, null, auth(fx.ownerToken));
  const jobId = job.json("job.id");

  const claims = [];
  for (const token of fx.runners) {
    const offers = http.get(`${API}/dispatch/offers/me`, auth(token)).json();
    const offer = Array.isArray(offers) ? offers.find((o) => o.jobId === jobId) : undefined;
    if (offer) claims.push(["POST", `${API}/dispatch/offers/${offer.offerId}/claim`, null, { ...auth(token), tags: { name: "claim" } }]);
  }
  if (claims.length < 2) fail(`only ${claims.length} offers for job ${jobId}; add runners or reduce ITERATIONS`);
  const results = http.batch(claims);
  const wins = results.filter((r) => r.status === 200 || r.status === 201).length;
  const conflicts = results.filter((r) => r.status === 409).length;
  if (__ENV.DEBUG) console.log(JSON.stringify(results.map((r) => [r.status, Math.round(r.timings.duration), r.body.slice(0, 160)])));
  if (wins > 1) doubleWins.add(1);
  if (wins === 0) zeroWins.add(1);
  check(results, { "exactly one winner": () => wins === 1, "losers get 409": () => conflicts === results.length - 1 });
}
