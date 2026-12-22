import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Orders / dispatch / vendor / runner hardening:
 * - versioned pricing policies (seeded with the previously hardcoded values) and stored quotes
 * - order pricing snapshot, VAT, urgency, idempotency, scheduling timezone, price revisions
 * - vendor approval status, staff memberships, packaging fee, bank-change hold
 * - runner service eligibility + expiring gas eligibility (existing gas grants need re-approval)
 * - hashed-only handover PINs with attempt limits (plaintext PIN columns are dropped)
 * - dispatch waves, unique offers, indexes and CHECK constraints
 *
 * CHECK constraints are added NOT VALID so legacy rows never block the deploy, while every new or
 * updated row is enforced. Run `ALTER TABLE ... VALIDATE CONSTRAINT ...` after cleaning old data.
 */
export class OrdersDispatchHardening1730480000010 implements MigrationInterface {
  name = "OrdersDispatchHardening1730480000010";

  public async up(q: QueryRunner): Promise<void> {
    // 1. Pricing policies (maker-checker) + the current values as the initial approved policy.
    await q.query(`
      CREATE TABLE IF NOT EXISTS pricing_policies (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        status VARCHAR(16) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'APPROVED')),
        base_delivery_fee_kobo BIGINT NOT NULL CHECK (base_delivery_fee_kobo >= 0),
        per_step_fee_kobo BIGINT NOT NULL CHECK (per_step_fee_kobo >= 0),
        step_meters INT NOT NULL CHECK (step_meters > 0),
        free_distance_meters INT NOT NULL CHECK (free_distance_meters >= 0),
        service_fee_bps INT NOT NULL CHECK (service_fee_bps BETWEEN 0 AND 10000),
        service_fee_min_kobo BIGINT NOT NULL CHECK (service_fee_min_kobo >= 0),
        service_fee_max_kobo BIGINT NOT NULL CHECK (service_fee_max_kobo >= service_fee_min_kobo),
        vendor_commission_bps INT NOT NULL CHECK (vendor_commission_bps BETWEEN 0 AND 10000),
        platform_delivery_share_bps INT NOT NULL CHECK (platform_delivery_share_bps BETWEEN 0 AND 10000),
        vat_bps INT NOT NULL CHECK (vat_bps BETWEEN 0 AND 10000),
        service_fee_applies_to_pickup BOOLEAN NOT NULL DEFAULT FALSE,
        urgency_fee_kobo BIGINT NOT NULL DEFAULT 20000 CHECK (urgency_fee_kobo >= 0),
        max_tip_kobo BIGINT NOT NULL DEFAULT 2000000 CHECK (max_tip_kobo >= 0),
        max_declared_item_cost_kobo BIGINT NOT NULL DEFAULT 2000000 CHECK (max_declared_item_cost_kobo >= 0),
        effective_at TIMESTAMPTZ NOT NULL,
        created_by UUID REFERENCES accounts(id) ON DELETE RESTRICT,
        approved_by UUID REFERENCES accounts(id) ON DELETE RESTRICT,
        approved_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CHECK (approved_by IS NULL OR created_by IS NULL OR approved_by <> created_by)
      );
      CREATE INDEX IF NOT EXISTS idx_pricing_policies_effective ON pricing_policies(status, effective_at DESC);
    `);
    await q.query(`
      INSERT INTO pricing_policies (
        status, base_delivery_fee_kobo, per_step_fee_kobo, step_meters, free_distance_meters,
        service_fee_bps, service_fee_min_kobo, service_fee_max_kobo, vendor_commission_bps,
        platform_delivery_share_bps, vat_bps, effective_at, approved_at
      )
      SELECT 'APPROVED', 50000, 10000, 500, 2000, 500, 10000, 50000, 1000, 1500, 750, 'epoch', NOW()
      WHERE NOT EXISTS (SELECT 1 FROM pricing_policies);
    `);

    // 2. Stored quotes: the only source of prices for order creation.
    await q.query(`
      CREATE TABLE IF NOT EXISTS order_quotes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        buyer_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        payload JSONB NOT NULL,
        total_kobo BIGINT NOT NULL CHECK (total_kobo >= 0),
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_order_quotes_buyer ON order_quotes(buyer_id, created_at DESC);
    `);

    // 3. Orders: pricing snapshot, idempotency, scheduling tz, revisions, pickup-handover PIN.
    await q.query(`
      ALTER TABLE orders
        ADD COLUMN IF NOT EXISTS quote_id UUID,
        ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(64),
        ADD COLUMN IF NOT EXISTS pricing_policy_id UUID REFERENCES pricing_policies(id) ON DELETE RESTRICT,
        ADD COLUMN IF NOT EXISTS vendor_commission_bps INT,
        ADD COLUMN IF NOT EXISTS platform_delivery_share_bps INT,
        ADD COLUMN IF NOT EXISTS vat_bps INT,
        ADD COLUMN IF NOT EXISTS vat_kobo BIGINT NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS urgency_fee_kobo BIGINT NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS is_urgent BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS estimated_item_cost_kobo BIGINT,
        ADD COLUMN IF NOT EXISTS scheduled_timezone VARCHAR(64),
        ADD COLUMN IF NOT EXISTS revision_reason TEXT,
        ADD COLUMN IF NOT EXISTS cancel_reason_code VARCHAR(64),
        ADD COLUMN IF NOT EXISTS handover_pin_nonce VARCHAR(64),
        ADD COLUMN IF NOT EXISTS handover_pin_hash VARCHAR(128),
        ADD COLUMN IF NOT EXISTS handover_pin_attempts INT NOT NULL DEFAULT 0;
      CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_buyer_idempotency ON orders(buyer_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_quote ON orders(quote_id) WHERE quote_id IS NOT NULL;
      UPDATE orders SET vendor_commission_bps = 1000, platform_delivery_share_bps = 1500, vat_bps = 0
        WHERE pricing_policy_id IS NULL AND vendor_commission_bps IS NULL;

      ALTER TABLE order_line_snapshots
        ADD COLUMN IF NOT EXISTS is_estimate BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS revised_unit_price_kobo BIGINT,
        ADD COLUMN IF NOT EXISTS revised_quantity INT;
    `);

    // 4. Vendors: approval status, staff, packaging fee, bank-change hold. Existing verified vendors stay live.
    await q.query(`
      ALTER TABLE vendors
        ADD COLUMN IF NOT EXISTS status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
        ADD COLUMN IF NOT EXISTS packaging_fee_kobo BIGINT NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS bank_code VARCHAR(16),
        ADD COLUMN IF NOT EXISTS bank_account_last4 VARCHAR(4),
        ADD COLUMN IF NOT EXISTS bank_account_changed_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS documents JSONB NOT NULL DEFAULT '[]',
        ADD COLUMN IF NOT EXISTS accepted_terms_version VARCHAR(32);
      UPDATE vendors SET status = 'APPROVED' WHERE is_verified = TRUE AND status = 'PENDING';
      ALTER TABLE vendors ALTER COLUMN is_open SET DEFAULT FALSE;
      ALTER TABLE vendors ADD CONSTRAINT chk_vendors_status CHECK (status IN ('PENDING','APPROVED','REJECTED','SUSPENDED')) NOT VALID;
      ALTER TABLE vendors ADD CONSTRAINT chk_vendors_packaging_fee CHECK (packaging_fee_kobo >= 0) NOT VALID;

      CREATE TABLE IF NOT EXISTS vendor_members (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
        account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        role VARCHAR(16) NOT NULL CHECK (role IN ('OWNER','MANAGER','STAFF')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_vendor_member UNIQUE (vendor_id, account_id)
      );
      CREATE INDEX IF NOT EXISTS idx_vendor_members_account ON vendor_members(account_id);
      INSERT INTO vendor_members (vendor_id, account_id, role)
        SELECT id, owner_id, 'OWNER' FROM vendors ON CONFLICT DO NOTHING;
    `);

    // 5. Runners: per-service eligibility. Approved runners keep the ordinary services; existing gas
    //    grants have no expiry/evidence, so they are treated as NOT eligible until re-approved.
    await q.query(`
      ALTER TABLE runner_profiles
        ADD COLUMN IF NOT EXISTS eligible_services TEXT[] NOT NULL DEFAULT '{}',
        ADD COLUMN IF NOT EXISTS gas_eligibility_expires_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS gas_eligibility_evidence_key TEXT;
      UPDATE runner_profiles
        SET eligible_services = ARRAY['FOOD_AND_DRINKS','GROCERIES','SEND_PACKAGE','CUSTOM_ERRAND']
        WHERE status = 'APPROVED' AND eligible_services = '{}';
    `);

    // 6. Fulfillment jobs: PINs are derived from a per-job nonce + server secret; only hashes are stored.
    await q.query(`
      ALTER TABLE fulfillment_jobs
        ADD COLUMN IF NOT EXISTS pin_nonce VARCHAR(64),
        ADD COLUMN IF NOT EXISTS pin_attempts INT NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS pin_locked_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS needs_support BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS wave INT NOT NULL DEFAULT 0;
      UPDATE fulfillment_jobs
        SET pickup_pin_hash = COALESCE(pickup_pin_hash, encode(sha256(convert_to(order_id::text || ':' || pickup_pin, 'UTF8')), 'hex'))
        WHERE pickup_pin IS NOT NULL;
      UPDATE fulfillment_jobs
        SET delivery_pin_hash = COALESCE(delivery_pin_hash, encode(sha256(convert_to(order_id::text || ':' || delivery_pin, 'UTF8')), 'hex'))
        WHERE delivery_pin IS NOT NULL;
      ALTER TABLE fulfillment_jobs DROP COLUMN IF EXISTS pickup_pin, DROP COLUMN IF EXISTS delivery_pin;
    `);

    // 7. Dispatch offers: one offer per runner per job, wave tracking, lookup indexes.
    await q.query(`
      DELETE FROM dispatch_offers a USING dispatch_offers b
        WHERE a.job_id = b.job_id AND a.runner_id = b.runner_id
          AND (a.created_at, a.id) < (b.created_at, b.id);
      ALTER TABLE dispatch_offers ADD COLUMN IF NOT EXISTS wave INT NOT NULL DEFAULT 1;
      CREATE UNIQUE INDEX IF NOT EXISTS uq_dispatch_offers_job_runner ON dispatch_offers(job_id, runner_id);
      CREATE INDEX IF NOT EXISTS idx_dispatch_offers_job ON dispatch_offers(job_id, status);
      CREATE INDEX IF NOT EXISTS idx_runner_assignments_runner_status ON runner_assignments(runner_id, status);
      ALTER TABLE runner_assignments ALTER COLUMN status SET DEFAULT 'ACCEPTED';
      CREATE INDEX IF NOT EXISTS idx_inventory_reservations_order_status ON inventory_reservations(order_id, status);
    `);

    // 8. Integrity constraints (NOT VALID: enforced for new/updated rows without failing on legacy data).
    await q.query(`
      ALTER TABLE catalog_items ADD CONSTRAINT chk_catalog_reserved_stock
        CHECK (reserved_stock >= 0 AND (stock IS NULL OR (stock >= 0 AND reserved_stock <= stock))) NOT VALID;
      ALTER TABLE catalog_option_groups ADD CONSTRAINT chk_option_group_bounds
        CHECK (min_selectable >= 0 AND max_selectable >= 1 AND min_selectable <= max_selectable) NOT VALID;
      ALTER TABLE orders ADD CONSTRAINT chk_orders_money CHECK (
        tip_kobo >= 0 AND vat_kobo >= 0 AND urgency_fee_kobo >= 0
        AND (estimated_item_cost_kobo IS NULL OR estimated_item_cost_kobo >= 0)) NOT VALID;
      ALTER TABLE orders ADD CONSTRAINT chk_orders_checkout_mode CHECK (checkout_mode IN ('EXPRESS','MANUAL')) NOT VALID;
      ALTER TABLE orders ADD CONSTRAINT chk_orders_fulfillment_mode CHECK (fulfillment_mode IN ('DELIVERY','PICKUP')) NOT VALID;
      ALTER TABLE orders ADD CONSTRAINT chk_orders_service_type CHECK (service_type IN
        ('FOOD_AND_DRINKS','GROCERIES_AND_SHOPS','SEND_PACKAGE','CUSTOM_ERRAND','COOKING_GAS')) NOT VALID;
      ALTER TABLE order_line_snapshots ADD CONSTRAINT chk_order_lines_money
        CHECK (unit_price_kobo >= 0 AND total_price_kobo >= 0) NOT VALID;
      ALTER TABLE payment_intents ADD CONSTRAINT chk_payment_intents_amount CHECK (amount_kobo >= 0) NOT VALID;
    `);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE payment_intents DROP CONSTRAINT IF EXISTS chk_payment_intents_amount;
      ALTER TABLE order_line_snapshots DROP CONSTRAINT IF EXISTS chk_order_lines_money;
      ALTER TABLE orders DROP CONSTRAINT IF EXISTS chk_orders_service_type,
        DROP CONSTRAINT IF EXISTS chk_orders_fulfillment_mode,
        DROP CONSTRAINT IF EXISTS chk_orders_checkout_mode,
        DROP CONSTRAINT IF EXISTS chk_orders_money;
      ALTER TABLE catalog_option_groups DROP CONSTRAINT IF EXISTS chk_option_group_bounds;
      ALTER TABLE catalog_items DROP CONSTRAINT IF EXISTS chk_catalog_reserved_stock;
      DROP INDEX IF EXISTS idx_inventory_reservations_order_status;
      ALTER TABLE runner_assignments ALTER COLUMN status SET DEFAULT 'PROVISIONAL';
      DROP INDEX IF EXISTS idx_runner_assignments_runner_status;
      DROP INDEX IF EXISTS idx_dispatch_offers_job;
      DROP INDEX IF EXISTS uq_dispatch_offers_job_runner;
      ALTER TABLE dispatch_offers DROP COLUMN IF EXISTS wave;
      ALTER TABLE fulfillment_jobs ADD COLUMN IF NOT EXISTS pickup_pin VARCHAR(8), ADD COLUMN IF NOT EXISTS delivery_pin VARCHAR(8);
      ALTER TABLE fulfillment_jobs DROP COLUMN IF EXISTS wave, DROP COLUMN IF EXISTS needs_support,
        DROP COLUMN IF EXISTS pin_locked_at, DROP COLUMN IF EXISTS pin_attempts, DROP COLUMN IF EXISTS pin_nonce;
      ALTER TABLE runner_profiles DROP COLUMN IF EXISTS gas_eligibility_evidence_key,
        DROP COLUMN IF EXISTS gas_eligibility_expires_at, DROP COLUMN IF EXISTS eligible_services;
      DROP TABLE IF EXISTS vendor_members;
      ALTER TABLE vendors DROP CONSTRAINT IF EXISTS chk_vendors_packaging_fee, DROP CONSTRAINT IF EXISTS chk_vendors_status;
      ALTER TABLE vendors ALTER COLUMN is_open SET DEFAULT TRUE;
      ALTER TABLE vendors DROP COLUMN IF EXISTS accepted_terms_version, DROP COLUMN IF EXISTS documents,
        DROP COLUMN IF EXISTS bank_account_changed_at, DROP COLUMN IF EXISTS bank_account_last4,
        DROP COLUMN IF EXISTS bank_code, DROP COLUMN IF EXISTS packaging_fee_kobo, DROP COLUMN IF EXISTS status;
      ALTER TABLE order_line_snapshots DROP COLUMN IF EXISTS revised_quantity,
        DROP COLUMN IF EXISTS revised_unit_price_kobo, DROP COLUMN IF EXISTS is_estimate;
      DROP INDEX IF EXISTS uq_orders_quote;
      DROP INDEX IF EXISTS uq_orders_buyer_idempotency;
      ALTER TABLE orders DROP COLUMN IF EXISTS handover_pin_attempts, DROP COLUMN IF EXISTS handover_pin_hash,
        DROP COLUMN IF EXISTS handover_pin_nonce, DROP COLUMN IF EXISTS cancel_reason_code,
        DROP COLUMN IF EXISTS revision_reason, DROP COLUMN IF EXISTS scheduled_timezone,
        DROP COLUMN IF EXISTS estimated_item_cost_kobo, DROP COLUMN IF EXISTS is_urgent,
        DROP COLUMN IF EXISTS urgency_fee_kobo, DROP COLUMN IF EXISTS vat_kobo, DROP COLUMN IF EXISTS vat_bps,
        DROP COLUMN IF EXISTS platform_delivery_share_bps, DROP COLUMN IF EXISTS vendor_commission_bps,
        DROP COLUMN IF EXISTS pricing_policy_id, DROP COLUMN IF EXISTS idempotency_key, DROP COLUMN IF EXISTS quote_id;
      DROP TABLE IF EXISTS order_quotes;
      DROP TABLE IF EXISTS pricing_policies;
    `);
  }
}
