import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { DataSource } from "typeorm";
import Redis from "ioredis";
import { StorageService } from "../../common/storage/storage.service";

/**
 * Retention schedule (NDPA data minimisation). Financial records (orders, payments, ledger, payouts,
 * audit logs) are kept for statutory periods and are NOT purged here.
 *
 * | Data                                         | Kept for                                     | Action            |
 * |----------------------------------------------|----------------------------------------------|-------------------|
 * | Runner last-known location (runner_presence) | 30 days after the runner was last online     | row deleted       |
 * | Order chat messages + attachments            | 180 days after the order reached a final state | rows + objects deleted |
 * | Runner identity documents                    | 30 days after rejection or account deletion  | objects deleted, keys cleared |
 * | Vendor compliance documents                  | 30 days after vendor rejection               | objects deleted, list cleared |
 * | Expired, unused checkout quotes              | 7 days after expiry                          | rows deleted      |
 * | OTP codes (Redis)                            | 10 minutes                                   | Redis TTL (no job needed) |
 * | Refresh sessions (Redis)                     | session TTL; dangling set members pruned     | Redis SREM        |
 *
 * Every rule is idempotent and batched (BATCH rows per run); the daily worker run catches up over days.
 */
export const RETENTION_SCHEDULE = {
  runnerLocationDays: 30,
  chatAfterOrderClosedDays: 180,
  identityDocumentsDays: 30,
  vendorDocumentsDays: 30,
  expiredQuoteDays: 7,
} as const;

const BATCH = 500;
const FINAL_ORDER_STATUSES = ["DELIVERED", "CANCELLED", "REJECTED", "EXPIRED"];

@Injectable()
export class RetentionService {
  private readonly logger = new Logger(RetentionService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly storage: StorageService,
    @Optional() @Inject("REDIS_CLIENT") private readonly redis?: Redis,
  ) {}

  /** Runs every rule once and returns the number of records purged per rule. A failing rule does not stop the others. */
  async runOnce(): Promise<Record<string, number>> {
    const rules: Record<string, () => Promise<number>> = {
      runnerLocations: () => this.purgeRunnerLocations(),
      chatMessages: () => this.purgeChatMessages(),
      runnerIdentityDocuments: () => this.purgeRunnerIdentityDocuments(),
      vendorDocuments: () => this.purgeVendorDocuments(),
      expiredQuotes: () => this.purgeExpiredQuotes(),
      sessionSetMembers: () => this.pruneSessionSets(),
    };
    const result: Record<string, number> = {};
    for (const [name, rule] of Object.entries(rules)) {
      try {
        result[name] = await rule();
      } catch (err) {
        this.logger.error(`Retention rule ${name} failed: ${(err as Error).message}`);
        result[name] = -1;
      }
    }
    this.logger.log(`Retention run: ${JSON.stringify(result)}`);
    return result;
  }

  async purgeRunnerLocations(): Promise<number> {
    const rows = await this.dataSource.query(
      `DELETE FROM runner_presence WHERE runner_id IN (
         SELECT runner_id FROM runner_presence
          WHERE is_online = FALSE AND last_seen_at < NOW() - make_interval(days => $1) LIMIT $2)
       RETURNING runner_id`,
      [RETENTION_SCHEDULE.runnerLocationDays, BATCH],
    );
    return rows.length;
  }

  async purgeChatMessages(): Promise<number> {
    const rows: Array<{ id: string; attachment_key: string | null }> = await this.dataSource.query(
      `SELECT m.id, m.attachment_key FROM chat_messages m JOIN orders o ON o.id = m.order_id
        WHERE o.status::text = ANY($1) AND o.updated_at < NOW() - make_interval(days => $2)
        LIMIT $3`,
      [FINAL_ORDER_STATUSES, RETENTION_SCHEDULE.chatAfterOrderClosedDays, BATCH],
    );
    const deletable = await this.withObjectsDeleted(rows, (r) => (r.attachment_key ? [r.attachment_key] : []));
    if (deletable.length) await this.dataSource.query(`DELETE FROM chat_messages WHERE id = ANY($1)`, [deletable.map((r) => r.id)]);
    return deletable.length;
  }

