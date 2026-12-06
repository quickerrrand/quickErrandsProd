import { MigrationInterface, QueryRunner } from "typeorm";

export class AddPushSubscriptions1730480000007 implements MigrationInterface {
  name = "AddPushSubscriptions1730480000007";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        endpoint TEXT NOT NULL,
        p256dh_key TEXT NOT NULL,
        auth_secret TEXT NOT NULL,
        platform VARCHAR(32) NOT NULL DEFAULT 'web',
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_push_subs_user_endpoint ON push_subscriptions(user_id, endpoint);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS push_subscriptions;
    `);
  }
}
