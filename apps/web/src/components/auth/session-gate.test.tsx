import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionGate } from "./session-gate";
import type { ApiUser } from "@/lib/api/api-client";
import type { SessionStatus } from "@/features/session/session-provider";

const harness = {
  pathname: "/orders",
  session: {
    status: "guest" as const,
    user: null,
  } as { status: SessionStatus; user: ApiUser | null },
};

vi.mock("next/navigation", () => ({
  usePathname: () => harness.pathname,
}));

vi.mock("@/features/session/session-provider", () => ({
  useSession: () => harness.session,
}));

describe("SessionGate", () => {
  beforeEach(() => {
    harness.pathname = "/orders";
    harness.session = { status: "guest", user: null };
  });

  it("prompts a guest to sign in for a private buyer route", () => {
    render(
      <SessionGate>
        <p>Private content</p>
      </SessionGate>,
    );

    expect(screen.getByRole("heading", { name: "Sign in to continue" })).toBeTruthy();
    expect(screen.queryByText("Private content")).toBeNull();
    expect(screen.getByRole("link", { name: "Log in" }).getAttribute("href")).toBe("/login?from=%2Forders");
  });

  it("protects every route the proxy protects", async () => {
    const { PROTECTED_PREFIXES } = await import("@/proxy");
    for (const prefix of PROTECTED_PREFIXES) {
      harness.pathname = prefix === "/vendor" ? "/vendor/overview" : prefix;
      const { unmount } = render(
        <SessionGate>
          <p>Private content</p>
        </SessionGate>,
      );
      expect(screen.queryByText("Private content")).toBeNull();
      unmount();
    }
  });

  it("denies a role that cannot access the current route", () => {
    harness.pathname = "/admin/overview";
    harness.session = {
      status: "authenticated",
      user: {
        id: "buyer-1",
        email: "buyer@quickerrand.app",
        phone: "+2348000000000",
        fullName: "Amina Yusuf",
        roles: ["BUYER"],
        activeRole: "BUYER",
      },
    };

    render(
      <SessionGate>
        <p>Admin content</p>
      </SessionGate>,
    );

    expect(screen.queryByText("Admin content")).toBeNull();
    expect(screen.getByRole("heading", { name: "Sign in to continue" })).toBeTruthy();
  });

  it("renders private content for an authorized role", () => {
    harness.pathname = "/runner/dashboard";
    harness.session = {
      status: "authenticated",
      user: {
        id: "runner-1",
        email: "runner@quickerrand.app",
        phone: "+2348000000000",
        fullName: "Bala Musa",
        roles: ["RUNNER"],
        activeRole: "RUNNER",
      },
    };

    render(
      <SessionGate>
        <p>Runner content</p>
      </SessionGate>,
    );

    expect(screen.getByText("Runner content")).toBeTruthy();
  });
});
