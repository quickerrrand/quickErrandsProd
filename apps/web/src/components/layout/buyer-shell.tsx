"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  Bell,
  Home,
  ListChecks,
  MessageCircle,
  Search,
  ShoppingBag,
  UserRound,
  WalletCards,
} from "lucide-react";
import { useBuyerDemo } from "@/features/buyer-state/buyer-demo-provider";
import { useSession } from "@/features/session/session-provider";
import { routes } from "@/lib/routes";
import { BrandLogo } from "./brand-logo";
import { notificationApi, type NotificationItem } from "@/lib/api";

const items = [
  { label: "Home", icon: Home, href: routes.home },
  { label: "Orders", icon: ListChecks, href: routes.orders },
  { label: "Wallet", icon: WalletCards, href: routes.wallet },
  { label: "Messages", icon: MessageCircle, href: routes.messages },
  { label: "Profile", icon: UserRound, href: routes.profile },
];

const guestItems = [
  { label: "Home", icon: Home, href: routes.home },
  { label: "Food", icon: ShoppingBag, href: routes.food },
];

const protectedPaths = [
  routes.orders,
  routes.wallet,
  routes.messages,
  routes.profile,
  routes.cart,
  routes.checkout,
];

function isActive(pathname: string, href: string) {
  return (
    pathname === href ||
    (href !== routes.home && pathname.startsWith(`${href}/`))
  );
}

export function BuyerShell({
  children,
  firstName,
  avatar,
}: {
  children: ReactNode;
  firstName?: string;
  avatar?: string;
}) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-canvas" aria-busy="true" />}>
      <BuyerShellContent firstName={firstName} avatar={avatar}>
        {children}
      </BuyerShellContent>
    </Suspense>
  );
}

