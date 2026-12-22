# Approved API Architecture and Endpoint Contracts

**Status:** Target API specification; the implemented API is a partial subset (Swagger at `/api/docs` when `ENABLE_SWAGGER=true`). See [STATUS.md](../STATUS.md). This document defines the versioned REST API (`/api/v1`), DTO schemas, request/response models, authorization requirements, and WebSocket events across Buyer, Vendor, Runner, and Super Admin workflows. A Paystack adapter exists (untested in production); payment simulation exists only when `ENABLE_PAYMENT_SIMULATION=true` outside production.

This API supports QuickErrand's core multi-service marketplace launching at Ahmadu Bello University (ABU), Zaria: Food & Drinks, Groceries & Shops, Send Package, and Custom Errand. Cooking Gas Refill remains safety-gated under explicit admin controls; Laundry is scheduled for a future release.

## Design principles

1. **Role-Based & Resource-Authorized:** Every endpoint enforces JWT authentication and resource ownership checks (e.g., a buyer can only read their own orders; a vendor can only update their own catalog).
2. **Strict Server-Controlled Business Rules:** Prices, delivery fees, service charges, order statuses, and runner assignments are strictly computed and controlled by the backend. Client totals and status overrides are rejected.
3. **Integer Minor Units:** All monetary values are integer Kobo (`amount_kobo`) with ISO currency `NGN`. Floating-point numbers are prohibited in contracts.
4. **Idempotency & Concurrency:** All state-changing POST/PATCH commands require an `Idempotency-Key` header. High-contention operations (e.g., runner offer acceptance) return `409 Conflict` on lost races.
5. **Clear Error Format:** Uniform JSON error envelopes with structured error codes, messages, and validation error arrays.
6. **Payment Deferral & Simulation Boundary:** Live Paystack routes are blocked in production. A dedicated simulation route (`POST /api/v1/orders/:id/simulate-payment`) is provided for automated end-to-end testing in non-production environments only.

## API shape and versioning

Use a versioned HTTPS JSON API, initially under `/api/v1`. Treat the public contract as backward compatible within a version: additive optional fields may be introduced carefully; removing, renaming, changing semantics, or tightening accepted values requires a planned version change or migration. Use explicit API deprecation windows and publish them to affected clients. Internal module commands are not automatically public endpoints.

Use resource-oriented paths and explicit action commands where an action causes a domain transition (for example, approving a quote or accepting an offer). Avoid a generic endpoint that lets clients assign arbitrary status values. Responses should include stable resource IDs, resource version, current state, and server timestamps where useful. Use pagination cursors for feeds and histories; cap page sizes and filter/sort options.

The proposed transport is JSON over HTTPS. Monetary values are integer minor units plus ISO currency code; timestamps are UTC instants in RFC 3339 form. Scheduled windows additionally carry the named local timezone and the buyer-selected local representation so daylight-saving or client formatting cannot change the promise. The pilot default timezone is `Africa/Lagos`, subject to product and operating-zone confirmation.

## Authentication and authorization

The identity module will own sign-in, sessions/tokens, credential recovery, device/session revocation, and authentication assurance. The exact provider, token format, and session lifetime remain undecided. Prefer secure, revocable sessions appropriate to each client. Browser credentials should be protected against script access where possible; state-changing browser requests need CSRF/origin defenses if cookies are used. Mobile token refresh and device revocation need an explicit threat model. Do not put secrets or long-lived bearer tokens in URLs or logs.

Authorization is enforced server-side for every operation:

- Buyer commands require the authenticated buyer to own the order, quote approval, address, message thread, or refund view in question.
- Vendor actions require an active vendor membership with permission for the specific store and action; store staff access does not imply platform-operations privileges.
- Runner actions require an approved runner account, current service/task eligibility, and assignment/offer relation to the specific job. Knowing a job ID is insufficient.
- Operations actions require a named permission and scoped reason; high-impact overrides, refunds, approvals, and account changes are audited. Use least privilege and separation of duties for financial administration.
- Public catalog reads expose only intentionally public fields. Private addresses and contacts are delivered only to assigned/authorized parties and only when operationally necessary.

Role claims may help route UX but are not a substitute for current database-backed membership, approval, resource ownership, and state checks. Re-check eligibility and authorization at command time; do not rely on stale client state.

## Validation, idempotency, and error contract

