"use client";

import React, { useRef, useState } from "react";
import { getStoredUser } from "@/lib/api/api-client";
import type { Page } from "@/lib/api/admin.api";
import {
  adminOpsApi,
  type DisputeDto,
  type PayoutBatchDto,
  type PayoutDto,
  type PayoutStatus,
  type ReconciliationItemDto,
} from "@/lib/api/admin-ops.api";
import { formatLagosDate, formatNaira } from "@/lib/buyer/format";
import { useAdmin, useAdminQuery } from "../admin-context";
import { AdminStatsCard } from "../components/admin-stats-card";
import { AdminStatusBadge } from "../components/admin-status-badge";
import { REASON_CODES, useConfirmDialog, type ConfirmRequest } from "../components/admin-confirm-dialog";
import { QueryStatus } from "../components/not-available";

const PAYOUT_STATUSES: PayoutStatus[] = ["PENDING", "HELD", "PROCESSING", "PAID", "FAILED", "REVERSED"];

/** Maker-checker: the admin who created a batch can never approve it. */
export function canApproveBatch(batch: PayoutBatchDto, adminId: string | undefined, payoutsEnabled: boolean): boolean {
  return payoutsEnabled && Boolean(adminId) && batch.createdBy !== adminId && !batch.approvedBy;
}

type Confirm = (req: ConfirmRequest) => void;

export function FinanceModule() {
  const summary = useAdminQuery("finance:summary", adminOpsApi.getFinanceSummary);
  const [dialog, confirm] = useConfirmDialog();
  const s = summary.data;
  const payoutsEnabled = s?.payoutsEnabled === true;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text sm:text-2xl">Finance & payouts</h1>
        <p className="mt-1 text-xs text-text-muted">Ledger totals from the server. Refunds go to the original payment method; nothing here moves money unless payouts are enabled.</p>
      </div>
      <QueryStatus loading={summary.loading} error={summary.error} onRetry={summary.reload} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AdminStatsCard label="Captured" value={s ? formatNaira(s.capturedKobo) : "—"} />
        <AdminStatsCard label="Refunded" value={s ? formatNaira(s.refundedKobo) : "—"} />
        <AdminStatsCard label="Runner payable" value={s ? formatNaira(s.runnerPayableKobo) : "—"} />
        <AdminStatsCard label="Vendor payable" value={s ? formatNaira(s.vendorPayableKobo) : "—"} />
        <AdminStatsCard label="Platform revenue" value={s ? formatNaira(s.platformRevenueKobo) : "—"} />
        <AdminStatsCard label="Tax payable" value={s ? formatNaira(s.taxPayableKobo) : "—"} />
        <AdminStatsCard label="Unreconciled items" value={s ? s.unreconciledCount : "—"} />
        <AdminStatsCard label="Open disputes" value={s ? s.openDisputes : "—"} />
      </div>
      {s && !payoutsEnabled && (
        <p role="status" className="rounded-lg border border-warning/25 bg-warning-soft p-3 text-xs text-warning">
          Payouts disabled. Payout batches cannot be created or approved until payouts are approved for launch (ENABLE_PAYOUTS).
        </p>
      )}
      <ReconciliationSection confirm={confirm} onChanged={summary.reload} />
      <PayoutsSection confirm={confirm} />
      <BatchesSection confirm={confirm} payoutsEnabled={payoutsEnabled} />
      <DisputesSection confirm={confirm} onChanged={summary.reload} />
      {dialog}
    </div>
  );
}

