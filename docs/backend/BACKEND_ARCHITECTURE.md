# QuickErrand Production Backend Architecture Blueprint

**Version:** 1.0.0\
**Status:** Architecture specification (target design). Implementation is partial — see [STATUS.md](../STATUS.md).\
**Technology Stack:** NestJS 11 + TypeScript | PostgreSQL 16 + PostGIS 3 | Redis 7 + BullMQ | Docker Compose | Cloudflare R2 (private files) + ImageKit (public images)\
**Primary Pilot Campus:** Ahmadu Bello University (ABU), Zaria, Nigeria\
**Payments:** Paystack adapter exists but is untested in production; payouts not built (ADR-0006, ADR-0007)\

---

## 1. Executive Summary & Core Invariants

QuickErrand is a multi-service campus vendor marketplace and task-fulfillment platform designed for Nigerian university campuses, launching initially at **Ahmadu Bello University (ABU), Zaria** (Samaru campus; Kongo is roadmap only).

The backend is engineered as a high-assurance **NestJS Modular Monolith** coupled with an authoritative **PostgreSQL 16 + PostGIS 3** relational/spatial datastore, **Redis 7 + BullMQ** for durable background job execution, and **Cloudflare R2** for S3-compatible asset storage.

### Non-Negotiable Invariants:
1. **Planned Service Taxonomy:** 
   - *Vendor-Backed Services:* Food & Drinks, Groceries & Shops, Cooking Gas Refill (Gated). Pharmacy is out of scope pending PCN/NAFDAC counsel review.
   - *Task-Based Services:* Send Package, Custom Errand.
   - *Future Scope:* Laundry & Dry Cleaning.
2. **Cooking Gas Refill Safety Gate:**
   - Runner signup interest is **never** qualification. Gas refill orders require explicit, current, separately verified per-service admin approval with evidence document, approver and expiry (`is_gas_eligible = TRUE` and `gas_eligibility_expires_at > now()`). The dispatch engine strictly excludes standard runners from gas delivery pools at the database query level.
3. **Payment Deferral Boundary:**
   - A Paystack adapter (checkout, verification, webhook, refunds) exists but is untested in production. Vendor settlements, runner payouts and wallet custody are **not built**.
   - The schema and domain contracts are **100% payment-ready**: storing integer minor currency units (`amount_kobo` in `BIGINT`), ISO currency (`NGN`), immutable pricing snapshots, and idempotent payment intents.
   - An environment-isolated `SimulatedPaymentProvider` is implemented solely for automated testing in `development` and `test` environments. It exists only when `ENABLE_PAYMENT_SIMULATION=true` and `NODE_ENV !== 'production'`.
4. **Authoritative Relational Truth:**
   - All financial history, state transitions, and assignments are owned by PostgreSQL. Redis and WebSockets are advisory/transport layers and never the authoritative source of truth.
5. **Hybrid Checkout Architecture:**
   - The platform supports two server-evaluated checkout modes:
     - **Express Checkout:** Single "Pay ₦X" payment flow for eligible Food & Drinks kitchens (`auto_accept_orders = TRUE`, `status = 'OPEN'`, fixed non-zero prices, valid runner capacity). Kitchen pre-authorizes immediate preparation upon backend payment verification. Buyers are never asked to re-approve unchanged prices.
     - **Manual Confirmation:** Request-first flow (`Submit Order Request` → Vendor review → Buyer approves revision → Payment) for Groceries & Shops (default), manual kitchens, and items requiring price confirmation.
   - **Pickup Isolation:** Pickup orders strictly bypass runner dispatch (`is_delivery = FALSE`). Handover is recorded directly at the vendor counter.
   - **Concurrency & Anti-Overselling:** High-contention meals use leased inventory reservations (`reserved_until`) secured by database row-level locks (`SELECT ... FOR UPDATE`), releasing automatically if checkout expires.
6. **Preservation of Frontend Integrity:**
   - The existing Next.js frontend (`apps/web`) remains authoritative for user flows and UX styling. The backend adheres strictly to the existing screens, landmarks, and contracts.

---

## 2. High-Level System Architecture

