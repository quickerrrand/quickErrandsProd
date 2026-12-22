# Testing Strategy & Mandatory TDD Protocol

**Status:** Testing strategy. New backend behaviour should be test-first (RED → GREEN → REFACTOR). The matrices below are the target; not every row has a test yet. Only CI runs count as evidence of passing.

## Running tests locally

API tests (`apps/api/test/setup.ts`) expect Postgres+PostGIS on `localhost:5433` (db `quickerrand`, user/password `postgres`) and Redis on `localhost:6379`. Migrations must be applied first.

```bash
docker compose up -d postgres redis
export DB_HOST=localhost DB_PORT=5433 DB_USER=postgres DB_PASSWORD=postgres DB_NAME=quickerrand \
  REDIS_PASSWORD=quickerrand-local-redis JWT_SECRET=local-only-secret-at-least-32-characters-long
pnpm --filter @quickerrand/api migration:run
pnpm test:api && pnpm typecheck:api
pnpm test:web && pnpm typecheck:web && pnpm lint:web
```

`REDIS_PASSWORD` must match the local-dev default in `docker-compose.yml` (override with `REDIS_PASSWORD` in your shell for both). Payment simulation in tests needs `ENABLE_PAYMENT_SIMULATION=true` (never in production). CI does the same against its own service containers (`.github/workflows/quality.yml`).

## Mandatory TDD Protocol

1. **RED:** Write a focused unit or integration test defining expected behavior, transition invariants, or security constraints. Run the test and verify it fails for the expected reason.
2. **GREEN:** Write the minimal clean production code in domain services, repositories, or controllers required to make the test pass.
3. **REFACTOR:** Clean up code, remove duplication, optimize queries, and enforce type safety while ensuring all tests stay green.
4. **No Code Without Tests:** Pull requests and feature slices without accompanying automated tests will be rejected. Never describe an unrun test suite as passing.

---

## Test Layers & Tooling

```
      ▲
     / \     E2E / Scenario Tests (Supertest + Real DB)
    /   \    - Multi-step buyer checkout, dispatch, runner claim
   /-----\
  /       \   Integration Tests (Testcontainers: Postgres+PostGIS, Redis)
 /         \  - Migrations, foreign keys, GiST spatial queries, outbox
/-----------\
/             \ Domain / Unit Tests (Vitest / Jest)
/               \ - Pricing math, state machines, validation, guards
-----------------
```

| Layer | Framework & Environment | Target Coverage | Key Validations |
|---|---|:---:|---|
| **Domain / Unit** | Vitest / Jest (In-memory, mocked I/O) | 100% of domain rules | Pricing calculations in kobo, state transitions, quote expiry, validation DTOs. |
| **Integration** | Supertest against local/CI Postgres+PostGIS and Redis (Testcontainers optional, not used yet) | All endpoints & queries | Relational constraints, PostGIS `ST_DWithin` runner proximity, outbox atomic commits, Redis distributed locks. |
| **Concurrency** | Parallel Supertest / worker threads (`Promise.all`) | Critical race paths | Single-winner dispatch race, concurrent status transitions, outbox lock contention. |
| **Security & RBAC** | Supertest with parameterized JWT claims | All protected routes | Cross-tenant isolation (IDOR), Gas eligibility gating, payload tampering, rate limiting. |
| **Payment Simulation** | Test environment sandbox | Order lifecycles | Simulated payment state transitions in test; production hard-block assertion (`403 Forbidden`). |

## Workflow and failure matrix

| Area | Required scenarios |
|---|---|
| Vendor orders | Vendor accept/reject/timeout, stock loss, quote revision and buyer approval, pickup path, no runner and valid pickup fallback |
| Grocery inquiries | Quote authorization, expiry, quantity/unit/variant, changed price and buyer re-approval |
| Package | Unsupported route/size/content, failed pickup, unreachable recipient, delivery PIN failure, return/custody dispute |
| Custom Errand | Prohibited/ambiguous task review, policy denial, changed scope, approved vendor purchase path, no runner, no personal advance |
| Gas (only in gated test environment) | Disabled gate, stale/unapproved qualification, provider/station failure, condition rejection, kg/price mismatch, custody event gaps, incident stop, refund/partner payment |
| Dispatch | Two runners accept simultaneously, offer expiry vs acceptance race, late acceptance, runner offline/reassign before and after pickup, duplicate worker event |
| Scheduling | Invalid zone/hours/window/timezone, capacity changes, provider or runner revalidation failure, delayed/repeated worker, cancellation near cutoff |
| Payments | Authorization/capture failure, duplicate submit, delayed/duplicate/out-of-order webhook, success after client timeout, amount mismatch, PSP outage |
| Financial recovery | Original-method refund, partial adjustment, failed refund retry, payout timeout/duplicate/reversal, ledger-to-provider/bank reconciliation |
| Wallet | Buyer refund history vs credit separation, credits disabled by default, if approved then tender split/refund restoration; runner pending/payable/paid/failed states and no cross-account access |
| Mobile/realtime | Lost network before/after submit, app background/resume, push/WebSocket loss, polling refresh, stale local draft and idempotent retry |

---

## Hybrid Checkout & Concurrency TDD Matrix (RED → GREEN → REFACTOR)

Every hybrid checkout capability and edge case must follow this strict verification suite in `apps/api/test/`:

