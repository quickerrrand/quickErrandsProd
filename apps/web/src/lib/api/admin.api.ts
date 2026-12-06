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
  ): Promise<RunnerProfileDto> {
    return apiClient<RunnerProfileDto>(`/admin/runners/${runnerId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
  },

  async setRunnerGasEligibility(runnerId: string, isEligible: boolean): Promise<RunnerProfileDto> {
    return apiClient<RunnerProfileDto>(`/admin/runners/${runnerId}/gas-eligibility`, {
      method: "PATCH",
      body: JSON.stringify({ isEligible }),
    });
  },
};
