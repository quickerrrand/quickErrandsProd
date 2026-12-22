import { createServer, type Server } from "node:http";

/**
 * Local Paystack stand-in for E2E only (the API's PAYSTACK_BASE_URL points here, with a dummy secret key):
 * initialize remembers the amount, verify reports it as paid, refund accepts. Lets the cancel-with-refund
 * flow run against a real captured payment attempt instead of the payment simulator, which records none.
 */
export function startPaystackStub(port: number): Promise<Server> {
  const amounts = new Map<string, number>();
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      const body = raw ? JSON.parse(raw) : {};
      const url = req.url ?? "";
      const reply = (data: unknown) => res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ status: true, message: "e2e stub", data }));
      if (req.method === "POST" && url === "/transaction/initialize") {
        amounts.set(body.reference, body.amount);
        return reply({ authorization_url: `https://checkout.paystack.invalid/${body.reference}`, access_code: "e2e", reference: body.reference });
      }
      const verify = url.match(/^\/transaction\/verify\/(.+)$/);
      if (verify) {
        const reference = decodeURIComponent(verify[1]);
        return reply({ status: "success", reference, amount: amounts.get(reference), currency: "NGN", paid_at: new Date().toISOString(), channel: "card" });
      }
      if (req.method === "POST" && url === "/refund") {
        return reply({ id: Date.now(), status: "pending", amount: body.amount, currency: "NGN", transaction: { reference: body.transaction } });
      }
      res.writeHead(404, { "Content-Type": "application/json" }).end(JSON.stringify({ status: false, message: `e2e stub: ${req.method} ${url} not handled` }));
    });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}
