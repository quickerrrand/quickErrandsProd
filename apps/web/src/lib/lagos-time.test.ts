import { describe, expect, it } from "vitest";
import { greetingFor, lagosIso, lagosNow } from "./lagos-time";

describe("lagos time", () => {
  it("builds ISO instants with an explicit +01:00 offset", () => {
    expect(lagosIso("2026-12-22", "14:30")).toBe("2026-12-22T14:30:00+01:00");
    expect(new Date(lagosIso("2026-12-22", "00:30")).toISOString()).toBe("2026-12-21T23:30:00.000Z");
    expect(() => lagosIso("22/12/2026", "2pm")).toThrow();
  });
  it("reads the Lagos calendar date across UTC midnight", () => {
    expect(lagosNow(new Date("2026-12-21T23:30:00Z"))).toEqual({ date: "2026-12-22", time: "00:30" });
  });
  it("greets by local hour", () => {
    expect(greetingFor(new Date(2026, 0, 1, 9))).toBe("Good morning");
    expect(greetingFor(new Date(2026, 0, 1, 13))).toBe("Good afternoon");
    expect(greetingFor(new Date(2026, 0, 1, 20))).toBe("Good evening");
  });
});
