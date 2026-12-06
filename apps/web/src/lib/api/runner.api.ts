import { apiClient } from "./api-client";

export interface OnboardRunnerInputDto {
  campusId: string;
  vehicleType: "WALKER" | "BICYCLE" | "MOTORCYCLE" | "CAR";
  studentIdUrl: string;
  nationalIdUrl?: string;
}

export interface RunnerProfileDto {
  id: string;
  accountId: string;
  campusId: string;
  vehicleType: string;
  isGasEligible: boolean;
  status: "PENDING_REVIEW" | "APPROVED" | "REJECTED" | "SUSPENDED";
  account?: {
    id: string;
    email: string;
    fullName?: string;
    phone?: string;
  };
  createdAt: string;
  updatedAt: string;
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

  async getMyOffers(): Promise<any[]> {
    return apiClient<any[]>("/dispatch/offers/me");
  },

  async getMyActiveAssignment(): Promise<any> {
    return apiClient<any>("/dispatch/assignments/me");
  },

  async claimOffer(offerId: string): Promise<any> {
    return apiClient<any>(`/dispatch/offers/${offerId}/claim`, {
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

  async getFulfillmentJob(orderId: string): Promise<any> {
    return apiClient<any>(`/dispatch/orders/${orderId}/job`);
  },
};
