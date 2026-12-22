import { defineConfig, devices } from "@playwright/test";
import { E2E } from "./e2e/env";

/** Browser E2E (go-live checklist Q1). Needs a running API + `next start`; see e2e/README.md. */
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts", // not *.spec.ts, so vitest never picks these up
  outputDir: "./e2e/test-results",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: E2E.baseURL,
    trace: "off",
    screenshot: "only-on-failure",
    ...devices["Desktop Chrome"],
  },
});
