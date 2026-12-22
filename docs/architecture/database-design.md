# Physical PostgreSQL 16 + PostGIS 3 Database Design

**Status:** Target database design. The TypeORM migrations in `apps/api/src/database/migrations` are the source of truth for the actual schema. This document defines the authoritative schema specifications, relational constraints, PostGIS spatial data types, indexes, audit logging, and payment-deferred transaction models for the QuickErrand backend.

## Design principles

- PostgreSQL 16 is the authoritative transactional source of truth; PostGIS 3 is enabled for campus polygon zones, landmark containment, and runner spatial proximity.
- High-assurance relational integrity: Every primary key uses UUIDv7 (time-ordered) or UUIDv4. All relationships use explicit foreign keys with deliberate deletion behavior (`ON DELETE RESTRICT` or `CASCADE` where safe; never cascade-delete accepted orders, dispatch history, or financial records).
- Money is strictly stored as integer minor units (`amount_kobo` as `BIGINT` or `INTEGER`) with explicit ISO currency (`NGN`). Floating-point arithmetic is strictly forbidden.
- PostGIS spatial coordinates use WGS84 (`SRID 4326`). Spatial operations use `geometry(Point, 4326)` and `geometry(Polygon, 4326)`.
- Timestamps are stored as UTC instants (`TIMESTAMPTZ`). Scheduled delivery windows retain the named `Africa/Lagos` timezone representation.
- Concurrency and single-winner assignment are enforced at the database layer via partial unique indexes and row-level locks (`SELECT ... FOR UPDATE`), not just in application memory.
- Payment tables (`payment_intents`, `payments`, `pricing_snapshots`) are defined in the schema; a Paystack adapter exists (untested in production) and a test-only simulation is gated by `ENABLE_PAYMENT_SIMULATION`.

## Logical entity map

```text
Account ──< RoleGrant / ProviderMembership
  ├──< SavedLocation                 CampusZone (PostGIS)
  ├──< CommercialOrder ──< VendorSuborder ──< OrderLineSnapshot
  │          ├── ServiceDetails (typed by service)
  │          ├── FeeQuote / InquiryQuote
  │          ├── FulfillmentJob ──< DispatchOffer ── RunnerAssignment
  │          └── PaymentIntent ──< ProviderPaymentEvent
  └── Wallet views: BuyerCreditAccount (gated) | RunnerPayableAccount

JournalTransaction ──< JournalPosting >── LedgerAccount
Payout ──< PayoutAttempt                 Refund ──< RefundAttempt
OutboxMessage ──< JobAttempt             AuditRecord / Dispute
```

The diagram is conceptual: typed detail relations, payment allocations, and multiple fulfillment legs may add one-to-many records. “Wallet” is a presentation over separate records, not one fungible balance.

## Proposed entities and ownership

