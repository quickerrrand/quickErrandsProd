import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Money go-live pass (additive):
 * - payment_refunds.requested_at: marker persisted before calling Paystack, so a crash mid-request
 *   makes the retry look up the existing provider refund instead of creating a second one.
 * - reconciliation_items: mismatches between Paystack and local payment/refund records.
 * - disputes: Paystack chargebacks, verified with the Paystack API.
 * - payout_accounts / payout_batches / payouts: runner payouts and vendor settlement (transfers gated by ENABLE_PAYOUTS).
 */
export class PayoutsReconciliationDisputes1730480000013 implements MigrationInterface {
  name = "PayoutsReconciliationDisputes1730480000013";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE payment_refunds ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ;

      CREATE TABLE IF NOT EXISTS reconciliation_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        kind VARCHAR(48) NOT NULL,
        reference VARCHAR(128) NOT NULL,
        order_id UUID,
        local_amount_kobo BIGINT,
        provider_amount_kobo BIGINT,
        detail TEXT NOT NULL,
        status VARCHAR(16) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','RESOLVED')),
        resolved_by UUID REFERENCES accounts(id) ON DELETE SET NULL,
        resolution_note TEXT,
        resolved_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_reconciliation_items_kind_ref UNIQUE (kind, reference)
      );
      CREATE INDEX IF NOT EXISTS idx_reconciliation_items_status ON reconciliation_items(status, created_at);

      CREATE TABLE IF NOT EXISTS disputes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        provider_dispute_id VARCHAR(64) NOT NULL UNIQUE,
        order_id UUID REFERENCES orders(id) ON DELETE RESTRICT,
        payment_reference VARCHAR(100),
        amount_kobo BIGINT NOT NULL CHECK (amount_kobo >= 0),
        currency VARCHAR(3) NOT NULL DEFAULT 'NGN',
        status VARCHAR(16) NOT NULL DEFAULT 'OPEN'
          CHECK (status IN ('OPEN','ACCEPTED','CONTESTED','WON','LOST')),
        provider_status VARCHAR(48),
        provider_resolution VARCHAR(48),
        due_at TIMESTAMPTZ,
        evidence_note TEXT,
        resolved_by UUID REFERENCES accounts(id) ON DELETE SET NULL,
        resolved_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_disputes_order ON disputes(order_id);
      CREATE INDEX IF NOT EXISTS idx_disputes_status ON disputes(status);

      CREATE TABLE IF NOT EXISTS payout_accounts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_type VARCHAR(16) NOT NULL CHECK (owner_type IN ('RUNNER','VENDOR')),
        owner_id UUID NOT NULL,
        bank_code VARCHAR(16) NOT NULL,
        account_last4 VARCHAR(4) NOT NULL,
        account_name VARCHAR(128) NOT NULL,
        recipient_code VARCHAR(64) NOT NULL,
        name_matches BOOLEAN NOT NULL DEFAULT TRUE,
        changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_payout_accounts_owner UNIQUE (owner_type, owner_id)
      );

      CREATE TABLE IF NOT EXISTS payout_batches (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        status VARCHAR(24) NOT NULL DEFAULT 'PENDING_APPROVAL'
          CHECK (status IN ('PENDING_APPROVAL','APPROVED','EXECUTED')),
        created_by UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        approved_by UUID REFERENCES accounts(id) ON DELETE RESTRICT,
        approved_at TIMESTAMPTZ,
        executed_at TIMESTAMPTZ,
        total_kobo BIGINT NOT NULL DEFAULT 0 CHECK (total_kobo >= 0),
        payout_count INT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_payout_batches_maker_checker CHECK (approved_by IS NULL OR approved_by <> created_by)
      );

      CREATE TABLE IF NOT EXISTS payouts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        batch_id UUID NOT NULL REFERENCES payout_batches(id) ON DELETE RESTRICT,
        owner_type VARCHAR(16) NOT NULL CHECK (owner_type IN ('RUNNER','VENDOR')),
        owner_id UUID NOT NULL,
        amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
        currency VARCHAR(3) NOT NULL DEFAULT 'NGN',
        status VARCHAR(16) NOT NULL DEFAULT 'PENDING'
          CHECK (status IN ('PENDING','HELD','PROCESSING','PAID','FAILED','REVERSED')),
        hold_reason TEXT,
        recipient_code VARCHAR(64) NOT NULL,
        transfer_reference VARCHAR(64) NOT NULL UNIQUE,
        transfer_code VARCHAR(64),
        scheduled_for TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        processing_started_at TIMESTAMPTZ,
        paid_at TIMESTAMPTZ,
        failure_reason TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_payouts_owner ON payouts(owner_type, owner_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_payouts_batch ON payouts(batch_id);
      CREATE INDEX IF NOT EXISTS idx_payouts_status ON payouts(status);
      -- One open payout per payee, so the same payable balance can never be paid out twice.
      CREATE UNIQUE INDEX IF NOT EXISTS uq_payouts_one_open_per_owner
        ON payouts(owner_type, owner_id) WHERE status IN ('PENDING','HELD','PROCESSING');
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS payouts;
      DROP TABLE IF EXISTS payout_batches;
      DROP TABLE IF EXISTS payout_accounts;
      DROP TABLE IF EXISTS disputes;
      DROP TABLE IF EXISTS reconciliation_items;
      ALTER TABLE payment_refunds DROP COLUMN IF EXISTS requested_at;
    `);
  }
}
