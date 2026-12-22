import "reflect-metadata";
import { AppDataSource } from "../data-source";
import * as argon2 from "argon2";
import { randomBytes } from "node:crypto";
import { assertSafeSeedTarget } from "./seed-guard";

async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 4,
  });
}

export async function runDevSeed() {
  assertSafeSeedTarget();
  console.log("Connecting to PostgreSQL to run development seed...");
  await AppDataSource.initialize();
  console.log("Connected to database successfully.");

  // 1. Seed Campuses
  console.log("Seeding campuses and service zones...");
  await AppDataSource.query(`
    INSERT INTO campuses (id, name, code, boundary, is_active)
    VALUES 
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01',
        'ABU Samaru Main Campus',
        'ABU_SAMARU',
        ST_GeomFromText('POLYGON((7.640 11.140, 7.660 11.140, 7.660 11.165, 7.640 11.165, 7.640 11.140))', 4326),
        TRUE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d02',
        'ABU Kongo Campus',
        'ABU_KONGO',
        ST_GeomFromText('POLYGON((7.705 11.075, 7.720 11.075, 7.720 11.090, 7.705 11.090, 7.705 11.075))', 4326),
        TRUE
      )
    ON CONFLICT (code) DO NOTHING;
  `);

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

  // 2. Seed Users
  console.log("Hashing passwords and seeding test user accounts...");
  const userPasswordHash = await hashPassword("Password123!");
  // Random per run and printed once; never a well-known admin password.
  const adminPassword = randomBytes(18).toString("base64url");
  const adminPasswordHash = await hashPassword(adminPassword);

  // Accounts
  const createdAdmin: unknown[] = await AppDataSource.query(
    `INSERT INTO accounts (id, email, phone, password_hash, full_name, is_active, is_phone_verified, is_email_verified)
     VALUES ('018f2d5e-8b1a-7b29-b68e-9c2b4c1a7a01', 'admin@quickerrand.app', '+2348000000000', $1, 'System Super Admin', TRUE, TRUE, TRUE)
     ON CONFLICT (email) DO NOTHING
     RETURNING id`,
    [adminPasswordHash],
  );
  await AppDataSource.query(`
    INSERT INTO accounts (id, email, phone, password_hash, full_name, is_active, is_phone_verified, is_email_verified)
    VALUES 
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7a02',
        'buyer@quickerrand.app',
        '+2348011112222',
        '${userPasswordHash}',
        'Zainab Ahmed',
        TRUE, TRUE, TRUE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7a03',
        'vendor@quickerrand.app',
        '+2348022223333',
        '${userPasswordHash}',
        'Mama Iya',
        TRUE, TRUE, TRUE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7a04',
        'runner@quickerrand.app',
        '+2348033334444',
        '${userPasswordHash}',
        'Sulaiman A.',
        TRUE, TRUE, TRUE
      )
    ON CONFLICT (email) DO NOTHING;
  `);

  // Roles
  await AppDataSource.query(`
    INSERT INTO account_roles (account_id, role)
    VALUES 
      ('018f2d5e-8b1a-7b29-b68e-9c2b4c1a7a01', 'SUPER_ADMIN'),
      ('018f2d5e-8b1a-7b29-b68e-9c2b4c1a7a02', 'BUYER'),
      ('018f2d5e-8b1a-7b29-b68e-9c2b4c1a7a03', 'VENDOR_OWNER'),
      ('018f2d5e-8b1a-7b29-b68e-9c2b4c1a7a04', 'RUNNER')
    ON CONFLICT (account_id, role) DO NOTHING;
  `);

  // 3. Seed Saved Locations for Buyer
  console.log("Seeding saved addresses for buyer...");
  await AppDataSource.query(`
    INSERT INTO saved_locations (id, account_id, campus_id, label, address_text, location, is_default)
    VALUES 
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7e01',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7a02',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01',
        'Hostel Room',
        'Room 14, Suleiman Hall, Samaru Campus',
        ST_GeomFromText('POINT(7.647 11.155)', 4326),
        TRUE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7e02',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7a02',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01',
        'Faculty',
        'Department of Computer Science, ABU Samaru',
        ST_GeomFromText('POINT(7.645 11.153)', 4326),
        FALSE
      )
    ON CONFLICT DO NOTHING;
  `);

  // 4. Seed Runner Profile & Active Presence
  console.log("Seeding runner profile and presence on campus...");
  await AppDataSource.query(`
    INSERT INTO runner_profiles (id, account_id, campus_id, vehicle_type, is_verified, is_gas_eligible, student_id_url, status)
    VALUES (
      '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7f01',
      '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7a04',
      '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01',
      'BICYCLE',
      TRUE,
      FALSE,
      'https://cdn.quickerrand.app/runners/student_id.jpg',
      'APPROVED'
    )
    ON CONFLICT (account_id) DO NOTHING;
  `);

  await AppDataSource.query(`
    INSERT INTO runner_presence (runner_id, location, accuracy_meters, is_online, last_seen_at)
    VALUES (
      '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7f01',
      ST_GeomFromText('POINT(7.649 11.152)', 4326),
      5.0,
      TRUE,
      NOW()
    )
    ON CONFLICT (runner_id) DO UPDATE SET is_online = TRUE, last_seen_at = NOW();
  `);

  // 5. Seed Vendors
  console.log("Seeding vendors: Mama Iya (Express) & Samaru Fresh Mart (Manual)...");
  await AppDataSource.query(`
    INSERT INTO vendors (id, owner_id, campus_id, name, slug, category, description, location, address_text, phone, is_verified, is_open, auto_accept_orders)
    VALUES 
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b01',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7a03',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01',
        'Mama Iya Delicacies',
        'mama-iya-delicacies',
        'FOOD_AND_DRINKS',
        'Authentic hot Nigerian student campus meals prepared fresh daily.',
        ST_GeomFromText('POINT(7.649 11.152)', 4326),
        'Food Court, Suleiman Hall, Samaru Campus',
        '+2348022223333',
        TRUE,
        TRUE,
        TRUE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b02',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7a03',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01',
        'Samaru Fresh Mart',
        'samaru-fresh-mart',
        'GROCERIES_AND_SHOPS',
        'Groceries, provisions, toiletries and everyday student study essentials.',
        ST_GeomFromText('POINT(7.648 11.151)', 4326),
        'Commercial Hub, Behind Ribadu Hall, Samaru Campus',
        '+2348022224444',
        TRUE,
        TRUE,
        FALSE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b03',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7a03',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01',
        'WellCare Campus Pharmacy',
        'wellcare-campus-pharmacy',
        'PHARMACY',
        'Everyday health, personal care and first aid from a verified campus pharmacy.',
        ST_GeomFromText('POINT(7.646 11.156)', 4326),
        'North Gate Commercial Complex, Samaru Campus',
        '+2348022225555',
        TRUE,
        TRUE,
        FALSE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b04',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7a03',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01',
        'Green Cross Health',
        'green-cross-health',
        'PHARMACY',
        'A verified neighbourhood pharmacy for wellness and personal care essentials.',
        ST_GeomFromText('POINT(7.652 11.150)', 4326),
        'Samaru Market, Samaru Campus',
        '+2348022226666',
        TRUE,
        TRUE,
        FALSE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b05',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7a03',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01',
        'Unity Care Pharmacy',
        'unity-care-pharmacy',
        'PHARMACY',
        'First aid and everyday wellness products from a verified pharmacy team.',
        ST_GeomFromText('POINT(7.648 11.153)', 4326),
        'Main Campus Health Complex, Samaru Campus',
        '+2348022227777',
        TRUE,
        FALSE,
        FALSE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b06',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7a03',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01',
        'Samaru Gas Station Refill',
        'samaru-gas',
        'COOKING_GAS',
        'Certified campus cooking gas refill and cylinder safety station.',
        ST_GeomFromText('POINT(7.6450 11.1460)', 4326),
        'Samaru Outskirts, Beside Main Gate, ABU Samaru',
        '+2348029943321',
        TRUE,
        TRUE,
        FALSE
      )
    ON CONFLICT (slug) DO NOTHING;
  `);

  // Seeded demo stores/runner are pre-approved (columns from migration 1730480000010). Gas is never granted.
  await AppDataSource.query(`UPDATE vendors SET status = 'APPROVED' WHERE is_verified = TRUE AND status = 'PENDING'`);
  await AppDataSource.query(`
    UPDATE runner_profiles
       SET eligible_services = ARRAY['FOOD_AND_DRINKS','GROCERIES','SEND_PACKAGE','CUSTOM_ERRAND']
     WHERE status = 'APPROVED' AND eligible_services = '{}'
  `);

  // 6. Seed Catalog Items & Options
  console.log("Seeding menu items, portions, and protein options...");
  await AppDataSource.query(`
    INSERT INTO catalog_items (id, vendor_id, name, description, price_kobo, stock, reserved_stock, is_available)
    VALUES 
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7c01',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b01',
        'Jollof Rice Special',
        'Smoky Nigerian firewood jollof rice served with fried plantain and salad.',
        250000,
        50,
        0,
        TRUE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7c02',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b01',
        'Fried Rice & Chicken',
        'Seasoned veggie fried rice served with crispy fried drumstick.',
        280000,
        35,
        0,
        TRUE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7c03',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b01',
        'Cold Zobo Drink 50cl',
        'Fresh hibiscus drink infused with natural ginger and pineapple cloves.',
        50000,
        100,
        0,
        TRUE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7c04',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b01',
        'Yam Porridge with Fish',
        'Soft pottage yam cooked in pepper sauce with dried catfish flakes.',
        220000,
        25,
        0,
        TRUE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7c05',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b02',
        'Golden Penny Spaghetti 500g',
        'Quick cook wheat spaghetti pasta pack.',
        90000,
        80,
        0,
        TRUE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7c06',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b02',
        'Peak Milk Powder 400g Tin',
        'Full cream instant milk powder.',
        230000,
        40,
        0,
        TRUE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7c07',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b02',
        'Nestle Milo 500g Tin',
        'Malted chocolate energy food drink.',
        260000,
        30,
        0,
        TRUE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7c11',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b03',
        'Paracetamol 500 mg',
        'Permitted OTC pain relief, 10 tablet pack. Use only as directed.',
        80000,
        100,
        0,
        TRUE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7c12',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b03',
        'Oral rehydration salts',
        'WHO-formula electrolyte sachets, pack of five.',
        125000,
        80,
        0,
        TRUE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7c13',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b03',
        'Gentle body wash',
        'Fragrance-light daily cleanser, 400 ml.',
        345000,
        50,
        0,
        TRUE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7c14',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b03',
        'Sanitary pads',
        'Soft, individually wrapped pads, pack of ten.',
        190000,
        60,
        0,
        TRUE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7c15',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b03',
        'Compact first aid kit',
        'Dressings, wipes, tape and disposable gloves in a small pouch.',
        720000,
        40,
        0,
        TRUE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7c16',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b03',
        'Digital thermometer',
        'Easy-read personal thermometer with protective case.',
        480000,
        0,
        0,
        FALSE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7c17',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b03',
        'Vitamin C tablets',
        '30 chewable tablets for everyday wellness support.',
        385000,
        75,
        0,
        TRUE
      ),
      (
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7c18',
        '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b03',
        'Soft sleep mask',
        'Light-blocking adjustable mask for rest and travel.',
        260000,
        30,
        0,
        TRUE
      )
    ON CONFLICT DO NOTHING;
  `);

  // Option group for Jollof Rice Special
  await AppDataSource.query(`
    INSERT INTO catalog_option_groups (id, catalog_item_id, name, min_selectable, max_selectable)
    VALUES (
      '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d31',
      '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7c01',
      'Choose Protein',
      0,
      2
    )
    ON CONFLICT DO NOTHING;
  `);

  // Options for Jollof Rice Special
  await AppDataSource.query(`
    INSERT INTO catalog_options (id, group_id, name, price_delta_kobo, is_available)
    VALUES 
      ('018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d41', '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d31', 'Fried Beef', 50000, TRUE),
      ('018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d42', '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d31', 'Peppered Chicken', 80000, TRUE),
      ('018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d43', '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d31', 'Boiled Egg', 30000, TRUE)
    ON CONFLICT (id) DO NOTHING;
  `);

  // Operating hours for Stores, Pharmacies & Gas Refill (Monday - Sunday 08:00 - 21:00)
  for (const vId of [
    '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b01',
    '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b02',
    '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b03',
    '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b04',
    '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b05',
    '018f2d5e-8b1a-7b29-b68e-9c2b4c1a7b06',
  ]) {
    for (let day = 0; day <= 6; day++) {
      await AppDataSource.query(`
        INSERT INTO vendor_hours (vendor_id, day_of_week, open_time, close_time, is_closed)
        VALUES ('${vId}', ${day}, '08:00:00', '21:00:00', FALSE)
        ON CONFLICT DO NOTHING;
      `);
    }
  }

  console.log("========================================================================");
  console.log("SEEDING COMPLETED SUCCESSFULLY!");
  console.log("------------------------------------------------------------------------");
  console.log("TEST CREDENTIALS:");
  console.log(
    createdAdmin.length > 0
      ? `  • Super Admin:  admin@quickerrand.app  / ${adminPassword}   (shown once; store it now)`
      : "  • Super Admin:  admin@quickerrand.app  (already existed; password unchanged)",
  );
  console.log("  • Buyer:        buyer@quickerrand.app  / Password123!");
  console.log("  • Vendor Owner: vendor@quickerrand.app / Password123!");
  console.log("  • Runner:       runner@quickerrand.app / Password123!");
  console.log("------------------------------------------------------------------------");
  console.log("STORES SEEDED:");
  console.log("  • Mama Iya Delicacies (Food & Drinks - Express Checkout Enabled)");
  console.log("  • Samaru Fresh Mart   (Groceries & Shops - Manual Confirmation)");
  console.log("========================================================================");

  await AppDataSource.destroy();
}

if (require.main === module) {
  runDevSeed().catch((err) => {
    console.error("Fatal error during seeding:", err);
    process.exit(1);
  });
}