  async purgeRunnerIdentityDocuments(): Promise<number> {
    const rows: Array<{ id: string; student_id_url: string | null; national_id_url: string | null; gas_eligibility_evidence_key: string | null }> =
      await this.dataSource.query(
        `SELECT r.id, r.student_id_url, r.national_id_url, r.gas_eligibility_evidence_key
           FROM runner_profiles r JOIN accounts a ON a.id = r.account_id
          WHERE (r.student_id_url <> '' OR r.national_id_url IS NOT NULL OR r.gas_eligibility_evidence_key IS NOT NULL)
            AND ((r.status = 'REJECTED' AND r.updated_at < NOW() - make_interval(days => $1))
              OR (a.status = 'DELETED' AND a.deleted_at < NOW() - make_interval(days => $1)))
          LIMIT $2`,
        [RETENTION_SCHEDULE.identityDocumentsDays, BATCH],
      );
    const deletable = await this.withObjectsDeleted(rows, (r) =>
      [r.student_id_url, r.national_id_url, r.gas_eligibility_evidence_key].filter((k): k is string => !!k),
    );
    if (deletable.length) {
      // student_id_url is NOT NULL in the schema, so '' marks "purged".
      await this.dataSource.query(
        `UPDATE runner_profiles SET student_id_url = '', national_id_url = NULL, gas_eligibility_evidence_key = NULL
          WHERE id = ANY($1)`,
        [deletable.map((r) => r.id)],
      );
    }
    return deletable.length;
  }

  async purgeVendorDocuments(): Promise<number> {
    const rows: Array<{ id: string; documents: Array<{ key: string }> }> = await this.dataSource.query(
      `SELECT id, documents FROM vendors
        WHERE status = 'REJECTED' AND updated_at < NOW() - make_interval(days => $1) AND jsonb_array_length(documents) > 0
        LIMIT $2`,
      [RETENTION_SCHEDULE.vendorDocumentsDays, BATCH],
    );
    const deletable = await this.withObjectsDeleted(rows, (r) => (r.documents ?? []).map((d) => d.key).filter(Boolean));
    if (deletable.length) {
      await this.dataSource.query(`UPDATE vendors SET documents = '[]'::jsonb WHERE id = ANY($1)`, [deletable.map((r) => r.id)]);
    }
    return deletable.length;
  }

  async purgeExpiredQuotes(): Promise<number> {
    const rows = await this.dataSource.query(
      `DELETE FROM order_quotes WHERE id IN (
         SELECT q.id FROM order_quotes q
          WHERE q.expires_at < NOW() - make_interval(days => $1)
            AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.quote_id = q.id)
          LIMIT $2)
       RETURNING id`,
      [RETENTION_SCHEDULE.expiredQuoteDays, BATCH],
    );
    return rows.length;
  }

  /** account_sessions:<id> sets keep family ids whose refresh_family key already expired; drop those members. */
  async pruneSessionSets(): Promise<number> {
    if (!this.redis) return 0;
    let pruned = 0;
    let cursor = "0";
    do {
      const [next, keys] = await this.redis.scan(cursor, "MATCH", "account_sessions:*", "COUNT", 200);
      cursor = next;
      for (const key of keys) {
        const accountId = key.slice("account_sessions:".length);
        for (const familyId of await this.redis.smembers(key)) {
          if ((await this.redis.get(`refresh_family:${familyId}`)) !== accountId) {
            pruned += await this.redis.srem(key, familyId);
          }
        }
      }
    } while (cursor !== "0");
    return pruned;
  }

  /** Deletes each row's private objects; rows whose objects could not be deleted are kept for the next run. */
  private async withObjectsDeleted<T>(rows: T[], keysOf: (row: T) => string[]): Promise<T[]> {
    const done: T[] = [];
    for (const row of rows) {
      try {
        // Legacy http(s) URLs are not our bucket keys; there is nothing to delete for them.
        for (const key of keysOf(row).filter((k) => !/^https?:\/\//i.test(k))) await this.storage.deletePrivateObject(key);
        done.push(row);
      } catch (err) {
        this.logger.warn(`Retention could not delete a stored object: ${(err as Error).message}`);
      }
    }
    return done;
  }
}
