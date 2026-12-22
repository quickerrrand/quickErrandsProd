"use client";

import React, { useState } from "react";
import { adminApi, type AdminRunnerDto, type RunnerServiceCode } from "@/lib/api/admin.api";
import { uploadPrivateFile } from "@/lib/api/private-upload.api";
import { formatLagosDate } from "@/lib/buyer/format";
import { errorMessage, useAdmin, useAdminQuery } from "../admin-context";
import { AdminStatusBadge } from "../components/admin-status-badge";
import { REASON_CODES, useConfirmDialog, type ConfirmRequest } from "../components/admin-confirm-dialog";
import { QueryStatus } from "../components/not-available";

export const RUNNER_SERVICES: { code: RunnerServiceCode; label: string }[] = [
  { code: "FOOD_AND_DRINKS", label: "Food & Drinks" },
  { code: "GROCERIES", label: "Groceries & Shops" },
  { code: "SEND_PACKAGE", label: "Send Package" },
  { code: "CUSTOM_ERRAND", label: "Custom Errand" },
];

/** Eligibility is only what the server says; nothing defaults to eligible. */
export function runnerEligibleServices(r: AdminRunnerDto): RunnerServiceCode[] {
  return r.eligibleServices ?? [];
}

/** Returns an error message, or null if the eligibility request is valid. */
export function validateGasEligibility(gas: boolean, file: File | null, expiresOn: string, now = new Date()): string | null {
  if (!gas) return null;
  if (!file) return "Upload the gas safety evidence document.";
  if (!expiresOn) return "Set the evidence expiry date.";
  if (new Date(`${expiresOn}T23:59:59+01:00`) <= now) return "The expiry date must be in the future.";
  return null;
}

