import { apiClient } from "./api-client";
import type { BackendVendorDto } from "./vendor.api";
import type { RunnerProfileDto } from "./runner.api";
import type { BackendOrderDto } from "./order.api";

export interface DashboardStatsDto {
  campusesCount: number;
  vendorsCount: number;
  approvedRunnersCount: number;
  onlineRunnersCount: number;
  totalOrdersCount: number;
  deliveredOrdersCount: number;
  totalGmvKobo: number;
}

export interface Page<T> {
  data: T[];
  total: number;
}

/** Accepts either `{data,total}` or a bare array so list screens work against both response styles. */
export function toPage<T>(res: Page<T> | T[] | null | undefined): Page<T> {
  if (!res) return { data: [], total: 0 };
  if (Array.isArray(res)) return { data: res, total: res.length };
  return { data: res.data ?? [], total: res.total ?? res.data?.length ?? 0 };
}

export interface AuditLogDto {
  id: string;
  actorId?: string;
  actorName?: string;
  actorEmail?: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  reasonCode?: string;
  reason?: string;
  note?: string;
  ipAddress?: string;
  createdAt: string;
}

export interface BackendSupportTicketDto {
  id: string;
  creatorId: string;
  orderId?: string;
  category: string;
  subject: string;
  description: string;
  status: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";
  assignedTo?: string;
  resolutionNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserDto {
  id: string;
  email?: string;
  fullName?: string;
  phone?: string;
  role?: string;
  roles?: string[];
  status?: "ACTIVE" | "SUSPENDED" | "DELETED";
  isActive?: boolean;
  createdAt?: string;
}

export type VendorStatus = "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";
export type AdminVendorDto = BackendVendorDto & { status?: VendorStatus };

export type RunnerServiceCode = "FOOD_AND_DRINKS" | "GROCERIES" | "SEND_PACKAGE" | "CUSTOM_ERRAND" | "COOKING_GAS";
export type AdminRunnerDto = RunnerProfileDto & {
  eligibleServices?: RunnerServiceCode[];
  gasEligibilityExpiresAt?: string | null;
};

export interface PricingPolicyInput {
  baseDeliveryFeeKobo: number;
  perStepFeeKobo: number;
  stepMeters: number;
  freeDistanceMeters: number;
  serviceFeeBps: number;
  serviceFeeMinKobo: number;
  serviceFeeMaxKobo: number;
  vendorCommissionBps: number;
  platformDeliveryShareBps: number;
  vatBps: number;
  effectiveAt: string;
}

export interface PricingPolicyDto extends PricingPolicyInput {
  id: string;
  version?: number;
  status?: string;
  createdBy?: string;
  approvedBy?: string | null;
  createdAt?: string;
}

export interface ServiceAvailabilityDto {
  serviceType: string;
  enabled: boolean;
  reason?: string;
}

/** Public: which services the server currently accepts orders/applications for. */
export function getServiceAvailability(): Promise<ServiceAvailabilityDto[]> {
  return apiClient<ServiceAvailabilityDto[]>("/services/availability");
}

/** Every admin mutation carries a reason code and a note (≥ 10 chars) for the server-side audit row. */
export interface AdminReason {
  reasonCode: string;
  note: string;
}

const json = (body: unknown) => JSON.stringify(body);

export const adminApi = {
  getDashboardStats: () => apiClient<DashboardStatsDto>("/admin/stats"),

  async getAuditLogs(page = 1, limit = 20): Promise<Page<AuditLogDto>> {
    return toPage(await apiClient<Page<AuditLogDto>>(`/admin/audit-logs?page=${page}&limit=${Math.min(limit, 100)}`));
  },

  async listUsers(search = "", page = 1, limit = 50): Promise<Page<AdminUserDto>> {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (search) params.set("search", search);
    return toPage(await apiClient<Page<AdminUserDto>>(`/admin/users?${params}`));
  },

  setUserStatus: (id: string, status: "ACTIVE" | "SUSPENDED", reason: AdminReason) =>
    apiClient<AdminUserDto>(`/admin/users/${id}/status`, { method: "PATCH", body: json({ status, ...reason }) }),

  listPendingRunners: () => apiClient<AdminRunnerDto[]>("/admin/pending/runners"),
  listPendingVendors: () => apiClient<AdminVendorDto[]>("/admin/pending/vendors"),

  setVendorStatus: (id: string, status: Exclude<VendorStatus, "PENDING">, reason: AdminReason) =>
    apiClient<AdminVendorDto>(`/admin/vendors/${id}/status`, { method: "PATCH", body: json({ status, ...reason }) }),

  updateRunnerStatus: (id: string, status: "APPROVED" | "REJECTED" | "SUSPENDED", reason: AdminReason) =>
    apiClient<AdminRunnerDto>(`/admin/runners/${id}/status`, {
      method: "PATCH",
      // `reason` kept for the existing DTO; reasonCode/note per contract.
      body: json({ status, reason: reason.note, ...reason }),
    }),

  setRunnerEligibility: (
    id: string,
    services: RunnerServiceCode[],
    gas: { evidenceKey: string; expiresAt: string } | undefined,
    reason: AdminReason,
  ) =>
    apiClient<AdminRunnerDto>(`/admin/runners/${id}/eligibility`, {
      method: "PUT",
      body: json({ services, ...(gas ? { gas } : {}), ...reason }),
    }),

  getRunnerIdentityDocument: (id: string) =>
    apiClient<{ downloadUrl: string; expiresInSeconds: number }>(`/admin/runners/${id}/identity-document`),

  async listOrders(status = "", page = 1, limit = 50): Promise<Page<BackendOrderDto>> {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (status) params.set("status", status);
    return toPage(await apiClient<Page<BackendOrderDto>>(`/admin/orders?${params}`));
  },

  cancelOrder: (id: string, reason: AdminReason) =>
    apiClient<BackendOrderDto>(`/admin/orders/${id}/cancel`, { method: "POST", body: json(reason) }),

  async listPricingPolicies(): Promise<PricingPolicyDto[]> {
    return toPage(await apiClient<Page<PricingPolicyDto> | PricingPolicyDto[]>("/admin/pricing-policies")).data;
  },

  createPricingPolicy: (input: PricingPolicyInput, reason: AdminReason) =>
    apiClient<PricingPolicyDto>("/admin/pricing-policies", { method: "POST", body: json({ ...input, ...reason }) }),

  approvePricingPolicy: (id: string, reason: AdminReason) =>
    apiClient<PricingPolicyDto>(`/admin/pricing-policies/${id}/approve`, { method: "POST", body: json(reason) }),

  getServiceAvailability: () => getServiceAvailability(),

  listSupportTickets: (limit = 50) => apiClient<BackendSupportTicketDto[]>(`/support/staff/tickets?limit=${limit}`),

  updateSupportTicket: (ticketId: string, status: BackendSupportTicketDto["status"], resolutionNote?: string) =>
    apiClient<BackendSupportTicketDto>(`/support/staff/tickets/${ticketId}`, {
      method: "PATCH",
      body: json({ status, resolutionNote }),
    }),
};
