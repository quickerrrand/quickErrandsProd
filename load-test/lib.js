// Shared k6 helpers. Fixtures come from fixtures.mjs (FIXTURES env = path, default ./fixtures.local.json).
import http from "k6/http";

export const API = (__ENV.API_URL || "http://localhost:4000") + "/api/v1";
export const fx = JSON.parse(open(__ENV.FIXTURES || "./fixtures.local.json"));

export function auth(token, extra = {}) {
  return { headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...extra } };
}

export function uuid() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Quote + create order, as the web checkout does. Returns the order body or null. */
export function placeOrder(token) {
  const q = http.post(`${API}/orders/quote`, JSON.stringify({
    vendorId: fx.vendorId, serviceType: "FOOD_AND_DRINKS", items: [{ catalogItemId: fx.catalogItemId, quantity: 1 }], dropoff: fx.dropoff,
  }), { ...auth(token), tags: { name: "quote" } });
  if (q.status !== 200) return { quote: q, order: null };
  const o = http.post(`${API}/orders`, JSON.stringify({ quoteId: q.json("quoteId") }), { ...auth(token, { "Idempotency-Key": `load-${uuid()}` }), tags: { name: "create_order" } });
  return { quote: q, order: o };
}
