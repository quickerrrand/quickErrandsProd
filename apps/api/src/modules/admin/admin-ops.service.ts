import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import { AdminReason, AdminService, PAID_ORDER_STATUSES, RequestMeta } from "./admin.service";
import { DispatchService } from "../dispatch/dispatch.service";
import { TrackingGateway } from "../dispatch/tracking.gateway";
import { OrderStatus } from "../orders/entities/order.entity";

/** Stuck thresholds (ops runbook): searching too long, or assigned with no progress. */
export const STUCK_SEARCHING_MINUTES = 10;
export const STUCK_ASSIGNED_MINUTES = 30;
const ACTIVE_JOB_STATUSES = ["RUNNER_ASSIGNED", "ARRIVED_AT_PICKUP", "PICKED_UP", "ARRIVED_AT_DROPOFF"];
/** Calendar "today" for KPIs is the operating timezone, not UTC. */
const OPS_TIMEZONE = "Africa/Lagos";

const STUCK_SQL = `(j.needs_support
  OR (j.status = 'SEARCHING_RUNNER' AND j.created_at < NOW() - INTERVAL '${STUCK_SEARCHING_MINUTES} minutes')
  OR (j.status = 'RUNNER_ASSIGNED' AND j.updated_at < NOW() - INTERVAL '${STUCK_ASSIGNED_MINUTES} minutes'))`;

export interface AdminOverview {
  ordersToday: number;
  gmvTodayKobo: number;
  deliveredToday: number;
  cancelledToday: number;
  onlineRunners: number;
  activeJobs: number;
  searchingJobs: number;
  stuckJobs: number;
  openTickets: number;
  pendingVendors: number;
  pendingRunners: number;
  failedOutbox: number;
  currency: "NGN";
}

