"use client";

import React, { useState } from "react";
import { adminApi, type AdminVendorDto, type VendorStatus } from "@/lib/api/admin.api";
import { useAdmin, useAdminQuery } from "../admin-context";
import { AdminStatusBadge, type StatusTone } from "../components/admin-status-badge";
import { REASON_CODES, useConfirmDialog } from "../components/admin-confirm-dialog";
import { QueryStatus } from "../components/not-available";

const statusTone: Record<VendorStatus, StatusTone> = { PENDING: "warning", APPROVED: "success", REJECTED: "danger", SUSPENDED: "neutral" };

export function vendorStatusOf(v: AdminVendorDto): VendorStatus {
  return v.status ?? (v.isVerified ? "APPROVED" : "PENDING");
}

export function VendorsModule() {
  const { notify } = useAdmin();
  const pending = useAdminQuery("pendingVendors", adminApi.listPendingVendors);
  const [dialog, confirm] = useConfirmDialog();
  const [suspendId, setSuspendId] = useState("");

  const act = (id: string, label: string, status: Exclude<VendorStatus, "PENDING">) =>
    confirm({
      title: `${status === "APPROVED" ? "Approve" : status === "REJECTED" ? "Reject" : "Suspend"} vendor`,
      description:
        status === "APPROVED"
          ? `${label} will be able to receive orders on its campus.`
          : status === "REJECTED"
            ? `${label}'s application will be rejected. The vendor can re-apply.`
            : `${label} will stop receiving orders until reactivated.`,
      reasonCodes: [...(status === "APPROVED" ? REASON_CODES.approve : status === "REJECTED" ? REASON_CODES.reject : REASON_CODES.suspend)],
      confirmLabel: status === "APPROVED" ? "Approve" : status === "REJECTED" ? "Reject" : "Suspend",
      tone: status === "APPROVED" ? "action" : "danger",
      run: async (reason) => {
        await adminApi.setVendorStatus(id, status, reason);
        // Only after the server confirms: drop the vendor from the pending queue.
        pending.update((prev) => (prev ?? []).filter((v) => v.id !== id));
        notify(`Vendor ${status.toLowerCase()}.`);
        setSuspendId("");
      },
    });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text sm:text-2xl">Vendors</h1>
        <p className="mt-1 text-xs text-text-muted">Applications awaiting review. Changes are saved on the server before they show here.</p>
      </div>
      <QueryStatus loading={pending.loading} error={pending.error} onRetry={pending.reload} />
      <ul className="space-y-3">
        {(pending.data ?? []).map((v) => (
          <li key={v.id} className="rounded-card border border-border bg-surface p-4 shadow-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-text">{v.name}</p>
                <p className="text-xs text-text-muted">{v.category} · {v.addressText || "—"}</p>
                <p className="text-xs text-text-muted">Phone: {v.phone || "—"} · Campus: <span className="font-mono">{v.campusId || "—"}</span></p>
                {v.description && <p className="mt-1 text-xs text-text">{v.description}</p>}
              </div>
              <AdminStatusBadge tone={statusTone[vendorStatusOf(v)]}>{vendorStatusOf(v)}</AdminStatusBadge>
            </div>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => act(v.id, v.name, "APPROVED")} className="rounded-lg bg-action px-3 py-1.5 text-xs font-medium text-on-action">Approve</button>
              <button type="button" onClick={() => act(v.id, v.name, "REJECTED")} className="rounded-lg border border-danger/40 px-3 py-1.5 text-xs font-medium text-danger">Reject</button>
            </div>
          </li>
        ))}
        {!pending.loading && !pending.error && (pending.data?.length ?? 0) === 0 && (
          <li className="rounded-card border border-border bg-surface p-6 text-center text-xs text-text-muted">No vendor applications awaiting review.</li>
        )}
      </ul>
      <form
        className="rounded-card border border-border bg-surface p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (suspendId.trim()) act(suspendId.trim(), `Vendor ${suspendId.trim()}`, "SUSPENDED");
        }}
      >
        <label htmlFor="suspend-vendor" className="text-xs font-medium text-text">Suspend an approved vendor by ID</label>
        <div className="mt-2 flex gap-2">
          <input id="suspend-vendor" value={suspendId} onChange={(e) => setSuspendId(e.target.value)} className="h-9 flex-1 rounded-lg border border-border px-3 font-mono text-xs" />
          <button type="submit" disabled={!suspendId.trim()} className="rounded-lg border border-danger/40 px-3 text-xs font-medium text-danger disabled:opacity-40">Suspend</button>
        </div>
      </form>
      {dialog}
    </div>
  );
}
