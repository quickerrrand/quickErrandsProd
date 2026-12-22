import type { RunnerAssignmentDto, RunnerDispatchOfferDto } from "@/lib/api/runner.api";

export interface RunnerOfferView {
  id: string;
  orderNumber: string;
  serviceType: string;
  pickup: string;
  distanceMeters?: number;
  payKobo: number;
  expiresAt?: string;
}

/**
 * Maps a server offer for display. Returns null (offer hidden) when the server did not
 * provide runner pay or a pickup point — never substitute a default fee or landmark.
 * Drop-off is intentionally not exposed until the offer is accepted.
 */
export function toOfferView(o: RunnerDispatchOfferDto): RunnerOfferView | null {
  if (o.status !== "OFFERED") return null;
  const pay = o.estimatedEarningsKobo;
  const pickup = o.pickupLandmark || o.job?.order?.vendor?.name || o.job?.order?.pickupAddressText;
  if (typeof pay !== "number" || !Number.isInteger(pay) || pay <= 0 || !pickup) return null;
  if (o.expiresAt && new Date(o.expiresAt).getTime() <= Date.now()) return null;
  return {
    id: o.id,
    orderNumber: o.job?.order?.orderNumber || o.job?.orderId?.slice(0, 8) || "—",
    serviceType: o.job?.order?.serviceType || "—",
    pickup,
    distanceMeters: o.distanceMeters,
    payKobo: pay,
    expiresAt: o.expiresAt,
  };
}

export const ACTIVE_JOB_STATUSES = new Set(["RUNNER_ASSIGNED", "ARRIVED_AT_PICKUP", "PICKED_UP", "ARRIVED_AT_DROPOFF"]);

export function isActiveAssignment(a: RunnerAssignmentDto): boolean {
  return a.status !== "COMPLETED" && a.status !== "UNASSIGNED" && ACTIVE_JOB_STATUSES.has(a.job?.status);
}

export function jobStage(status: string): "pickup" | "delivery" | "done" | "other" {
  if (status === "RUNNER_ASSIGNED" || status === "ARRIVED_AT_PICKUP") return "pickup";
  if (status === "PICKED_UP" || status === "ARRIVED_AT_DROPOFF") return "delivery";
  if (status === "DELIVERED") return "done";
  return "other";
}
