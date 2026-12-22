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
  /** Vendor orders: the runner shows this to the vendor, who enters it to release the order. */
  pickupPin?: string;
  job: RunnerDispatchJobDto;
}

/** What the API actually returns for offers (dispatch.service OfferView). */
interface ApiOfferView {
  offerId: string;
  jobId: string;
  serviceType: string;
  pickupLandmark: string;
  distanceMeters: number;
  estimatedEarningsKobo: number;
  expiresAt: string;
}

/** What the API actually returns for assignments and claims (dispatch.service RunnerJobView). */
interface ApiRunnerJobView {
  assignmentId: string;
  jobId: string;
  orderId: string;
  orderNumber: string;
  jobStatus: DispatchJobStatus;
  serviceType: string;
  pickup: { address: string; vendorName?: string };
  dropoff: { address: string };
  buyer: { firstName: string; phone?: string };
  pickupPin?: string;
}

export function toOfferDto(o: ApiOfferView): RunnerDispatchOfferDto {
  return {
    id: o.offerId,
    jobId: o.jobId,
    status: "OFFERED", // the endpoint lists only open offers
    expiresAt: o.expiresAt,
    estimatedEarningsKobo: o.estimatedEarningsKobo,
    pickupLandmark: o.pickupLandmark,
    distanceMeters: o.distanceMeters,
    job: { id: o.jobId, orderId: "", status: "SEARCHING_RUNNER", order: { serviceType: o.serviceType } },
  };
}

export function toAssignmentDto(v: ApiRunnerJobView): RunnerAssignmentDto {
  return {
    id: v.assignmentId,
    jobId: v.jobId,
    runnerId: "",
    status: "ACCEPTED", // the endpoint lists only accepted, active assignments
    pickupPin: v.pickupPin,
    job: {
      id: v.jobId,
      orderId: v.orderId,
      status: v.jobStatus,
      order: {
        id: v.orderId,
        orderNumber: v.orderNumber,
        serviceType: v.serviceType,
        vendor: v.pickup.vendorName ? { name: v.pickup.vendorName } : undefined,
        pickupAddressText: v.pickup.address,
        dropoffAddressText: v.dropoff.address,
        buyer: { fullName: v.buyer.firstName, phone: v.buyer.phone },
      },
    },
  };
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
    return (await apiClient<ApiOfferView[]>("/dispatch/offers/me")).map(toOfferDto);
  },

  async getMyActiveAssignment(): Promise<RunnerAssignmentDto | null> {
    return apiClient<RunnerAssignmentDto | null>("/dispatch/assignments/me");
  },

  /** All of the runner's active assignments (accepts the legacy single-object response). */
  async getMyActiveAssignments(): Promise<RunnerAssignmentDto[]> {
    const res = await apiClient<ApiRunnerJobView | ApiRunnerJobView[] | null>("/dispatch/assignments/me");
    return (Array.isArray(res) ? res : res ? [res] : []).map(toAssignmentDto);
  },

  declineOffer(offerId: string): Promise<void> {
    return apiClient<void>(`/dispatch/offers/${offerId}/decline`, { method: "POST" });
  },

  async claimOffer(offerId: string): Promise<ClaimOfferResponseDto> {
    const res = await apiClient<{ job: ApiRunnerJobView }>(`/dispatch/offers/${offerId}/claim`, { method: "POST" });
    const { job, ...assignment } = toAssignmentDto(res.job);
    return { assignment, job };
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
