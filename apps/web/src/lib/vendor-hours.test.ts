import { describe, expect, it } from "vitest";
import { hoursToday, isOpenNow } from "./vendor-hours";

// 2026-12-22 is a Tuesday (dayOfWeek 2); Lagos is UTC+1.
const at = (utc: string) => new Date(`2026-12-22T${utc}:00Z`);
const hours = [{ dayOfWeek: 2, openTime: "08:00", closeTime: "20:00", isClosed: false }];

describe("vendor hours", () => {
  it("uses Lagos time", () => {
    expect(isOpenNow(hours, at("06:59"))).toBe(false); // 07:59 WAT
    expect(isOpenNow(hours, at("07:00"))).toBe(true); // 08:00 WAT
    expect(isOpenNow(hours, at("19:00"))).toBe(false); // 20:00 WAT
  });
  it("handles overnight windows", () => {
    const late = [{ dayOfWeek: 2, openTime: "18:00", closeTime: "02:00", isClosed: false }];
    expect(isOpenNow(late, at("22:00"))).toBe(true);
    expect(isOpenNow(late, at("12:00"))).toBe(false);
  });
  it("treats a missing day as closed and unknown hours as unknown", () => {
    expect(isOpenNow([{ ...hours[0], dayOfWeek: 3 }], at("10:00"))).toBe(false);
    expect(isOpenNow([], at("10:00"))).toBeNull();
    expect(hoursToday(hours, at("10:00"))).toBe("08:00–20:00 WAT");
  });
});
