import type { QueryRunner } from "typeorm";
import { derivePin, hashPin, newPinNonce } from "../../modules/dispatch/handover-pin";

/**
 * Kept outside migrations/: TypeORM treats every export of a migration file as a migration class.
 * Gives open jobs without a PIN nonce (pre-0010) a nonce + matching hashes; flags them needs_support
 * when no PIN secret is configured.
 */
export async function backfillMissingPinNonces(q: Pick<QueryRunner, "query">): Promise<{ backfilled: number; flagged: number }> {
  const open = `pin_nonce IS NULL AND status NOT IN ('DELIVERED', 'FAILED')`;
  const jobs: Array<{ id: string; order_id: string }> = await q.query(`SELECT id, order_id FROM fulfillment_jobs WHERE ${open}`);
  if (!process.env.PIN_SECRET && !process.env.JWT_SECRET) {
    if (jobs.length) await q.query(`UPDATE fulfillment_jobs SET needs_support = TRUE WHERE id = ANY($1)`, [jobs.map((j) => j.id)]);
    return { backfilled: 0, flagged: jobs.length };
  }
  for (const job of jobs) {
    const nonce = newPinNonce();
    await q.query(
      `UPDATE fulfillment_jobs
          SET pin_nonce = $2, pickup_pin_hash = $3, delivery_pin_hash = $4, pin_attempts = 0, pin_locked_at = NULL
        WHERE id = $1 AND pin_nonce IS NULL`,
      [job.id, nonce, hashPin(job.order_id, derivePin(job.order_id, "pickup", nonce)), hashPin(job.order_id, derivePin(job.order_id, "delivery", nonce))],
    );
  }
  return { backfilled: jobs.length, flagged: 0 };
}

