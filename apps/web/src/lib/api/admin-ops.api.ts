import { apiClient } from "./api-client";
import { toPage, type AdminReason, type Page } from "./admin.api";

/** GET /admin/overview — live KPIs for today (Africa/Lagos day) plus queue sizes. */
export interface AdminOverviewDto {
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
}

export interface AdminDispatchJobDto {
  id: string;
  orderId: string;
  orderNumber?: string;
  status: string;
  serviceType?: string;
  wave?: number;
  needsSupport?: boolean;
  stuck?: boolean;
  runnerId?: string | null;
  runnerName?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface FinanceSummaryDto {
  capturedKobo: number;
  refundedKobo: number;
  runnerPayableKobo: number;
  vendorPayableKobo: number;
  platformRevenueKobo: number;
  taxPayableKobo: number;
  unreconciledCount: number;
  openDisputes: number;
  payoutsEnabled: boolean;
}

export interface ReconciliationItemDto {
  id: string;
  type?: string;
  reference?: string;
  description?: string;
  amountKobo?: number;
  status: "OPEN" | "RESOLVED";
  createdAt: string;
}

export type PayoutStatus = "PENDING" | "HELD" | "PROCESSING" | "PAID" | "FAILED" | "REVERSED";

export interface PayoutDto {
  id: string;
  amountKobo: number;
  status: PayoutStatus;
  beneficiaryType?: "RUNNER" | "VENDOR";
  beneficiaryName?: string;
  scheduledFor?: string | null;
  paidAt?: string | null;
  failureReason?: string | null;
}

export interface PayoutBatchDto {
  id: string;
  status: string;
  totalKobo?: number;
  payoutCount?: number;
  createdBy: string;
  approvedBy?: string | null;
  createdAt: string;
}

export interface DisputeDto {
  id: string;
  orderId?: string;
  orderNumber?: string;
  amountKobo?: number;
  status: string;
  reason?: string;
  dueBy?: string | null;
  createdAt: string;
}

const json = (body: unknown) => JSON.stringify(body);
const qs = (params: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const adminOpsApi = {
  getOverview: () => apiClient<AdminOverviewDto>("/admin/overview"),

  async listDispatchJobs(filter: { status?: string; stuck?: boolean } = {}): Promise<Page<AdminDispatchJobDto>> {
    return toPage(await apiClient<Page<AdminDispatchJobDto>>(`/admin/dispatch/jobs${qs({ status: filter.status, stuck: filter.stuck ? "true" : undefined })}`));
  },
  retryDispatchJob: (id: string, reason: AdminReason) =>
    apiClient<AdminDispatchJobDto>(`/admin/dispatch/jobs/${id}/retry`, { method: "POST", body: json(reason) }),
  reassignDispatchJob: (id: string, runnerId: string | undefined, reason: AdminReason) =>
    apiClient<AdminDispatchJobDto>(`/admin/dispatch/jobs/${id}/reassign`, { method: "POST", body: json({ ...(runnerId ? { runnerId } : {}), ...reason }) }),

  getFinanceSummary: () => apiClient<FinanceSummaryDto>("/admin/finance/summary"),

  async listReconciliation(status: "OPEN" | "RESOLVED" = "OPEN"): Promise<Page<ReconciliationItemDto>> {
    return toPage(await apiClient<Page<ReconciliationItemDto>>(`/admin/finance/reconciliation${qs({ status })}`));
  },
  resolveReconciliation: (id: string, reason: AdminReason) =>
    apiClient<ReconciliationItemDto>(`/admin/finance/reconciliation/${id}/resolve`, { method: "POST", body: json(reason) }),

  async listPayouts(status = ""): Promise<Page<PayoutDto>> {
    return toPage(await apiClient<Page<PayoutDto>>(`/admin/payouts${qs({ status })}`));
  },
  holdPayout: (id: string, reason: AdminReason) => apiClient<PayoutDto>(`/admin/payouts/${id}/hold`, { method: "POST", body: json(reason) }),
  releasePayout: (id: string, reason: AdminReason) => apiClient<PayoutDto>(`/admin/payouts/${id}/release`, { method: "POST", body: json(reason) }),

  // GET /admin/payouts/batches is not in the contract yet; the approver needs it to see another admin's batch.
  async listPayoutBatches(): Promise<Page<PayoutBatchDto>> {
    return toPage(await apiClient<Page<PayoutBatchDto>>("/admin/payouts/batches"));
  },
  createPayoutBatch: (reason: AdminReason) => apiClient<PayoutBatchDto>("/admin/payouts/batches", { method: "POST", body: json(reason) }),
  approvePayoutBatch: (id: string, reason: AdminReason) =>
    apiClient<PayoutBatchDto>(`/admin/payouts/batches/${id}/approve`, { method: "POST", body: json(reason) }),

  async listDisputes(): Promise<Page<DisputeDto>> {
    return toPage(await apiClient<Page<DisputeDto>>("/admin/disputes"));
  },
  resolveDispute: (id: string, outcome: "ACCEPTED" | "CONTESTED", evidenceNote: string, reason: AdminReason) =>
    apiClient<DisputeDto>(`/admin/disputes/${id}/resolve`, { method: "POST", body: json({ outcome, evidenceNote: evidenceNote || reason.note }) }),
};
