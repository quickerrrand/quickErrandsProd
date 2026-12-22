import { describe, expect, it } from "vitest";
import { ageOn, isNigerianMobile } from "./phone";

describe("isNigerianMobile", () => {
  it.each(["08031234567", "+2348031234567", "2347011234567", "0903 123 4567"])("accepts %s", (phone) => {
    expect(isNigerianMobile(phone)).toBe(true);
  });
  it.each(["", "12345", "+14155550100", "0603123456", "080312345678"])("rejects %s", (phone) => {
    expect(isNigerianMobile(phone)).toBe(false);
  });
});

describe("ageOn", () => {
  const today = new Date(2026, 11, 22);
  it("counts a birthday today as a full year", () => expect(ageOn("2008-12-22", today)).toBe(18));
  it("is one less the day before the birthday", () => expect(ageOn("2008-12-23", today)).toBe(17));
  it("returns NaN for malformed input", () => expect(ageOn("bad", today)).toBeNaN());
});
