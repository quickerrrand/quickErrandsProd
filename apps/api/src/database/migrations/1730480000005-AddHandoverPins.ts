import { MigrationInterface, QueryRunner } from "typeorm";

export class AddHandoverPins1730480000005 implements MigrationInterface {
  name = "AddHandoverPins1730480000005";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE fulfillment_jobs 
      ADD COLUMN IF NOT EXISTS pickup_pin VARCHAR(8),
      ADD COLUMN IF NOT EXISTS delivery_pin VARCHAR(8);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE fulfillment_jobs 
      DROP COLUMN IF EXISTS pickup_pin,
      DROP COLUMN IF EXISTS delivery_pin;
    `);
  }
}