Validate request bodies, path/query parameters, uploaded metadata, and webhook envelopes against strict schemas at the boundary. Reject unknown privileged fields (such as `userId`, `role`, `total`, `status`, `assignedRunnerId`, or `isPaid`) rather than silently mass-assigning them. Set explicit length, count, numeric, and file limits; normalize text safely; validate supported currencies, location-zone membership, time windows, and service-specific constraints.

For commands that create money movement, assignments, quote approvals, or other retryable transitions, require an `Idempotency-Key` scoped to the authenticated principal and operation. Store the key, request fingerprint, resulting resource/result, and expiry policy durably. Reusing a key with the same request returns the same semantic result; reusing it with a different payload returns a conflict. Provider idempotency keys and QuickErrand command keys are related but distinct. Idempotency must not bypass fresh authorization or current state checks.

Use a stable error envelope. Illustrative only:

```json
{
  "error": {
    "code": "QUOTE_EXPIRED",
    "message": "This quote has expired. Request an updated quote to continue.",
    "requestId": "req_example",
    "details": [{ "field": "quoteId", "reason": "expired" }]
  }
}
```

Do not return stack traces, SQL/provider responses, tokens, or internal policy details. A practical status mapping is: `400` malformed/invalid input, `401` unauthenticated, `403` authenticated but not allowed, `404` missing or intentionally undisclosed resource, `409` stale version/invalid current-state transition/idempotency mismatch, `422` valid shape but business-ineligible request, `429` rate/abuse limit, and `5xx` unexpected or unavailable dependency. Provider timeouts and accepted asynchronous work should not be represented as success or failure when the outcome is unknown; return a pending resource/status and a recovery path. Error codes should remain stable even when wording changes.

## Module boundaries and endpoint groups

Names below describe conceptual API capabilities; example paths are not approved endpoint names.

| API group / owner | Representative capability | Service-specific behavior |
|---|---|---|
| Identity & Access | session, profile, membership/approval status | Buyer, vendor, runner, operations scopes; gas eligibility is separate from ordinary runner approval |
| Campus & Locations | service discovery, saved places, zone validation | Service availability and address disclosure vary by zone and fulfillment mode |
| Vendor & Catalog | approved vendor/store listings, menus/products, hours, capacity | Food menus/options differ from grocery units, substitutions, and stock rules |
| Inquiry & Quote | buyer inquiry, vendor response, structured quote issue/approval/rejection | Grocery unlisted-product quote and vendor order revision must be explicit, versioned, and expiring |
| Order & Task Core | create/read request, buyer cancellation, derived progress summary | Stores immutable commercial request and accepted snapshots; service workflows own transition rules |
| Food & Drinks workflow | menu cart, options, pickup/delivery request | Vendor confirmation, preparation and pickup/delivery milestones |
| Groceries & Shops workflow | product cart, quantity/unit and substitution preferences | Variable-weight or substitution price changes require an approved policy and buyer authorization |
| Send Package workflow | pickup/drop-off, allowed contents, dimensions/weight, recipient rules | Package-specific eligibility and custody/proof milestones |
| Custom Errand workflow | defined safe category, instructions, route, review outcome | Prohibited/ambiguous tasks are rejected or sent to review before normal pricing/dispatch |
| Gas Refill workflow | provider/station, cylinder and quantity details, quote, handovers | Must reject/disable ordering unless service, provider, zone, and fulfilling specialist are approved; gas opt-in at runner signup is interest only, never eligibility approval |
| Laundry workflow (later) | provider service, collection and return booking | Not enabled in MVP; needs its own two-leg custody lifecycle |
| Pricing | quote generation/retrieval | Versioned all-in quote, expiry, policy/tax components and acceptance snapshot |
| Dispatch | mode selection, offers, acceptance, reconfirmation, reassignment | Automatic, preferred, or bounded open mode subject to hard eligibility filters and atomic winner rule |
| Scheduling & Jobs | service window selection, revalidation, reminders and dispatch trigger | Window is not an exact-time guarantee nor long-term runner reservation |
| Payments & Ledger | payment intent/status, refund request/status, runner payout/status/history | Buyer credits/refunds are distinct from runner earnings/payables; capabilities depend on approved PSP/legal model |
| Messaging & Files | authorized thread messages and secure attachment references | Thread participants and attachment scope are resource-authorized; private file bytes are not public API objects |
| Tracking & Notifications | current order/job summary, event stream or polling, notification preferences | Realtime delivery is advisory; clients can always recover authoritative state from read APIs |
| Trust, Support & Operations | cases, evidence, scoped admin actions, audit review | Staff actions are permissioned, reasoned, logged, and financially reconcilable |

