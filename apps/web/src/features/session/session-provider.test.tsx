import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, clearStoredSession, setStoredSession } from "@/lib/api/api-client";
import { authApi } from "@/lib/api/auth.api";
import { SessionProvider, useSession } from "./session-provider";

function SessionProbe() {
  const { status, user } = useSession();
  return <output>{`${status}:${user?.email ?? "none"}`}</output>;
}

const user = {
  id: "user-1",
  email: "buyer@quickerrand.app",
  phone: "+2348000000000",
  fullName: "Amina Yusuf",
  roles: ["BUYER"],
  activeRole: "BUYER",
};

describe("SessionProvider", () => {
  beforeEach(() => {
    clearStoredSession();
    vi.restoreAllMocks();
  });

  it("hydrates identity from the canonical current-user endpoint", async () => {
    setStoredSession({ accessToken: "access-token", expiresInSeconds: 900, user });
    vi.spyOn(authApi, "getMe").mockResolvedValue(user);

    render(
      <SessionProvider>
        <SessionProbe />
      </SessionProvider>,
    );

    await waitFor(() => expect(screen.getByText("authenticated:buyer@quickerrand.app")).toBeTruthy());
  });

  it("restores a cookie-backed session even when browser storage was cleared", async () => {
    vi.spyOn(authApi, "getMe").mockResolvedValue(user);

    render(
      <SessionProvider>
        <SessionProbe />
      </SessionProvider>,
    );

    await waitFor(() => expect(screen.getByText("authenticated:buyer@quickerrand.app")).toBeTruthy());
    expect(authApi.getMe).toHaveBeenCalledOnce();
  });

  it("clears a rejected session and returns to guest state", async () => {
    setStoredSession({ accessToken: "expired-token", expiresInSeconds: 900, user });
    vi.spyOn(authApi, "getMe").mockRejectedValue(new ApiError(401, "UNAUTHORIZED", "Expired"));

    render(
      <SessionProvider>
        <SessionProbe />
      </SessionProvider>,
    );

    await waitFor(() => expect(screen.getByText("guest:none")).toBeTruthy());
  });

  it("clears a forbidden or malformed canonical identity", async () => {
    setStoredSession({ accessToken: "expired-token", expiresInSeconds: 900, user });
    vi.spyOn(authApi, "getMe").mockRejectedValue(new ApiError(403, "FORBIDDEN", "Revoked"));

    render(
      <SessionProvider>
        <SessionProbe />
      </SessionProvider>,
    );

    await waitFor(() => expect(screen.getByText("guest:none")).toBeTruthy());
  });

  it("reacts to same-tab session clearing", async () => {
    setStoredSession({ accessToken: "access-token", expiresInSeconds: 900, user });
    const getMe = vi
      .spyOn(authApi, "getMe")
      .mockResolvedValueOnce(user);

    render(
      <SessionProvider>
        <SessionProbe />
      </SessionProvider>,
    );

    await waitFor(() => expect(screen.getByText("authenticated:buyer@quickerrand.app")).toBeTruthy());
    clearStoredSession();
    await waitFor(() => expect(screen.getByText("guest:none")).toBeTruthy());
    expect(getMe).toHaveBeenCalledOnce();
  });

  it("ignores a stale identity response after the session is cleared", async () => {
    setStoredSession({ accessToken: "access-token", expiresInSeconds: 900, user });
    let resolveIdentity: ((value: typeof user) => void) | undefined;
    const getMe = vi.spyOn(authApi, "getMe").mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveIdentity = resolve;
        }),
    );

    render(
      <SessionProvider>
        <SessionProbe />
      </SessionProvider>,
    );

    await waitFor(() => expect(getMe).toHaveBeenCalledOnce());
    clearStoredSession();
    resolveIdentity!(user);

    await waitFor(() => expect(screen.getByText("guest:none")).toBeTruthy());
    expect(screen.queryByText("authenticated:buyer@quickerrand.app")).toBeNull();
  });

  it("keeps a valid cached identity during a recoverable transport failure", async () => {
    setStoredSession({ accessToken: "access-token", expiresInSeconds: 900, user });
    vi.spyOn(authApi, "getMe").mockRejectedValue(new Error("Network offline"));

    render(
      <SessionProvider>
        <SessionProbe />
      </SessionProvider>,
    );

    await waitFor(() => expect(screen.getByText("unavailable:buyer@quickerrand.app")).toBeTruthy());
  });
});

