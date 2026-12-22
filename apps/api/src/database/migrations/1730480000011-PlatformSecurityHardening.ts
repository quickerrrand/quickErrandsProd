import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Platform/security hardening (owner: API platform).
 * Additive: new columns/tables, FK behaviour fixes, append-only audit trigger and uniqueness invariants.
 */
export class PlatformSecurityHardening1730480000011 implements MigrationInterface {
  name = "PlatformSecurityHardening1730480000011";

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Accounts: lifecycle status, verified phone timestamp, age/terms evidence, deterministic default role.
    await queryRunner.query(`
      ALTER TABLE accounts
        ADD COLUMN IF NOT EXISTS status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
        ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS date_of_birth DATE,
        ADD COLUMN IF NOT EXISTS accepted_terms_version VARCHAR(32),
        ADD COLUMN IF NOT EXISTS accepted_terms_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS default_role account_role_enum,
        ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS avatar_key TEXT;
      UPDATE accounts SET status = 'SUSPENDED' WHERE is_active = FALSE AND status = 'ACTIVE';
      UPDATE accounts SET phone_verified_at = updated_at WHERE is_phone_verified = TRUE AND phone_verified_at IS NULL;
      ALTER TABLE accounts DROP CONSTRAINT IF EXISTS chk_accounts_status;
      ALTER TABLE accounts ADD CONSTRAINT chk_accounts_status CHECK (status IN ('ACTIVE', 'SUSPENDED', 'DELETED'));
    `);

    // 2. Audit logs: append-only, explicit reason fields, actor FK that matches the entity (SET NULL).
    await queryRunner.query(`
      ALTER TABLE audit_logs
        ADD COLUMN IF NOT EXISTS reason_code VARCHAR(64),
        ADD COLUMN IF NOT EXISTS note TEXT;
      ALTER TABLE audit_logs DROP CONSTRAINT IF EXISTS audit_logs_actor_id_fkey;
      ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_actor_id_fkey
        FOREIGN KEY (actor_id) REFERENCES accounts(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);

      CREATE OR REPLACE FUNCTION audit_logs_append_only() RETURNS trigger AS $$
      BEGIN
        -- The only permitted mutation is the FK's ON DELETE SET NULL of actor_id.
        IF TG_OP = 'UPDATE' AND NEW.actor_id IS NULL AND OLD.actor_id IS NOT NULL
           AND (to_jsonb(NEW) - 'actor_id') = (to_jsonb(OLD) - 'actor_id') THEN
          RETURN NEW;
        END IF;
        RAISE EXCEPTION 'audit_logs is append-only (% rejected)', TG_OP;
      END;
      $$ LANGUAGE plpgsql;
      DROP TRIGGER IF EXISTS trg_audit_logs_append_only ON audit_logs;
      CREATE TRIGGER trg_audit_logs_append_only
        BEFORE UPDATE OR DELETE ON audit_logs
        FOR EACH ROW EXECUTE FUNCTION audit_logs_append_only();
    `);

    // 3. Support tickets survive account removal.
    await queryRunner.query(`
      ALTER TABLE support_tickets ALTER COLUMN creator_id DROP NOT NULL;
      ALTER TABLE support_tickets DROP CONSTRAINT IF EXISTS support_tickets_creator_id_fkey;
      ALTER TABLE support_tickets ADD CONSTRAINT support_tickets_creator_id_fkey
        FOREIGN KEY (creator_id) REFERENCES accounts(id) ON DELETE SET NULL;
    `);

    // 4. Push subscriptions: one owner per endpoint (latest registration wins).
    await queryRunner.query(`
      DELETE FROM push_subscriptions p
       USING push_subscriptions newer
       WHERE p.endpoint = newer.endpoint
         AND (p.updated_at, p.id) < (newer.updated_at, newer.id);
      DROP INDEX IF EXISTS idx_push_subs_user_endpoint;
      CREATE UNIQUE INDEX IF NOT EXISTS uq_push_subs_endpoint ON push_subscriptions(endpoint);
    `);

    // 5. Saved locations: at most one default per account.
    await queryRunner.query(`
      UPDATE saved_locations s SET is_default = FALSE
       WHERE s.is_default
         AND EXISTS (
           SELECT 1 FROM saved_locations o
            WHERE o.account_id = s.account_id AND o.is_default
              AND (o.created_at, o.id) > (s.created_at, s.id));
      CREATE UNIQUE INDEX IF NOT EXISTS uq_saved_locations_one_default
        ON saved_locations(account_id) WHERE is_default;
    `);

    // 6. Vendor staff memberships: table and entity are owned by migration 1730480000010.