```mermaid
flowchart TD
    subgraph Clients ["Client Layer"]
        WebBuyer["Next.js Web (Buyer)"]
        WebVender["Next.js Web (Vendor)"]
        WebAdmin["Next.js Web (Super Admin)"]
        MobileRunner["Runner Client (Web/Expo)"]
    end

    subgraph Edge ["Edge & CDN"]
        CFR2Pub["Cloudflare R2 Public CDN (Storefront & Menus)"]
        CFR2Priv["Cloudflare R2 Private Bucket (KYC Documents)"]
    end

    subgraph Backend ["NestJS Modular Monolith (apps/api)"]
        APIServer["HTTP REST API & WebSocket Gateway (main.ts)"]
        BullMQWorker["Durable Background Worker (worker.ts)"]
        
        subgraph DomainModules ["Domain Modules"]
            AuthMod["Auth & RBAC"]
            CampusMod["Campus & Geofencing (PostGIS)"]
            VendorMod["Vendors & Catalogs"]
            OrderMod["Orders & Pricing Engine"]
            DispatchMod["Dispatch & Matching Engine"]
            RunnerMod["Runner Management & Safety"]
            StorageMod["Storage Service (R2 private + ImageKit public)"]
            ChatMod["In-App Messaging"]
            AdminMod["Super Admin & Audit"]
            PaymentMod["Payments (Paystack; payouts not built)"]
        end
    end

    subgraph Datastores ["Persistence & Caching"]
        PG[("PostgreSQL 16 + PostGIS 3<br/>(Transactional Source of Truth)")]
        Redis[("Redis 7<br/>(BullMQ Queues & Distributed Redlock)")]
    end

    WebBuyer -->|HTTPS / REST v1| APIServer
    WebVender -->|HTTPS / REST v1| APIServer
    WebAdmin -->|HTTPS / REST v1| APIServer
    MobileRunner -->|HTTPS & WSS Tracking| APIServer

    WebBuyer -.->|Direct Image Fetch| CFR2Pub
    WebVender -.->|Direct Presigned PUT| CFR2Pub
    MobileRunner -.->|Presigned PUT KYC| CFR2Priv

    APIServer --> PG
    APIServer --> Redis
    BullMQWorker --> Redis
    BullMQWorker --> PG
    
    APIServer -.->|Presigned URL Signatures| StorageMod
```

---

## 3. Modular Monolith Design Patterns & Clean Architecture

### A. Strict Module Boundaries & Dependency Injection
1. Every domain resides in its own isolated NestJS module under `apps/api/src/modules/` (e.g. `auth/`, `campus/`, `vendors/`, `orders/`, `dispatch/`, `runners/`, `storage/`, `admin/`).
2. Modules expose explicit Domain Services as their public API. Direct database table reads or mutations across module boundaries are strictly prohibited.
3. External infrastructure (Cloudflare R2, SMS/Push, Map providers) are abstracted behind TypeScript interfaces (`StorageProvider`, `NotificationProvider`, `PaymentProvider`) and injected via NestJS IoC containers.

### B. Dual-Process Topology
To ensure background tasks never block client HTTP response latency, the backend executes as two distinct processes from the same codebase:
1. **API Process (`main.ts`):** 
   - Handles inbound HTTP/REST requests (`/api/v1/*`).
   - Hosts authenticated WebSocket gateways for live runner coordinate streaming.
   - Enforces validation pipes, guards, and transactions.
2. **Worker Process (`worker.ts`):**
   - Headless consumer of BullMQ queues.
   - Processes the Transactional Outbox, handles runner offer expiration timers (e.g. 45s accept window), revalidation of scheduled orders, and async notification delivery.

### C. Transactional Outbox Pattern
To prevent distributed transaction failures, domain events are written to the database atomically with the business state change:
```sql
BEGIN;
UPDATE orders SET status = 'CONFIRMED', version = version + 1 WHERE id = $1;
INSERT INTO outbox_messages (id, event_type, aggregate_type, aggregate_id, payload, status)
VALUES (gen_random_uuid(), 'order.confirmed', 'Order', $1, $payloadJson, 'PENDING');
COMMIT;
```
The BullMQ worker sweeps pending outbox messages with `SELECT ... FOR UPDATE SKIP LOCKED`, dispatches notifications/events, and marks them `PROCESSED`.

### D. Hybrid Checkout & Concurrency Controls
1. **Dynamic Eligibility Evaluation:**
   - The Orders Module computes checkout mode on the server via `determineCheckoutMode()`.
   - Express Checkout eligibility requires: `vendor.kind === 'food'`, `vendor.auto_accept_orders === TRUE`, `vendor.status === 'OPEN'`, non-zero prices (`unit_price_kobo > 0`), and active runner capacity if delivery is selected.
   - Fallback to Manual Confirmation is automatic if any condition is not met.
