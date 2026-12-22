"use client";

import React, { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Store,
  Bike,
  PackageCheck,
  SendHorizontal,
  Flame,
  Sliders,
  Banknote,
  WalletCards,
  MapPin,
  Headset,
  Tag,
  BarChart3,
  Bell,
  ShieldCheck,
  Settings,
  History,
  Menu,
  CheckCircle2,
} from "lucide-react";
import { routes } from "@/lib/routes";
import { getStoredUser, SESSION_CHANGE_EVENT } from "@/lib/api";

function subscribeSession(onChange: () => void) {
  window.addEventListener(SESSION_CHANGE_EVENT, onChange);
  return () => window.removeEventListener(SESSION_CHANGE_EVENT, onChange);
}
import { useAdmin } from "./admin-context";

/** Out of launch scope: the page says so and nothing on it changes data. */
const NOT_YET = "Not yet";

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  badge?: string | number;
}

interface NavGroup {
  group: string;
  items: NavItem[];
}

export function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { notificationMessage } = useAdmin();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed] = useState(false);
  const adminName = useSyncExternalStore(
    subscribeSession,
    () => getStoredUser()?.fullName || getStoredUser()?.email || "Admin",
    () => "Admin",
  );
  const initials = adminName.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  const navGroups: NavGroup[] = [
    {
      group: "Core Operations",
      items: [
        { label: "Overview", href: routes.admin.overview, icon: LayoutDashboard },
        { label: "Users", href: routes.admin.users, icon: Users },
        { label: "Vendors", href: routes.admin.vendors, icon: Store },
        { label: "Runners", href: routes.admin.runners, icon: Bike },
        { label: "Orders & Requests", href: routes.admin.orders, icon: PackageCheck },
        { label: "Dispatch Centre", href: routes.admin.dispatch, icon: SendHorizontal },
      ],
    },
    {
      group: "Platform Controls",
      items: [
        { label: "Services", href: routes.admin.services, icon: Flame },
        { label: "Pricing & Fees", href: routes.admin.pricing, icon: Sliders },
        { label: "Campuses & Zones", href: routes.admin.campuses, icon: MapPin, badge: NOT_YET },
        { label: "Promotions", href: routes.admin.promotions, icon: Tag, badge: NOT_YET },
      ],
    },
    {
      group: "Finance & Balances",
      items: [
        { label: "Finance & Payouts", href: routes.admin.finance, icon: Banknote },
        { label: "Wallets", href: routes.admin.wallets, icon: WalletCards, badge: NOT_YET },
      ],
    },
    {
      group: "Support & Safety",
      items: [
        { label: "Support & Disputes", href: routes.admin.support, icon: Headset },
        { label: "Notifications", href: routes.admin.notifications, icon: Bell, badge: NOT_YET },
        { label: "Audit Trail", href: routes.admin.audit, icon: History },
      ],
    },
    {
      group: "Governance",
      items: [
        { label: "Analytics & Reports", href: routes.admin.analytics, icon: BarChart3, badge: NOT_YET },
        { label: "Admin Team", href: routes.admin.team, icon: ShieldCheck, badge: NOT_YET },
        { label: "Settings & Security", href: routes.admin.settings, icon: Settings, badge: NOT_YET },
      ],
    },
  ];

  const sidebarContent = (
    <div className="flex h-full flex-col bg-surface border-r border-border">
      {/* Brand Header */}
      <div className="flex h-16 items-center justify-between border-b border-border px-5">
        <Link href={routes.admin.overview} className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-action text-white font-bold text-base shadow-xs">
            QE
          </div>
          {!collapsed && (
            <div>
              <span className="font-semibold text-text tracking-tight text-sm">
                QuickErrand
              </span>
              <span className="ml-1.5 rounded bg-surface-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-action uppercase tracking-wide">
                Super Admin
              </span>
            </div>
          )}
        </Link>
      </div>

      {/* Nav Groups */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {navGroups.map((group) => (
          <div key={group.group}>
            {!collapsed && (
              <p className="px-3 text-[11px] font-semibold text-text-muted/70 tracking-wider uppercase mb-1.5">
                {group.group}
              </p>
            )}
            <nav className="space-y-0.5">
              {group.items.map((item) => {
                const isActive =
                  pathname === item.href ||
                  (item.href === routes.admin.overview && pathname === "/admin") ||
                  (item.href === routes.admin.users && pathname === routes.admin.people);
                const Icon = item.icon;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    title={collapsed ? item.label : undefined}
                    className={`group flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                      isActive
                        ? "bg-surface-brand-soft text-action font-semibold"
                        : "text-text-muted hover:bg-surface-subtle hover:text-text"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon
                        className={`size-4 shrink-0 transition-colors ${
                          isActive
                            ? "text-action"
                            : "text-text-muted group-hover:text-text"
                        }`}
                      />
                      {!collapsed && <span>{item.label}</span>}
                    </div>

                    {!collapsed && item.badge !== undefined && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          isActive
                            ? "bg-action text-white"
                            : "bg-surface-subtle text-text-muted"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>
        ))}
      </div>

      {/* Footer Profile Pill */}
      <div className="border-t border-border p-3">
        <div className="flex items-center gap-3 rounded-xl bg-surface-subtle p-2.5">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-text text-white text-xs font-semibold">
            {initials}
          </div>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="truncate text-xs font-medium text-text">
                {adminName}
              </p>
              <p className="truncate text-[11px] text-text-muted">
                Super admin only (granular roles not built yet)
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas text-text font-sans antialiased">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:block transition-all duration-200 shrink-0 ${
          collapsed ? "w-16" : "w-64"
        }`}
      >
        <div className="fixed inset-y-0 z-30 flex flex-col w-inherit">
          {sidebarContent}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative flex w-72 flex-col bg-surface shadow-2xl">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Navbar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border bg-surface/95 px-4 sm:px-6 backdrop-blur-sm">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden rounded-lg p-2 text-text-muted hover:bg-surface-subtle hover:text-text"
              aria-label="Open navigation menu"
            >
              <Menu className="size-5" />
            </button>

          </div>

          {/* Right Header Utilities */}
          <div className="flex items-center gap-2.5">
            {/* Alerts notification icon */}
            <Link
              href={routes.admin.support}
              className="relative rounded-lg p-2 text-text-muted hover:bg-surface-subtle hover:text-text"
              title="Support & Safety Incidents"
            >
              <Bell className="size-4" />
            </Link>

            {/* Operator Badge */}
            <div className="flex items-center gap-2 border-l border-border pl-2.5 sm:pl-3">
              <span className="hidden sm:inline-block text-xs font-medium text-text">
                {adminName}
              </span>
            </div>
          </div>
        </header>

        {/* Global Toast Alert Banner */}
        {notificationMessage && (
          <div role="status" className="sticky top-16 z-20 flex items-center justify-between border-b border-action/20 bg-surface-brand-soft px-6 py-2.5 text-xs font-medium text-action animate-in slide-in-from-top duration-150">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0 text-action" />
              <span>{notificationMessage}</span>
            </div>
          </div>
        )}

        {/* Page Content Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
}
