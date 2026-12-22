import { describe, expect, it, vi } from "vitest";
import { createCorsOriginValidator, parseAllowedOrigins } from "../src/config/cors.policy";

describe("CORS origin policy", () => {
  it("uses explicit origins in production and rejects wildcards", () => {
    expect(parseAllowedOrigins("https://app.quickerrand.ng, https://admin.quickerrand.ng", "production"))
      .toEqual(["https://app.quickerrand.ng", "https://admin.quickerrand.ng"]);
    expect(() => parseAllowedOrigins(undefined, "production")).toThrow("CORS_ORIGIN");
    expect(() => parseAllowedOrigins("*", "production")).toThrow("must not include '*'");
    expect(() => parseAllowedOrigins("http://app.quickerrand.ng", "production")).toThrow("HTTPS");
    expect(() => parseAllowedOrigins("https://app.quickerrand.ng/path", "production")).toThrow("exact HTTPS");
  });

  it("permits only configured browser origins while allowing origin-less health probes", () => {
    const origin = createCorsOriginValidator(["https://app.quickerrand.ng"]);
    const allowed = vi.fn();
    origin("https://app.quickerrand.ng", allowed);
    expect(allowed).toHaveBeenCalledWith(null, true);

    const denied = vi.fn();
    origin("https://evil.example", denied);
    expect(denied.mock.calls[0][0]).toBeInstanceOf(Error);

    const probe = vi.fn();
    origin(undefined, probe);
    expect(probe).toHaveBeenCalledWith(null, true);
  });
});