| Area                                 | Logical records and important relationships                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity & access                    | `Account` (stable ID, lifecycle, contact references), `RoleGrant` (account, role, scope, grant/revocation actor/time), `ProviderMembership` (account-to-provider/store scope), `RunnerProfile` and `RunnerCapability` (approval evidence references, service/vehicle capability, status, effective period). Do not encode mutable roles as an unchecked user-supplied enum or treat signup consent as specialist approval. Enforce unique active grants per account/role/scope.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Campus, zones & locations            | `Campus`, `ServiceZone` (versioned boundary geometry and active period), `SavedLocation` (owner, point, label, access notes, precision classification), `RunnerPresence` (latest coarse presence/freshness) and short-lived `RunnerLocationSample` only if justified by an approved purpose/retention policy. Prefer PostGIS geography/geometry with SRID and zone containment constraints. Store exact addresses and contact data as sensitive fields with access/retention controls.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Providers & catalog                  | `Provider` with subtype/capability records for vendor, grocery store, laundry provider, or gas station; `ProviderVerification` with status/evidence reference/expiry; `ProviderHours` and capacity. `CatalogItem`, `CatalogOption`, `Availability`, and versioned prices belong to a provider. Catalog IDs referenced by an accepted order must also have immutable line snapshots so later edits cannot alter the order. Laundry and gas records may exist in the model but activation is gated.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Inquiries & quotes                   | `Inquiry` scoped to buyer and provider/order; `InquiryMessage` with author and timestamps; `ProviderQuote` with version, currency, line details, expiry, issuer, and status; `QuoteApproval` by buyer. Price-bearing revisions require an explicit approval against the exact quote version. Chat messages cannot themselves amend an order.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Commercial request & workflows       | `CommercialOrder` (buyer, service key, zone, timing, fulfillment mode, accepted terms, idempotency key, version); `OrderTransition` (from/to state, actor, reason, timestamp, request ID). `VendorSuborder` associates one provider with a parent order and its own confirmation/preparation state. Public MVP checkout is single-provider; retain parent/suborder shape without enabling multi-provider carts. `VendorOrderLineSnapshot` records item/options/quantity/unit price/tax/total at acceptance.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Typed service details                | One detail record per order, selected by `service_key`: Food & Drinks (vendor/pickup-delivery/prep details); Groceries & Shops (unit/weight/substitution rules and inquiry linkage); Send Package (pickup/dropoff, size/weight band, declared contents category, recipient instruction); Custom Errand (task category, description, eligibility/review result and policy version); Gas Refill (station/provider, cylinder identifier/type/size/condition, requested quantity, confirmed quote, actual filled quantity, custody handoffs, receipt reference); Laundry (provider, item/service details and separate collection/return legs, deferred). Use a parent FK plus a uniqueness rule so the same order cannot acquire conflicting service detail types; require exactly one matching detail before an order becomes dispatchable (enforce with a deferred constraint trigger or an equivalent database-owned finalization operation). Do not store raw payment credentials or unnecessary identity documents here. |
| Pricing & scheduling                 | `PricingPolicy` immutable versions and effective windows; `FeeQuote` with issuer, expiry, currency, component amounts, policy version and exact inputs snapshot. Persist `ScheduledWindow` with UTC start/end plus IANA zone and requested local representation where needed for audit; constrain start < end and reject overlapping active windows per resource only where the business rule truly requires exclusivity. Schedule is a promise window, not a runner reservation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Fulfillment & dispatch               | `FulfillmentJob` (order, leg/purpose, pickup/dropoff references, service eligibility, status/version); `DispatchRequest` (mode, criteria/policy version, expiry); `DispatchOffer` (job, runner, offer status/expiry); `RunnerAssignment` (job, runner, provisional/confirmed/released/completed, timestamps). `JobHandover` stores proof type and protected proof reference, not plaintext PIN. Each package, gas, or laundry custody leg is independently trackable.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Payments                             | `PaymentIntent` (order, amount/currency, capture policy/state, idempotency key); `PaymentAllocation` (intent allocated to vendor/platform/tax/runner obligations); `ProviderPaymentEvent` (provider event ID, verified signature result, provider reference, event time, payload digest/redacted normalized data, processing state); `Refund` and `RefundAttempt` (source payment, amount, destination, reason, provider status/ref); `SettlementBatch` / `SettlementLine` for provider reports. Preserve provider IDs with unique constraints scoped to provider/account.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Double-entry accounting              | `LedgerAccount` (account class, currency, owner/account scope where applicable, control-account designation); `JournalTransaction` (business source, idempotency key, effective/recorded time, status); `JournalPosting` (account, debit/credit side or signed amount, currency, amount). Every posted transaction must balance to zero per currency and have at least two non-zero postings. Posted journals are immutable; corrections use reversing/new journals. Validate balance at posting boundary inside the database (e.g. a database-owned posting operation plus deferred constraint trigger); do not rely only on application arithmetic. Unposted drafts are not wallet balances.                                                                                                                                                                                                                                                                                                                            |
| Buyer credits & runner payables      | Buyer credits use distinct `BuyerCreditAccount`/credit lots and `BuyerCreditEntry` backed by dedicated liability ledger accounts; these are deployment-gated until legal/provider approval. Runner obligations use `RunnerPayableAccount`/`RunnerEarning` and dedicated runner-payable ledger accounts. Enforce account class and owner-type consistency, and prohibit cross-class postings/redemptions. Neither account stores an editable balance; balances are derived from posted entries, optionally through rebuildable read models. Refund-to-source remains a `Refund`; it must not silently become buyer credit. A buyer-credit refund path, if approved, is an explicit separate destination entry.                                                                                                                                                                                                                                                                                                             |
| Runner earnings & payout             | `RunnerEarning` references a verified completed fulfillment, runner, policy version, gross amount/currency, and hold/availability status. `Tip` is separate from the base earning and points to its source payment and assigned runner; define reversal/dispute handling. `Payout` requests amount/currency and provider account reference; `PayoutAttempt` stores provider reference, idempotency key, status and verified result. Never store raw bank credentials; retain a provider token/reference and masked display details only. Failed/unknown payouts remain liabilities until reconciled; reversal adds new ledger entries rather than deleting history.                                                                                                                                                                                                                                                                                                                                                       |
| Disputes, operations & communication | `Dispute` (order/payment/fulfillment reference, category, status, resolution); `EvidenceReference` (private object-storage key, classification and retention); `SupportCase`; `OperationsAction` with actor, permission, reason, before/after reference and timestamp. `Notification` records delivery intent/status but is not authoritative order/payment state.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Async & audit                        | `OutboxMessage` written in the same transaction as its domain transition, with unique event ID, aggregate/version, type, safe payload reference, availability and delivery state; `JobAttempt` with retry schedule and error classification. `AuditRecord` records privileged access and mutations without duplicating secrets or exact location data. Retention and redaction policies apply independently to jobs, audit and personal data.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