These are API ownership boundaries, not necessarily independently deployed services. No endpoint should write another module's tables directly. Commands cross module interfaces; state change and outbox intent are committed together where they share the database.

---

## Authoritative Endpoint Contracts

### 1. Identity, Authentication & Profile (`/api/v1/auth`, `/api/v1/users`)

| Method | Endpoint | Auth | Description |
|---|---|:---:|---|
| `POST` | `/api/v1/auth/register` | Public | Register new user account with phone, email, password, full name. |
| `POST` | `/api/v1/auth/login` | Public | Authenticate with email/phone + password; returns access & refresh tokens. |
| `POST` | `/api/v1/auth/refresh` | Public | Exchange refresh token for a new access token (rotation enforced). |
| `POST` | `/api/v1/auth/logout` | Bearer | Revoke active session and refresh token. |
| `GET` | `/api/v1/users/me` | Bearer | Get authenticated user profile and eligible roles. |
| `PATCH` | `/api/v1/users/me` | Bearer | Update user profile details. |
| `GET` | `/api/v1/users/me/addresses` | Bearer | List saved delivery locations (hostel, room, notes). |
| `POST` | `/api/v1/users/me/addresses` | Bearer | Create a new saved delivery location with PostGIS coordinates. |

**Login Response Example (`200 OK`):** the refresh token is set only as an HttpOnly cookie, never in the body.
```json
{
  "accessToken": "<jwt-access-token>",
  "expiresIn": 900,
  "user": {
    "id": "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d8e",
    "email": "student@abu.edu.ng",
    "phone": "+2348012345678",
    "fullName": "Ibrahim Musa",
    "roles": ["BUYER", "RUNNER"],
    "activeRole": "BUYER"
  }
}
```

---

### 2. Campus & Geofencing (`/api/v1/campuses`)

| Method | Endpoint | Auth | Description |
|---|---|:---:|---|
| `GET` | `/api/v1/campuses` | Public | List active campuses (pilot: ABU Samaru; Kongo is roadmap only). |
| `GET` | `/api/v1/campuses/:code/landmarks` | Public | List curated landmarks, hostels, faculties for a campus. |
| `GET` | `/api/v1/campuses/:code/zones` | Public | Get active PostGIS service zones and operating boundaries. |

---

### 3. Storage Service (`/api/v1/storage`, `/api/v1/uploads`)

Private documents use Cloudflare R2 presigned URLs (`POST /uploads/presign`, server chooses bucket/folder by `purpose`); public images use ImageKit. The examples below are illustrative.

| Method | Endpoint | Auth | Description |
|---|---|:---:|---|
| `POST` | `/api/v1/storage/presigned-upload` | Bearer | Generate a presigned PUT URL for Cloudflare R2 direct client upload. |
| `GET` | `/api/v1/storage/private-url/:key` | Admin | Get temporary (5-min) signed download URL for private KYC docs. |

**Presigned Upload Request:**
```json
{
  "folder": "catalog-items",
  "mimeType": "image/webp",
  "fileSizeBytes": 450000
}
```
**Presigned Upload Response (`200 OK`):**
```json
{
  "uploadUrl": "https://<account>.r2.cloudflarestorage.com/quickerrand-public/catalog-items/uuid.webp?X-Amz-Signature=...",
  "fileKey": "catalog-items/uuid.webp",
  "publicUrl": "https://cdn.quickerrand.ng/catalog-items/uuid.webp",
  "expiresInSeconds": 300
}
```

---

### 4. Buyer Commerce & Orders (`/api/v1/buyer`, `/api/v1/orders`)

