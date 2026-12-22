import { describe, expect, it } from "vitest";
import { validateServiceRequest } from "./service-request-form";

const point = { address: "Amina Hall", landmark: "Amina Hall", coordinates: { lat: 11.15, lng: 7.65 } };
const validRequest = {
  description: "Collect printed notes",
  pickup: point,
  dropoff: { ...point, landmark: "Main Library" },
  accepted: true,
  timing: "asap" as const,
  date: "",
  start: "",
  end: "",
};

describe("validateServiceRequest", () => {
  it("requires the safety acknowledgement", () => {
    expect(validateServiceRequest({ ...validRequest, accepted: false })).toMatch(/safety policy/i);
  });

  it("never accepts a typed location without a picked landmark", () => {
    expect(validateServiceRequest({ ...validRequest, pickup: { address: "somewhere near the gate" } })).toMatch(/pickup landmark/i);
  });

  it("requires an ordered window only for scheduled requests", () => {
    expect(validateServiceRequest({ ...validRequest, timing: "scheduled" })).toMatch(/service window/i);
    expect(
      validateServiceRequest({ ...validRequest, timing: "scheduled", date: "2026-12-23", start: "15:00", end: "14:00" }),
    ).toMatch(/end after/i);
    expect(validateServiceRequest(validRequest)).toBeNull();
  });
});