## Database-enforced integrity requirements

These are proposed non-negotiable invariants, even though the final physical schema is TBD:

1. IDs are primary keys; all relationships use foreign keys with deliberate delete behavior. Financial, accepted-order, quote, dispatch, audit, and handover history must not cascade-delete with an account or provider. Use deactivation/anonymization or restricted deletion instead.
2. Required ownership, currency, amounts, timestamps, state/version, and idempotency/provider keys are `NOT NULL` where the record is actionable. Use `CHECK` constraints for positive/non-negative amounts, start-before-end, allowed enum/state values, and coherent terminal timestamps.
3. Use unique constraints for account identity, provider-scoped external references, quote version per inquiry/order, event ID per PSP account, idempotency scope/key, and a single active dispatch winner per fulfillment job. For the last rule, use a partial unique index over active/provisional/confirmed assignment states (or equivalent serialization plus a database constraint). Acceptance is compare-and-set against the expected job/offer version in one transaction.
4. Keep parent/order service type and typed detail type consistent. A database constraint trigger or controlled finalization operation should prevent an actionable order with missing or conflicting service details; application checks alone are insufficient.
5. Ensure money never crosses currencies inside one balanced journal transaction. A database posting boundary checks total debits equal total credits by currency before marking a journal posted. Disallow mutation/deletion of posted entries through privileges and a database trigger; use reversal journals.
6. Prevent duplicate completed earnings for one fulfillment/runner/policy basis and duplicate tip settlement for one source tip. Prevent payout amount from exceeding the runner’s eligible payable amount at the payout reservation boundary; serialize reservations or use an atomic account/version lock plus ledger postings.
7. Enforce state changes through allowed transitions (e.g. transition table plus database-owned command boundary/trigger for critical state families), actor/resource foreign keys, and monotonic aggregate versions. Cross-module FK relations are okay; cross-module direct updates are not.
8. Quote and policy snapshots are immutable after buyer acceptance. Any revision creates a new version; approvals FK to the exact version and cannot approve expired/replaced quotes.
9. Gas jobs require an active verified gas provider and a separately approved gas-capable runner/transport authorization at assignment time. Runner signup interest alone is not eligibility. Service activation is a server-controlled, versioned gate; the DB should reject gas assignment when the approval/activation references are absent or expired.
10. For actual refill quantity: record requested quantity, provider-confirmed quote quantity/price basis, measured actual quantity, receipt reference, and final amount as distinct facts. Do not overwrite the quote. If price is exact, constrain final charge to the accepted quote. If price varies by actual weight, require a buyer-authorized maximum and constrain final capture to that ceiling; otherwise require a new buyer approval before charging. This policy is unresolved and must be decided before Gas activation.
11. Soft-delete or redact personal data only under a documented retention policy; never cascade-remove the financial evidence needed for reconciliation, disputes, and legal retention.

Some cross-row invariants (balanced journal totals, exact-one typed detail, and state transition legality) are not expressible as simple row `CHECK`s. Put them at a database-owned posting/finalization boundary with deferred constraint triggers or equivalent transactional database enforcement; clearly document any invariant that PostgreSQL cannot enforce declaratively. Do not imply a foreign key or application transaction alone proves it.

---

## Physical PostgreSQL 16 + PostGIS 3 Schema Specifications

Below are the approved physical table definitions and constraints to be instantiated via TypeORM / Kysely migrations in `apps/api/src/database/migrations/`.

### 1. Identity & Role-Based Access Control (RBAC)

```sql
-- Accounts (stable identity across Buyer, Vendor, Runner, Admin roles)
CREATE TABLE accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    phone VARCHAR(32) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
    is_email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Account Roles (Multi-role support per user)
CREATE TYPE account_role_enum AS ENUM ('BUYER', 'RUNNER', 'VENDOR_OWNER', 'VENDOR_STAFF', 'SUPER_ADMIN');

CREATE TABLE account_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    role account_role_enum NOT NULL,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    granted_by UUID REFERENCES accounts(id),
    CONSTRAINT uq_account_role UNIQUE (account_id, role)
);
CREATE INDEX idx_account_roles_account ON account_roles(account_id);
```

