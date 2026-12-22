# Development Roadmap & Implementation Quality Gates

**Status:** Implementation roadmap. Phases 1–8 have all been started and are **partially** complete; none is fully signed off against its quality gate. For what is actually built see [STATUS.md](../STATUS.md); for what blocks real users and money see [launch gates](launch-gates.md). A Paystack integration was built ahead of the original "payments deferred" plan; it is untested in production (see [ADR-0006](../adr/ADR-0006-payment-capture-and-refunds.md)). Runner payouts are not built ([ADR-0007](../adr/ADR-0007-runner-payouts.md)).

---

## Phased Implementation Roadmap

```mermaid
flowchart TD
    P0["Phase 0: Architecture & Documentation (Completed)"] --> P1["Phase 1: Backend Foundation & Containers"]
    P1 --> P2["Phase 2: Auth, Identity & PostGIS Geofencing"]
    P2 --> P3["Phase 3: Vendors, Stores & Catalogs"]
    P3 --> P4["Phase 4: Runner Onboarding & Safety Gating"]
    P4 --> P5["Phase 5: Orders, Pricing & Payment Simulation"]
    P5 --> P6["Phase 6: Dispatch Engine & Real-Time Tracking"]
    P6 --> P7["Phase 7: Messaging, Notifications & Super Admin"]
    P7 --> P8["Phase 8: Frontend Integration & Production Verification"]
```

---

### Phase 0: Architecture & Planning Documentation
* **Scope:** Master architecture baseline, physical database schema with PostGIS, endpoint contracts, security standards, testing strategy, decisions log, and roadmap updates.
* **Acceptance Criteria & Quality Gate:**
  - All architecture documents reviewed and approved.
  - Zero code created before blueprint approval.
  - Technology stack locked in: NestJS, PostgreSQL 16 + PostGIS 3, Redis 7 + BullMQ, Docker Compose, Cloudflare R2 (private files) + ImageKit (public images).
  - Payment deferral boundaries clearly documented.

---

### Phase 1: Backend Foundation & Infrastructure
* **Scope:** Scaffold `apps/api` with NestJS 11 + strict TypeScript; Docker Compose environment (`compose.yaml`) with PostgreSQL 16 + PostGIS, Redis 7, and MinIO; database migration engine (TypeORM/Kysely); BullMQ setup; global validation pipes; health check endpoints (`/api/v1/health`); CI test pipeline.
* **Acceptance Criteria & Quality Gate:**
  - `docker compose up` starts Postgres, Redis, MinIO, and NestJS API cleanly.
  - Migrations run forward and rollback without error.
  - Automated CI test pipeline runs linting, type-checking, and initial unit/integration tests with 0 errors.

---

### Phase 2: Identity, Authentication & Campus Geofencing
* **Scope:** Multi-role accounts (Buyer, Runner, Vendor Owner/Staff, Super Admin); Argon2id password hashing; JWT access & refresh token rotation; `@Roles()` decorator and `RolesGuard`; ABU Samaru campus polygon boundaries (Kongo is roadmap only) and landmarks in PostGIS; saved delivery locations with point geometry.
* **Acceptance Criteria & Quality Gate:**
  - 100% test coverage for registration, login, token refresh, and logout.
  - PostGIS spatial query tests verifying landmark containment within ABU campus polygons.
  - Route guards block unauthorized access with structured `401 Unauthorized` and `403 Forbidden`.

---

### Phase 3: Vendor Onboarding, Stores & Catalogs
* **Scope:** Vendor profile submission; multi-store management; store operating hours; catalog categories, items, and option groups/add-ons; real-time item availability toggles; Cloudflare R2 presigned upload service for store banners and food item photos; vendor tenant isolation (`VendorMembershipGuard`).
* **Acceptance Criteria & Quality Gate:**
  - Vendor A cannot view, modify, or delete Vendor B's menu or settings (IDOR prevention).
  - Presigned upload endpoint validates MIME types (`image/webp`, `image/png`, `image/jpeg`) and rejects payloads $> 5\text{MB}$.
  - Catalog prices enforced in integer minor units (`price_kobo >= 0`).

---