2. **Leased Inventory Reservation (Anti-Overselling):**
   - When an Express checkout session initializes, stock items are decremented or reserved in a database transaction with a 15-minute lease:
     ```sql
     UPDATE catalog_items
     SET reserved_stock = reserved_stock + $quantity
     WHERE id = $itemId AND (stock - reserved_stock) >= $quantity;
     ```
   - If stock is insufficient, the checkout creation aborts with `409 Conflict` (or offers manual store inquiry).
   - If payment succeeds, `reserved_stock` transitions to permanent deduction.
   - If the payment window expires or the session is cancelled, the BullMQ worker sweeps expired reservations and restores available stock.
3. **Double-Payment & Callback Protection:**
   - Webhook processing uses unique payment reference constraints and idempotency locks.
   - Duplicate callbacks or out-of-order events are discarded safely without duplicate state transitions or double ledger postings.

### E. Dispatch Coordination & Pickup Isolation
1. **Just-In-Time Dispatch:**
   - For delivery orders, runner matching is triggered relative to kitchen readiness (`ready_at - estimated_runner_transit_time`). Runners are dispatched to arrive when the meal is hot, avoiding congestion at food stalls.
2. **Strict Pickup Isolation:**
   - When `fulfillment_type === 'PICKUP'`, the order is completely decoupled from the dispatch engine. No dispatch jobs or runner offers are created. Milestones advance directly from `PREPARING` to `READY_FOR_PICKUP` and conclude upon counter collection.

### F. Financial Allocation & Payout Decoupling
1. **Separation of Economic Claims:**
   - Every verified payment records atomic double-entry allocations: Vendor Subtotal minus commission to `Vendor Payable`; the runner share (delivery fee minus platform share, plus 100% of tip) is held in a clearing account and recognised into that runner's `Runner Payable` at delivery; remaining fees to `Platform Revenue`. Fee values come from the versioned pricing policy (seed values pending owner approval).
2. **Split Settlement Disclaimers:**
   - Live payment provider split settlements (e.g., Paystack subaccounts) do not automatically equate to runner cash-outs. Runner payouts are not built; design pending [ADR-0007](../adr/ADR-0007-runner-payouts.md).

---

## 4. Physical Database Architecture (PostgreSQL 16 + PostGIS 3)

The complete schema specification is documented in [`database-design.md`](../architecture/database-design.md).

### Key Architectural Database Features:
1. **PostGIS 3 Spatial Types:**
   - `campuses.boundary`: `GEOMETRY(Polygon, 4326)` for the ABU Samaru campus perimeter (Kongo roadmap only).
   - `service_zones.boundary`: `GEOMETRY(Polygon, 4326)` for sub-campus delivery areas.
   - `saved_locations.location`, `vendors.location`, `runner_presence.location`: `GEOMETRY(Point, 4326)`.
   - GiST spatial indexing for millisecond proximity queries (`ST_DWithin(runner_presence.location, vendor.location, 1500)`).
2. **Financial Integer Minor Units:**
   - All amounts are stored as `BIGINT` in Kobo (`amount_kobo`). Floating point numbers are prohibited.
3. **Atomic Single-Winner Concurrency Guard:**
   - Dispatch race conditions are eliminated at the database level:
     ```sql
     CREATE UNIQUE INDEX idx_runner_assignment_single_winner 
     ON runner_assignments (job_id) 
     WHERE status IN ('PROVISIONAL', 'ACCEPTED');
     ```
   - If two runners attempt to accept the same offer simultaneously, the database enforces that exactly one wins (`200 OK`) and the second immediately receives a `409 Conflict`.
4. **Append-only Audit Trail (by application convention, not tamper-proof):**
   - `audit_logs` captures actor, role, action, target entity, before/after JSONB snapshots, IP address, and timestamp.

---

## 5. Security & Privacy Controls

1. **Authentication:**
   - Password hashing: Argon2id (Memory: 64MB, Iterations: 3, Parallelism: 4).
   - Token lifecycle: Short-lived access JWTs (15 min) + refresh tokens (7 days) in an HttpOnly cookie, rotated on every use, with reuse detection that revokes the session family.
2. **Role-Based Access Control (RBAC):**
   - Roles: `BUYER`, `RUNNER`, `VENDOR_OWNER`, `VENDOR_STAFF`, `SUPER_ADMIN`.
   - Resource-scoped authorization: Users can only access resources they own. Vendor staff access is restricted to their specific `vendorId`.
3. **Storage Security (Cloudflare R2 private files; ImageKit public images):**
   - **Public images:** Storefront menus, banners, avatars via ImageKit (server-signed upload auth).
   - **Private Bucket:** Sensitive KYC documents (NIN, Student ID, CAC); public internet access is completely disabled. Admins access files via short-lived (5-min) signed GET URLs.
