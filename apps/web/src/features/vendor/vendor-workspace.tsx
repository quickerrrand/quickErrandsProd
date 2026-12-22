"use client";

import { BarChart3, CalendarClock, ClipboardList, FolderKanban, MessageCircle, Settings, WalletCards } from "lucide-react";
import { WorkspaceShell, type WorkspaceNavItem } from "@/components/layout/workspace-shell";
import { ButtonLink, Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { VendorCatalogTab, VendorOrdersTab, VendorOverviewTab } from "@/features/vendor/vendor-commerce-tabs";
import { VendorAvailabilityTab, VendorEarningsTab, VendorInquiriesTab, VendorSettingsTab } from "@/features/vendor/vendor-operations-tabs";
import { useVendorWorkspace, VendorWorkspaceProvider, type VendorPermission } from "@/features/vendor/vendor-state";
import { routes } from "@/lib/routes";

type VendorView = "overview" | "orders" | "catalog" | "inquiries" | "availability" | "earnings" | "settings";

const navigation: Record<VendorView, WorkspaceNavItem & { permission?: VendorPermission }> = {
  overview: { label: "Overview", href: routes.vendor.overview, icon: BarChart3, permission: "orders:read" },
  orders: { label: "Orders", href: routes.vendor.orders, icon: ClipboardList, permission: "orders:read" },
  catalog: { label: "Catalog", href: routes.vendor.catalog, icon: FolderKanban, permission: "orders:read" },
  inquiries: { label: "Inquiries", href: routes.vendor.inquiries, icon: MessageCircle, permission: "orders:read" },
  availability: { label: "Availability", href: routes.vendor.availability, icon: CalendarClock, permission: "orders:read" },
  earnings: { label: "Earnings", href: routes.vendor.earnings, icon: WalletCards, permission: "payouts:write" },
  settings: { label: "Settings", href: routes.vendor.settings, icon: Settings, permission: "orders:read" },
};

const pageCopy: Record<VendorView, { title: string; description: string }> = {
  overview: { title: "Vendor dashboard", description: "Current work for your business." },
  orders: { title: "Orders", description: "Accept orders, then prepare them once the buyer has paid." },
  catalog: { title: "Catalog", description: "Items and prices buyers can order." },
  inquiries: { title: "Inquiries & quotes", description: "Reply to buyer questions and send expiring quotes." },
  availability: { title: "Availability", description: "Open or close the store and set opening hours." },
  earnings: { title: "Earnings", description: "What the ledger records as payable to your business." },
  settings: { title: "Business settings", description: "Profile, payout account and staff." },
};

export function VendorWorkspace({ view }: { view: VendorView }) {
  return (
    <VendorWorkspaceProvider>
      <VendorWorkspaceContent view={view} />
    </VendorWorkspaceProvider>
  );
}

function VendorWorkspaceContent({ view }: { view: VendorView }) {
  const { loading, error, vendors, vendor, membership, can, selectVendor, reload } = useVendorWorkspace();
  const nav = (Object.keys(navigation) as VendorView[]).filter((v) => !navigation[v].permission || can(navigation[v].permission!)).map((v) => navigation[v]);
  const copy = pageCopy[view];
  const allowed = membership !== null && (!navigation[view].permission || can(navigation[view].permission!));
  const approval = vendor ? (vendor.status ?? (vendor.isVerified ? "APPROVED" : "PENDING")) : null;

  let body: React.ReactNode;
  if (loading) body = <p role="status" className="text-sm text-text-muted">Loading your business…</p>;
  else if (error)
    body = (
      <div role="alert" className="rounded-card border border-danger/25 bg-danger-soft p-4 text-sm text-danger">
        {error} <Button variant="ghost" onClick={reload}>Try again</Button>
      </div>
    );
  else if (!vendor)
    body = (
      <section className="rounded-card border border-border bg-surface p-6 text-center">
        <h2 className="font-medium">No business yet</h2>
        <p className="mt-1 text-sm text-text-muted">Apply to sell on QuickErrand. Operations reviews every application.</p>
        <ButtonLink href={routes.vendor.apply} className="mt-4">Apply as a vendor</ButtonLink>
      </section>
    );
  else if (!membership) body = <p role="status" className="text-sm text-text-muted">Checking your access…</p>;
  else if (!allowed)
    body = (
      <section className="rounded-card border border-warning/20 bg-warning-soft p-4" role="status">
        <h2 className="text-sm font-medium">This section is restricted for your role</h2>
        <p className="mt-1 text-sm text-text-muted">Ask the business owner to update your access.</p>
      </section>
    );
  else
    body = (
      <>
        {view === "overview" && <VendorOverviewTab />}
        {view === "orders" && <VendorOrdersTab />}
        {view === "catalog" && <VendorCatalogTab />}
        {view === "inquiries" && <VendorInquiriesTab />}
        {view === "availability" && <VendorAvailabilityTab />}
        {view === "earnings" && <VendorEarningsTab />}
        {view === "settings" && <VendorSettingsTab />}
      </>
    );

  return (
    <WorkspaceShell label="Vendor workspace" nav={nav.length ? nav : [navigation.overview]}>
      <div className="space-y-5">
        <header className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-[-0.02em]">{copy.title}</h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-6 text-text-muted">{copy.description}</p>
          </div>
          {vendor && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {vendors.length > 1 && (
                <label className="flex items-center gap-2">
                  <span className="sr-only">Business</span>
                  <select value={vendor.id} onChange={(e) => selectVendor(e.target.value)} className="min-h-9 rounded-lg border border-border bg-surface px-2">
                    {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                  </select>
                </label>
              )}
              {vendors.length <= 1 && <span className="font-medium">{vendor.name}</span>}
              <StatusPill tone={vendor.isOpen ? "success" : "neutral"}>{vendor.isOpen ? "Open" : "Closed"}</StatusPill>
              {approval !== "APPROVED" && <StatusPill tone="warning">{approval === "PENDING" ? "Awaiting approval" : approval === "REJECTED" ? "Application rejected" : "Suspended"}</StatusPill>}
            </div>
          )}
        </header>
        {body}
      </div>
    </WorkspaceShell>
  );
}
