# Browser end-to-end tests (go-live checklist Q1)

Playwright drives a **production web build** (`next start`) against a running API and a local/CI database.
Local or CI only: the suite creates throwaway accounts and refuses URLs that look like production.

| Test | What it proves |
|---|---|
| buyer signs up | 18+ and consent are enforced; account created; phone OTP verified; fresh login works |
| runner goes online | approved runner logs in, accepts the location prompt, goes online (quotes need runner capacity) |
| buyer orders food | storefront → item with a required option group → cart → checkout via device location → quote total equals the sum of its parts and is shown → place order → payment → "Payment confirmed" |
| vendor advances | vendor owner moves the paid order Start preparing → Mark ready (dispatch starts) |
| runner delivers | runner accepts the offer and shows the pickup PIN; vendor enters it ("Hand over to runner"); runner enters the buyer's delivery PIN (read from the buyer's order screen); buyer sees Delivered |
| admin approves vendor | pending vendor approved through the reason + note dialog |
| admin cancels with refund | paid order cancelled through the confirm dialog (reason + note); a refund for the full amount is recorded |
| *(fixme)* hard load of an order | known bug, see below |

## How it works

- `global-setup.ts` starts a Paystack stub (`paystack-stub.ts`, port `E2E_PAYSTACK_STUB_PORT`, default 4067) and creates
  fixtures like `load-test/fixtures.mjs`: a throwaway campus (`WEBE2E_…`), a SUPER_ADMIN, an approved 24/7 vendor with
  an item and a required "Protein" option group, a pending vendor, an approved runner, and a second buyer's order paid
  through the real initialize + verify path (stubbed Paystack). Teardown deactivates the campus, closes its vendors and
  takes the runner offline (same cleanup as the API integration specs).
- **Payment in the buyer flow** uses the API's test-only simulator: the browser's call to
  `POST /payments/orders/:id/initialize` is intercepted and answered by `POST /orders/:id/simulate-payment`
  (404 unless `ENABLE_PAYMENT_SIMULATION=true` outside production), then "redirected" back to the order.
- **Phone OTP**: codes are stored only as HMACs in Redis, so the test overwrites the hash with a known code. This needs
  the API's `JWT_SECRET` (`JWT_SECRET` env, default: the CI value).
- Specs are `*.e2e.ts` so vitest never picks them up.

## Run

```bash
# API (NOT production settings): payment simulator on, Paystack pointed at the suite's stub, CORS for the web origin
cd apps/api && NODE_ENV=test PORT=4000 ENABLE_PAYMENT_SIMULATION=true \
  PAYSTACK_BASE_URL=http://127.0.0.1:4067 PAYSTACK_SECRET_KEY=e2e-dummy-not-a-secret \
  CORS_ORIGIN=http://localhost:3000 WEB_APP_URL=http://localhost:3000 \
  JWT_SECRET=quickerrand-ci-only-secret-must-be-at-least-32-chars \
  DB_HOST=127.0.0.1 DB_PORT=5433 DB_USER=postgres DB_PASSWORD=postgres DB_NAME=quickerrand REDIS_HOST=127.0.0.1 \
  node dist/main.js
# Web: production build; /api/v1 is rewritten to API_INTERNAL_URL (build time) and server renders call it (runtime)
cd apps/web && API_INTERNAL_URL=http://localhost:4000 pnpm build && API_INTERNAL_URL=http://localhost:4000 pnpm start
# Suite (env defaults: E2E_BASE_URL=http://localhost:3000, E2E_API_URL=http://localhost:4000,
#   DATABASE_URL=postgres://postgres:postgres@localhost:5433/quickerrand, REDIS_URL=redis://127.0.0.1:6379)
pnpm --filter @quickerrand/web test:e2e
```

CI: the `e2e` job in `.github/workflows/quality.yml` does the same with postgis + redis services.

## Recorded runs (22 Dec 2026, local)

API from `apps/api/dist` on :4100, `next start` on :3100, Postgres 16 + PostGIS on :5433, Redis 7, Chromium 1.63 headless.

| Command | Database | Result | Duration |
|---|---|---|---|
| `E2E_BASE_URL=http://localhost:3100 E2E_API_URL=http://localhost:4100 DATABASE_URL=…/quickerrand_e2e_ci pnpm test:e2e` (retries 1) | freshly migrated, no seed | **7 passed, 1 skipped (fixme), 0 flaky** | 21.6 s (22.5 s wall) |
| same, `--retries 0` | freshly migrated, no seed | 7 passed, 1 skipped | 21.4 s |
| same, `--retries 0` | `quickerrand` (dev seed + earlier test data) | 7 passed, 1 skipped | 22.1 s |

The CI job has **not run on GitHub yet**.

## Issues found by this suite

- **Fixed: hard load of `/orders/[id]` hung** on "Checking your account…" in ~1 of 4 loads (the Paystack return is
  such a load). The session gate sat inside the page's streamed Suspense boundary, so its session update could be lost
  before the boundary hydrated. `app/layout.tsx` now wraps only the page in Suspense. The "hard load" test covers it
  (8 loads per run, 3/3 runs green after the fix).
- **Fixed: navigating during a refresh signed the user out.** An aborted navigation could drop the response carrying
  the rotated refresh cookie, so the old token came back and the API treated it as theft. The API now allows one resend
  of a just-rotated token within 30 s (`REFRESH_REUSE_GRACE_SECONDS` in `auth.service.ts`); any further reuse still
  revokes the session. The suite still waits for `networkidle` after login, which is harmless.
- Paying with the simulator records no payment attempt, so cancelling a simulator-paid order records **no refund**;
  that is why the refund fixture pays through stubbed Paystack. Simulation is off in production.
