"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useSession } from "@/features/session/session-provider";
import { routes } from "@/lib/routes";

// Must cover the same routes as PROTECTED_PREFIXES in src/proxy.ts.
type RequiredRole = "BUYER" | "RUNNER" | "VENDOR_OWNER" | "VENDOR_STAFF" | "SUPER_ADMIN";

function requiredRoles(pathname: string): RequiredRole[] | null {
  if (pathname.startsWith("/admin")) return ["SUPER_ADMIN"];
  if (pathname === routes.vendor.apply) return ["BUYER"];
  if (pathname.startsWith("/vendor")) return ["VENDOR_OWNER", "VENDOR_STAFF"];
  if (pathname.startsWith("/runner")) return ["RUNNER"];
  if (
    [routes.orders, routes.wallet, routes.messages, routes.profile, routes.cart, routes.checkout].some(
      (path) => pathname === path || pathname.startsWith(`${path}/`),
    )
  ) {
    return ["BUYER"];
  }
  return null;
}

export function SessionGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { status, user } = useSession();
  const required = requiredRoles(pathname);

  if (!required) return <>{children}</>;

  if (status === "booting") {
    return (
      <main className="grid min-h-dvh place-items-center bg-canvas px-4" aria-live="polite">
        <p className="text-sm text-text-muted">Checking your account…</p>
      </main>
    );
  }

  // Only reached after the client-side session boot, so reading window is hydration-safe.
  const search = typeof window !== "undefined" ? window.location.search : "";
  const hasRole = user?.roles.some((role) => required.includes(role as RequiredRole));
  if (!hasRole) {
    const title = status === "unavailable" ? "We can’t confirm your account right now" : "Sign in to continue";
    const detail =
      status === "unavailable"
        ? "Check your connection and try again. Your stored session has not been removed."
        : "This area is available only to an approved QuickErrand account.";
    return (
      <main className="grid min-h-dvh place-items-center bg-canvas px-4">
        <section className="w-full max-w-md rounded-card border border-border bg-surface p-6 text-center shadow-card">
          <h1 className="text-xl font-semibold">{title}</h1>
          <p className="mt-2 text-sm leading-6 text-text-muted">{detail}</p>
          <div className="mt-5 flex justify-center gap-3">
            <Link
              href={`${routes.login}?from=${encodeURIComponent(`${pathname}${search}`)}`}
              className="rounded-lg bg-action px-4 py-2.5 text-sm font-medium text-on-action">
              Log in
            </Link>
            <Link href={routes.home} className="rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-text">
              Browse
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return <>{children}</>;
}