| Test Suite | RED Test Condition | GREEN Production Requirement | REFACTOR / Invariant Guard |
|---|---|---|---|
| **1. Express Eligibility Matrix** | Request quote for ineligible vendor/cart (grocery, autoAccept=false, closed, price=0, no runner supply); assert `checkoutMode` is `MANUAL`. | Domain engine checks all 5 predicates (`determineCheckoutMode()`); returns `EXPRESS` only when all criteria pass. | Reject client override attempts; eligibility is strictly evaluated server-side. |
| **2. Automatic vs. Manual Acceptance** | Express order paid; assert order moves to `CONFIRMED` and `PREPARING` without vendor confirmation endpoint call. | Order transition handler inspects `checkout_mode = 'EXPRESS'`; triggers automatic preparation event. | Manual orders require explicit vendor call to `POST /vendor/orders/:id/confirm` before payment unlocks. |
| **3. Stock Reservation & Simultaneous Orders** | Spin up 5 concurrent checkout requests (`Promise.all`) for an item with only 2 in stock. Assert exactly 2 succeed with 200/201 and 3 receive 409 Conflict. | Atomic row-level lock (`SELECT ... FOR UPDATE`) or leased reservation (`reserved_stock = reserved_stock + $qty WHERE (stock - reserved_stock) >= $qty`). | Anti-overselling guarantee: Available inventory never dips below zero under parallel traffic. |
| **4. Price Changes & Buyer Approval** | Vendor calls `POST /vendor/orders/:id/revise-price`. Assert order moves to `PRICE_REVISION_REQUESTED` and payment is blocked until buyer calls `confirm-price`. | State machine disallows transition to `PAYMENT_REQUIRED` without immutable buyer consent record. | Chat messages and vendor status overrides cannot alter accepted pricing snapshots. |
| **5. Duplicate Webhook / Callbacks** | Deliver identical payment verification webhook twice simultaneously. Assert first succeeds (200), second is detected as duplicate (200 OK idempotent), and ledger is posted exactly once. | Unique constraint on `provider_payment_events(provider_event_id)` and distributed lock on order payment state. | Outbox and double-entry postings are idempotent; no duplicate earnings created. |
| **6. Expired Checkout Sessions** | Create express checkout session; advance time beyond 15 minutes without payment. Assert session expires and reserved inventory is restored. | BullMQ scheduled worker sweeps `inventory_reservations` where `reserved_until < NOW()` and status is `ACTIVE`; restores `reserved_stock`. | Prevent inventory hoarding by abandoned cart sessions. |
| **7. Vendor Cancellation After Payment** | Vendor calls `POST /vendor/orders/:id/cancel` on a paid order. Assert order transitions to `CANCELLED`, inventory is returned, and automated refund outbox message is generated. | Domain service checks payment status; if `PAYMENT_CONFIRMED`, triggers refund intent atomically with order cancellation. | Vendor cannot silently cancel paid orders without financial reversal records. |
| **8. Runner Availability & Just-In-Time Assignment** | Create delivery order; verify dispatch is scheduled relative to food readiness (`ready_at - transit_time`). For pickup order, assert dispatch is never called. | Dispatch engine gates job creation on `fulfillment_mode === 'DELIVERY'`; schedules matching near readiness. | Pickup orders strictly isolate from runner pool (`chk_pickup_no_delivery_fee`). |
| **9. Refund & Payout Accounting Invariants** | Process full/partial refund and runner earnings recognition at delivery; assert double-entry journal debits equal credits per currency and runner tip is preserved 100%. | Ledger service posts balanced transactions across `Clearing`, `VendorPayable`, `RunnerPayable`, and `PlatformRevenue`. | Payout mechanics and any fees pending ADR-0007; platform split settlement decoupled from payout liability. |
| **10. Authorization & Invalid State Transitions** | Attempt illegal status hops (e.g. `SUBMITTED` directly to `DELIVERED` or accessing another buyer's order). Assert `403 Forbidden` or `409 Conflict`. | Strict RBAC guards (`@Roles()`, `@UseGuards(ResourceOwnerGuard)`) and state machine transition matrix validation. | All transitions require authenticated actor, resource ownership, and valid prior state. |

---

## UX and accessibility checks

Test buyer/runner navigation on narrow Android viewport and text scaling; vendor/admin responsive layouts; keyboard-only navigation; screen-reader names/live updates; focus management for modal/bottom sheet; visible validation; contrast; reduced motion; 44px minimum touch target; low-bandwidth skeleton/empty/error/offline states; no blank screen on rejected requests. Verify service cards clearly distinguish available, unavailable, gated, and coming-soon states.

## End-to-end acceptance by milestone

1. **Technical pilot:** single-vendor pickup/delivery and one safe errand with sandbox/test adapters; payment/dispatch failure and support path proven.
2. **Invited cohorts:** separate Food, Grocery, Package, and Errand flows; all assignment modes progressively tested; inquiries, scheduled windows and tips; wallet shows accurate read models and original-refund statuses.
3. **Gas activation:** test only with approved provider and transport setup; gate cannot be bypassed by UI/API or general runner permissions. No test alone constitutes legal approval.
4. **Public release:** real-provider sandbox/live smoke tests as authorized, reconciliation, backup restore, monitoring/alerts, incident rehearsal, privacy/security review and support readiness.

## Reporting

Record command, environment, commit/revision, result, skipped tests and reason. Distinguish static inspection, unit/integration tests, provider sandbox checks, and production evidence. Never call the platform production-ready solely because the build or unit suite passes. For rollout gates and service-specific success measures see [roadmap](operations/roadmap.md).
