import { describe, expect, it } from "vitest";
import { scrubWebEvent } from "./sentry.scrub";

describe("scrubWebEvent", () => {
  it("drops cookies, headers, query strings and PII", () => {
    const e = scrubWebEvent({
      type: undefined,
      message: "failed for ada@example.com 08031234567",
      user: { id: "u1", email: "ada@example.com" },
      request: { url: "https://x.app/orders?token=abc", cookies: { a: "b" }, headers: { cookie: "x" }, data: "{}" },
    } as never);
    expect(e.request).toEqual({ url: "https://x.app/orders" });
    expect(e.user).toEqual({ id: "u1" });
    expect(e.message).not.toMatch(/ada@|08031234567/);
  });
});
