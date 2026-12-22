import { apiClient } from "./api-client";

export type ServiceType =
  | "FOOD_AND_DRINKS"
  | "GROCERIES_AND_SHOPS"
  | "SEND_PACKAGE"
  | "CUSTOM_ERRAND"
  | "COOKING_GAS"
  | "LAUNDRY"
  | "PHARMACY";

export interface ServiceAvailabilityDto {
  serviceType: ServiceType;
  enabled: boolean;
  reason?: string | null;
}

export const servicesApi = {
  /** Server-controlled switch per service; disabled services must offer no order path. */
  availability(): Promise<ServiceAvailabilityDto[]> {
    return apiClient<ServiceAvailabilityDto[]>("/services/availability");
  },
};
