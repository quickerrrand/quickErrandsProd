import { join } from "node:path";

/** E2E settings. Local or CI only: the suite creates throwaway accounts and refuses production-looking targets. */
export const E2E = {
  baseURL: process.env.E2E_BASE_URL || "http://localhost:3000",
  apiURL: (process.env.E2E_API_URL || "http://localhost:4000") + "/api/v1",
  databaseURL: process.env.DATABASE_URL || "postgres://postgres:postgres@localhost:5433/quickerrand",
  redisURL: process.env.REDIS_URL || "redis://127.0.0.1:6379",
  // Must equal the API's JWT_SECRET: OTPs are stored as HMACs keyed by it (see apps/api otp.service.ts).
  jwtSecret: process.env.JWT_SECRET || "quickerrand-ci-only-secret-must-be-at-least-32-chars",
  fixturesPath: join(__dirname, ".fixtures.json"),
  // The API under test must run with PAYSTACK_BASE_URL=http://127.0.0.1:<this port> and a dummy PAYSTACK_SECRET_KEY.
  paystackStubPort: Number(process.env.E2E_PAYSTACK_STUB_PORT || 4067),
};

for (const url of [E2E.baseURL, E2E.apiURL, E2E.databaseURL]) {
  if (/prod/i.test(url)) throw new Error(`refusing to run e2e against something that looks like production: ${url}`);
}