| Method | Endpoint | Auth | Description |
|---|---|:---:|---|
| `GET` | `/api/v1/vendors` | Public | Discover verified vendors filtered by campus, category, open status. |
| `GET` | `/api/v1/vendors/:slug/catalog` | Public | Get vendor store details, categories, items, and option groups. |
| `POST` | `/api/v1/orders/quote` | Bearer | Compute authoritative price quote, determine `checkoutMode` (`EXPRESS` vs `MANUAL`), and evaluate auto-acceptance eligibility. |
| `POST` | `/api/v1/orders` | Bearer | Create order with `Idempotency-Key` and `checkoutMode`. Leases inventory hold during payment window. |
| `GET` | `/api/v1/orders` | Bearer | List authenticated buyer's orders with cursor pagination and status filters. |
| `GET` | `/api/v1/orders/:id` | Bearer | Get full order status, line items, checkout mode, and dynamic timeline milestones. |
| `POST` | `/api/v1/orders/:id/confirm-price` | Bearer | Buyer explicitly approves vendor's proposed price/stock revision in manual flow. |
| `GET` | `/api/v1/orders/:id/tracking` | Bearer | Get live runner location and route polyline for active delivery order (404/disabled for pickup). |
| `POST` | `/api/v1/orders/:id/cancel` | Bearer | Cancel order (allowed before preparation/assignment; triggers automatic inventory release & refund). |

**Quote Response Example (`POST /api/v1/orders/quote`):**
```json
{
  "quoteId": "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d11",
  "checkoutMode": "EXPRESS",
  "isExpressEligible": true,
  "eligibilityReason": "Approved kitchen with automatic acceptance and valid runner capacity",
  "currency": "NGN",
  "subtotalKobo": 320000,
  "deliveryFeeKobo": 50000,
  "platformServiceFeeKobo": 20000,
  "tipKobo": 10000,
  "totalKobo": 400000,
  "fulfillmentMode": "DELIVERY",
  "expiresAt": "2026-11-02T01:15:00.000Z"
}
```

**Order Creation Request (`POST /api/v1/orders`):**
```json
{
  "serviceType": "FOOD_AND_DRINKS",
  "campusId": "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d8e",
  "vendorId": "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d9f",
  "quoteId": "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d11",
  "checkoutMode": "EXPRESS",
  "fulfillmentMode": "DELIVERY",
  "deliveryLocation": {
    "addressText": "Danfodio Hall, Room 14, Main Campus",
    "latitude": 11.152345,
    "longitude": 7.648123
  },
  "items": [
    {
      "catalogItemId": "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d55",
      "quantity": 2,
      "selectedOptionIds": ["018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d66"]
    }
  ],
  "customerNote": "Please add extra pepper"
}
```

---

### 5. Vendor Operations (`/api/v1/vendor`)

| Method | Endpoint | Auth | Description |
|---|---|:---:|---|
| `POST` | `/api/v1/vendor/register` | Bearer | Submit vendor application with store details and CAC documents. |
| `GET` | `/api/v1/vendor/stores/me` | Vendor | Get vendor's store profile, hours, `autoAcceptOrders` setting, and completeness. |
| `PATCH` | `/api/v1/vendor/stores/:id/settings` | Vendor | Toggle store open/close status and `autoAcceptOrders` flag. |
| `GET` | `/api/v1/vendor/orders` | Vendor | List actionable orders. Express orders appear as `PREPARING` with payment confirmed. |
| `POST` | `/api/v1/vendor/orders/:id/confirm` | Vendor | Manual flow: Accept availability and commit preparation time. |
| `POST` | `/api/v1/vendor/orders/:id/revise-price` | Vendor | Manual flow: Propose versioned price/substitution revision for buyer approval. |
| `POST` | `/api/v1/vendor/orders/:id/reject` | Vendor | Reject order with structured reason code. |
| `POST` | `/api/v1/vendor/orders/:id/ready` | Vendor | Mark order ready for runner pickup (or counter collection). |
| `POST` | `/api/v1/vendor/catalog/items` | Vendor | Create new menu item with pricing in kobo. |
| `PATCH` | `/api/v1/vendor/catalog/items/:id` | Vendor | Update catalog item price, availability, or options. |

---

### 6. Runner Operations & Dispatch (`/api/v1/runner`)

| Method | Endpoint | Auth | Description |
|---|---|:---:|---|
| `POST` | `/api/v1/runner/register` | Bearer | Onboard as runner; upload student ID & NIN (private R2 bucket). |
| `PATCH` | `/api/v1/runner/status` | Runner | Toggle online/offline shift status. |
| `POST` | `/api/v1/runner/location` | Runner | Periodic heartbeat with PostGIS latitude, longitude, and accuracy. |
| `GET` | `/api/v1/runner/offers` | Runner | List active nearby dispatch offers pending response. |
| `POST` | `/api/v1/runner/offers/:id/accept` | Runner | **Atomic offer claim**. Returns `409 Conflict` if another runner won. |
| `POST` | `/api/v1/runner/offers/:id/decline` | Runner | Decline offer; system routes to next runner in pool. |
| `GET` | `/api/v1/runner/jobs/active` | Runner | Get currently active assigned delivery job with route details. |
| `POST` | `/api/v1/runner/jobs/:id/pickup` | Runner | Confirm pickup by validating vendor pickup PIN. |
| `POST` | `/api/v1/runner/jobs/:id/deliver` | Runner | Complete delivery by validating buyer delivery PIN. |

