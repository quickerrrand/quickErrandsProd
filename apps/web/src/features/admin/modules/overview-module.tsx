"use client";

import React from "react";
import Link from "next/link";
import { adminApi } from "@/lib/api/admin.api";
import { formatNaira } from "@/lib/buyer/format";
import { routes } from "@/lib/routes";
import { useAdminQuery } from "../admin-context";
import { AdminStatsCard } from "../components/admin-stats-card";
import { QueryStatus } from "../components/not-available";

export function OverviewModule() {
  const stats = useAdminQuery("stats", adminApi.getDashboardStats);
  const vendors = useAdminQuery("pendingVendors", adminApi.listPendingVendors);
  const runners = useAdminQuery("pendingRunners", adminApi.listPendingRunners);
  const s = stats.data;
  const show = (n: number | undefined) => (n === undefined ? "—" : n.toLocaleString("en-NG"));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text sm:text-2xl">Platform overview</h1>
        <p className="mt-1 text-xs text-text-muted">Live totals from the server. All-time unless stated.</p>
      </div>
      <QueryStatus loading={stats.loading} error={stats.error} onRetry={stats.reload} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AdminStatsCard label="Total orders" value={show(s?.totalOrdersCount)} />
        <AdminStatsCard label="Delivered orders" value={show(s?.deliveredOrdersCount)} />
        <AdminStatsCard label="Gross merchandise value" value={s ? formatNaira(s.totalGmvKobo) : "—"} />
        <AdminStatsCard label="Campuses" value={show(s?.campusesCount)} />
        <AdminStatsCard label="Vendors" value={show(s?.vendorsCount)} />
        <AdminStatsCard label="Approved runners" value={show(s?.approvedRunnersCount)} />
        <AdminStatsCard label="Runners online now" value={show(s?.onlineRunnersCount)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Link href={routes.admin.vendors} className="rounded-card border border-border bg-surface p-5 shadow-card hover:border-action/40">
          <p className="text-xs text-text-muted">Vendor applications awaiting review</p>
          <p className="mt-1 text-2xl font-semibold text-text">{vendors.data ? vendors.data.length : "—"}</p>
        </Link>
        <Link href={routes.admin.runners} className="rounded-card border border-border bg-surface p-5 shadow-card hover:border-action/40">
          <p className="text-xs text-text-muted">Runner applications awaiting review</p>
          <p className="mt-1 text-2xl font-semibold text-text">{runners.data ? runners.data.length : "—"}</p>
        </Link>
      </div>
    </div>
  );
}
