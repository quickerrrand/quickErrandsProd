import { describe, expect, it } from "vitest";
import { toAssignmentDto, toOfferDto } from "./runner.api";

// Shapes copied from apps/api dispatch.service OfferView / RunnerJobView.
describe("runner API mapping", () => {
  it("maps an API offer onto the offer the runner UI reads", () => {
    const dto = toOfferDto({ offerId: "o1", jobId: "j1", serviceType: "FOOD_AND_DRINKS", pickupLandmark: "Food Court", distanceMeters: 300, estimatedEarningsKobo: 40000, expiresAt: "2030-01-01T00:00:00Z" });
    expect(dto).toMatchObject({ id: "o1", jobId: "j1", status: "OFFERED", estimatedEarningsKobo: 40000, pickupLandmark: "Food Court" });
  });

  it("maps an API assignment, keeping the vendor pickup PIN and job status", () => {
    const dto = toAssignmentDto({
      assignmentId: "a1", jobId: "j1", orderId: "ord1", orderNumber: "QE-1", jobStatus: "RUNNER_ASSIGNED", serviceType: "FOOD_AND_DRINKS",
      pickup: { address: "Food Court", vendorName: "Kitchen" }, dropoff: { address: "Hall 2" }, buyer: { firstName: "Ada" }, pickupPin: "1234",
    });
    expect(dto).toMatchObject({ id: "a1", status: "ACCEPTED", pickupPin: "1234", job: { status: "RUNNER_ASSIGNED", orderId: "ord1", order: { orderNumber: "QE-1", vendor: { name: "Kitchen" }, dropoffAddressText: "Hall 2" } } });
  });
});
