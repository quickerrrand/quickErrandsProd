import { Injectable, Logger, OnApplicationShutdown } from "@nestjs/common";
import { DataSource } from "typeorm";
import { InventorySweeperService } from "./inventory-sweeper.service";
import { DispatchSweeperService } from "./dispatch-sweeper.service";
import { OutboxProcessorService } from "./outbox-processor.service";
import { DispatchService } from "../../dispatch/dispatch.service";
import { ReconciliationService } from "../../payments/reconciliation.service";
import { PayoutsService } from "../../payouts/payouts.service";
import { RetentionService } from "../../retention/retention.service";

const DAY_MS = 24 * 60 * 60 * 1000;

interface Job {
  name: string;
  /** Postgres advisory lock key: only one worker instance runs a job at a time. */
  lockKey: number;
  intervalMs: number;
  run: () => Promise<unknown>;
}

/** Runs background jobs in the worker process only (started from worker.ts, never by the HTTP app). */
@Injectable()
export class WorkerSchedulerService implements OnApplicationShutdown {
  private readonly logger = new Logger(WorkerSchedulerService.name);
  private readonly timers: NodeJS.Timeout[] = [];
  private readonly running = new Set<string>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly inventorySweeper: InventorySweeperService,
    private readonly dispatchSweeper: DispatchSweeperService,
    private readonly outboxProcessor: OutboxProcessorService,
    private readonly dispatchService: DispatchService,
    private readonly reconciliation: ReconciliationService,
    private readonly payouts: PayoutsService,
    private readonly retention: RetentionService,
  ) {}

  start(): void {
    const jobs: Job[] = [
      { name: "outbox", lockKey: 7_301_001, intervalMs: 2_000, run: () => this.outboxProcessor.processPendingMessages() },
      { name: "dispatch-offers", lockKey: 7_301_002, intervalMs: 10_000, run: async () => {
        await this.dispatchSweeper.sweepExpiredOffers();
        await this.dispatchService.redispatchStalledJobs();
      } },
      { name: "inventory-reservations", lockKey: 7_301_003, intervalMs: 30_000, run: () => this.inventorySweeper.sweepExpiredReservations() },
      { name: "retention", lockKey: 7_301_010, intervalMs: DAY_MS, run: () => this.retention.runOnce() },
      { name: "paystack-reconciliation", lockKey: 7_301_011, intervalMs: DAY_MS, run: () => this.reconciliation.runDaily() },
      // Sends transfers only when ENABLE_PAYOUTS=true; otherwise it only re-verifies in-flight ones.
      { name: "payouts", lockKey: 7_301_012, intervalMs: 5 * 60_000, run: () => this.payouts.runPayoutCycle() },
    ];
    for (const job of jobs) {
      this.timers.push(setInterval(() => void this.tick(job), job.intervalMs));
      // Daily jobs also run shortly after boot, so frequent deploys never postpone them indefinitely (all are idempotent).
      if (job.intervalMs >= DAY_MS) this.timers.push(setTimeout(() => void this.tick(job), 60_000));
      this.logger.log(`Scheduled ${job.name} every ${job.intervalMs} ms`);
    }
  }

  /** Runs one job iteration if this process is not already running it and holds the advisory lock. */
  async tick(job: Job): Promise<void> {
    if (this.running.has(job.name)) return;
    this.running.add(job.name);
    const runner = this.dataSource.createQueryRunner();
    try {
      await runner.connect();
      const [{ locked }] = await runner.query("SELECT pg_try_advisory_lock($1) AS locked", [job.lockKey]);
      if (!locked) return;
      try {
        await job.run();
      } finally {
        await runner.query("SELECT pg_advisory_unlock($1)", [job.lockKey]);
      }
    } catch (err: any) {
      this.logger.error(`Job ${job.name} failed: ${err?.message}`, err?.stack);
    } finally {
      await runner.release();
      this.running.delete(job.name);
    }
  }

  onApplicationShutdown(): void {
    this.timers.forEach(clearInterval);
  }
}