### 2. Campus & Geofencing (PostGIS Spatial Engine)

```sql
-- Campuses (pilot: ABU Samaru; Kongo roadmap only)
CREATE TABLE campuses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(128) NOT NULL,
    code VARCHAR(32) UNIQUE NOT NULL, -- e.g., 'ABU_SAMARU', 'ABU_KONGO'
    boundary GEOMETRY(Polygon, 4326) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_campuses_boundary ON campuses USING GIST (boundary);

-- Campus Service Zones (Sub-zones for food, delivery corridors, restricted areas)
CREATE TABLE service_zones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campus_id UUID NOT NULL REFERENCES campuses(id) ON DELETE RESTRICT,
    name VARCHAR(128) NOT NULL,
    service_type VARCHAR(64) NOT NULL,
    boundary GEOMETRY(Polygon, 4326) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_service_zones_boundary ON service_zones USING GIST (boundary);

-- Saved User Locations & Hostels
CREATE TABLE saved_locations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    label VARCHAR(64) NOT NULL, -- e.g., 'Room 12, Danfodio Hall'
    campus_id UUID NOT NULL REFERENCES campuses(id) ON DELETE RESTRICT,
    address_text TEXT NOT NULL,
    location GEOMETRY(Point, 4326) NOT NULL,
    access_notes TEXT,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_saved_locations_point ON saved_locations USING GIST (location);
CREATE INDEX idx_saved_locations_account ON saved_locations(account_id);
```

### 3. Vendors, Catalogs & Operating Hours

```sql
-- Vendors / Stores
CREATE TABLE vendors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    campus_id UUID NOT NULL REFERENCES campuses(id) ON DELETE RESTRICT,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(255) UNIQUE NOT NULL,
    category VARCHAR(64) NOT NULL, -- 'FOOD_AND_DRINKS', 'GROCERIES_AND_SHOPS'
    description TEXT,
    logo_url TEXT,
    banner_url TEXT,
    location GEOMETRY(Point, 4326) NOT NULL,
    address_text TEXT NOT NULL,
    phone VARCHAR(32) NOT NULL,
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    is_open BOOLEAN NOT NULL DEFAULT TRUE,
    auto_accept_orders BOOLEAN NOT NULL DEFAULT FALSE, -- Pre-authorizes Express Checkout for qualifying food orders
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_vendors_location ON vendors USING GIST (location);
CREATE INDEX idx_vendors_campus_category ON vendors(campus_id, category);

-- Vendor Store Hours
CREATE TABLE vendor_hours (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    day_of_week INT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    open_time TIME NOT NULL,
    close_time TIME NOT NULL,
    is_closed BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT uq_vendor_day UNIQUE (vendor_id, day_of_week)
);

-- Catalog Items
CREATE TABLE catalog_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    price_kobo BIGINT NOT NULL CHECK (price_kobo >= 0),
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    stock INT DEFAULT NULL CHECK (stock IS NULL OR stock >= 0), -- NULL = unlimited/made-to-order
    reserved_stock INT NOT NULL DEFAULT 0 CHECK (reserved_stock >= 0), -- Temporary lease during checkout payment window
    image_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_catalog_items_vendor ON catalog_items(vendor_id, is_available);

-- Catalog Item Option Groups & Add-ons
CREATE TABLE catalog_option_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    catalog_item_id UUID NOT NULL REFERENCES catalog_items(id) ON DELETE CASCADE,
    name VARCHAR(128) NOT NULL, -- e.g. 'Choose Protein'
    min_selectable INT NOT NULL DEFAULT 0,
    max_selectable INT NOT NULL DEFAULT 1
);

CREATE TABLE catalog_options (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES catalog_option_groups(id) ON DELETE CASCADE,
    name VARCHAR(128) NOT NULL, -- e.g. 'Fried Chicken'
    price_delta_kobo BIGINT NOT NULL DEFAULT 0 CHECK (price_delta_kobo >= 0),
    is_available BOOLEAN NOT NULL DEFAULT TRUE
);
```

### 4. Runner Onboarding, Presence & Safety Gating

