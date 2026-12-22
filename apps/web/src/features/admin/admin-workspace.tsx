"use client";

import React from "react";
import { AdminProvider } from "./admin-context";
import { AdminLayout } from "./admin-layout";
import { OverviewModule } from "./modules/overview-module";
import { UsersModule } from "./modules/users-module";
import { VendorsModule } from "./modules/vendors-module";
import { RunnersModule } from "./modules/runners-module";
import { OrdersModule } from "./modules/orders-module";
import { ServicesModule } from "./modules/services-module";
import { PricingModule } from "./modules/pricing-module";
import { SupportModule } from "./modules/support-module";
import { AuditModule } from "./modules/audit-module";
import { UnavailableModule } from "./components/not-available";
import type { AdminView } from "./types";

/** Provider + chrome; mounted once by app/admin/layout.tsx so state survives navigation. */
export function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <AdminProvider>
      <AdminLayout>{children}</AdminLayout>
    </AdminProvider>
  );
}

const unavailable: Partial<Record<AdminView, { title: string; description: string; actions: string[] }>> = {
  dispatch: { title: "Dispatch", description: "Dispatch matching runs on the server.", actions: ["Reassign order", "Retry matching", "Dispatch engine config"] },
  finance: { title: "Finance & payouts", description: "Refunds are issued by the server to the original payment method when an order is cancelled.", actions: ["Refund batch", "Reconcile refund", "Payout run"] },
  wallets: { title: "Runner earnings ledgers", description: "Buyer credits and wallets are not offered. Runner earnings are ledger-backed on the server.", actions: ["Freeze wallet", "Unfreeze wallet", "Verify ledger"] },
  campuses: { title: "Campuses & zones", description: "Campus and zone activation require the documented approval gates.", actions: ["Toggle campus", "Toggle zone service"] },
  promotions: { title: "Promotions", description: "Promotions are not built yet.", actions: ["Create promotion", "Toggle promotion"] },
  analytics: { title: "Analytics", description: "See Overview for live platform totals.", actions: ["Export CSV"] },
  notifications: { title: "Notifications", description: "Broadcast notifications are not built yet.", actions: ["Send broadcast"] },
  team: { title: "Admin team", description: "Super admin only (granular roles not built yet).", actions: ["Invite admin", "Change role", "Revoke API sessions"] },
  settings: { title: "Settings & security", description: "Platform settings are managed through server configuration.", actions: ["Maintenance mode", "Enforce MFA", "Session timeouts"] },
};

export function AdminWorkspace({ view }: { view: AdminView }) {
  const placeholder = unavailable[view];
  if (placeholder) return <UnavailableModule {...placeholder} />;
  switch (view) {
    case "users":
    case "people":
      return <UsersModule />;
    case "vendors":
      return <VendorsModule />;
    case "runners":
      return <RunnersModule />;
    case "orders":
      return <OrdersModule />;
    case "services":
      return <ServicesModule />;
    case "pricing":
      return <PricingModule />;
    case "support":
      return <SupportModule />;
    case "audit":
      return <AuditModule />;
    default:
      return <OverviewModule />;
  }
}
