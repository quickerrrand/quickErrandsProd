import { apiClient } from "./api-client";
import type { BackendVendorDto } from "./vendor.api";
import type { RunnerProfileDto } from "./runner.api";

export interface DashboardStatsDto {
  campusesCount: number;
  vendorsCount: number;
  approvedRunnersCount: number;
  onlineRunnersCount: number;
  totalOrdersCount: number;
  deliveredOrdersCount: number;
  totalGmvKobo: number;
}

export interface AuditLogDto {
  id: string;
  actorId?: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  beforeState?: any;
  afterState?: any;
  ipAddress?: string;
  userAgent?: string;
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

export const adminApi = {
  async getDashboardStats(): Promise<DashboardStatsDto> {
    return apiClient<DashboardStatsDto>("/admin/stats");
  },

  async getAuditLogs(page = 1, limit = 20, resourceType?: string): Promise<{ data: AuditLogDto[]; total: number }> {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (resourceType) params.append("resourceType", resourceType);
    return apiClient<{ data: AuditLogDto[]; total: number }>(`/admin/audit-logs?${params.toString()}`);
  },

  async listPendingRunners(): Promise<RunnerProfileDto[]> {
    return apiClient<RunnerProfileDto[]>("/admin/pending/runners");
  },

  async listPendingVendors(): Promise<BackendVendorDto[]> {
    return apiClient<BackendVendorDto[]>("/admin/pending/vendors");
  },

  async verifyVendor(vendorId: string, isVerified: boolean, note?: string): Promise<BackendVendorDto> {
    return apiClient<BackendVendorDto>(`/admin/vendors/${vendorId}/verify`, {
      method: "PATCH",
      body: JSON.stringify({ isVerified, note }),
    });
  },

  async updateRunnerStatus(
    runnerId: string,
    status: "APPROVED" | "REJECTED" | "SUSPENDED" | "PENDING_REVIEW",
    reason?: string,
  ): Promise<RunnerProfileDto> {
    return apiClient<RunnerProfileDto>(`/admin/runners/${runnerId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status, reason }),
    });
  },

  async setRunnerGasEligibility(
    runnerId: string,
    isEligible: boolean,
    reason: string,
  ): Promise<RunnerProfileDto> {
    return apiClient<RunnerProfileDto>(`/admin/runners/${runnerId}/gas-eligibility`, {
      method: "PATCH",
      body: JSON.stringify({ isEligible, reason }),
    });
  },

  async listSupportTickets(limit = 50): Promise<BackendSupportTicketDto[]> {
    return apiClient<BackendSupportTicketDto[]>(`/support/staff/tickets?limit=${limit}`);
  },

  async updateSupportTicket(
    ticketId: string,
    status: BackendSupportTicketDto["status"],
    resolutionNote?: string,
  ): Promise<BackendSupportTicketDto> {
    return apiClient<BackendSupportTicketDto>(`/support/staff/tickets/${ticketId}`, {
      method: "PATCH",
      body: JSON.stringify({ status, resolutionNote }),
    });
  },
};