```sql
-- Runner Profiles (with strict Cooking Gas safety capability)
CREATE TABLE runner_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID UNIQUE NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    campus_id UUID NOT NULL REFERENCES campuses(id) ON DELETE RESTRICT,
    vehicle_type VARCHAR(32) NOT NULL, -- 'WALK', 'BICYCLE', 'MOTORCYCLE'
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    is_gas_eligible BOOLEAN NOT NULL DEFAULT FALSE, -- GATED CAPABILITY (Never auto-granted)
    gas_eligibility_approved_by UUID REFERENCES accounts(id),
    gas_eligibility_approved_at TIMESTAMPTZ,
    -- Implemented as: eligible_services TEXT[], gas_eligibility_expires_at, gas_eligibility_evidence_key, gas_eligibility_approved_by.
    -- Gas is eligible only while is_gas_eligible AND gas_eligibility_expires_at > NOW().
    student_id_url TEXT NOT NULL, -- Private Cloudflare R2 bucket reference
    national_id_url TEXT,         -- Private Cloudflare R2 bucket reference
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING_REVIEW',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Live Runner Presence (Updated frequently during active shifts)
CREATE TABLE runner_presence (
    runner_id UUID PRIMARY KEY REFERENCES runner_profiles(id) ON DELETE CASCADE,
    location GEOMETRY(Point, 4326) NOT NULL,
    accuracy_meters NUMERIC(6, 2),
    is_online BOOLEAN NOT NULL DEFAULT FALSE,
    current_job_id UUID,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_runner_presence_point ON runner_presence USING GIST (location) WHERE is_online = TRUE;
```

### 5. Orders, Snapshots & Service Details

```sql
-- Commercial Orders (Multi-Service Support & Hybrid Checkout)
CREATE TYPE order_status_enum AS ENUM (
    'DRAFT', 'SUBMITTED', 'AWAITING_VENDOR_CONFIRMATION', 'PRICE_REVISION_REQUESTED',
    'PAYMENT_REQUIRED', 'PAYMENT_CONFIRMED', 'CONFIRMED',
    'PREPARING', 'PACKING', 'READY_FOR_PICKUP', 'RUNNER_ASSIGNED', 'IN_TRANSIT',
    'DELIVERED', 'CANCELLED', 'REJECTED', 'EXPIRED'
);

CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number VARCHAR(32) UNIQUE NOT NULL,
    buyer_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    vendor_id UUID REFERENCES vendors(id) ON DELETE RESTRICT, -- Nullable for Task-based services
    service_type VARCHAR(64) NOT NULL, -- 'FOOD_AND_DRINKS', 'GROCERIES', 'SEND_PACKAGE', 'CUSTOM_ERRAND', 'GAS_REFILL'
    checkout_mode VARCHAR(16) NOT NULL DEFAULT 'MANUAL' CHECK (checkout_mode IN ('EXPRESS', 'MANUAL')),
    status order_status_enum NOT NULL DEFAULT 'SUBMITTED',
    fulfillment_mode VARCHAR(32) NOT NULL DEFAULT 'DELIVERY', -- 'DELIVERY', 'PICKUP'
    campus_id UUID NOT NULL REFERENCES campuses(id) ON DELETE RESTRICT,
    pickup_address_text TEXT NOT NULL,
    dropoff_address_text TEXT NOT NULL,
    pickup_location GEOMETRY(Point, 4326) NOT NULL,
    dropoff_location GEOMETRY(Point, 4326) NOT NULL,
    scheduled_window_start TIMESTAMPTZ,
    scheduled_window_end TIMESTAMPTZ,
    -- Financial integer minor units
    subtotal_kobo BIGINT NOT NULL CHECK (subtotal_kobo >= 0),
    delivery_fee_kobo BIGINT NOT NULL CHECK (delivery_fee_kobo >= 0),
    service_fee_kobo BIGINT NOT NULL CHECK (service_fee_kobo >= 0),
    packaging_fee_kobo BIGINT NOT NULL DEFAULT 0 CHECK (packaging_fee_kobo >= 0),
    tip_kobo BIGINT NOT NULL DEFAULT 0 CHECK (tip_kobo >= 0),
    total_kobo BIGINT NOT NULL CHECK (total_kobo >= 0),
    currency VARCHAR(3) NOT NULL DEFAULT 'NGN',
    cancel_reason TEXT,
    version INT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Enforce: Pickup orders cannot have delivery fee
    CONSTRAINT chk_pickup_no_delivery_fee CHECK (
        fulfillment_mode != 'PICKUP' OR delivery_fee_kobo = 0
    )
);
CREATE INDEX idx_orders_buyer ON orders(buyer_id, created_at DESC);
CREATE INDEX idx_orders_vendor ON orders(vendor_id, status) WHERE vendor_id IS NOT NULL;
CREATE INDEX idx_orders_campus_status ON orders(campus_id, status);

-- Leased Inventory Reservations (Anti-Oversell Concurrency Guard)
CREATE TABLE inventory_reservations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    catalog_item_id UUID NOT NULL REFERENCES catalog_items(id) ON DELETE RESTRICT,
    quantity INT NOT NULL CHECK (quantity > 0),
    reserved_until TIMESTAMPTZ NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CONFIRMED', 'RELEASED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_inventory_reservations_sweep ON inventory_reservations(reserved_until) WHERE status = 'ACTIVE';

-- Immutable Accepted Order Line Snapshots
CREATE TABLE order_line_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    catalog_item_id UUID,
    name VARCHAR(255) NOT NULL,
    unit_price_kobo BIGINT NOT NULL,
    quantity INT NOT NULL CHECK (quantity > 0),
    total_price_kobo BIGINT NOT NULL,
    options_snapshot JSONB NOT NULL DEFAULT '[]'
);
CREATE INDEX idx_order_lines_order ON order_line_snapshots(order_id);

-- Typed Order Service Details (1:1 with Orders)
CREATE TABLE order_service_details (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID UNIQUE NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    service_type VARCHAR(64) NOT NULL,
    details JSONB NOT NULL -- Package dimensions/recipient, errand steps, gas cylinder specs
);
```

