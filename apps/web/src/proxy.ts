import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Routing UX only. The role hint cookie is a non-secret convenience written by the web client;
 * the API authorises every request and SessionGate re-checks the canonical identity.
 * Keep PROTECTED_PREFIXES in sync with SessionGate's requiredRoles().
 */
export const PROTECTED_PREFIXES = [
  "/cart",
  "/checkout",
  "/orders",
  "/messages",
  "/profile",
  "/wallet",
  "/vendor",
  "/runner",
  "/admin",
];

const ROLE_HINT_COOKIE = "quickerrand_role";

function loginRedirect(request: NextRequest) {
  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("from", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.redirect(loginUrl);
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  if (!isProtected) return NextResponse.next();

  const hint = request.cookies.get(ROLE_HINT_COOKIE)?.value;
  if (!hint) return loginRedirect(request);
  const roles = decodeURIComponent(hint).split(",");

  if (pathname === "/runner") return NextResponse.redirect(new URL("/runner/dashboard", request.url));
  if (pathname === "/vendor") return NextResponse.redirect(new URL("/vendor/overview", request.url));

  if (pathname.startsWith("/admin") && !roles.includes("SUPER_ADMIN")) return loginRedirect(request);

  if (pathname.startsWith("/vendor") && pathname !== "/vendor/apply") {
    const isVendor = ["VENDOR_OWNER", "VENDOR_STAFF", "SUPER_ADMIN"].some((role) => roles.includes(role));
    if (!isVendor) return NextResponse.redirect(new URL("/vendor/apply", request.url));
  }

  if (pathname.startsWith("/runner") && !roles.includes("RUNNER") && !roles.includes("SUPER_ADMIN")) {
    return loginRedirect(request);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/cart/:path*",
    "/checkout/:path*",
    "/orders/:path*",
    "/messages/:path*",
    "/profile/:path*",
    "/wallet/:path*",
    "/vendor/:path*",
    "/runner/:path*",
    "/admin/:path*",
  ],
};
