"use client";

import React, { useRef, useState } from "react";
import { adminApi, type AdminRunnerDto, type Page } from "@/lib/api/admin.api";
import { adminOpsApi, type AdminDispatchJobDto } from "@/lib/api/admin-ops.api";
import { formatLagosDate } from "@/lib/buyer/format";
import { useAdmin, useAdminQuery } from "../admin-context";
import { AdminStatusBadge } from "../components/admin-status-badge";
import { REASON_CODES, useConfirmDialog } from "../components/admin-confirm-dialog";
import { QueryStatus } from "../components/not-available";

export type DispatchFilter = "all" | "searching" | "stuck";
type Filter = DispatchFilter;
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All open" },
  { id: "searching", label: "Searching" },
  { id: "stuck", label: "Stuck" },
];

/** Approved runners that are online now; the picker only offers these. */
export function availableRunners(runners: AdminRunnerDto[] | undefined): AdminRunnerDto[] {
  return (runners ?? []).filter((r) => r.status === "APPROVED" && r.presence?.isOnline);
}

function RunnerPicker({ runners, onChange }: { runners: AdminRunnerDto[]; onChange: (id: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <div className="space-y-1.5">
      <label htmlFor="reassign-runner" className="text-xs font-medium text-text">Runner</label>
      <select
        id="reassign-runner"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          onChange(e.target.value);
        }}
        className="h-10 w-full rounded-lg border border-border bg-surface px-2.5 text-sm"
      >
        <option value="">Let dispatch offer it to the next eligible runner</option>
        {runners.map((r) => (
          <option key={r.id} value={r.id}>{r.account?.fullName || r.account?.phone || r.id} · {r.vehicleType}</option>
        ))}
      </select>
      <p className="text-[11px] text-text-muted">Only approved runners who are online are listed. The server still checks service eligibility.</p>
    </div>
  );
}

export function DispatchModule({ initialFilter = "all" }: { initialFilter?: Filter }) {
  const { notify } = useAdmin();
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const jobs = useAdminQuery<Page<AdminDispatchJobDto>>(`dispatch:${filter}`, () =>
    adminOpsApi.listDispatchJobs(filter === "stuck" ? { stuck: true } : filter === "searching" ? { status: "SEARCHING_RUNNER" } : {}),
  );
  const runners = useAdminQuery("pendingRunners", adminApi.listPendingRunners);
  const [dialog, confirm] = useConfirmDialog();
  const picked = useRef("");

  const retry = (j: AdminDispatchJobDto) =>
    confirm({
      title: `Retry matching · ${j.orderNumber ?? j.orderId}`,
      description: "Starts a new offer wave to eligible runners nearby.",
      reasonCodes: [...REASON_CODES.dispatch],
      confirmLabel: "Retry matching",
      run: async (reason) => {
        await adminOpsApi.retryDispatchJob(j.id, reason);
        notify("Matching restarted.");
        await jobs.reload();
      },
    });

  const reassign = (j: AdminDispatchJobDto) => {
    picked.current = "";
    confirm({
      title: `Reassign · ${j.orderNumber ?? j.orderId}`,
      description: j.runnerId ? "The current runner is released from this job." : "Assign this job to a runner.",
      reasonCodes: [...REASON_CODES.dispatch],
      confirmLabel: "Reassign",
      tone: "warning",
      extra: <RunnerPicker runners={availableRunners(runners.data)} onChange={(id) => (picked.current = id)} />,
      run: async (reason) => {
        await adminOpsApi.reassignDispatchJob(j.id, picked.current || undefined, reason);
        notify("Job reassigned.");
        await jobs.reload();
      },
    });
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text sm:text-2xl">Dispatch centre</h1>
        <p className="mt-1 text-xs text-text-muted">Fulfilment jobs from the server. Retry or reassign stuck jobs; every action is audited.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter jobs">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)} className={`rounded-full border px-3 py-1.5 text-xs ${filter === f.id ? "border-action bg-surface-brand-soft text-action" : "border-border text-text-muted"}`}>
            {f.label}
          </button>
        ))}
        <button type="button" onClick={() => void jobs.reload()} className="ml-auto rounded-lg border border-border px-3 py-1.5 text-xs">Refresh</button>
      </div>
      <QueryStatus loading={jobs.loading} error={jobs.error} onRetry={jobs.reload} />
      <div className="overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full text-left text-xs">
          <thead className="bg-surface-subtle text-text-muted">
            <tr>
              <th className="p-3 font-medium">Order</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium">Runner</th>
              <th className="p-3 font-medium">Waves</th>
              <th className="p-3 font-medium">Updated</th>
              <th className="p-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {(jobs.data?.data ?? []).map((j) => (
              <tr key={j.id}>
                <td className="p-3 font-medium">{j.orderNumber ?? j.orderId}{j.serviceType ? <span className="block text-text-muted">{j.serviceType.replaceAll("_", " ")}</span> : null}</td>
                <td className="p-3">
                  <AdminStatusBadge tone={j.stuck || j.needsSupport ? "danger" : j.status === "SEARCHING_RUNNER" ? "warning" : "neutral"}>{j.status}</AdminStatusBadge>
                  {j.stuck && <span className="ml-1 text-danger">stuck</span>}
                </td>
                <td className="p-3">{j.runnerName ?? (j.runnerId ? j.runnerId.slice(0, 8) : "—")}</td>
                <td className="p-3">{j.wave ?? "—"}</td>
                <td className="p-3">{formatLagosDate(j.updatedAt ?? j.createdAt)}</td>
                <td className="p-3">
                  <div className="flex gap-2">
                    <button type="button" onClick={() => retry(j)} className="rounded-lg border border-action/40 px-2.5 py-1 font-medium text-action">Retry</button>
                    <button type="button" onClick={() => reassign(j)} className="rounded-lg border border-warning/40 px-2.5 py-1 font-medium text-warning">Reassign</button>
                  </div>
                </td>
              </tr>
            ))}
            {!jobs.loading && !jobs.error && (jobs.data?.data.length ?? 0) === 0 && (
              <tr><td colSpan={6} className="p-6 text-center text-text-muted">No jobs match this filter.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {dialog}
    </div>
  );
}