### 6. Dispatch, Atomic Single Winner & Real-Time Tracking

```sql
-- Fulfillment Jobs
CREATE TABLE fulfillment_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID UNIQUE NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    status VARCHAR(32) NOT NULL DEFAULT 'DISPATCH_PENDING',
    requires_gas_capability BOOLEAN NOT NULL DEFAULT FALSE,
    pickup_pin_hash VARCHAR(255),
    delivery_pin_hash VARCHAR(255),
    version INT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Dispatch Offers (Sent to nearby eligible runners)
CREATE TABLE dispatch_offers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES fulfillment_jobs(id) ON DELETE CASCADE,
    runner_id UUID NOT NULL REFERENCES runner_profiles(id) ON DELETE CASCADE,
    status VARCHAR(32) NOT NULL DEFAULT 'OFFERED', -- 'OFFERED', 'EXPIRED', 'DECLINED', 'ACCEPTED'
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_dispatch_offers_runner ON dispatch_offers(runner_id, status);

-- Runner Assignment (Enforces ATOMIC SINGLE WINNER via partial unique index)
CREATE TABLE runner_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES fulfillment_jobs(id) ON DELETE RESTRICT,
    runner_id UUID NOT NULL REFERENCES runner_profiles(id) ON DELETE RESTRICT,
    status VARCHAR(32) NOT NULL DEFAULT 'PROVISIONAL', -- 'PROVISIONAL', 'ACCEPTED', 'COMPLETED', 'RELEASED'
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);
-- Concurrency Invariant: At most one active winner per fulfillment job
CREATE UNIQUE INDEX idx_runner_assignment_single_winner 
ON runner_assignments (job_id) 
WHERE status IN ('PROVISIONAL', 'ACCEPTED');
```

### 7. Async Outbox & Audit Logging

```sql
-- Transactional Outbox (Atomically committed with domain changes)
CREATE TABLE outbox_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type VARCHAR(128) NOT NULL,
    aggregate_type VARCHAR(64) NOT NULL,
    aggregate_id UUID NOT NULL,
    payload JSONB NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'PROCESSED', 'FAILED'
    retry_count INT NOT NULL DEFAULT 0,
    scheduled_for TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ
);
CREATE INDEX idx_outbox_pending ON outbox_messages(status, scheduled_for) WHERE status = 'PENDING';

-- Audit Logs (Comprehensive administrative and financial audit trail)
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES accounts(id),
    actor_role VARCHAR(64) NOT NULL,
    action VARCHAR(128) NOT NULL,
    resource_type VARCHAR(64) NOT NULL,
    resource_id VARCHAR(128) NOT NULL,
    before_state JSONB,
    after_state JSONB,
    ip_address VARCHAR(45),
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_logs_resource ON audit_logs(resource_type, resource_id);
CREATE INDEX idx_audit_logs_actor ON audit_logs(actor_id, created_at DESC);
```

### 8. Payment-Ready Contracts (Deferred Live Execution)