### Phase 4: Runner Onboarding, Presence & Safety Gating
* **Scope:** Runner registration; vehicle classification (Walk, Bicycle, Motorcycle); KYC document upload (Student ID, National ID) routed to Cloudflare R2 **Private Bucket**; Super Admin verification workflows; **strict Cooking Gas Refill capability gating** (`is_gas_eligible = FALSE` by default; requires explicit audited admin grant); runner live location heartbeat (`runner_presence` in PostGIS) and shift online/offline toggle.
* **Acceptance Criteria & Quality Gate:**
  - Unverified or standard runners are strictly excluded from Gas delivery queries at the database layer.
  - Sensitive KYC documents are inaccessible to the public internet; signed download URLs expire after 5 minutes.
  - PostGIS runner location updates update `runner_presence` with `accuracy_meters` within 100ms.

---

### Phase 5: Orders, Pricing Engine & Payment Simulation
* **Scope:** State machine for Vendor-backed orders (Food & Drinks, Groceries & Shops) and Task-based orders (Send Package, Custom Errand); integer minor pricing snapshots (subtotal, delivery, service fee in kobo); immutable accepted line items; payment-ready transaction schema; environment-isolated `SimulatedPaymentProvider` for automated testing.
* **Acceptance Criteria & Quality Gate:**
  - Order state machine prevents illegal transitions (e.g., cannot jump from `SUBMITTED` directly to `DELIVERED`).
  - Pricing calculation verified by unit tests down to the single Kobo.
  - `POST /api/v1/orders/:id/simulate-payment` works in `development` and `test`, and is strictly rejected with `403 Forbidden` in `production`.
  - Simulation is enabled only when `ENABLE_PAYMENT_SIMULATION=true` outside production. (A real Paystack adapter now exists; see ADR-0006.)

---

### Phase 6: Dispatch Engine, Atomic Matching & Live Tracking
* **Scope:** BullMQ dispatch queues; PostGIS radius query (`ST_DWithin`) finding nearest online eligible runners; runner offer dispatch with expiration timer; **atomic single-winner claim** via database partial unique index; pickup and delivery PIN generation and verification; WebSocket gateway broadcasting live runner coordinates to buyer tracking view.
* **Acceptance Criteria & Quality Gate:**
  - Concurrency test: Two runners accepting the same offer simultaneously results in exactly one winner (`200 OK`) and one conflict (`409 Conflict`).
  - Runner rejection or timeout automatically forwards offer to the next nearest runner in pool.
  - WebSocket broadcasts deliver coordinates only to authorized participants of the active order.

---

### Phase 7: In-App Messaging, Notifications & Super Admin Control
* **Scope:** Order-scoped in-app chat threads between Buyer, Vendor, Runner, and Support; BullMQ notification worker dispatching Push, SMS, and Email; Super Admin operational dashboards (audit logs, vendor/runner approval, dispatch map, service zone toggles).
* **Acceptance Criteria & Quality Gate:**
  - Chat access strictly limited to active order participants.
  - Audit log records actor, action, resource, before/after JSONB snapshots, IP, and timestamp for all administrative overrides.
  - Background notification worker handles network failures with exponential backoff and dead-letter queues.

---

### Phase 8: Next.js Frontend Integration & Production Verification
* **Scope:** Replace mock repositories in `apps/web` with real NestJS API clients; end-to-end integration across Buyer, Vendor, Runner, and Admin interfaces; production build verification; automated security and load testing.
* **Acceptance Criteria & Quality Gate:**
  - All existing frontend workflows in `apps/web` pass without regressions.
  - Complete vertical slice tested: Buyer places order $\rightarrow$ Vendor accepts $\rightarrow$ Dispatch offers to runner $\rightarrow$ Runner claims & navigates on map $\rightarrow$ PIN handover $\rightarrow$ Order completed.
  - Security review passes: OWASP Top 10 checklist, zero secrets in git, strict CORS, rate limiting active.

---

### Later (not scheduled)
* Runner payouts per [ADR-0007](../adr/ADR-0007-runner-payouts.md) (after owner approval).
* Second campus (ABU Kongo) after the Samaru pilot meets its success criteria.
* Cooking Gas activation only after every gas item in [launch gates](launch-gates.md) is closed. Laundry later. Pharmacy out of scope.