---

### 7. Super Admin Operations (`/api/v1/admin`)

| Method | Endpoint | Auth | Description |
|---|---|:---:|---|
| `GET` | `/api/v1/admin/vendors/pending` | Admin | Review pending vendor applications. |
| `POST` | `/api/v1/admin/vendors/:id/verify` | Admin | Approve or reject vendor verification. |
| `GET` | `/api/v1/admin/runners/pending` | Admin | Review pending runner applications. |
| `POST` | `/api/v1/admin/runners/:id/verify` | Admin | Approve or reject general runner onboarding. |
| `POST` | `/api/v1/admin/runners/:id/grant-gas` | Admin | **Strictly gated**: Grant Cooking Gas eligibility (audited). |
| `GET` | `/api/v1/admin/dispatch/active-jobs` | Admin | Live campus dispatch oversight map. |
| `GET` | `/api/v1/admin/audit-logs` | Admin | Immutable administrative audit log inspection. |
| `PATCH` | `/api/v1/admin/service-zones/:id` | Admin | Toggle service zone status or service capabilities. |

---

### 8. Payment Deferral & Test Simulation Endpoint

In accordance with project priorities, live Paystack routes are blocked:
* Real payment gateways are not invoked.
* A simulation endpoint is exposed strictly for automated tests:

| Method | Endpoint | Auth | Environment Gate | Description |
|---|---|:---:|:---:|---|
| `POST` | `/api/v1/orders/:id/simulate-payment` | Bearer | **NON-PROD ONLY** | Simulates payment confirmation in dev/test. Returns `403 Forbidden` if `NODE_ENV === 'production'`. |

**Simulation Request:**
```json
{
  "channel": "SIMULATED_CARD",
  "simulationKey": "TEST_ENV_SIMULATION_TOKEN"
}
```
**Simulation Response (`200 OK` in test, `403 Forbidden` in prod):**
```json
{
  "status": "SIMULATED_PAYMENT_CONFIRMED",
  "orderId": "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d8e",
  "simulatedReference": "SIM-PAY-983471029",
  "amountKobo": 480000,
  "currency": "NGN"
}
```

## Quote and version contract

Every price-bearing action returns a server-generated, immutable quote revision. It should identify the subject (cart/order/task), service and zone, currency, item/task subtotal where applicable, runner delivery fee, platform fee, taxes or other charges, optional tip, total, expiry, policy/rate-card version, and material assumptions. Use integer minor units; never accept a client total as authoritative. A quote is accepted by ID plus expected version, not by resubmitting client-calculated amounts.

An expired quote cannot be approved or paid. Requote against current inventory, vendor confirmation, zone, timing, and pricing policy. Any vendor change that affects product, quantity, price, timing, or terms creates a new version and requires explicit buyer approval. Chat content is not quote approval. For grocery products sold by variable weight, define a maximum authorized amount or require final buyer approval before capture; do not silently exceed an accepted total.

Illustrative response (not approved schema):

```json
{
  "quote": {
    "id": "quote_example",
    "version": 3,
    "currency": "NGN",
    "lines": [{ "kind": "items", "amountMinor": 420000 }],
    "fees": [{ "kind": "delivery", "amountMinor": 60000 }],
    "tipMinor": 0,
    "totalMinor": 480000,
    "expiresAt": "2026-10-22T12:30:00Z",
    "termsVersion": "policy_example"
  }
}
```

## Independent lifecycle and consistency contract

API clients must not treat a single `order.status` as sufficient financial or operational truth. Read models may return a derived customer-facing summary, but the domain histories remain independent:

- **Commercial request/vendor suborder:** submitted, vendor-confirmed/rejected/revision-proposed, buyer-approved, cancelled, or completed as relevant to that service.
- **Quote:** draft/issued, versioned, approved/rejected, expired, or superseded.
- **Payment:** created, authorization pending/authorized/failed/expired, capture pending/captured/failed, refund pending/processing/settled/failed, disputed/reversed, and reconciled as provider semantics require.
- **Dispatch/job:** eligible, offered, provisional acceptance, confirmed assignment, reconfirmation, pickup, delivery, exception, reassignment, or closed.
- **Fulfillment and schedule:** service-specific preparation/custody milestones and scheduled window/revalidation outcomes.