```sql
-- Payment Intents (Ready for future Paystack integration; active simulation in test)
CREATE TABLE payment_intents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
    amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
    currency VARCHAR(3) NOT NULL DEFAULT 'NGN',
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'AUTHORIZED', 'PAID', 'FAILED'
    provider VARCHAR(32) NOT NULL DEFAULT 'SIMULATED', -- 'PAYSTACK', 'SIMULATED'
    provider_reference VARCHAR(255) UNIQUE,
    simulation_mode BOOLEAN NOT NULL DEFAULT FALSE,
    idempotency_key VARCHAR(255) UNIQUE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_payment_intents_order ON payment_intents(order_id);
```

## Wallet and financial source-of-truth rules

The buyer and runner navigation may both link to “Wallet,” but their backing account classes and ledger paths remain strictly separate:

- Buyer experience: source-refund history/status first. Buyer credit balance and redemption are unavailable unless the legal/provider gate is approved. No top-ups, transfers, or withdrawals in the MVP. A refund to the original method is represented as a provider refund obligation/status and reconciled against the PSP; it is never credited to the buyer-credit subledger by default.
- Runner experience: pending and available earning obligations, tips, payout requests/attempts, completed payouts, and reconciliation status. “Available” means due under the approved settlement policy, not that funds are held in an unrestricted QuickErrand account. Payout is marked settled only on authoritative provider/bank evidence.
- The accounting ledger is the authority for obligations and allocation. PSP and bank records are external evidence reconciled to it. A displayed balance is a derived projection of posted ledger entries, not a mutable field and not proof of segregated funds or a regulated wallet.
- Credits, vendor payable, runner payable, platform revenue, PSP clearing, refund liability, and cash/bank control accounts must be distinct ledger account classes. Enforce compatible owner/class mappings at posting. Do not use one generic “wallet balance” account for both buyer credits and runner funds.
- Every charge, capture, fee, allocation, tip, earning, refund, payout, reversal, and adjustment carries a stable source/business ID and idempotency key. A duplicate webhook or retry cannot create a second posting. Reconciliation exceptions are first-class records with owner, age, severity and resolution audit.

This is a proposed accounting model, not a claim that QuickErrand may legally hold customer value or that a provider supports a particular split, authorization, capture, refund, or payout flow. Obtain Nigerian payments/legal review and provider confirmation before enabling buyer credits, live money movement, settlement, or payouts.

## Transaction boundaries and failure recovery

Align physical transaction boundaries with [Order and Payment Workflows](order-workflows.md):

1. **Request/quote acceptance:** persist request revision, immutable snapshots, quote approval, aggregate version, transition history, and outbox event atomically. Do not invoke external services inside the DB transaction.
2. **Dispatch acceptance:** in one DB transaction, compare expected job/offer state and version, acquire the one-winner assignment constraint, expire competing offers, and write the dispatch event. A lost race returns the current assignment; it cannot create a second winner.
3. **Payment calls:** persist an idempotent provider operation intent and outbox record; call PSP separately; process signed webhook or provider query idempotently; store raw provider payload only if justified, otherwise keep a digest and normalized fields. On timeout, reconcile before retrying a potentially non-idempotent operation.
4. **Capture vs vendor preparation:** for delivery, capture only after authoritative authorization and provisional runner acceptance, then confirm assignment and tell vendor to prepare only after verified capture. For pickup, capture after vendor confirmation and buyer approval, with no dispatch record. A failed capture releases provisional assignment. If PSP capabilities force a different order, document an ADR and customer remedy before launch.
5. **Refund/payout/settlement:** create an obligation/attempt record and corresponding ledger postings according to whether the instruction is pending or settled; use provider event/query evidence to transition to settled. Failed/uncertain outcomes stay visible and retry/reconcile safely; do not erase or blindly repeat. Refund-to-source and any legally enabled credit destination are distinct flows.
6. **Scheduled request:** store requested window, timezone, revalidation cutoff, and durable scheduled job. Job claim and state transition are atomic/idempotent; handler rereads current order/provider/capacity/payment state before dispatch. Long-lived payment authorization is not assumed. The scheduled job is a trigger, not a guarantee that capacity remains available.
7. **Gas actual amount:** quote, maximum authorization, actual measured quantity, final charge/refund delta, proof, and custody events need explicit linked records. Capture/refund adjustments follow the chosen policy; a job retry must not duplicate the adjustment.

## Query-driven index recommendations

These are index candidates tied to expected access patterns, not performance guarantees. Validate against representative data and actual `EXPLAIN (ANALYZE, BUFFERS)` plans before retaining each index; account for write/storage cost and remove unused candidates.

