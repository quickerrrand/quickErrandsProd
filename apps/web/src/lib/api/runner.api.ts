import { apiClient } from "./api-client";

export interface OnboardRunnerInputDto {
  campusId: string;
  vehicleType: "WALKER" | "BICYCLE" | "MOTORCYCLE" | "CAR";
  studentIdUrl: string;
  nationalIdUrl?: string;
}

/**
 * Converts a browser-selected identity filename into the private storage key
 * accepted by runner onboarding. This deliberately produces a storage ref,
 * never a data URL or a public asset URL.
 */
export function toPrivateRunnerSubmissionRef(fileName: string): string {
  const baseName = fileName.split(/[\\/]/).pop() || "identity-document";
  const safeFileName = baseName
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 96)
    .toLowerCase();

  return `runners/submissions/${safeFileName || "identity-document"}`;
}

export interface RunnerProfileDto {
  id: string;
  accountId: string;
  campusId: string;
  vehicleType: string;
  isGasEligible: boolean;
  /** Per-service eligibility granted by an admin; absent/empty means none. */
  eligibleServices?: string[];
  gasEligibilityExpiresAt?: string | null;
  status: "PENDING_REVIEW" | "APPROVED" | "REJECTED" | "SUSPENDED";
  account?: {
    id: string;
    email: string;
    fullName?: string;
    phone?: string;
  };
  createdAt: string;
  updatedAt: string;
  presence?: {
    isOnline: boolean;
  };
}

export type DispatchJobStatus =
  | "DISPATCH_PENDING"
  | "SEARCHING_RUNNER"
  | "RUNNER_ASSIGNED"
  | "ARRIVED_AT_PICKUP"
  | "PICKED_UP"
  | "ARRIVED_AT_DROPOFF"
  | "DELIVERED"
  | "FAILED";

export interface RunnerDispatchOrderDto {
  id?: string;
  orderNumber?: string;
  vendor?: { name?: string };
  buyer?: { fullName?: string; phone?: string };
  pickupAddressText?: string;
  dropoffAddressText?: string;
  deliveryFeeKobo?: number;
  serviceType?: string;
}

export interface RunnerDispatchJobDto {
  id: string;
  orderId: string;
  status: DispatchJobStatus;
  order?: RunnerDispatchOrderDto;
}

export interface RunnerDispatchOfferDto {
  id: string;
  jobId: string;
  status: "OFFERED" | "ACCEPTED" | "REJECTED" | "EXPIRED";
  expiresAt?: string;
  /** Runner pay computed by the server; offers without it must not be shown. */
  estimatedEarningsKobo?: number;
  pickupLandmark?: string;
  distanceMeters?: number;
  job: RunnerDispatchJobDto;
}

export interface RunnerAssignmentDto {
  id: string;
  jobId: string;
  runnerId: string;
  status: "PROVISIONAL" | "ACCEPTED" | "COMPLETED" | "UNASSIGNED";
  job: RunnerDispatchJobDto;
}

export interface ClaimOfferResponseDto {
  assignment: Omit<RunnerAssignmentDto, "job">;
  job: RunnerDispatchJobDto;
}

export interface UpdateRunnerLocationDto {
  latitude: number;
  longitude: number;
  heading?: number;
  speed?: number;
}

export const runnerApi = {
  async onboardRunner(dto: OnboardRunnerInputDto): Promise<RunnerProfileDto> {
    return apiClient<RunnerProfileDto>("/runners/onboard", {
      method: "POST",
      body: JSON.stringify(dto),
    });
  },

  async getMyProfile(): Promise<RunnerProfileDto> {
    return apiClient<RunnerProfileDto>("/runners/me/profile");
  },

  async toggleShiftStatus(isOnline: boolean): Promise<{ isOnline: boolean }> {
    return apiClient<{ isOnline: boolean }>("/runners/me/status", {
      method: "PATCH",
      body: JSON.stringify({ isOnline }),
    });
  },

  async updateLocation(dto: UpdateRunnerLocationDto): Promise<{ success: boolean }> {
    return apiClient<{ success: boolean }>("/runners/me/location", {
      method: "POST",
      body: JSON.stringify(dto),
    });
  },

  async getMyOffers(): Promise<RunnerDispatchOfferDto[]> {
    return apiClient<RunnerDispatchOfferDto[]>("/dispatch/offers/me");
  },

  async getMyActiveAssignment(): Promise<RunnerAssignmentDto | null> {
    return apiClient<RunnerAssignmentDto | null>("/dispatch/assignments/me");
  },

  /** All of the runner's active assignments (accepts the legacy single-object response). */
  async getMyActiveAssignments(): Promise<RunnerAssignmentDto[]> {
    const res = await apiClient<RunnerAssignmentDto | RunnerAssignmentDto[] | null>("/dispatch/assignments/me");
    return Array.isArray(res) ? res : res ? [res] : [];
  },

  declineOffer(offerId: string): Promise<void> {
    return apiClient<void>(`/dispatch/offers/${offerId}/decline`, { method: "POST" });
  },

  async claimOffer(offerId: string): Promise<ClaimOfferResponseDto> {
    return apiClient<ClaimOfferResponseDto>(`/dispatch/offers/${offerId}/claim`, {
      method: "POST",
    });
  },

  async verifyPickupPin(jobId: string, pin: string): Promise<{ success: boolean }> {
    return apiClient<{ success: boolean }>(`/dispatch/jobs/${jobId}/verify-pickup`, {
      method: "POST",
      body: JSON.stringify({ pin }),
    });
  },

  async verifyDeliveryPin(jobId: string, pin: string): Promise<{ success: boolean }> {
    return apiClient<{ success: boolean }>(`/dispatch/jobs/${jobId}/verify-delivery`, {
      method: "POST",
      body: JSON.stringify({ pin }),
    });
  },

  async getFulfillmentJob(orderId: string): Promise<RunnerDispatchJobDto> {
    return apiClient<RunnerDispatchJobDto>(`/dispatch/orders/${orderId}/job`);
  },
};
