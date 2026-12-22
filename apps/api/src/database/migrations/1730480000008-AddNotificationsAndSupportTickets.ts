import { MigrationInterface, QueryRunner } from "typeorm";

export class AddNotificationsAndSupportTickets1730480000008 implements MigrationInterface {
  name = "AddNotificationsAndSupportTickets1730480000008";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        type VARCHAR(64) NOT NULL,
        title VARCHAR(160) NOT NULL,
        body TEXT NOT NULL,
        data JSONB,
        read_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id) WHERE read_at IS NULL;

      CREATE TABLE IF NOT EXISTS support_tickets (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        creator_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
        category VARCHAR(48) NOT NULL,
        subject VARCHAR(160) NOT NULL,
        description TEXT NOT NULL,
        status VARCHAR(24) NOT NULL DEFAULT 'OPEN',
        assigned_to UUID REFERENCES accounts(id) ON DELETE SET NULL,
        resolution_note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_support_ticket_status CHECK (status IN ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'))
      );
      CREATE INDEX IF NOT EXISTS idx_support_tickets_creator_created ON support_tickets(creator_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_support_tickets_status_updated ON support_tickets(status, updated_at DESC);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS support_tickets; DROP TABLE IF EXISTS notifications;`);
  }
}
