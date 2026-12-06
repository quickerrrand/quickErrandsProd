import { MigrationInterface, QueryRunner } from "typeorm";

export class AddMissingOrderStatusEnums1730480000004 implements MigrationInterface {
  name = "AddMissingOrderStatusEnums1730480000004";

  public async up(queryRunner: QueryRunner): Promise<void> {
    const statuses = [
      "AWAITING_VENDOR_CONFIRMATION",
      "PRICE_REVISION_REQUESTED",
      "PAYMENT_REQUIRED",
      "PAYMENT_CONFIRMED",
      "PACKING",
      "RUNNER_ASSIGNED",
      "REJECTED",
      "EXPIRED",
    ];

    for (const status of statuses) {
      await queryRunner.query(`ALTER TYPE order_status_enum ADD VALUE IF NOT EXISTS '${status}';`);
    }
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // Postgres enums do not support DROP VALUE cleanly without recreating the type
  }
}