function Section({ title, children, actions }: { title: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3 rounded-card border border-border bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

const Empty = ({ text }: { text: string }) => <li className="p-4 text-center text-xs text-text-muted">{text}</li>;

function ReconciliationSection({ confirm, onChanged }: { confirm: Confirm; onChanged: () => void }) {
  const { notify } = useAdmin();
  const [status, setStatus] = useState<"OPEN" | "RESOLVED">("OPEN");
  const items = useAdminQuery<Page<ReconciliationItemDto>>(`finance:recon:${status}`, () => adminOpsApi.listReconciliation(status));
  const resolve = (item: ReconciliationItemDto) =>
    confirm({
      title: "Resolve reconciliation item",
      description: `${item.description ?? item.type ?? "Item"}${item.reference ? ` · ${item.reference}` : ""}. Record how the mismatch was settled.`,
      reasonCodes: [...REASON_CODES.reconcile],
      confirmLabel: "Mark resolved",
      run: async (reason) => {
        await adminOpsApi.resolveReconciliation(item.id, reason);
        items.update((prev) => ({ data: (prev?.data ?? []).filter((x) => x.id !== item.id), total: Math.max(0, (prev?.total ?? 1) - 1) }));
        notify("Reconciliation item resolved.");
        onChanged();
      },
    });
  return (
    <Section
      title="Reconciliation"
      actions={
        <select aria-label="Reconciliation status" value={status} onChange={(e) => setStatus(e.target.value as "OPEN" | "RESOLVED")} className="h-8 rounded-lg border border-border bg-surface px-2 text-xs">
          <option value="OPEN">Open</option>
          <option value="RESOLVED">Resolved</option>
        </select>
      }
    >
      <QueryStatus loading={items.loading} error={items.error} onRetry={items.reload} />
      <ul className="divide-y divide-border text-xs">
        {(items.data?.data ?? []).map((i) => (
          <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>
              <span className="block font-medium text-text">{i.description ?? i.type ?? i.id}</span>
              <span className="text-text-muted">{i.reference ?? ""} · {formatLagosDate(i.createdAt)}{i.amountKobo !== undefined ? ` · ${formatNaira(i.amountKobo)}` : ""}</span>
            </span>
            {i.status === "OPEN" ? (
              <button type="button" onClick={() => resolve(i)} className="rounded-lg border border-action/40 px-2.5 py-1 font-medium text-action">Resolve</button>
            ) : (
              <AdminStatusBadge tone="success">RESOLVED</AdminStatusBadge>
            )}
          </li>
        ))}
        {!items.loading && !items.error && (items.data?.data.length ?? 0) === 0 && <Empty text="Nothing to reconcile." />}
      </ul>
    </Section>
  );
}

function PayoutsSection({ confirm }: { confirm: Confirm }) {
  const { notify } = useAdmin();
  const [status, setStatus] = useState("");
  const payouts = useAdminQuery<Page<PayoutDto>>(`finance:payouts:${status}`, () => adminOpsApi.listPayouts(status));
  const act = (p: PayoutDto, kind: "hold" | "release") =>
    confirm({
      title: `${kind === "hold" ? "Hold" : "Release"} payout`,
      description: `${formatNaira(p.amountKobo)} to ${p.beneficiaryName ?? "beneficiary"}. ${kind === "hold" ? "It will not be paid until released." : "It becomes eligible for the next approved batch."}`,
      reasonCodes: [...(kind === "hold" ? REASON_CODES.payoutHold : REASON_CODES.payoutRelease)],
      confirmLabel: kind === "hold" ? "Hold payout" : "Release payout",
      tone: kind === "hold" ? "warning" : "action",
      run: async (reason) => {
        const saved = await (kind === "hold" ? adminOpsApi.holdPayout(p.id, reason) : adminOpsApi.releasePayout(p.id, reason));
        payouts.update((prev) => ({
          data: (prev?.data ?? []).map((x) => (x.id === p.id ? { ...x, ...saved, status: saved?.status ?? (kind === "hold" ? "HELD" : "PENDING") } : x)),
          total: prev?.total ?? 0,
        }));
        notify(kind === "hold" ? "Payout held." : "Payout released.");
      },
    });
  return (
    <Section
      title="Payouts"
      actions={
        <select aria-label="Payout status" value={status} onChange={(e) => setStatus(e.target.value)} className="h-8 rounded-lg border border-border bg-surface px-2 text-xs">
          <option value="">All</option>
          {PAYOUT_STATUSES.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      }
    >
      <QueryStatus loading={payouts.loading} error={payouts.error} onRetry={payouts.reload} />
      <ul className="divide-y divide-border text-xs">
        {(payouts.data?.data ?? []).map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>
              <span className="block font-medium text-text">{formatNaira(p.amountKobo)} · {p.beneficiaryName ?? p.beneficiaryType ?? "—"}</span>
              <span className="text-text-muted">
                {p.paidAt ? `Paid ${formatLagosDate(p.paidAt)}` : p.scheduledFor ? `Scheduled ${formatLagosDate(p.scheduledFor)}` : "Not scheduled"}
                {p.failureReason ? ` · ${p.failureReason}` : ""}
              </span>
            </span>
            <span className="flex items-center gap-2">
              <AdminStatusBadge tone={p.status === "PAID" ? "success" : p.status === "HELD" ? "warning" : p.status === "FAILED" || p.status === "REVERSED" ? "danger" : "neutral"}>{p.status}</AdminStatusBadge>
              {p.status === "PENDING" && <button type="button" onClick={() => act(p, "hold")} className="rounded-lg border border-warning/40 px-2.5 py-1 font-medium text-warning">Hold</button>}
              {p.status === "HELD" && <button type="button" onClick={() => act(p, "release")} className="rounded-lg border border-action/40 px-2.5 py-1 font-medium text-action">Release</button>}
            </span>
          </li>
        ))}
        {!payouts.loading && !payouts.error && (payouts.data?.data.length ?? 0) === 0 && <Empty text="No payouts." />}
      </ul>
    </Section>
  );
}

function BatchesSection({ confirm, payoutsEnabled }: { confirm: Confirm; payoutsEnabled: boolean }) {
  const { notify } = useAdmin();
  const batches = useAdminQuery<Page<PayoutBatchDto>>("finance:batches", adminOpsApi.listPayoutBatches);
  const adminId = getStoredUser()?.id;

  const create = () =>
    confirm({
      title: "Create payout batch",
      description: "Builds a batch from eligible runner and vendor balances (holds respected). A different admin must approve it before any transfer.",
      reasonCodes: [...REASON_CODES.payoutBatch],
      confirmLabel: "Create batch",
      run: async (reason) => {
        const created = await adminOpsApi.createPayoutBatch(reason);
        batches.update((prev) => ({ data: [created, ...(prev?.data ?? [])], total: (prev?.total ?? 0) + 1 }));
        notify("Payout batch created. Another admin must approve it.");
      },
    });

  const approve = (b: PayoutBatchDto) =>
    confirm({
      title: "Approve payout batch",
      description: `${b.payoutCount ?? "?"} payouts · ${b.totalKobo !== undefined ? formatNaira(b.totalKobo) : "—"}. Approving starts the bank transfers.`,
      reasonCodes: [...REASON_CODES.payoutBatchApprove],
      confirmLabel: "Approve and pay",
      tone: "warning",
      run: async (reason) => {
        const saved = await adminOpsApi.approvePayoutBatch(b.id, reason);
        batches.update((prev) => ({ data: (prev?.data ?? []).map((x) => (x.id === b.id ? { ...x, ...saved } : x)), total: prev?.total ?? 0 }));
        notify("Payout batch approved.");
      },
    });

  return (
    <Section
      title="Payout batches"
      actions={
        <button type="button" onClick={create} disabled={!payoutsEnabled} className="rounded-lg bg-action px-3 py-1.5 text-xs font-medium text-on-action disabled:cursor-not-allowed disabled:opacity-50">
          {payoutsEnabled ? "Create batch" : "Payouts disabled"}
        </button>
      }
    >
      <QueryStatus loading={batches.loading} error={batches.error} onRetry={batches.reload} />
      <ul className="divide-y divide-border text-xs">
        {(batches.data?.data ?? []).map((b) => {
          const mine = Boolean(adminId) && b.createdBy === adminId;
          return (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <span className="block font-medium text-text">{b.payoutCount ?? "?"} payouts · {b.totalKobo !== undefined ? formatNaira(b.totalKobo) : "—"}</span>
                <span className="text-text-muted">Created {formatLagosDate(b.createdAt)}{mine ? " by you" : ""}{b.approvedBy ? " · approved" : ""}</span>
              </span>
              <span className="flex items-center gap-2">
                <AdminStatusBadge tone={b.approvedBy ? "success" : "warning"}>{b.status}</AdminStatusBadge>
                {!b.approvedBy && (
                  <button
                    type="button"
                    onClick={() => approve(b)}
                    disabled={!canApproveBatch(b, adminId, payoutsEnabled)}
                    title={mine ? "You created this batch; another admin must approve it." : !payoutsEnabled ? "Payouts disabled" : undefined}
                    className="rounded-lg border border-action/40 px-2.5 py-1 font-medium text-action disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {mine ? "Needs another admin" : payoutsEnabled ? "Approve" : "Payouts disabled"}
                  </button>
                )}
              </span>
            </li>
          );
        })}
        {!batches.loading && !batches.error && (batches.data?.data.length ?? 0) === 0 && <Empty text="No payout batches." />}
      </ul>
    </Section>
  );
}

function DisputeFields({ onChange }: { onChange: (v: { outcome: "ACCEPTED" | "CONTESTED"; evidenceNote: string }) => void }) {
  const [v, setV] = useState<{ outcome: "ACCEPTED" | "CONTESTED"; evidenceNote: string }>({ outcome: "CONTESTED", evidenceNote: "" });
  const set = (next: typeof v) => {
    setV(next);
    onChange(next);
  };
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <label htmlFor="dispute-outcome" className="text-xs font-medium text-text">Outcome</label>
        <select id="dispute-outcome" value={v.outcome} onChange={(e) => set({ ...v, outcome: e.target.value as "ACCEPTED" | "CONTESTED" })} className="h-10 w-full rounded-lg border border-border bg-surface px-2.5 text-sm">
          <option value="CONTESTED">Contest (send evidence)</option>
          <option value="ACCEPTED">Accept (refund the buyer)</option>
        </select>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="dispute-evidence" className="text-xs font-medium text-text">Evidence summary</label>
        <textarea id="dispute-evidence" rows={3} value={v.evidenceNote} onChange={(e) => set({ ...v, evidenceNote: e.target.value })} className="w-full rounded-lg border border-border bg-surface p-2.5 text-sm" />
      </div>
    </div>
  );
}

