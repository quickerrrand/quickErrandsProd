// Lunch-peak order creation: quote + order per iteration, spread over the fixture buyers.
//   k6 run -e API_URL=http://localhost:4000 load-test/orders.js
import { check } from "k6";
import { fx, placeOrder } from "./lib.js";

export const options = {
  scenarios: {
    lunch_peak: {
      executor: "ramping-arrival-rate",
      startRate: 1,
      timeUnit: "1s",
      preAllocatedVUs: 20,
      maxVUs: 50,
      stages: [
        { target: Number(__ENV.PEAK_RPS || 5), duration: __ENV.RAMP || "30s" },
        { target: Number(__ENV.PEAK_RPS || 5), duration: __ENV.HOLD || "1m" },
        { target: 0, duration: "10s" },
      ],
    },
  },
  thresholds: {
    "http_req_failed{name:quote}": ["rate<0.01"],
    "http_req_failed{name:create_order}": ["rate<0.01"],
    "http_req_duration{name:quote}": ["p(95)<800"],
    "http_req_duration{name:create_order}": ["p(95)<1200"],
  },
};

export default function () {
  const token = fx.buyers[Math.floor(Math.random() * fx.buyers.length)];
  const { quote, order } = placeOrder(token);
  check(quote, { "quote 200": (r) => r.status === 200 });
  if (order) check(order, { "order 201": (r) => r.status === 201 });
}
