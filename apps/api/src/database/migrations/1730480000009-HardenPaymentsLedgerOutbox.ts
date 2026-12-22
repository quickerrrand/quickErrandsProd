import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Payments, ledger and outbox integrity:
 * - payment_attempts: one row per Paystack reference; payment_refunds: one refund per captured reference.
 * - payment_intents: status CHECK, at most one PAID intent per order.
 * - ledger: unique accounts and economic events, append-only journal, balanced transactions.
 * - outbox: lease columns so a worker can claim with SKIP LOCKED and recover stuck rows.
 */
export class HardenPaymentsLedgerOutbox1730480000009 implements MigrationInterface {
  name = "HardenPaymentsLedgerOutbox1730480000009";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS payment_attempts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
        reference VARCHAR(100) NOT NULL UNIQUE,
        provider VARCHAR(32) NOT NULL DEFAULT 'PAYSTACK',
        amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
        currency VARCHAR(3) NOT NULL DEFAULT 'NGN',
        status VARCHAR(32) NOT NULL DEFAULT 'INITIALIZED'
          CHECK (status IN ('INITIALIZED','FAILED','SUCCEEDED','CAPTURED_REFUND_REQUIRED','REFUNDED')),
        captured_amount_kobo BIGINT,
        failure_reason TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_payment_attempts_order ON payment_attempts(order_id);
      CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_attempts_one_success
        ON payment_attempts(order_id) WHERE status = 'SUCCEEDED';

      CREATE TABLE IF NOT EXISTS payment_refunds (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
        payment_reference VARCHAR(100) NOT NULL UNIQUE REFERENCES payment_attempts(reference) ON DELETE RESTRICT,
        amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
        currency VARCHAR(3) NOT NULL DEFAULT 'NGN',
        status VARCHAR(16) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PROCESSED','FAILED')),
        reason TEXT NOT NULL,
        provider_refund_id VARCHAR(64) UNIQUE,
        failure_reason TEXT,
        processed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_payment_refunds_order ON payment_refunds(order_id);
    `);

    await queryRunner.query(`
      ALTER TABLE payment_intents ADD CONSTRAINT chk_payment_intents_status
        CHECK (status IN ('PENDING','AUTHORIZED','PAID','FAILED','REFUNDED'));
      CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_intents_one_paid
        ON payment_intents(order_id) WHERE status = 'PAID';
    `);

    // Ledger: one account per (type, owner); platform accounts have NULL owner.
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_ledger_accounts_type_owner
        ON ledger_accounts(account_type, (COALESCE(owner_id, '00000000-0000-0000-0000-000000000000'::uuid)));

      ALTER TABLE journal_transactions ADD COLUMN IF NOT EXISTS kind VARCHAR(64) NOT NULL DEFAULT 'CAPTURE';
      UPDATE journal_transactions SET reference_type = 'ORDER' WHERE reference_type = 'ORDER_PAYMENT';
      CREATE UNIQUE INDEX IF NOT EXISTS uq_journal_transactions_event
        ON journal_transactions(reference_type, reference_id, kind);

      ALTER TABLE journal_postings ADD CONSTRAINT chk_journal_postings_entry_type
        CHECK (entry_type IN ('DEBIT','CREDIT'));
    `);

