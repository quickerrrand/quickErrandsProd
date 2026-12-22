import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DataSource } from "typeorm";
import { randomUUID } from "node:crypto";
import { grantSuperAdmin, isProductionTarget } from "../src/scripts/admin-grant";

describe("admin:grant", () => {
  it("treats production env or a non-local database as production", () => {
    expect(isProductionTarget({ NODE_ENV: "production" })).toBe(true);
    expect(isProductionTarget({ DB_HOST: "db.prod.internal" })).toBe(true);
    expect(isProductionTarget({ DATABASE_URL: "postgres://u:p@prod.example.com/db" })).toBe(true);
    expect(isProductionTarget({ DB_HOST: "localhost" })).toBe(false);
  });

  describe("real DB", () => {
    let ds: DataSource;
    beforeAll(async () => {
      ds = new DataSource({
        type: "postgres", host: process.env.DB_HOST, port: Number(process.env.DB_PORT), username: process.env.DB_USER,
        password: process.env.DB_PASSWORD, database: process.env.F_TEST_DB ?? process.env.DB_NAME,
      });
      await ds.initialize();
    });
    afterAll(async () => { if (ds?.isInitialized) await ds.destroy(); });

    it("grants once with an audit row, is idempotent and refuses unknown emails", async () => {
      const email = `admin-${randomUUID()}@test.ng`;
      const [{ id }] = await ds.query(`INSERT INTO accounts (email, phone, password_hash, full_name) VALUES ($1, $2, 'x', 'Ops') RETURNING id`, [
        email, `+23490${Math.floor(Math.random() * 1e8).toString().padStart(8, "0")}`,
      ]);
      const first = await grantSuperAdmin(ds, email.toUpperCase(), "Second admin for pricing approval");
      expect(first).toMatchObject({ accountId: id, alreadyAdmin: false, audit: { action: "ADMIN_ROLE_GRANTED", actorRole: "CLI" } });
      expect(await ds.query(`SELECT 1 FROM account_roles WHERE account_id = $1 AND role = 'SUPER_ADMIN'`, [id])).toHaveLength(1);
      await expect(grantSuperAdmin(ds, email, "again")).resolves.toMatchObject({ alreadyAdmin: true, audit: null });
      await expect(grantSuperAdmin(ds, `nobody-${randomUUID()}@test.ng`, "x")).rejects.toThrow(/register first/);
    });
  });
});