function BuyerShellContent({
  children,
  firstName,
  avatar,
}: {
  children: ReactNode;
  firstName?: string;
  avatar?: string;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { state, cartCount } = useBuyerDemo();
  const { status: sessionStatus, user: sessionUser } = useSession();
  const [query, setQuery] = useState("");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [apiUnreadCount, setApiUnreadCount] = useState<number | null>(null);
  const [notificationError, setNotificationError] = useState("");
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const notificationRequestVersion = useRef(0);
  const notificationSummaryLoaded = useRef(false);
  const [requestedGuest, setRequestedGuest] = useState(
    searchParams.get("guest") === "1",
  );
  const isGuest = requestedGuest || sessionStatus !== "authenticated";
  const isGuestPath = protectedPaths.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
  const displayName =
    firstName ?? sessionUser?.fullName.split(" ")[0] ?? "QuickErrand user";
  const displayAvatar = avatar;
  const notificationUnreadCount = apiUnreadCount ?? 0;

  useEffect(() => {
    if (searchParams.get("guest") === "1") {
      window.sessionStorage.setItem("quickerrand-guest", "1");
      setRequestedGuest(true);
      return;
    }
    if (window.sessionStorage.getItem("quickerrand-guest") === "1") {
      setRequestedGuest(true);
      return;
    }
    setRequestedGuest(false);
  }, [searchParams]);

  useEffect(() => {
    if (isGuest || (!notificationsOpen && notificationSummaryLoaded.current)) return;
    let active = true;
    const requestVersion = ++notificationRequestVersion.current;
    setNotificationsLoading(true);
    setNotificationError("");
    notificationApi.list()
      .then((result) => {
        if (active && requestVersion === notificationRequestVersion.current) {
          setNotifications(result.data);
          setApiUnreadCount(result.unreadCount);
          notificationSummaryLoaded.current = true;
        }
      })
      .catch(() => {
        if (active && requestVersion === notificationRequestVersion.current) setNotificationError("Notifications are unavailable right now.");
      })
      .finally(() => {
        if (active && requestVersion === notificationRequestVersion.current) setNotificationsLoading(false);
      });
    return () => { active = false; };
  }, [isGuest, notificationsOpen]);

  function guestHref(href: string) {
    return isGuest ? `${href}?guest=1` : href;
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    router.push(
      trimmed
        ? `${routes.food}?query=${encodeURIComponent(trimmed)}${isGuest ? "&guest=1" : ""}`
        : guestHref(routes.food),
    );
  }

  async function markNotificationRead(item: NotificationItem) {
    notificationRequestVersion.current += 1;
    const previousNotifications = notifications;
    const previousUnreadCount = apiUnreadCount;
    setNotifications((current) => current.map((entry) => entry.id === item.id ? { ...entry, read: true } : entry));
    if (!item.read && apiUnreadCount !== null) setApiUnreadCount(Math.max(0, apiUnreadCount - 1));
    try {
      await notificationApi.markRead(item.id);
    } catch {
      setNotifications(previousNotifications);
      setApiUnreadCount(previousUnreadCount);
      setNotificationError("Could not update that notification.");
    }
    setNotificationsOpen(false);
    if (item.href) router.push(item.href);
  }

  async function markAllNotificationsRead() {
    notificationRequestVersion.current += 1;
    const previousNotifications = notifications;
    const previousUnreadCount = apiUnreadCount;
    setNotifications((current) => current.map((item) => ({ ...item, read: true })));
    if (apiUnreadCount !== null) setApiUnreadCount(0);
    try {
      await notificationApi.markAllRead();
    } catch {
      setNotifications(previousNotifications);
      setApiUnreadCount(previousUnreadCount);
      setNotificationError("Could not mark all notifications as read.");
    }
  }

  return (
    <div className="min-h-dvh bg-canvas pb-20 lg:pb-0">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <header className="sticky top-0 z-30 border-b border-border bg-surface">
        <div className="mx-auto flex h-17 max-w-345 items-center gap-4 px-4 sm:px-6 lg:px-8">
          <Link href={guestHref(routes.home)} aria-label="QuickErrand home">
            <BrandLogo className="h-14 sm:h-12" />
          </Link>
          <form
            onSubmit={submitSearch}
            className="relative ml-auto hidden w-full max-w-sm xl:block"
            role="search"
          >
            <Search
              className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-text-muted"
              aria-hidden="true"
            />
            <label className="sr-only" htmlFor="buyer-search">
              Search QuickErrand vendors and services
            </label>
            <input
              id="buyer-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="What do you want to get done today?"
              className="h-11 w-full rounded-xl border border-border bg-surface pl-11 pr-4 text-sm outline-none placeholder:text-text-muted focus:border-action"
            />
          </form>
          {isGuest ? (
            <nav className="ml-auto hidden items-center gap-2 lg:flex" aria-label="Guest navigation">
              {guestItems.map(({ label, icon: Icon, href }) => <Link key={label} href={guestHref(href)} className="flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm text-text-muted hover:bg-surface-subtle hover:text-text"><Icon className="size-4" aria-hidden="true" />{label}</Link>)}
              <span className="rounded-full bg-surface-brand-soft px-3 py-1.5 text-xs font-medium text-action">Browsing as guest</span>
              <Link href={routes.login} className="rounded-lg bg-action px-3 py-2 text-sm font-medium text-on-action">Log in</Link>
            </nav>
          ) : <nav
            className="ml-auto hidden items-center gap-1 lg:flex"
            aria-label="Buyer navigation"
          >
            {items.map(({ label, icon: Icon, href }) => {
              const active = isActive(pathname, href);
              return (
                <Link
                  key={label}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={
                    active
                      ? "flex min-h-11 items-center gap-2 rounded-xl bg-surface-brand-soft px-3 text-sm font-medium text-action"
                      : "flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm text-text-muted hover:bg-surface-subtle hover:text-text"
                  }
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {label}
                </Link>
              );
            })}
          </nav>}
          {!isGuest && <div className="relative ml-auto flex items-center gap-2 lg:ml-0">
            <button
              type="button"
              aria-label={notificationUnreadCount > 0 ? `Notifications with ${notificationUnreadCount} unread item${notificationUnreadCount === 1 ? "" : "s"}` : "Notifications"}
              aria-expanded={notificationsOpen}
              aria-controls="buyer-notifications"
              onClick={() => setNotificationsOpen((open) => !open)}
              className="relative grid size-9 shrink-0 place-items-center rounded-lg border border-border text-text-muted hover:bg-surface-subtle"
            >
              <Bell className="size-4" aria-hidden="true" />
              {notificationUnreadCount > 0 && (
                <span className="absolute -right-1 -top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-action px-1 text-[9px] font-medium text-on-action">
                  {notificationUnreadCount}
                </span>
              )}
            </button>
            {notificationsOpen && <section id="buyer-notifications" aria-label="Notifications" className="absolute right-0 top-11 z-40 w-[min(22rem,calc(100vw-2rem))] rounded-card border border-border bg-surface p-3 shadow-card">
              <div className="flex items-center justify-between gap-3"><h2 className="text-sm font-medium">Notifications</h2><button type="button" onClick={markAllNotificationsRead} disabled={!notifications.some((item) => !item.read)} className="text-xs font-medium text-action disabled:text-text-muted">Mark all read</button></div>
              {notificationsLoading ? <p className="py-5 text-center text-sm text-text-muted">Loading notifications…</p> : notificationError ? <p role="alert" className="py-4 text-sm text-danger">{notificationError}</p> : notifications.length ? <div className="mt-2 max-h-80 divide-y divide-border overflow-y-auto">{notifications.map((item) => <button key={item.id} type="button" onClick={() => markNotificationRead(item)} className={`w-full px-1 py-3 text-left hover:bg-surface-subtle ${item.read ? "" : "bg-surface-brand-soft/40"}`}><p className="text-sm font-medium">{item.title}</p><p className="mt-0.5 text-xs leading-5 text-text-muted">{item.body}</p><p className="mt-1 text-[11px] text-text-muted">{new Date(item.createdAt).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}</p></button>)}</div> : <p className="py-5 text-center text-sm text-text-muted">You are up to date.</p>}
            </section>}
            {cartCount > 0 && (
              <Link
                href={routes.cart}
                aria-label={`Cart with ${cartCount} items`}
                className="relative grid size-9 shrink-0 place-items-center rounded-lg border border-border text-text-muted hover:bg-surface-subtle lg:size-11 lg:rounded-xl"
              >
                <ShoppingBag className="size-4 lg:size-5" aria-hidden="true" />
                <span className="absolute -right-1 -top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-action px-1 text-[9px] font-medium text-on-action lg:min-h-5 lg:min-w-5 lg:text-[10px]">
                  {cartCount}
                </span>
              </Link>
            )}
          </div>}
          {!isGuest && <Link
            href={routes.profile}
            className="hidden items-center gap-2 border-l border-border pl-4 xl:flex"
          >
            {displayAvatar ? (
              <Image
                src={displayAvatar}
                alt=""
                width={36}
                height={36}
                className="size-9 rounded-full object-cover"
              />
            ) : (
              <span
                aria-hidden="true"
                className="grid size-9 place-items-center rounded-full bg-surface-brand-soft text-xs font-semibold text-action"
              >
                {displayName.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="text-sm">{displayName}</span>
          </Link>}
        </div>
      </header>
      <main id="main-content" tabIndex={-1}>
        {isGuest && isGuestPath ? (
          <section className="mx-auto grid min-h-[55dvh] max-w-lg place-items-center px-4 text-center">
            <div className="rounded-card border border-border bg-surface p-6 shadow-card">
              <h1 className="text-xl font-semibold">Sign in to continue</h1>
              <p className="mt-2 text-sm leading-6 text-text-muted">This area is available after you sign in. You can keep browsing stores and menus as a guest.</p>
              <div className="mt-5 flex justify-center gap-3"><Link href={routes.login} className="rounded-lg bg-action px-4 py-2.5 text-sm font-medium text-on-action">Log in</Link><Link href={guestHref(routes.home)} className="rounded-lg border border-border px-4 py-2.5 text-sm font-medium">Browse</Link></div>
            </div>
          </section>
        ) : children}
      </main>
      <nav
        className={`fixed inset-x-0 bottom-0 z-40 grid ${isGuest ? "grid-cols-2" : "grid-cols-5"} border-t border-border bg-surface px-1 pb-[env(safe-area-inset-bottom)] lg:hidden`}
        aria-label="Buyer navigation"
      >
        {(isGuest ? guestItems : items).map(({ label, icon: Icon, href }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={label}
              href={guestHref(href)}
              aria-current={active ? "page" : undefined}
              className={
                active
                  ? "flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium text-action"
                  : "flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] text-text-muted"
              }
            >
              <Icon className="size-5" aria-hidden="true" />
              {label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