| Candidate index                                                                                                                                          | Query it is intended to support                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GiST on active `ServiceZone` boundary and GiST on runner presence geography                                                                              | Zone containment and nearest/fresh eligible runners for dispatch. Include time/status filtering in a separate B-tree or use a carefully measured composite strategy.                                                      |
| B-tree `(buyer_id, created_at DESC, id)` on commercial orders                                                                                            | Buyer order history, newest first, with stable pagination.                                                                                                                                                                |
| B-tree `(provider_id, status, scheduled_window_start)` on vendor suborders/orders                                                                        | Vendor inbox for actionable requests and upcoming confirmed work.                                                                                                                                                         |
| B-tree `(fulfillment_job_id, status, expires_at)` on offers; partial unique active assignment by `fulfillment_job_id`                                    | Dispatch offer expiry/active-offer retrieval and enforcement that a job has at most one active winner.                                                                                                                    |
| B-tree `(status, available_at, id)` on outbox/job work, plus unique event/idempotency keys                                                               | Workers claim pending messages/jobs efficiently and safely deduplicate retries. Validate locking/claim query plan and contention.                                                                                         |
| Unique `(provider_id, provider_account_ref, provider_event_id)`; B-tree `(payment_intent_id, recorded_at)`                                               | Webhook deduplication and payment-event history/reconciliation.                                                                                                                                                           |
| B-tree `(account_id, created_at DESC, id)` for buyer refund/credit history and separate `(runner_id, status, created_at DESC)` for earnings/payout views | Wallet history queries while keeping buyer-credit and runner-payable reads separated by ownership/type. Ledger statements may need `(ledger_account_id, posted_at, id)` and periodic derived projections after measuring. |
| B-tree `(provider_id, effective_from, effective_to)` or version lookup key for policy/catalog records                                                    | Resolve currently effective catalog/rate/verification version; exact shape depends on temporal query pattern.                                                                                                             |
| B-tree `(scheduled_window_start, status)` on scheduled work                                                                                              | Operations’ near-term revalidation/dispatch sweep. Durable job table may be the primary claim index instead; avoid duplicating without plan evidence.                                                                     |

Do not add indexes merely because a column is searchable in theory. Spatial, status, owner, time, and idempotency indexes should be validated against the actual query and data distribution. No query plans have been run for this proposal.

## Privacy and access boundaries

- Role grants are scoped; a user role does not imply access to every row of that type. Every query and write is resource-scoped, with explicit buyer/provider/runner ownership.
- Consider PostgreSQL row-level security as defense in depth only after the app’s connection-pooling and transaction-local identity model are understood; it does not replace service authorization. Apply least-privilege database roles and separate migration/worker/API credentials.
- Exact addresses, phone numbers, identity verification, proof artifacts, and location samples are sensitive. Minimize collection, encrypt/protect sensitive fields and object storage, audit privileged reads, and enforce retention/deletion workflows. Avoid logging these values or indexing raw PII unless a specific access pattern demands it.
- Store provider account tokens/references, never raw card or bank credentials. Keep secrets outside the database/repository; redact PSP payloads and logs.

## Decisions still required before physical schema design

1. Final service activation list: five intended MVP services with Gas gated, versus four orderable services plus Gas activation later. The schema can represent all six, but activation must be explicit and Gas assignment blocked until approved. Laundry is later phase.
2. Selected PSP and its authorization/capture windows, split settlement, payout, refund, reversal, webhook and reconciliation capabilities/contract.
3. Ledger/accounting policy: chart of accounts, accounting basis, vendor settlement timing, runner payable availability/hold period, processing-fee allocation, tax treatment and tip reversals—approved by finance/accounting and counsel.
4. Whether and how restricted buyer credits are legally enabled; until then, no credit account can be funded or redeemed. Confirm refund-to-source support and customer disclosures.
5. Gas pricing when measured refill quantity differs from quote; authorized maximum, buyer approval, provider responsibility and custody evidence.
6. Exact runner/vendor/provider roles and scoped permissions, identity/age/verification evidence, and separate gas capability/transport approvals.
7. Location precision, presence freshness, retention, address masking and proof-of-delivery retention.
8. Service-zone boundaries and whether overlapping zones, resource-exclusive schedule slots, or capacity reservations are required.
9. Data retention, legal hold, account deletion/anonymization, dispute evidence and financial record retention periods.
10. Which cross-row invariants are implemented with declarative constraints versus database-owned transactional procedures/triggers, and which require explicit operational controls.

Finalize these through ADRs and policy documents before physical schema/migrations. This proposal has not been validated against a live database, migration, or query plan.