export function RunnersModule() {
  const { notify } = useAdmin();
  const pending = useAdminQuery("pendingRunners", adminApi.listPendingRunners);
  const [dialog, confirm] = useConfirmDialog();
  const [docError, setDocError] = useState<string | null>(null);

  const replace = (updated: AdminRunnerDto) =>
    pending.update((prev) => (prev ?? []).map((r) => (r.id === updated.id ? { ...r, ...updated } : r)));

  const setStatus = (r: AdminRunnerDto, status: "APPROVED" | "REJECTED" | "SUSPENDED") =>
    confirm({
      title: `${status === "APPROVED" ? "Approve" : status === "REJECTED" ? "Reject" : "Suspend"} runner`,
      description: status === "APPROVED" ? "The runner can go online for the services they are eligible for." : "The runner will not receive offers.",
      reasonCodes: [...(status === "APPROVED" ? REASON_CODES.approve : status === "REJECTED" ? REASON_CODES.reject : REASON_CODES.suspend)],
      confirmLabel: status === "APPROVED" ? "Approve" : status === "REJECTED" ? "Reject" : "Suspend",
      tone: status === "APPROVED" ? "action" : "danger",
      run: async (reason) => {
        const updated = await adminApi.updateRunnerStatus(r.id, status, reason);
        if (status === "APPROVED") replace({ ...r, ...updated, status });
        else pending.update((prev) => (prev ?? []).filter((x) => x.id !== r.id));
        notify(`Runner ${status.toLowerCase()}.`);
      },
    });

  const viewDocument = async (id: string) => {
    setDocError(null);
    try {
      const { downloadUrl } = await adminApi.getRunnerIdentityDocument(id);
      window.open(downloadUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      setDocError(errorMessage(err, "Could not open the identity document."));
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text sm:text-2xl">Runners</h1>
        <p className="mt-1 text-xs text-text-muted">
          Applications awaiting review. Service eligibility is granted per service; Cooking Gas needs current, approved safety evidence.
        </p>
      </div>
      <QueryStatus loading={pending.loading} error={pending.error} onRetry={pending.reload} />
      {docError && <p role="alert" className="rounded-lg bg-danger-soft p-2.5 text-xs text-danger">{docError}</p>}
      <ul className="space-y-3">
        {(pending.data ?? []).map((r) => (
          <li key={r.id} className="rounded-card border border-border bg-surface p-4 shadow-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-text">{r.account?.fullName || "—"}</p>
                <p className="text-xs text-text-muted">{r.account?.email || "—"} · {r.account?.phone || "—"}</p>
                <p className="text-xs text-text-muted">Vehicle: {r.vehicleType || "—"} · Applied {r.createdAt ? formatLagosDate(r.createdAt) : "—"}</p>
                <p className="text-xs text-text-muted">
                  Eligible: {runnerEligibleServices(r).join(", ") || "none"}
                  {r.gasEligibilityExpiresAt ? ` · gas evidence expires ${formatLagosDate(r.gasEligibilityExpiresAt)}` : ""}
                </p>
              </div>
              <AdminStatusBadge tone={r.status === "APPROVED" ? "success" : r.status === "PENDING_REVIEW" ? "warning" : "danger"}>{r.status}</AdminStatusBadge>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => viewDocument(r.id)} className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium">View identity document</button>
              {r.status !== "APPROVED" && <button type="button" onClick={() => setStatus(r, "APPROVED")} className="rounded-lg bg-action px-3 py-1.5 text-xs font-medium text-on-action">Approve</button>}
              {r.status === "PENDING_REVIEW" && <button type="button" onClick={() => setStatus(r, "REJECTED")} className="rounded-lg border border-danger/40 px-3 py-1.5 text-xs font-medium text-danger">Reject</button>}
              {r.status === "APPROVED" && <button type="button" onClick={() => setStatus(r, "SUSPENDED")} className="rounded-lg border border-danger/40 px-3 py-1.5 text-xs font-medium text-danger">Suspend</button>}
            </div>
            <EligibilityEditor runner={r} confirm={confirm} onSaved={(u) => { replace(u); notify("Runner eligibility saved."); }} />
          </li>
        ))}
        {!pending.loading && !pending.error && (pending.data?.length ?? 0) === 0 && (
          <li className="rounded-card border border-border bg-surface p-6 text-center text-xs text-text-muted">No runner applications awaiting review.</li>
        )}
      </ul>
      {dialog}
    </div>
  );
}

function EligibilityEditor({
  runner,
  confirm,
  onSaved,
}: {
  runner: AdminRunnerDto;
  confirm: (req: ConfirmRequest) => void;
  onSaved: (r: AdminRunnerDto) => void;
}) {
  const current = runnerEligibleServices(runner);
  const [services, setServices] = useState<RunnerServiceCode[]>(current.filter((s) => s !== "COOKING_GAS"));
  const [gas, setGas] = useState(current.includes("COOKING_GAS"));
  const [file, setFile] = useState<File | null>(null);
  const [expiresOn, setExpiresOn] = useState("");
  const [error, setError] = useState<string | null>(null);
  const idp = `elig-${runner.id}`;

  const save = () => {
    const invalid = validateGasEligibility(gas, file, expiresOn);
    setError(invalid);
    if (invalid) return;
    confirm({
      title: "Update service eligibility",
      description: `Services: ${[...services, ...(gas ? ["COOKING_GAS"] : [])].join(", ") || "none"}.`,
      reasonCodes: [...REASON_CODES.eligibility],
      confirmLabel: "Save eligibility",
      run: async (reason) => {
        const evidenceKey = gas && file ? await uploadPrivateFile("GAS_EVIDENCE", file) : undefined;
        const updated = await adminApi.setRunnerEligibility(
          runner.id,
          gas ? [...services, "COOKING_GAS"] : services,
          evidenceKey ? { evidenceKey, expiresAt: new Date(`${expiresOn}T23:59:59+01:00`).toISOString() } : undefined,
          reason,
        );
        onSaved({ ...runner, ...updated });
      },
    });
  };

  return (
    <fieldset className="mt-3 rounded-lg border border-border p-3">
      <legend className="px-1 text-xs font-medium text-text">Service eligibility</legend>
      <div className="flex flex-wrap gap-3">
        {RUNNER_SERVICES.map((s) => (
          <label key={s.code} className="flex items-center gap-1.5 text-xs">
            <input
              type="checkbox"
              checked={services.includes(s.code)}
              onChange={(e) => setServices((prev) => (e.target.checked ? [...prev, s.code] : prev.filter((x) => x !== s.code)))}
            />
            {s.label}
          </label>
        ))}
        <label className="flex items-center gap-1.5 text-xs">
          <input type="checkbox" checked={gas} onChange={(e) => setGas(e.target.checked)} />
          Cooking Gas (safety-gated)
        </label>
      </div>
      {gas && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label htmlFor={`${idp}-file`} className="text-xs">
            Safety evidence (PDF or image)
            <input id={`${idp}-file`} type="file" accept="application/pdf,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-1 block w-full text-xs" />
          </label>
          <label htmlFor={`${idp}-exp`} className="text-xs">
            Evidence expires on
            <input id={`${idp}-exp`} type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} className="mt-1 block h-9 w-full rounded-lg border border-border px-2 text-xs" />
          </label>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
      <button type="button" onClick={save} className="mt-3 rounded-lg border border-action/40 px-3 py-1.5 text-xs font-medium text-action">Save eligibility</button>
    </fieldset>
  );
}
