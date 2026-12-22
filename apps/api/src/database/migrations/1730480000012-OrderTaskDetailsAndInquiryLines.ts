import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Task-order details carried from the quote (recipient, notes) and single-use inquiry-priced order lines.
 * Additive only.
 */
export class OrderTaskDetailsAndInquiryLines1730480000012 implements MigrationInterface {
  name = "OrderTaskDetailsAndInquiryLines1730480000012";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE orders
        ADD COLUMN IF NOT EXISTS notes TEXT,
        ADD COLUMN IF NOT EXISTS recipient_name VARCHAR(120),
        ADD COLUMN IF NOT EXISTS recipient_phone VARCHAR(20);
      ALTER TABLE orders DROP CONSTRAINT IF EXISTS chk_orders_notes_length;
      ALTER TABLE orders ADD CONSTRAINT chk_orders_notes_length CHECK (notes IS NULL OR char_length(notes) <= 1000);
    `);
    // An approved inquiry quote backs at most one order.
    await queryRunner.query(`
      ALTER TABLE vendor_inquiries
        ADD COLUMN IF NOT EXISTS consumed_order_id UUID REFERENCES orders(id) ON DELETE RESTRICT;
      CREATE UNIQUE INDEX IF NOT EXISTS uq_vendor_inquiries_consumed_order
        ON vendor_inquiries (consumed_order_id) WHERE consumed_order_id IS NOT NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS uq_vendor_inquiries_consumed_order`);
    await queryRunner.query(`ALTER TABLE vendor_inquiries DROP COLUMN IF EXISTS consumed_order_id`);
    await queryRunner.query(`
      ALTER TABLE orders DROP CONSTRAINT IF EXISTS chk_orders_notes_length;
      ALTER TABLE orders DROP COLUMN IF EXISTS recipient_phone, DROP COLUMN IF EXISTS recipient_name, DROP COLUMN IF EXISTS notes;
    `);
  }
}