    await queryRunner.query(`
      DO $$
      DECLARE fk TEXT;
      BEGIN
        FOR fk IN
          SELECT conname FROM pg_constraint
          WHERE conrelid = 'journal_postings'::regclass AND contype = 'f'
            AND confrelid = 'journal_transactions'::regclass
        LOOP
          EXECUTE format('ALTER TABLE journal_postings DROP CONSTRAINT %I', fk);
        END LOOP;
      END $$;
      ALTER TABLE journal_postings ADD CONSTRAINT fk_journal_postings_transaction
        FOREIGN KEY (transaction_id) REFERENCES journal_transactions(id) ON DELETE RESTRICT;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION ledger_append_only() RETURNS trigger AS $$
      BEGIN
        RAISE EXCEPTION 'Ledger journal is append-only: % on % is not allowed', TG_OP, TG_TABLE_NAME;
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_journal_transactions_append_only ON journal_transactions;
      CREATE TRIGGER trg_journal_transactions_append_only
        BEFORE UPDATE OR DELETE ON journal_transactions
        FOR EACH ROW EXECUTE FUNCTION ledger_append_only();

      DROP TRIGGER IF EXISTS trg_journal_postings_append_only ON journal_postings;
      CREATE TRIGGER trg_journal_postings_append_only
        BEFORE UPDATE OR DELETE ON journal_postings
        FOR EACH ROW EXECUTE FUNCTION ledger_append_only();

      CREATE OR REPLACE FUNCTION ledger_assert_balanced() RETURNS trigger AS $$
      DECLARE net BIGINT;
      BEGIN
        SELECT COALESCE(SUM(CASE WHEN entry_type = 'DEBIT' THEN amount_kobo ELSE -amount_kobo END), 0)
          INTO net FROM journal_postings WHERE transaction_id = NEW.transaction_id;
        IF net <> 0 THEN
          RAISE EXCEPTION 'Journal transaction % is unbalanced by % kobo', NEW.transaction_id, net;
        END IF;
        RETURN NULL;
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_journal_postings_balanced ON journal_postings;
      CREATE CONSTRAINT TRIGGER trg_journal_postings_balanced
        AFTER INSERT ON journal_postings
        DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION ledger_assert_balanced();
    `);

    await queryRunner.query(`
      ALTER TABLE outbox_messages ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ;
      ALTER TABLE outbox_messages ADD COLUMN IF NOT EXISTS last_error TEXT;
      ALTER TABLE outbox_messages ADD CONSTRAINT chk_outbox_messages_status
        CHECK (status IN ('PENDING','PROCESSING','PROCESSED','FAILED'));
      CREATE INDEX IF NOT EXISTS idx_outbox_processing ON outbox_messages(locked_at) WHERE status = 'PROCESSING';
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS idx_outbox_processing;
      ALTER TABLE outbox_messages DROP CONSTRAINT IF EXISTS chk_outbox_messages_status;
      ALTER TABLE outbox_messages DROP COLUMN IF EXISTS last_error;
      ALTER TABLE outbox_messages DROP COLUMN IF EXISTS locked_at;

      DROP TRIGGER IF EXISTS trg_journal_postings_balanced ON journal_postings;
      DROP FUNCTION IF EXISTS ledger_assert_balanced();
      DROP TRIGGER IF EXISTS trg_journal_postings_append_only ON journal_postings;
      DROP TRIGGER IF EXISTS trg_journal_transactions_append_only ON journal_transactions;
      DROP FUNCTION IF EXISTS ledger_append_only();

      ALTER TABLE journal_postings DROP CONSTRAINT IF EXISTS fk_journal_postings_transaction;
      ALTER TABLE journal_postings ADD CONSTRAINT journal_postings_transaction_id_fkey
        FOREIGN KEY (transaction_id) REFERENCES journal_transactions(id) ON DELETE CASCADE;
      ALTER TABLE journal_postings DROP CONSTRAINT IF EXISTS chk_journal_postings_entry_type;
      DROP INDEX IF EXISTS uq_journal_transactions_event;
      ALTER TABLE journal_transactions DROP COLUMN IF EXISTS kind;
      DROP INDEX IF EXISTS uq_ledger_accounts_type_owner;

      DROP INDEX IF EXISTS uq_payment_intents_one_paid;
      ALTER TABLE payment_intents DROP CONSTRAINT IF EXISTS chk_payment_intents_status;

      DROP TABLE IF EXISTS payment_refunds;
      DROP TABLE IF EXISTS payment_attempts;
    `);
  }
}
