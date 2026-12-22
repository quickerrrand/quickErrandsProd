# Architecture Baseline

**Status:** Accepted architecture direction: **NestJS modular monolith**, **PostgreSQL 16 + PostGIS 3**, **Redis 7 + BullMQ**, **Docker Compose** for local infra, **Cloudflare R2** (private files) and **ImageKit** (public images). Implementation is partial — see [STATUS.md](../STATUS.md).

## 1. System Shape & Technology Stack

QuickErrand uses a **TypeScript Modular Monolith** with clear domain boundaries, dependency injection, and a durable background worker process. The backend lives in `apps/api` and is structured to prevent microservice complexity while guaranteeing rigorous separation of concerns.

| Component | Approved Technology | Production Role & Trade-off Boundary |
|---|---|---|
| **Web Frontend** | Next.js 16 + React 19 + TypeScript (`apps/web`) | Shared delivery for Buyer, Vendor, Runner, and Operations surfaces. Role-scoped layouts and server-validated session contexts. |
| **Styling & Tokens** | Tailwind CSS v4 + Shared Semantic Tokens | Cohesive design system defined in `design-system.md`. Reusable UI primitives without runtime CSS-in-JS overhead. |
| **Runner App** | React Native + Expo (Android-first pilot) | Mobile-native runner client for background location updates, push notifications, and active-job execution. |
| **Backend API** | NestJS 11 + TypeScript (`apps/api`) | Strongly typed, modular monolith. Strict dependency injection, validation pipes, and route guards. |
| **Persistence** | PostgreSQL 16 + PostGIS 3 | Authoritative relational datastore. ACID transactions, spatial queries (ST_Contains, ST_DWithin), and immutable append-only ledgers. |
| **Caching & Queues** | Redis 7 + BullMQ | Distributed locks (`redlock`), rate limiting, BullMQ durable worker queues, and event pub/sub. |
| **File / Object Storage** | Cloudflare R2 + ImageKit | Cloudflare R2 (S3 API via `@aws-sdk/client-s3`) for private files (identity, vendor and gas evidence documents) with short-lived presigned URLs; ImageKit for public images (catalog, avatars, banners). MinIO in `docker-compose.yml` is optional and not wired into the storage code. |
| **Containers & Orchestration** | Docker + Docker Compose | Deterministic multi-container environment (Postgres+PostGIS, Redis; optional MinIO). |
| **API Transport & Contracts** | REST (v1) + OpenAPI (Swagger) | Versioned HTTPS JSON API under `/api/v1` with generated OpenAPI schemas. Authenticated WebSockets for live runner tracking. |
| **Testing Engine** | Vitest + Jest + Supertest + Testcontainers | Mandatory TDD (RED → GREEN → REFACTOR). Unit, integration, concurrency, and security test suites. |

---

## 2. Monorepo Organization

```text
quickErrand/
├── apps/
│   ├── web/                     # Next.js 16 Web Application (Buyer, Vendor, Runner, Admin)
│   ├── runner/                  # React Native / Expo Android Client (Phase 2)
│   └── api/                     # NestJS Modular Monolith Backend
│       ├── src/
│       │   ├── common/          # Shared decorators, guards, interceptors, filters, utils
│       │   ├── config/          # Validated environment configurations
│       │   ├── database/        # TypeORM / Kysely migrations, entities, PostGIS extensions
│       │   ├── modules/         # Domain Modules (Auth, Users, Vendors, Orders, Dispatch, etc.)
│       │   ├── providers/       # Infrastructure adapters (Storage, Notifications, Maps, Payment)
│       │   ├── main.ts          # HTTP & WebSocket API entrypoint
│       │   └── worker.ts        # BullMQ Durable Background Worker entrypoint
│       ├── test/                # E2E and integration test suites
│       └── Dockerfile
├── docker-compose.yml           # PostgreSQL 16 + PostGIS, Redis 7, MinIO, API, Worker
├── docs/                        # Authoritative documentation and architecture blueprints
└── package.json                 # Monorepo workspaces configuration
```

---

## 3. Core Design Patterns & Clean Architecture

1. **Domain-Driven Module Boundaries:**
   - Each module in `apps/api/src/modules/` owns its entities, DTOs, controllers, services, and repositories.
   - Modules communicate across explicit domain service interfaces and outbox events. Direct cross-table writes between modules are strictly prohibited.
2. **Dependency Injection & Inversion of Control (IoC):**
   - Business services receive dependencies via constructor injection.
   - Infrastructure providers (e.g., `CloudflareR2StorageProvider`, `MockPaymentProvider`, `SendchampNotificationProvider`) implement generic domain ports/interfaces (`StorageProvider`, `PaymentProvider`, `NotificationProvider`), enabling frictionless testing and provider replacement.
3. **Separation of Concerns:**
   - **Controllers:** Request validation, authentication guard enforcement, and HTTP response mapping only. Zero business logic.
   - **Domain Services:** Core business rules, state transition validation, invariant checks, and transactional persistence.
   - **Infrastructure Adapters:** External API calls, storage I/O, SMS/Email dispatch.
4. **Transactional Outbox Pattern:**
   - State mutations and event intents are written to PostgreSQL atomically within the same ACID transaction:
     ```sql
     BEGIN;
     UPDATE orders SET status = 'CONFIRMED' WHERE id = $1;
     INSERT INTO outbox_messages (id, event_type, payload, status) VALUES ($2, 'order.confirmed', $3, 'PENDING');
     COMMIT;
     ```
   - The BullMQ background worker polls/listens for outbox records, dispatches notifications or external side-effects idempotently, and updates the outbox status to `PROCESSED`.
