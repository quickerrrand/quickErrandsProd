"use client";

import React, { useCallback, useState } from "react";
import Link from "next/link";
import { adminOpsApi, type AdminOverviewDto } from "@/lib/api/admin-ops.api";
import { formatNaira } from "@/lib/buyer/format";
import { routes } from "@/lib/routes";
import { usePolling } from "@/features/runner/use-polling";
import { errorMessage } from "../admin-context";
import { AdminStatsCard } from "../components/admin-stats-card";

export const OVERVIEW_REFRESH_MS = 30_000;

/** Today's KPIs and queues; refreshes every 30s, paused while the tab is hidden. */
export function OverviewModule() {
  const [data, setData] = useState<AdminOverviewDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await adminOpsApi.getOverview());
      setUpdatedAt(new Date());
      setError(null);
    } catch (err) {
      setError(errorMessage(err, "Could not load live data."));
      throw err;
    }
  }, []);
  usePolling(load, { baseMs: OVERVIEW_REFRESH_MS, maxMs: 5 * 60_000 });

  const n = (k: keyof AdminOverviewDto) => (data ? Number(data[k]).toLocaleString("en-NG") : "—");
  const queue = (label: string, value: string, href: string, alert = false) => (
    <Link href={href} className={`rounded-card border bg-surface p-5 shadow-card hover:border-action/40 ${alert ? "border-danger/40" : "border-border"}`}>
      <p className="text-xs text-text-muted">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${alert ? "text-danger" : "text-text"}`}>{value}</p>
    </Link>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text sm:text-2xl">Platform overview</h1>
        <p className="mt-1 text-xs text-text-muted">
          Live from the server, today (WAT). Refreshes every 30 seconds while this tab is open.
          {updatedAt ? ` Last updated ${updatedAt.toLocaleTimeString("en-NG", { timeZone: "Africa/Lagos" })}.` : ""}
        </p>
      </div>
      {error && (
        <div role="alert" className="flex items-center justify-between rounded-lg border border-danger/25 bg-danger-soft p-3 text-xs text-danger">
          <span>{error}</span>
          <button type="button" onClick={() => void load().catch(() => undefined)} className="font-semibold underline">Retry</button>
        </div>
      )}
      {!data && !error && <p role="status" className="p-3 text-xs text-text-muted">Loading live data…</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AdminStatsCard label="Orders today" value={n("ordersToday")} />
        <AdminStatsCard label="GMV today" value={data ? formatNaira(data.gmvTodayKobo) : "—"} />
        <AdminStatsCard label="Delivered today" value={n("deliveredToday")} />
        <AdminStatsCard label="Cancelled today" value={n("cancelledToday")} />
        <AdminStatsCard label="Runners online" value={n("onlineRunners")} />
        <AdminStatsCard label="Active jobs" value={n("activeJobs")} />
        <AdminStatsCard label="Failed outbox messages" value={n("failedOutbox")} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {queue("Stuck jobs", n("stuckJobs"), `${routes.admin.dispatch}?stuck=1`, Boolean(data?.stuckJobs))}
        {queue("Jobs searching for a runner", n("searchingJobs"), `${routes.admin.dispatch}?status=SEARCHING_RUNNER`)}
        {queue("Open support tickets", n("openTickets"), routes.admin.support)}
        {queue("Vendor applications awaiting review", n("pendingVendors"), routes.admin.vendors)}
        {queue("Runner applications awaiting review", n("pendingRunners"), routes.admin.runners)}
      </div>
    </div>
  );
}