Persist a valid domain transition and its outbox event in one local database transaction. A worker processes the outbox at least once; consumers deduplicate by event/command ID. External provider actions are separate operations: persist intent, call provider with an idempotency/reference key, verify signed callback or query authoritative provider state, persist the result, and reconcile. A timeout can mean unknown outcome—not safe-to-repeat blindly. Compensating actions (void, refund, release offer) are explicit and themselves retryable. Do not claim atomicity across PostgreSQL, PSP, banks, notifications, or maps.

Runner acceptance in automatic, preferred, and open modes must be an atomic compare-and-set against current job version/eligibility, protected by a database invariant allowing at most one active winner. Losing offers close or expire idempotently. A provisional acceptance is not authorization to travel and should not disclose precise pickup/drop-off information before assignment confirmation. Manual operations overrides use the same transition rules where possible and record actor, reason, and prior/new state.

## Payment, refunds, wallets, and vendor settlement

Payment APIs expose intents and statuses, not a client-controlled payment result. The PSP is authoritative for authorization, capture, refund execution, dispute and settlement evidence; webhook signatures, timestamps/replay controls, event IDs, and provider object references must be verified. Webhooks are inboxed durably, acknowledged only after durable receipt, deduplicated, processed asynchronously, and safe for duplicate or out-of-order delivery. Query/reconciliation jobs resolve missing or ambiguous callbacks.

Vendor delivery flow should follow the approved workflow: vendor confirms and quote is accepted; buyer authorizes; dispatch secures a valid provisional runner; capture is attempted and verified; only then assignment is confirmed and vendor preparation is authorized. Pickup uses its own path and does not create runner fees/earnings. PSP authorization duration and marketplace terms must be validated before this promise is implemented. Provider calls are asynchronous and never inside a database transaction.

Refund APIs create requests and expose states such as requested, processing, settled, failed, or under review; they must not claim settlement on request acceptance. Refund to original payment method remains distinct from any credit issued. Failed refund recovery needs an operations queue, safe retry/reconciliation, and no duplicate disbursement. Cancellation/compensation depends on service and fulfillment stage; the policy and ledger record must preserve reason and allocation.

The Wallet navigation represents **two separate experiences**, not one fungible account:

- **Buyer Wallet:** refund history/status and, only if legal and PSP review approves it, eligible QuickErrand credits. No unrestricted top-ups, transfers, or withdrawals by default. Never force an original-method refund into credits. A credit redemption is a separate approved liability/discount instrument with expiry, eligibility, reversal, and cancellation rules; do not characterize a UI balance as safeguarded cash.
- **Runner Wallet:** pending earnings, available earnings/payables, tips, completed payout records, payout statuses, and transaction history. Runner earnings are not buyer credits or a deposit account. Payout commands use an approved payout rail and verified beneficiary; failed/uncertain payouts remain obligations until provider/bank reconciliation.

Use an auditable double-entry ledger with balanced journal postings, immutable corrections/reversals, unique idempotency/provider references, explicit currency, and no editable balance column as financial truth. Displayed balances are derived from authoritative journal entries and payout states. Reconcile ledger obligations and vendor allocations to PSP settlement reports and runner payouts to provider/bank records. Do not conflate an internal payable with funds held by an authorized payment institution. Tip attribution and who bears processing cost require explicit policy.

Illustrative read response (not approved schema):

```json
{
  "walletView": "runner-earnings",
  "currency": "NGN",
  "pendingEarningsMinor": 125000,
  "availableEarningsMinor": 0,
  "payouts": [{ "id": "payout_example", "status": "processing", "amountMinor": 125000 }],
  "asOf": "2026-10-22T12:00:00Z"
}
```

Wallet balances are read-only summaries. Separate commands request a payout or buyer credit redemption only where approved; clients cannot set balances or choose arbitrary payout amounts beyond server-computed availability and policy. Bank details require secure verification, access restrictions, masking, encryption, retention policy, and change controls. Financial ledger and PSP/bank reconciliation rules belong in [Database Design](database-design.md) when authored and in payment/security decisions.

## Messaging, attachments, tracking, and privacy

