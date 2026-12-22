"use client";

import React, { useState } from "react";
import { adminApi, type AuditLogDto, type Page } from "@/lib/api/admin.api";
import { formatLagosDate } from "@/lib/buyer/format";
import { useAdminQuery } from "../admin-context";
import { QueryStatus } from "../components/not-available";
import { Pager } from "./users-module";

const PAGE_SIZE = 50;

/** Server audit log only (GET /admin/audit-logs). The client never writes audit entries. */
export function AuditModule() {
  const [page, setPage] = useState(1);
  const logs = useAdminQuery<Page<AuditLogDto>>(`audit:${page}`, () => adminApi.getAuditLogs(page, PAGE_SIZE));

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text sm:text-2xl">Audit trail</h1>
          <p className="mt-1 text-xs text-text-muted">Recorded by the server for every admin change. Read-only.</p>
        </div>
        <button type="button" onClick={logs.reload} className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium">Refresh</button>
      </div>
      <QueryStatus loading={logs.loading} error={logs.error} onRetry={logs.reload} />
      <div className="overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full text-left text-xs">
          <thead className="bg-surface-subtle text-text-muted">
            <tr>
              <th className="p-3 font-medium">Time (WAT)</th>
              <th className="p-3 font-medium">Actor</th>
              <th className="p-3 font-medium">Action</th>
              <th className="p-3 font-medium">Resource</th>
              <th className="p-3 font-medium">Reason</th>
              <th className="p-3 font-medium">IP</th>
            </tr>
          </thead>
          <tbody>
            {(logs.data?.data ?? []).map((l) => (
              <tr key={l.id} className="border-t border-border align-top">
                <td className="whitespace-nowrap p-3">{formatLagosDate(l.createdAt)}</td>
                <td className="p-3">
                  <p className="font-medium text-text">{l.actorName || l.actorEmail || l.actorId || "—"}</p>
                  <p className="text-text-muted">{l.actorRole}</p>
                </td>
                <td className="p-3">{l.action}</td>
                <td className="p-3">{l.resourceType} · <span className="font-mono">{l.resourceId}</span></td>
                <td className="p-3">
                  {l.reasonCode && <p className="font-medium">{l.reasonCode}</p>}
                  <p className="text-text-muted">{l.reason || l.note || "—"}</p>
                </td>
                <td className="p-3 font-mono">{l.ipAddress || "—"}</td>
              </tr>
            ))}
            {!logs.loading && !logs.error && (logs.data?.data.length ?? 0) === 0 && (
              <tr><td colSpan={6} className="p-6 text-center text-text-muted">No audit entries.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <Pager page={page} total={logs.data?.total ?? 0} pageSize={PAGE_SIZE} onPage={setPage} />
    </div>
  );
}