    // 7. Inquiries: real vendor FK, buyer FK, separate append-only message rows.
    await queryRunner.query(`
      ALTER TABLE vendor_inquiries RENAME COLUMN vendor_id TO legacy_vendor_key;
      ALTER TABLE vendor_inquiries ALTER COLUMN legacy_vendor_key DROP NOT NULL;
      ALTER TABLE vendor_inquiries ADD COLUMN vendor_id UUID REFERENCES vendors(id) ON DELETE CASCADE;
      UPDATE vendor_inquiries i SET vendor_id = v.id
        FROM vendors v
       WHERE v.id::text = i.legacy_vendor_key OR v.slug = i.legacy_vendor_key;
      DROP INDEX IF EXISTS idx_vendor_inquiries_vendor;
      CREATE INDEX IF NOT EXISTS idx_vendor_inquiries_vendor ON vendor_inquiries(vendor_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_vendor_inquiries_buyer ON vendor_inquiries(buyer_id, updated_at DESC);
      UPDATE vendor_inquiries SET buyer_id = NULL
       WHERE buyer_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.id = vendor_inquiries.buyer_id);
      ALTER TABLE vendor_inquiries ADD CONSTRAINT vendor_inquiries_buyer_id_fkey
        FOREIGN KEY (buyer_id) REFERENCES accounts(id) ON DELETE SET NULL;
      ALTER TABLE vendor_inquiries
        ADD COLUMN IF NOT EXISTS quote_price_kobo INTEGER CHECK (quote_price_kobo IS NULL OR quote_price_kobo > 0),
        ADD COLUMN IF NOT EXISTS quote_currency CHAR(3) NOT NULL DEFAULT 'NGN',
        ADD COLUMN IF NOT EXISTS quote_expires_at TIMESTAMPTZ;

      CREATE TABLE IF NOT EXISTS vendor_inquiry_messages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        inquiry_id UUID NOT NULL REFERENCES vendor_inquiries(id) ON DELETE CASCADE,
        author_role VARCHAR(16) NOT NULL CHECK (author_role IN ('buyer', 'vendor', 'system')),
        author_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
        body TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_inquiry_messages_inquiry ON vendor_inquiry_messages(inquiry_id, created_at);
      INSERT INTO vendor_inquiry_messages (inquiry_id, author_role, body, created_at)
      SELECT i.id,
             CASE WHEN m->>'author' IN ('buyer', 'vendor') THEN m->>'author' ELSE 'system' END,
             COALESCE(m->>'body', ''),
             COALESCE((m->>'createdAt')::timestamptz, i.created_at)
        FROM vendor_inquiries i, jsonb_array_elements(i.messages) m;
    `);

    // 8. Chat attachments are storage keys produced by the upload presign flow.
    await queryRunner.query(`
      ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS attachment_key TEXT;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE chat_messages DROP COLUMN IF EXISTS attachment_key;
      DROP TABLE IF EXISTS vendor_inquiry_messages;
      ALTER TABLE vendor_inquiries DROP CONSTRAINT IF EXISTS vendor_inquiries_buyer_id_fkey;
      ALTER TABLE vendor_inquiries
        DROP COLUMN IF EXISTS quote_price_kobo,
        DROP COLUMN IF EXISTS quote_currency,
        DROP COLUMN IF EXISTS quote_expires_at;
      DROP INDEX IF EXISTS idx_vendor_inquiries_buyer;
      DROP INDEX IF EXISTS idx_vendor_inquiries_vendor;
      ALTER TABLE vendor_inquiries DROP COLUMN IF EXISTS vendor_id;
      UPDATE vendor_inquiries SET legacy_vendor_key = '' WHERE legacy_vendor_key IS NULL;
      ALTER TABLE vendor_inquiries ALTER COLUMN legacy_vendor_key SET NOT NULL;
      ALTER TABLE vendor_inquiries RENAME COLUMN legacy_vendor_key TO vendor_id;
      CREATE INDEX IF NOT EXISTS idx_vendor_inquiries_vendor ON vendor_inquiries(vendor_id, updated_at DESC);
      DROP INDEX IF EXISTS uq_saved_locations_one_default;
      DROP INDEX IF EXISTS uq_push_subs_endpoint;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_push_subs_user_endpoint ON push_subscriptions(user_id, endpoint);
      DROP TRIGGER IF EXISTS trg_audit_logs_append_only ON audit_logs;
      DROP FUNCTION IF EXISTS audit_logs_append_only();
      ALTER TABLE audit_logs DROP COLUMN IF EXISTS reason_code, DROP COLUMN IF EXISTS note;
      ALTER TABLE accounts DROP CONSTRAINT IF EXISTS chk_accounts_status;
      ALTER TABLE accounts
        DROP COLUMN IF EXISTS status,
        DROP COLUMN IF EXISTS phone_verified_at,
        DROP COLUMN IF EXISTS date_of_birth,
        DROP COLUMN IF EXISTS accepted_terms_version,
        DROP COLUMN IF EXISTS accepted_terms_at,
        DROP COLUMN IF EXISTS default_role,
        DROP COLUMN IF EXISTS deleted_at,
        DROP COLUMN IF EXISTS avatar_key;
    `);
    // support_tickets / audit_logs FK changes are intentionally not reverted (they only relax deletes).
  }
}
