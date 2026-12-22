import { AppDataSource } from "../data-source";
import { assertSafeSeedTarget } from "./seed-guard";

export async function seedCampuses() {
  assertSafeSeedTarget();
  await AppDataSource.initialize();

  // 1. Seed ABU Samaru Campus
  await AppDataSource.query(`
    INSERT INTO campuses (id, name, code, boundary, is_active)
    VALUES (
      '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01',
      'ABU Samaru Main Campus',
      'ABU_SAMARU',
      ST_GeomFromText('POLYGON((7.640 11.140, 7.660 11.140, 7.660 11.165, 7.640 11.165, 7.640 11.140))', 4326),
      TRUE
    )
    ON CONFLICT (code) DO NOTHING;
  `);

  // 2. Seed ABU Kongo Campus
  await AppDataSource.query(`
    INSERT INTO campuses (id, name, code, boundary, is_active)
    VALUES (
      '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d02',
      'ABU Kongo Campus',
      'ABU_KONGO',
      ST_GeomFromText('POLYGON((7.705 11.075, 7.720 11.075, 7.720 11.090, 7.705 11.090, 7.705 11.075))', 4326),
      TRUE
    )
    ON CONFLICT (code) DO NOTHING;
  `);

  // 3. Seed Service Zones for Samaru
  await AppDataSource.query(`
    INSERT INTO service_zones (id, campus_id, name, service_type, boundary, is_active)
    VALUES (
      '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d11',
      '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01',
      'Samaru Core Delivery Zone',
      'FOOD_AND_DRINKS',
      ST_GeomFromText('POLYGON((7.642 11.142, 7.658 11.142, 7.658 11.163, 7.642 11.163, 7.642 11.142))', 4326),
      TRUE
    )
    ON CONFLICT DO NOTHING;
  `);

  console.log("Campuses and service zones seeded successfully.");
  await AppDataSource.destroy();
}

if (require.main === module) {
  seedCampuses().catch((err) => {
    console.error("Failed to seed campuses:", err);
    process.exit(1);
  });
}