5. **Distributed Locking & Concurrency Protection:**
   - High-contention operations (e.g., runner claiming an order, payment finalization, inventory slot reservation) use Redis distributed locks with safe timeouts (`acquireLock(key, ttl)`), backed by PostgreSQL row-level locks (`SELECT ... FOR UPDATE`).
6. **Strict Schema Validation & DTO Hygiene:**
   - Every input is validated at the NestJS boundary using `class-validator` / `zod` with `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`. Privileged fields (`isPaid`, `role`, `status`) cannot be mass-assigned.

---

## 4. Domain Modules and Ownership

```mermaid
flowchart TD
    subgraph Core ["Core & Identity"]
        AuthModule["Auth & RBAC Module"]
        UserModule["User & Profile Module"]
        CampusModule["Campus & Geofencing Module (PostGIS)"]
    end

    subgraph Commerce ["Commerce & Catalogs"]
        VendorModule["Vendor & Store Module"]
        CatalogModule["Catalog & Menu Module"]
        OrderModule["Order Lifecycle Module"]
        PricingModule["Pricing & Snapshot Module"]
    end

    subgraph Fulfillment ["Fulfillment & Realtime"]
        RunnerModule["Runner Management & Safety Gating"]
        DispatchModule["Dispatch & Matching Engine (BullMQ)"]
        TrackingModule["Live Tracking & PostGIS Routes"]
        ChatModule["In-App Messaging Module"]
    end

    subgraph Infrastructure ["Async & Operations"]
        OutboxWorker["Transactional Outbox Worker"]
        NotificationModule["Notifications Module (SMS/Push/Email)"]
        StorageModule["Cloudflare R2 Storage Adapter"]
        AdminModule["Super Admin & Audit Module"]
        PaymentModule["Payments (Paystack; payouts not built)"]
    end

    AuthModule --> UserModule
    OrderModule --> VendorModule
    OrderModule --> PricingModule
    OrderModule --> DispatchModule
    DispatchModule --> RunnerModule
    DispatchModule --> CampusModule
    OrderModule --> OutboxWorker
    OutboxWorker --> NotificationModule
    OutboxWorker --> PaymentModule
    TrackingModule --> CampusModule
```

1. **Auth & Identity:** Accounts, sessions, multi-role claims, device revocation, password hashing (Argon2), and resource authorization.
2. **Campus & Geofencing:** ABU Samaru campus (Kongo is roadmap only), polygon service zones, landmarks, spatial proximity, and distance calculations via PostGIS.
3. **Vendor & Store Operations:** Multi-store onboarding, opening schedules, store capacity, and store verification.
4. **Catalog & Menus:** Products, variants, add-on groups, real-time availability, and stock rules.
5. **Order Core:** State machine for Vendor-backed (Food, Groceries) and Task-based (Send Package, Custom Errand) orders. Immutable pricing snapshots.
6. **Pricing Engine:** Integer minor units (`kobo`), fee breakdowns (base, delivery, service, packaging), and immutable quote versions.
7. **Runner Management:** Onboarding, campus zone assignment, KYC document verification, and **strictly gated Cooking Gas capability checks**.
8. **Dispatch & Matching:** Proximity-based matching, runner offers, atomic single-winner acceptance, timeouts, and fallback workflows.
9. **Live Tracking:** Runner coordinate updates, PostGIS route geometry, and WebSocket broadcast to buyer tracking screens.
10. **Storage Service:** Cloudflare R2 private bucket with short-lived presigned URLs for identity/vendor/gas documents; ImageKit for public images.
11. **Notifications & Messaging:** BullMQ-backed SMS, WhatsApp, Push, and Email delivery. In-app chat threads scoped to active orders.
12. **Super Admin & Audit:** Operational control center, audit logs, service capability flags, runner/vendor approvals, and dispute management.
13. **Payments:** Paystack adapter (initialize, verify, webhook, refund) with idempotent intents and env-gated simulation (`ENABLE_PAYMENT_SIMULATION`). Untested in production; payouts not built. See ADR-0006/ADR-0007.

---

## 5. Runtime Architecture: Dual-Process Topology

Within our modular monolith, we execute two distinct processes from the same codebase:

1. **API Process (`main.ts`):**
   - Handles inbound HTTP/REST traffic on port 4000.
   - Terminates TLS/HTTPS, performs JWT authentication, executes route validation pipes.
   - Manages WebSocket gateway connections for live order tracking and chat.
   - Dispatches jobs to Redis/BullMQ and commits outbox intents to PostgreSQL.
2. **Worker Process (`worker.ts`):**
   - Headless background consumer running BullMQ workers.
   - Processes transactional outbox queues, dispatch timers, runner offer expiration, scheduled order delivery windows, and notifications.
   - Does not bind to an HTTP port; scales independently based on queue depth without degrading API latency.

---

## 6. Payments & Financial Boundaries

- A Paystack adapter (initialize, verify, signed webhook, refunds) exists; it is **untested in production** and needs live keys plus the launch gates in [launch-gates.md](../operations/launch-gates.md). Sequence: [ADR-0006](../adr/ADR-0006-payment-capture-and-refunds.md) (proposed).
- Vendor settlements, runner payouts ([ADR-0007](../adr/ADR-0007-runner-payouts.md)) and wallet custody are **not built**.
- Amounts are integer kobo with explicit currency; the ledger is append-only double-entry.
- Payment simulation exists only when `ENABLE_PAYMENT_SIMULATION=true` and `NODE_ENV !== 'production'`; the API refuses to boot in production with it enabled.
