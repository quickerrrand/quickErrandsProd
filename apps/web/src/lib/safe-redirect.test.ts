import { describe, expect, it } from "vitest";
import { safeRedirect } from "./safe-redirect";

describe("safeRedirect", () => {
  it.each(["/orders", "/orders/abc?tab=chat", "/checkout#pay", "/%0d%0a"])("keeps relative path %s", (path) => {
    expect(safeRedirect(path)).toBe(path);
  });

  it.each([
    null,
    "",
    "orders",
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/\tx",
    "javascript:alert(1)",
    "/foo\\bar",
  ])("falls back for %s", (path) => {
    expect(safeRedirect(path, "/home")).toBe("/home");
  });
});
