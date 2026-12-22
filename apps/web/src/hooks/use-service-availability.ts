"use client";

import { servicesApi, type ServiceType } from "@/lib/api/services.api";
import { useResource } from "./use-resource";

const loadAvailability = () => servicesApi.availability();

/**
 * Server-controlled service switches. Gated services fail closed: until the server says
 * they are enabled (or if the call fails), they are unavailable.
 */
export function useServiceAvailability() {
  const { data, error, loading } = useResource(loadAvailability);
  const isEnabled = (serviceType: ServiceType) => data?.find((item) => item.serviceType === serviceType)?.enabled === true;
  return { loading, failed: !!error, isEnabled };
}