Messages belong to an authorized order/inquiry/support thread. On every read and send, verify current thread membership and resource scope; do not use guessed IDs as authorization. Vendor inquiries and structured quotes are related but distinct: sending a message cannot change an order price. Apply abuse limits, block/report flows, retention policy, and safety escalation.

Uploads should use short-lived, scoped upload authorization or equivalent private object-storage flow. Validate content type by inspection, file size/count, malware scanning where available, and ownership; store private object references, not public URLs. Prevent executable content and avoid putting sensitive documents in logs or notifications. Signed downloads expire and are authorized against the parent resource each time.

Tracking reads expose the minimum useful milestone/ETA. Precise runner location collection is limited to a defined active availability/job purpose and freshness window. Buyer exact address is revealed to an assigned runner only when necessary; runner exact location is not exposed to buyers or unassigned runners as a continuous trail. Define retention/deletion and incident access in [Security and Privacy](../SECURITY.md), to be authored.

## Scheduling and realtime behavior

Scheduled APIs accept a service window, not a promise of an exact minute. Validate it against zone hours, vendor/provider capacity, service-specific cutoff, and timezone. Do not hold PSP authorization for days unless the provider contract expressly supports it. Persist a durable scheduled job and idempotent claim; at cutoff revalidate the vendor/provider, quote/payment readiness, route and service, and runner supply. If revalidation fails, surface reschedule, approved alternative, or cancel/refund before dispatch. Duplicate, late, or retried timers must re-check current state before action.

The API may expose polling or a realtime channel for active orders/offers, but messages are advisory and may be delayed or duplicated. Every client must recover by fetching the authoritative resource and version. Push, SMS, email, and WebSocket delivery failures cannot roll back committed order/payment/dispatch state. Notifications must avoid sensitive addresses and task contents unless essential and appropriately protected.

## Operations and admin boundary

Operations endpoints are a separate privileged surface. Require MFA/strong authentication for sensitive actions, explicit permission scopes, reason codes, and append-only audit entries. High-impact actions—refund overrides, vendor/runner approval, payment adjustments, reassignment after custody, safety overrides, or policy edits—should require elevated permission and, where risk warrants, dual control. Provide read-only access for investigation by default; avoid generic unrestricted mutation endpoints. Every override must record actor, resource, reason, prior state, resulting state, timestamp, and correlation ID.

Do not expose provider secrets, raw bank account data, full identity documents, unredacted exact location history, or internal risk signals through ordinary admin read APIs. Operational views should mask data by default and require narrowly scoped access with audit.

## Abuse controls and reliability

Apply layered rate limits by account, IP/device signals where lawful, endpoint cost, and resource—not IP alone. Stricter controls should cover login/OTP, quote/inquiry spam, open dispatch creation, runner acceptance, message sends, uploads, refund requests, and payout beneficiary changes. Use anti-enumeration responses for account/resource lookups. Add quotas and bounded pagination, request size limits, replay protection, anomaly alerts, and step-up verification for sensitive financial changes. Rate limiting must not become the sole authorization or fraud control.

Use request/correlation IDs across API, domain transition, outbox, provider request, and webhook. Logs and metrics should be structured and redacted; never log credentials, full payment details, exact addresses, or unnecessary task/private message content. Alert on webhook backlog, unresolved payment/capture/refund/payout states, stale offers, scheduled-job lag, reconciliation breaks, and repeated dispatch failures. Define operational runbooks and retention in the relevant security/operations docs.

### Failure and retry contract

| Failure/outcome | API/domain behavior | Recovery expectation |
|---|---|---|
| Validation/eligibility failure | Reject without creating a payable/dispatchable request; return actionable stable code | User edits or operations reviews only where policy permits |
| Stale quote/version | Return conflict/expired quote; do not accept old total | Recalculate and require explicit buyer approval |
| Duplicate command | Return the original semantic result for matching idempotency key | No duplicate order, charge, assignment, refund, or payout |
| PSP timeout/ambiguous result | Mark pending/unknown; never report success or blindly issue a second provider operation | Query/reconcile by stable provider reference; retry safely with provider idempotency |
| Webhook duplicate/out of order | Durably inbox; deduplicate and apply only valid transitions | Re-fetch provider state when order cannot be safely inferred |
| Capture failure after provisional runner acceptance | Keep vendor from preparing; release provisional reservation when safe; expose pending/failed outcome | Reconcile provider result first if ambiguous; then rematch or cancel by policy |
| No runner/offer expiry | Do not claim assignment; retain or release payment according to explicit policy | Retry bounded matching, ask buyer for fallback, or cancel/refund |
| Notification failure | Preserve committed domain state | Retry asynchronously; client reads current state |
| Refund/payout failure | Preserve liability and failed/processing state; never erase ledger entry | Operations queue plus provider/bank reconciliation and idempotent retry |
| Scheduled trigger duplicate/late | Revalidate current state before dispatch or payment action | No repeated dispatch or stale service commitment |

