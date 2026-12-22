import "reflect-metadata";
import { userInfo } from "node:os";
import type { DataSource } from "typeorm";

/**
 * Grants SUPER_ADMIN to an existing account and writes an audit row in the same transaction.
 *   pnpm --filter @quickerrand/api admin:grant <email> [--note "why"] [--confirm-production]
 * Pricing approval needs two different SUPER_ADMINs, so production needs a second admin; this is the
 * only supported way to create one. Production targets are refused without --confirm-production.
 */
const LOCAL_DB_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "postgres"]);

export function isProductionTarget(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV === "production") return true;
  let host = env.DB_HOST || "localhost";
  if (env.DATABASE_URL) {
    try {
      host = new URL(env.DATABASE_URL).hostname;
    } catch {
      return true;
    }
  }
  return !LOCAL_DB_HOSTS.has(host);
}

export interface GrantResult {
  accountId: string;
  alreadyAdmin: boolean;
  audit: { id: string; action: string; actorRole: string; note: string; createdAt: Date } | null;
}

export async function grantSuperAdmin(ds: DataSource, emailInput: string, note: string): Promise<GrantResult> {
  const email = emailInput.toLowerCase().trim();
  return ds.transaction(async (em) => {
    const [account] = await em.query(`SELECT id, status FROM accounts WHERE email = $1 FOR UPDATE`, [email]);
    if (!account) throw new Error(`No account with email ${email}; the person must register first`);
    if (account.status !== "ACTIVE") throw new Error(`Account is ${account.status}; reactivate it first`);
    const inserted = await em.query(
      `INSERT INTO account_roles (account_id, role) VALUES ($1, 'SUPER_ADMIN') ON CONFLICT (account_id, role) DO NOTHING RETURNING id`,
      [account.id],
    );
    if (inserted.length === 0) return { accountId: account.id, alreadyAdmin: true, audit: null };
    const [audit] = await em.query(
      `INSERT INTO audit_logs (actor_id, actor_role, action, resource_type, resource_id, after_state, reason_code, note)
       VALUES (NULL, 'CLI', 'ADMIN_ROLE_GRANTED', 'ACCOUNT', $1, $2, 'OTHER', $3)
       RETURNING id, action, actor_role AS "actorRole", note, created_at AS "createdAt"`,
      [account.id, JSON.stringify({ role: "SUPER_ADMIN" }), note],
    );
    return { accountId: account.id, alreadyAdmin: false, audit };
  });
}

async function main(argv: string[]): Promise<void> {
  const email = argv.find((a) => !a.startsWith("--"));
  const noteIdx = argv.indexOf("--note");
  const note = (noteIdx >= 0 ? argv[noteIdx + 1] : undefined) ?? `Granted via admin:grant CLI by OS user ${userInfo().username}`;
  if (!email || !email.includes("@")) throw new Error('Usage: admin:grant <email> [--note "reason"] [--confirm-production]');
  if (isProductionTarget() && !argv.includes("--confirm-production")) {
    throw new Error("Refusing to grant SUPER_ADMIN on a production/non-local database without --confirm-production");
  }
  const { AppDataSource } = await import("../database/data-source");
  await AppDataSource.initialize();
  try {
    const result = await grantSuperAdmin(AppDataSource, email, note);
    console.log(result.alreadyAdmin ? `${email} is already a SUPER_ADMIN; nothing changed.` : `Granted SUPER_ADMIN to ${email}.`);
    if (result.audit) console.log("Audit:", JSON.stringify(result.audit));
  } finally {
    await AppDataSource.destroy();
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((err) => {
    console.error((err as Error).message);
    process.exit(1);
  });
}
