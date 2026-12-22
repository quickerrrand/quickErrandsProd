import { MigrationInterface, QueryRunner } from "typeorm";
import { backfillMissingPinNonces } from "../backfills/pin-nonce.backfill";

/**
 * Go-live features (agent F):
 * 1. catalog_option_groups.sort_order (vendor-controlled group order). isRequired is derived (min_selectable >= 1).
 * 2. One-off backfill for in-flight jobs created before migration 0010: they have no PIN nonce, so buyers
 *    cannot see their PINs. Each open job gets a fresh nonce and matching hashes (old PINs stop working; the
 *    buyer sees the new ones in the app). Without a PIN secret the jobs are flagged needs_support instead.
 */
export class GoLiveFeatures1730480000014 implements MigrationInterface {
  name = "GoLiveFeatures1730480000014";

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE catalog_option_groups ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 0`);
    await q.query(`CREATE INDEX IF NOT EXISTS idx_catalog_option_groups_item_sort ON catalog_option_groups(catalog_item_id, sort_order)`);
    // Retention + admin dispatch centre scans.
    await q.query(`CREATE INDEX IF NOT EXISTS idx_fulfillment_jobs_status_updated ON fulfillment_jobs(status, updated_at)`);
    await q.query(`CREATE INDEX IF NOT EXISTS idx_order_quotes_expires_at ON order_quotes(expires_at)`);
    await backfillMissingPinNonces(q);
  }

  public async down(q: QueryRunner): Promise<void> {
    // The PIN backfill is not reverted: legacy plaintext-derived hashes cannot be restored.
    await q.query(`DROP INDEX IF EXISTS idx_order_quotes_expires_at`);
    await q.query(`DROP INDEX IF EXISTS idx_fulfillment_jobs_status_updated`);
    await q.query(`DROP INDEX IF EXISTS idx_catalog_option_groups_item_sort`);
    await q.query(`ALTER TABLE catalog_option_groups DROP COLUMN IF EXISTS sort_order`);
  }
}