4. **OWASP Top 10 Protections:**
   - Input validation: Global NestJS `ValidationPipe` with `whitelist: true`, `forbidNonWhitelisted: true`.
   - Parameterized queries to eliminate SQL injection.
   - Security headers: Helmet (HSTS, CSP, X-Frame-Options).
   - Rate limiting: Redis-backed throttler (100 req/min general; 5 req/min auth endpoints).

---

## 6. Authoritative API Contracts

The complete REST specification is documented in [`api-design.md`](../architecture/api-design.md).

### Core Endpoint Matrix:
- **Auth & Profiles:** `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `GET /api/v1/users/me`, `POST /api/v1/users/me/addresses`.
- **Campus & Geofencing:** `GET /api/v1/campuses`, `GET /api/v1/campuses/:code/landmarks`, `GET /api/v1/campuses/:code/zones`.
- **Storage:** `POST /api/v1/storage/presigned-upload`, `GET /api/v1/storage/private-url/:key`.
- **Buyer Commerce:** `GET /api/v1/vendors`, `GET /api/v1/vendors/:slug/catalog`, `POST /api/v1/orders/quote`, `POST /api/v1/orders`, `GET /api/v1/orders/:id/tracking`.
- **Vendor Operations:** `POST /api/v1/vendor/register`, `PATCH /api/v1/vendor/stores/:id/status`, `GET /api/v1/vendor/orders`, `POST /api/v1/vendor/orders/:id/confirm`, `POST /api/v1/vendor/catalog/items`.
- **Runner Operations:** `POST /api/v1/runner/register`, `PATCH /api/v1/runner/status`, `POST /api/v1/runner/location`, `GET /api/v1/runner/offers`, `POST /api/v1/runner/offers/:id/accept`, `POST /api/v1/runner/jobs/:id/pickup`, `POST /api/v1/runner/jobs/:id/deliver`.
- **Super Admin:** `GET /api/v1/admin/vendors/pending`, `POST /api/v1/admin/vendors/:id/verify`, `POST /api/v1/admin/runners/:id/grant-gas`, `GET /api/v1/admin/audit-logs`.
- **Payment Simulation (Test Only):** `POST /api/v1/orders/:id/simulate-payment` (blocked in production with `403 Forbidden`).

---

## 7. Mandatory TDD Verification Protocol

All backend implementation adheres to **strict Test-Driven Development (RED → GREEN → REFACTOR)** as defined in [`TESTING_STRATEGY.md`](../TESTING_STRATEGY.md):
1. **Unit Tests (Vitest/Jest):** In-memory unit tests for pricing calculations in kobo, state machines, DTO validation, and guards.
2. **Integration Tests (Supertest + Testcontainers):** Disposable PostgreSQL 16 + PostGIS 3 and Redis 7 containers. Validates migrations, foreign keys, PostGIS radius queries, and outbox persistence.
3. **Concurrency Tests:** Simulates parallel race conditions (`Promise.all`) for runner assignment and status transitions.
4. **Security Tests:** Validates IDOR prevention, cross-tenant isolation, Gas gating, and payload tampering rejection.

---

## 8. Implementation Roadmap & Quality Gates

The engineering delivery proceeds in 8 phased vertical slices:
- **Phase 0:** Architecture Blueprint & Documentation (Complete)
- **Phase 1:** Backend Foundation & Infrastructure (`apps/api`, Docker Compose, Postgres+PostGIS, Redis, BullMQ, MinIO)
- **Phase 2:** Identity, Authentication & Campus Geofencing (Argon2, JWT, PostGIS ABU landmarks & zones)
- **Phase 3:** Vendor Onboarding, Stores & Catalogs (Multi-store, menus, ImageKit public image uploads)
- **Phase 4:** Runner Onboarding, Presence & Safety Gating (KYC uploads to private R2, Gas Refill gate, live presence)
- **Phase 5:** Orders, Pricing Engine & Payment Simulation (State machines, kobo snapshots, test payment simulation)
- **Phase 6:** Dispatch Engine, Atomic Matching & Live Tracking (BullMQ dispatch, PostGIS radius matching, WebSockets)
- **Phase 7:** In-App Messaging, Notifications & Super Admin (Chat, BullMQ notifications, admin audit dashboards)
- **Phase 8:** Next.js Frontend Integration & Production Verification (End-to-end integration, performance & security scan)