function DisputesSection({ confirm, onChanged }: { confirm: Confirm; onChanged: () => void }) {
  const { notify } = useAdmin();
  const disputes = useAdminQuery<Page<DisputeDto>>("finance:disputes", adminOpsApi.listDisputes);
  const fields = useRef<{ outcome: "ACCEPTED" | "CONTESTED"; evidenceNote: string }>({ outcome: "CONTESTED", evidenceNote: "" });
  const resolve = (d: DisputeDto) => {
    fields.current = { outcome: "CONTESTED", evidenceNote: "" };
    confirm({
      title: `Resolve dispute · ${d.orderNumber ?? d.orderId ?? d.id}`,
      description: `${d.amountKobo !== undefined ? formatNaira(d.amountKobo) : ""} ${d.reason ?? ""}`.trim() || "Card dispute",
      reasonCodes: [...REASON_CODES.dispute],
      confirmLabel: "Submit",
      tone: "warning",
      extra: <DisputeFields onChange={(v) => (fields.current = v)} />,
      run: async (reason) => {
        const { outcome, evidenceNote } = fields.current;
        if (outcome === "CONTESTED" && evidenceNote.trim().length < 10) throw new Error("Summarise the evidence (at least 10 characters) to contest.");
        const saved = await adminOpsApi.resolveDispute(d.id, outcome, evidenceNote.trim(), reason);
        disputes.update((prev) => ({ data: (prev?.data ?? []).map((x) => (x.id === d.id ? { ...x, ...saved } : x)), total: prev?.total ?? 0 }));
        notify("Dispute response submitted.");
        onChanged();
      },
    });
  };
  const open = (d: DisputeDto) => !["RESOLVED", "WON", "LOST", "ACCEPTED", "CONTESTED", "CLOSED"].includes(d.status);
  return (
    <Section title="Disputes (chargebacks)">
      <QueryStatus loading={disputes.loading} error={disputes.error} onRetry={disputes.reload} />
      <ul className="divide-y divide-border text-xs">
        {(disputes.data?.data ?? []).map((d) => (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>
              <span className="block font-medium text-text">{d.orderNumber ?? d.orderId ?? d.id} · {d.amountKobo !== undefined ? formatNaira(d.amountKobo) : "—"}</span>
              <span className="text-text-muted">{d.reason ?? ""}{d.dueBy ? ` · respond by ${formatLagosDate(d.dueBy)}` : ""}</span>
            </span>
            <span className="flex items-center gap-2">
              <AdminStatusBadge tone={open(d) ? "warning" : "neutral"}>{d.status}</AdminStatusBadge>
              {open(d) && <button type="button" onClick={() => resolve(d)} className="rounded-lg border border-action/40 px-2.5 py-1 font-medium text-action">Resolve</button>}
            </span>
          </li>
        ))}
        {!disputes.loading && !disputes.error && (disputes.data?.data.length ?? 0) === 0 && <Empty text="No disputes." />}
      </ul>
    </Section>
  );
}
