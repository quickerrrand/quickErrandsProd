import { Injectable, Optional, Inject } from "@nestjs/common";
import { DataSource } from "typeorm";
import Redis from "ioredis";
import { readdirSync } from "node:fs";
import * as path from "node:path";
import { countWebhookVerificationFailures } from "./ops-counters";

export interface HealthCheckResult {
  status: "ok" | "degraded" | "error";
  timestamp: string;
  uptimeSeconds: number;
  version: string;
  services: {
    database: "healthy" | "unhealthy";
    redis: "healthy" | "unhealthy";
  };
}

export interface ReadinessResult {
  status: "ready" | "not_ready";
  database: "healthy" | "unhealthy";
  redis: "healthy" | "unhealthy";
  pendingMigrations: number | null;
}

export interface OpsSummary {
  timestamp: string;
  outboxFailed: number;
  outboxPendingOver5m: number;
  jobsSearchingOver10m: number;
  webhookSignatureFailuresLastHour: number | null;
  reconciliationOpen: number | null;
}

const MIGRATIONS_DIR = path.join(__dirname, "../../database/migrations");

/** Timestamps of migration files shipped with this build (works for both ts-node and compiled dist). */
export function shippedMigrationTimestamps(dir = MIGRATIONS_DIR): string[] {
  return readdirSync(dir)
    .filter((f) => /^\d+-.+\.(js|ts)$/.test(f) && !f.endsWith(".d.ts"))
    .map((f) => f.split("-")[0]);
}

@Injectable()
export class HealthService {
  constructor(
    @Optional() private readonly dataSource?: DataSource,
    @Optional() @Inject("REDIS_CLIENT") private readonly redisClient?: Redis,
  ) {}

  async checkHealth(): Promise<HealthCheckResult> {
    let databaseStatus: "healthy" | "unhealthy" = "healthy";
    let redisStatus: "healthy" | "unhealthy" = "healthy";

    if (this.dataSource) {
      try {
        await this.dataSource.query("SELECT 1");
      } catch {
        databaseStatus = "unhealthy";
      }
    }

    if (this.redisClient) {
      try {
        const ping = await this.redisClient.ping();
        if (ping !== "PONG") {
          redisStatus = "unhealthy";
        }
      } catch {
        redisStatus = "unhealthy";
      }
    }

    const overallStatus =
      databaseStatus === "healthy" && redisStatus === "healthy"
        ? "ok"
        : "degraded";

    return {
      status: overallStatus,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      version: process.env.APP_VERSION || "1.0.0",
      services: {
        database: databaseStatus,
        redis: redisStatus,
      },
    };
  }

  /** Readiness for load balancers: DB + Redis reachable and every shipped migration applied. */
  async checkReadiness(): Promise<ReadinessResult> {
    const health = await this.checkHealth();
    let pendingMigrations: number | null = null;
    if (this.dataSource && health.services.database === "healthy") {
      try {
        const rows: Array<{ timestamp: string }> = await this.dataSource.query(`SELECT "timestamp"::text AS "timestamp" FROM "migrations"`);
        const applied = new Set(rows.map((r) => r.timestamp));
        pendingMigrations = shippedMigrationTimestamps().filter((t) => !applied.has(t)).length;
      } catch {
        pendingMigrations = null;
      }
    }
    const ready = health.status === "ok" && pendingMigrations === 0;
    return { status: ready ? "ready" : "not_ready", database: health.services.database, redis: health.services.redis, pendingMigrations };
  }

  /** Counts the on-call alerts key off (docs/operations/monitoring.md). */
  async opsSummary(): Promise<OpsSummary> {
    if (!this.dataSource) throw new Error("Database not configured");
    const count = async (sql: string): Promise<number> => Number((await this.dataSource!.query(sql))[0]?.count ?? 0);
    const [outboxFailed, outboxPendingOver5m, jobsSearchingOver10m] = await Promise.all([
      count(`SELECT COUNT(*) AS count FROM outbox_messages WHERE status = 'FAILED'`),
      count(`SELECT COUNT(*) AS count FROM outbox_messages WHERE status = 'PENDING' AND scheduled_for < NOW() - INTERVAL '5 minutes'`),
      // updated_at approximates "entered SEARCHING_RUNNER": any later change moves the job out of this status.
      count(`SELECT COUNT(*) AS count FROM fulfillment_jobs WHERE status = 'SEARCHING_RUNNER' AND updated_at < NOW() - INTERVAL '10 minutes'`),
    ]);
    let reconciliationOpen: number | null = null;
    const [{ exists }] = await this.dataSource.query(`SELECT to_regclass('public.reconciliation_items') IS NOT NULL AS exists`);
    if (exists) reconciliationOpen = await count(`SELECT COUNT(*) AS count FROM reconciliation_items WHERE status = 'OPEN'`);
    let webhookSignatureFailuresLastHour: number | null = null;
    if (this.redisClient) {
      try {
        webhookSignatureFailuresLastHour = await countWebhookVerificationFailures(this.redisClient);
      } catch {
        webhookSignatureFailuresLastHour = null;
      }
    }
    return { timestamp: new Date().toISOString(), outboxFailed, outboxPendingOver5m, jobsSearchingOver10m, webhookSignatureFailuresLastHour, reconciliationOpen };
  }
}