export interface AdminDispatchJobView {
  id: string;
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  status: string;
  serviceType: string;
  wave: number;
  needsSupport: boolean;
  stuck: boolean;
  runnerId: string | null;
  runnerName: string | null;
  pickupLandmark: string | null;
  dropoffLandmark: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AdminRunnerView {
  id: string;
  accountId: string;
  fullName: string;
  status: string;
  isOnline: boolean;
  eligibleServices: string[];
}

@Injectable()
export class AdminOpsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly adminService: AdminService,
    private readonly dispatchService: DispatchService,
    private readonly trackingGateway?: TrackingGateway,
  ) {}

  async getOverview(): Promise<AdminOverview> {
    const [row] = await this.dataSource.query(
      `WITH bounds AS (SELECT (date_trunc('day', NOW() AT TIME ZONE $1)) AT TIME ZONE $1 AS start_of_day)
       SELECT
         (SELECT COUNT(*) FROM orders, bounds WHERE created_at >= start_of_day) AS orders_today,
         (SELECT COALESCE(SUM(total_kobo), 0) FROM orders, bounds WHERE created_at >= start_of_day AND status::text = ANY($2) AND currency = 'NGN') AS gmv_today,
         (SELECT COUNT(*) FROM orders, bounds WHERE status = 'DELIVERED' AND updated_at >= start_of_day) AS delivered_today,
         (SELECT COUNT(*) FROM orders, bounds WHERE status = 'CANCELLED' AND updated_at >= start_of_day) AS cancelled_today,
         (SELECT COUNT(*) FROM runner_presence WHERE is_online) AS online_runners,
         (SELECT COUNT(*) FROM fulfillment_jobs WHERE status = ANY($3)) AS active_jobs,
         (SELECT COUNT(*) FROM fulfillment_jobs WHERE status = 'SEARCHING_RUNNER') AS searching_jobs,
         (SELECT COUNT(*) FROM fulfillment_jobs j WHERE j.status NOT IN ('DELIVERED','FAILED') AND ${STUCK_SQL}) AS stuck_jobs,
         (SELECT COUNT(*) FROM support_tickets WHERE status IN ('OPEN','IN_PROGRESS')) AS open_tickets,
         (SELECT COUNT(*) FROM vendors WHERE status = 'PENDING') AS pending_vendors,
         (SELECT COUNT(*) FROM runner_profiles WHERE status = 'PENDING_REVIEW') AS pending_runners,
         (SELECT COUNT(*) FROM outbox_messages WHERE status = 'FAILED') AS failed_outbox`,
      [OPS_TIMEZONE, PAID_ORDER_STATUSES, ACTIVE_JOB_STATUSES],
    );
    return {
      ordersToday: Number(row.orders_today),
      gmvTodayKobo: Number(row.gmv_today),
      deliveredToday: Number(row.delivered_today),
      cancelledToday: Number(row.cancelled_today),
      onlineRunners: Number(row.online_runners),
      activeJobs: Number(row.active_jobs),
      searchingJobs: Number(row.searching_jobs),
      stuckJobs: Number(row.stuck_jobs),
      openTickets: Number(row.open_tickets),
      pendingVendors: Number(row.pending_vendors),
      pendingRunners: Number(row.pending_runners),
      failedOutbox: Number(row.failed_outbox),
      currency: "NGN",
    };
  }

  /** Newest first; `stuck` narrows to jobs needing intervention (see STUCK_SQL). */
  async listDispatchJobs(opts: { status?: string; stuck?: boolean; page?: number; limit?: number }): Promise<{ data: AdminDispatchJobView[]; total: number }> {
    const limit = Math.min(Math.max(opts.limit ?? 20, 1), 100);
    const offset = (Math.max(opts.page ?? 1, 1) - 1) * limit;
    const where = ["1=1"];
    const params: unknown[] = [];
    if (opts.status) {
      params.push(opts.status);
      where.push(`j.status = $${params.length}`);
    }
    if (opts.stuck) where.push(`j.status NOT IN ('DELIVERED','FAILED') AND ${STUCK_SQL}`);
    const filter = where.join(" AND ");
    const [{ total }] = await this.dataSource.query(`SELECT COUNT(*) AS total FROM fulfillment_jobs j WHERE ${filter}`, params);
    const rows = await this.dataSource.query(
      `SELECT j.id, j.order_id, j.status, j.wave, j.needs_support, j.created_at, j.updated_at,
              o.order_number, o.status AS order_status, o.service_type, o.pickup_address_text, o.dropoff_address_text,
              rp.id AS runner_id, a.full_name AS runner_name,
              ${STUCK_SQL} AS stuck
         FROM fulfillment_jobs j
         JOIN orders o ON o.id = j.order_id
         LEFT JOIN runner_assignments ra ON ra.job_id = j.id AND ra.status = 'ACCEPTED'
         LEFT JOIN runner_profiles rp ON rp.id = ra.runner_id
         LEFT JOIN accounts a ON a.id = rp.account_id
        WHERE ${filter}
        ORDER BY j.created_at DESC
        LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return {
      total: Number(total),
      data: rows.map((r: any) => ({
        id: r.id,
        orderId: r.order_id,
        orderNumber: r.order_number,
        orderStatus: r.order_status,
        status: r.status,
        serviceType: r.service_type,
        wave: Number(r.wave),
        needsSupport: r.needs_support,
        stuck: r.stuck,
        runnerId: r.runner_id ?? null,
        runnerName: r.runner_name ?? null,
        pickupLandmark: r.pickup_address_text ?? null,
        dropoffLandmark: r.dropoff_address_text ?? null,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
    };
  }

  /** Minimal runner list for the reassign picker; no documents, contact details or location. */
  async listRunners(opts: { status?: string; online?: boolean; page?: number; limit?: number }): Promise<{ data: AdminRunnerView[]; total: number }> {
    const limit = Math.min(Math.max(opts.limit ?? 20, 1), 100);
    const offset = (Math.max(opts.page ?? 1, 1) - 1) * limit;
    const where = ["1=1"];
    const params: unknown[] = [];
    if (opts.status) {
      params.push(opts.status);
      where.push("r.status = $1");
    }
    if (opts.online !== undefined) where.push(opts.online ? "p.is_online = TRUE" : "COALESCE(p.is_online, FALSE) = FALSE");
    const from = `FROM runner_profiles r JOIN accounts a ON a.id = r.account_id LEFT JOIN runner_presence p ON p.runner_id = r.id WHERE ${where.join(" AND ")}`;
    const [{ total }] = await this.dataSource.query(`SELECT COUNT(*) AS total ${from}`, params);
    const rows = await this.dataSource.query(
      `SELECT r.id, r.account_id, a.full_name, r.status, COALESCE(p.is_online, FALSE) AS is_online, r.eligible_services
       ${from} ORDER BY a.full_name LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return {
      total: Number(total),
      data: rows.map((r: any) => ({
        id: r.id,
        accountId: r.account_id,
        fullName: r.full_name,
        status: r.status,
        isOnline: r.is_online,
        eligibleServices: r.eligible_services ?? [],
      })),
    };
  }

  async retryJob(adminId: string, jobId: string, reason: AdminReason, meta: RequestMeta): Promise<{ jobId: string; offersSent: number }> {
    return this.dataSource.transaction(async (em) => {
      const { job, offers } = await this.dispatchService.adminRetryJob(em, jobId);
      await this.adminService.recordAuditLog(em, {
        actorId: adminId,
        actorRole: "SUPER_ADMIN",
        action: "DISPATCH_JOB_RETRIED",
        resourceType: "FULFILLMENT_JOB",
        resourceId: job.id,
        afterState: { wave: job.wave, offersSent: offers.length },
        reason,
        meta,
      });
      return { jobId: job.id, offersSent: offers.length };
    });
  }

  async reassignJob(
    adminId: string,
    jobId: string,
    runnerId: string | undefined,
    reason: AdminReason,
    meta: RequestMeta,
  ): Promise<{ jobId: string; offersSent: number; releasedRunnerId: string | null }> {
    const result = await this.dataSource.transaction(async (em) => {
      const r = await this.dispatchService.adminReassignJob(em, jobId, runnerId);
      await this.adminService.recordAuditLog(em, {
        actorId: adminId,
        actorRole: "SUPER_ADMIN",
        action: "DISPATCH_JOB_REASSIGNED",
        resourceType: "FULFILLMENT_JOB",
        resourceId: r.job.id,
        beforeState: { runnerId: r.releasedRunnerId },
        afterState: { directRunnerId: runnerId ?? null, offersSent: r.offers.length, wave: r.job.wave },
        reason,
        meta,
      });
      return r;
    });
    // After commit: the released runner stops receiving the order's live updates; the buyer sees the change.
    if (result.releasedAccountId) this.trackingGateway?.evictFromOrder(result.job.orderId, result.releasedAccountId);
    this.trackingGateway?.broadcastOrderStatus(result.job.orderId, OrderStatus.READY_FOR_PICKUP, "Finding you a new runner");
    return { jobId: result.job.id, offersSent: result.offers.length, releasedRunnerId: result.releasedRunnerId };
  }
}