Timeouts require careful semantics: if the API cannot determine whether a provider completed an operation, expose a pending/unknown state and a request identifier. Do not tell the caller to repeat with a new key until reconciliation resolves the original command.

## Illustrative service request contracts

These examples communicate boundaries only. They are not approved routes, schemas, or complete payloads.

**Food/Grocery checkout request:** client submits vendor/store ID, cart line references/options/quantities, fulfillment mode, address reference, timing window, dispatch preference, and optional tip. Server re-reads active catalog and vendor capacity, snapshots the accepted lines, validates single-vendor policy, and returns a request/quote requiring vendor confirmation where applicable. Client does not send trusted line prices or total.

**Package request:** client submits pickup/dropoff place references or coordinates under policy, timing, package band/declared constraints, allowed-content attestation, recipient contact reference, and dispatch mode. Server validates route/zone/package eligibility and computes quote. Exact drop-off/contact disclosure waits until assignment as policy allows.

**Custom errand request:** client submits an allowed category ID, description, required task fields, place references, timing, and matching choice. Server evaluates prohibited-task policy and review state before issuing a normal dispatchable quote. Client cannot set `approved`, `fee`, or runner earnings.

**Gas refill request:** only accepted when the service activation gate, provider, zone, and specialist fulfillment path are enabled. Request includes provider/station, cylinder details, requested quantity, and service window; provider confirms suitability/price. A runner's signup interest flag is not sufficient for assignment. Provider/legal-approved eligibility must be independently current at dispatch. If disabled, return a stable service-unavailable/eligibility response without leaking internal gate details.

**Runner offer acceptance:** request identifies the offer and expected offer version; server verifies authenticated runner, offer expiry, current approval and service-specific eligibility, job capacity, and atomic single-winner condition. It returns confirmed or provisional state as defined by the workflow; it never trusts client-supplied assignment ownership.

## OpenAPI and contract verification (future work)

Once architecture and unresolved decisions are approved, maintain a versioned OpenAPI document as the machine-readable contract, generated or checked against implementation schemas where practical. It should specify authentication schemes, role/resource scopes, request/response schemas, stable error codes, idempotency behavior, pagination, webhook security, and deprecation policy. Keep examples synthetic. Add contract checks and transition/authorization tests for stale versions, duplicate commands, concurrent runner acceptance, duplicate/out-of-order provider webhooks, payment ambiguity, refund/payout reconciliation, scheduled revalidation, and service activation gates. A published OpenAPI file must not be treated as proof that live PSP/bank behavior has been tested.

## Decisions still required

This API proposal depends on decisions recorded in [Decisions](../DECISIONS.md), which is expected to be authored as part of the planning set:

- Authentication provider/session model, verification requirements, account recovery, and step-up auth.
- PSP and marketplace model, authorization/capture windows, vendor settlement, refund/reversal, runner payout rails, webhook/reconciliation capabilities, and fee bearer.
- Exact service/zone activation matrix, service-specific runner qualification, package and errand limits, and Gas approval evidence and partner responsibilities.
- Quote expiry, taxes/fee disclosures, variable-weight groceries, substitutions, and price adjustment/maximum-authorization behavior.
- Cancellation, custody, compensation, no-show, dispute, refund destination, runner earning availability, tip settlement, and payout timing policies.
- Buyer-credit legal/payment model and whether any MVP credit capability is enabled. Buyer credits remain disabled absent approval; they never merge with runner payables.
- Scheduled revalidation cutoff and fallback options, timezone behavior, and provider/vendor slot semantics.
- Data retention, location precision/freshness, attachment controls, support/admin role matrix, and incident response.
- API version lifecycle, client compatibility window, and operations support coverage.

Related planning artifacts: [Product user flows](../product/user-flows.md), [Database Design](database-design.md), [Security and Privacy](../SECURITY.md), and [Decisions](../DECISIONS.md). These documents describe proposed contracts and controls, not implemented endpoints.
