import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  apiClient,
  refreshAccessToken,
  setStoredSession,
  clearStoredSession,
  getStoredToken,
  getStoredUser,
  type AuthTokensResult,
  ApiError,
} from "./api-client";

describe("Secure Automatic Session Refresh & Client Tests", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.clear();
    clearStoredSession();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    clearStoredSession();
  });

  it("stores access token and 7-day user session while omitting refresh token from localStorage", () => {
    const authData: AuthTokensResult = {
      accessToken: "access_token_123",
      expiresInSeconds: 900,
      refreshTokenExpiresInSeconds: 604800,
      user: {
        id: "usr-01",
        email: "student@abu.edu.ng",
        phone: "+2348011112222",
        fullName: "Zainab Ahmed",
        roles: ["BUYER"],
        activeRole: "BUYER",
      },
    };

    setStoredSession(authData);

    // Access token is saved
    expect(getStoredToken()).toBe("access_token_123");
    expect(getStoredUser()?.email).toBe("student@abu.edu.ng");

    // CRITICAL: Refresh token must NEVER be stored in localStorage (HttpOnly cookie only)
    expect(localStorage.getItem("quickerrand_refresh_token")).toBeNull();
    // Access token stays in memory: never in localStorage or a script-readable cookie.
    expect(JSON.stringify({ ...localStorage })).not.toContain("access_token_123");
    expect(document.cookie).not.toContain("access_token_123");
    expect(document.cookie).toContain("quickerrand_role=BUYER");
  });

  it("deduplicates concurrent refresh calls into a single-flight network request", async () => {
    let networkCalls = 0;
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/auth/refresh")) {
        networkCalls++;
        // Simulate network latency
        await new Promise((resolve) => setTimeout(resolve, 50));
        return {
          ok: true,
          status: 200,
          json: async () => ({
            accessToken: "new_rotated_access_token_999",
            expiresInSeconds: 900,
            user: {
              id: "usr-01",
              email: "student@abu.edu.ng",
              phone: "+2348011112222",
              fullName: "Zainab Ahmed",
              roles: ["BUYER"],
              activeRole: "BUYER",
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });

    // Fire 3 simultaneous refresh calls (e.g. 3 components loading in parallel)
    const [res1, res2, res3] = await Promise.all([
      refreshAccessToken(),
      refreshAccessToken(),
      refreshAccessToken(),
    ]);

    expect(networkCalls).toBe(1);
    expect(res1).toBe("new_rotated_access_token_999");
    expect(res2).toBe("new_rotated_access_token_999");
    expect(res3).toBe("new_rotated_access_token_999");
    expect(getStoredToken()).toBe("new_rotated_access_token_999");
  });

  it("intercepts 401 on regular API calls, refreshes token, and retries the request once", async () => {
    let callCount = 0;
    global.fetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes("/auth/refresh")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            accessToken: "refreshed_access_token_abc",
            expiresInSeconds: 900,
            user: {
              id: "usr-01",
              email: "student@abu.edu.ng",
              phone: "+2348011112222",
              fullName: "Zainab Ahmed",
              roles: ["BUYER"],
              activeRole: "BUYER",
            },
          }),
        };
      }

      if (url.includes("/orders/me")) {
        callCount++;
        const authHeader = (init?.headers as Record<string, string>)?.["Authorization"];
        if (authHeader === "Bearer old_expired_token") {
          return {
            ok: false,
            status: 401,
            json: async () => ({ error: { code: "UNAUTHORIZED", message: "Token expired" } }),
          };
        }
        if (authHeader === "Bearer refreshed_access_token_abc") {
          return {
            ok: true,
            status: 200,
            json: async () => [{ id: "order-123", status: "ASSIGNED" }],
          };
        }
      }

      return { ok: true, status: 200, json: async () => ({}) };
    });

    // Simulate expired token stored
    setStoredSession({
      accessToken: "old_expired_token",
      expiresInSeconds: 900,
      user: { id: "usr-01", email: "a@b.c", phone: "", fullName: "Z", roles: ["BUYER"], activeRole: "BUYER" },
    });

    const orders = await apiClient<Array<{ id: string; status: string }>>("/orders/me");

    expect(callCount).toBe(2); // First failed with 401, second succeeded
    expect(orders).toEqual([{ id: "order-123", status: "ASSIGNED" }]);
    expect(getStoredToken()).toBe("refreshed_access_token_abc");
  });

  it("does not intercept 401 on login endpoints so invalid password errors bubble to the UI", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: { code: "UNAUTHORIZED", message: "Invalid credentials" } }),
    });

    await expect(
      apiClient("/auth/login", {
        method: "POST",
        body: JSON.stringify({ identifier: "bad@abu.edu.ng", password: "wrong" }),
      }),
    ).rejects.toThrow(ApiError);
  });

  it("clears stored session and cookies on logout", () => {
    setStoredSession({
      accessToken: "tok_to_clear",
      expiresInSeconds: 900,
      user: {
        id: "usr-01",
        email: "student@abu.edu.ng",
        phone: "+2348011112222",
        fullName: "Zainab Ahmed",
        roles: ["BUYER"],
        activeRole: "BUYER",
      },
    });

    expect(getStoredToken()).toBe("tok_to_clear");

    clearStoredSession();

    expect(getStoredToken()).toBeNull();
    expect(getStoredUser()).toBeNull();
  });
});
