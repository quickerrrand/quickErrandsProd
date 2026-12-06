import { MigrationInterface, QueryRunner } from "typeorm";

export class AddVendorInquiries1730480000006 implements MigrationInterface {
  name = "AddVendorInquiries1730480000006";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS vendor_inquiries (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        conversation_id VARCHAR(255) UNIQUE NOT NULL,
        vendor_id VARCHAR(255) NOT NULL,
        vendor_name VARCHAR(255) NOT NULL,
        buyer_id UUID NULL,
        buyer_name VARCHAR(255) NOT NULL,
        buyer_email VARCHAR(255) NULL,
        body TEXT NOT NULL,
        status VARCHAR(64) NOT NULL DEFAULT 'Awaiting quote',
        quote JSONB NULL,
        messages JSONB NOT NULL DEFAULT '[]',
        unread BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_vendor_inquiries_vendor ON vendor_inquiries(vendor_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_vendor_inquiries_conv ON vendor_inquiries(conversation_id);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS vendor_inquiries CASCADE;`);
  }
}
