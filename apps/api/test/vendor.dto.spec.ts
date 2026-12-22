import { describe, expect, it } from "vitest";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { UpdateVendorHoursDto } from "../src/modules/vendors/dto/vendor.dto";

describe("UpdateVendorHoursDto", () => {
  it("rejects a missing or malformed hours collection before service execution", async () => {
    const missing = await validate(plainToInstance(UpdateVendorHoursDto, {}));
    const malformed = await validate(plainToInstance(UpdateVendorHoursDto, {
      hours: [{ dayOfWeek: 7, openTime: "invalid", closeTime: "25:00" }],
    }));
    const invalidClosedFlag = await validate(plainToInstance(UpdateVendorHoursDto, {
      hours: [{ dayOfWeek: 1, openTime: "08:00", closeTime: "17:00", isClosed: "false" }],
    }));

    expect(missing.length).toBeGreaterThan(0);
    expect(malformed.length).toBeGreaterThan(0);
    expect(invalidClosedFlag.length).toBeGreaterThan(0);
  });
});
