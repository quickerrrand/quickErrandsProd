import { rmSync, writeFileSync } from "node:fs";
import { E2E } from "./env";
import { createFixtures, loadFixtures, teardownFixtures } from "./fixtures";
import { startPaystackStub } from "./paystack-stub";

/** Starts the Paystack stub and creates fixtures; the returned function is Playwright's global teardown. */
export default async function globalSetup() {
  const health = await fetch(E2E.apiURL + "/health").catch(() => null);
  if (!health?.ok) throw new Error(`API not reachable at ${E2E.apiURL} (start it with NODE_ENV=test ENABLE_PAYMENT_SIMULATION=true)`);
  const stub = await startPaystackStub(E2E.paystackStubPort);
  try {
    writeFileSync(E2E.fixturesPath, JSON.stringify(await createFixtures(), null, 2));
  } catch (error) {
    stub.close();
    throw error;
  }
  return async () => {
    stub.close();
    await teardownFixtures(loadFixtures());
    rmSync(E2E.fixturesPath);
  };
}
