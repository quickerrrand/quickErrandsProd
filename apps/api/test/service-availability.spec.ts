import { afterEach, describe, expect, it } from "vitest";
import { ForbiddenException } from "@nestjs/common";
import { assertServiceEnabled, serviceAvailability } from "../src/modules/orders/service-availability";

describe("service availability", () => {
  afterEach(() => delete process.env.ENABLE_GAS_SERVICE);

  it("lists Laundry as disabled 'Coming later' and gates gas on ENABLE_GAS_SERVICE", () => {
    const by = Object.fromEntries(serviceAvailability().map((s) => [s.serviceType, s]));
    expect(by.LAUNDRY).toEqual({ serviceType: "LAUNDRY", enabled: false, reason: "Coming later" });
    expect(by.COOKING_GAS.enabled).toBe(false);
    process.env.ENABLE_GAS_SERVICE = "true";
    expect(serviceAvailability().find((s) => s.serviceType === "COOKING_GAS")?.enabled).toBe(true);
  });

  it("rejects disabled or unknown services with the SERVICE_DISABLED error code", () => {
    for (const type of ["LAUNDRY", "PHARMACY", "COOKING_GAS", "NOPE"]) {
      try {
        assertServiceEnabled(type);
        throw new Error(`${type} should be rejected`);
      } catch (err) {
        expect(err).toBeInstanceOf(ForbiddenException);
        expect((err as ForbiddenException).getResponse()).toMatchObject({ code: "SERVICE_DISABLED" });
      }
    }
    expect(() => assertServiceEnabled("SEND_PACKAGE")).not.toThrow();
  });
});
