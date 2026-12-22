# Load tests (checklist Q3)

k6 scripts for the three hot paths. Run them against **local or staging only**, never production.

| Script | What it proves | Pass criteria |
|---|---|---|
| `orders.js` | quote + create order at lunch peak (ramping arrival rate, `PEAK_RPS`) | <1% errors; p95 quote < 800 ms, create < 1200 ms |
| `dispatch-claim-race.js` | every offered runner claims the same job at once | exactly one winner, all losers 409, `claim_double_wins == 0` |
| `webhook-burst.js` | signed Paystack events (50% duplicates) + 10% forged at `RATE`/s | signed 2xx, forged 4xx, p95 < 500 ms |

## Run

```bash
# 1. API with the rate limiter off (one IP creates many accounts) and the payment simulator on.
#    NODE_ENV=test + ENABLE_PAYMENT_SIMULATION=true are NOT production settings.
#    For webhook-burst, point PAYSTACK_BASE_URL at the stub so you measure QuickErrand, not Paystack:
node load-test/paystack-stub.mjs &            # 127.0.0.1:4066
# start the API (pnpm --filter @quickerrand/api dev, or the Docker image) with
#   NODE_ENV=test ENABLE_PAYMENT_SIMULATION=true PAYSTACK_BASE_URL=http://127.0.0.1:4066 PAYSTACK_WEBHOOK_SECRET=<test value>

# 2. Fixtures (throwaway campus, admin, vendor, buyers, runners) -> fixtures.local.json (git-ignored)
API_URL=http://localhost:4000 DATABASE_URL=postgres://postgres:postgres@localhost:5433/quickerrand \
  BUYERS=20 RUNNERS=12 node load-test/fixtures.mjs > load-test/fixtures.local.json

# 3. k6 (installed, or via Docker)
cd load-test
K="docker run --rm --network host -v $PWD:/lt -w /lt -e API_URL=http://localhost:4000 grafana/k6:latest run"
$K -e PEAK_RPS=10 orders.js
$K -e ITERATIONS=8 dispatch-claim-race.js          # ITERATIONS < RUNNERS (each winner stays busy)
$K -e PAYSTACK_WEBHOOK_SECRET=<test value> -e RATE=100 webhook-burst.js
```

For a staging run at real peak, use distinct client IPs or raise the throttler for the test window, and size
`PEAK_RPS` from the pilot forecast (orders per lunch hour ÷ 3600 × 3 for burstiness).

## Results: local smoke run, 22 Dec 2026

Single API container (Docker image from `apps/api/Dockerfile`, `NODE_ENV=test`), local Postgres 16 + PostGIS and
Redis 7 on the same machine, k6 via Docker. Short runs: they validate the scripts and catch correctness bugs,
not production capacity.

| Test | Load | Result |
|---|---|---|
| orders.js | ramp to 10 orders/s, 30 s hold (405 orders, 810 requests) | **pass**: 0% errors; p95 quote 25 ms, create order 38 ms |
| webhook-burst.js | 100 req/s for 20 s (2001 requests, ~10% forged) | **pass**: all signed acknowledged, all forged rejected; p95 13 ms (Paystack stubbed) |
| dispatch-claim-race.js | 8 races, 3 runners each | first run **FAIL** (losers got 500 "deadlock detected"); after the fix below: **pass**: one winner every race, all losers 409, p95 43 ms |

### Bug found: concurrent claims deadlock (fixed)

`DispatchService.claimOffer` locks the caller's **offer** row, then the **job** row. The winner then updates the
other runners' offers to EXPIRED while those runners' transactions hold their own offer row and wait for the job
row → Postgres deadlock (40P01) → 500 to the losers after `deadlock_timeout`. The single-winner index still
protects the money/assignment invariant, but runners see an error and the app retries.

Fix (owner: dispatch module): lock the **job first** (read the offer's `job_id` without a lock, `SELECT … FOR UPDATE`
the job, then the offer), so all claimants queue on one row; and map `40P01`/`55P03` to `409 Conflict` as a
safety net. Re-run `dispatch-claim-race.js`; it must pass with `losers get 409` at 100%.
