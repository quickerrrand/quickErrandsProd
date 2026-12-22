"use client";

import React, { useState } from "react";
import { adminApi, type PricingPolicyDto, type PricingPolicyInput } from "@/lib/api/admin.api";
import { getStoredUser } from "@/lib/api";
import { formatLagosDate, formatNaira } from "@/lib/buyer/format";
import { useAdmin, useAdminQuery } from "../admin-context";
import { AdminStatusBadge } from "../components/admin-status-badge";
import { REASON_CODES, useConfirmDialog } from "../components/admin-confirm-dialog";
import { QueryStatus } from "../components/not-available";

type NumericField = Exclude<keyof PricingPolicyInput, "effectiveAt">;

const FIELDS: { key: NumericField; label: string; kind: "kobo" | "bps" | "meters" }[] = [
  { key: "baseDeliveryFeeKobo", label: "Base delivery fee (kobo)", kind: "kobo" },
  { key: "perStepFeeKobo", label: "Fee per distance step (kobo)", kind: "kobo" },
  { key: "stepMeters", label: "Distance step (metres)", kind: "meters" },
  { key: "freeDistanceMeters", label: "Free distance (metres)", kind: "meters" },
  { key: "serviceFeeBps", label: "Service fee (bps, 100 = 1%)", kind: "bps" },
  { key: "serviceFeeMinKobo", label: "Service fee minimum (kobo)", kind: "kobo" },
  { key: "serviceFeeMaxKobo", label: "Service fee maximum (kobo)", kind: "kobo" },
  { key: "vendorCommissionBps", label: "Vendor commission (bps)", kind: "bps" },
  { key: "platformDeliveryShareBps", label: "Platform share of delivery fee (bps)", kind: "bps" },
  { key: "vatBps", label: "VAT (bps)", kind: "bps" },
];

export type PricingDraft = Record<NumericField, string> & { effectiveAt: string };

/** Validates a draft: non-negative integers, bps ≤ 10000, step > 0, min ≤ max, effective date in the future (WAT). */
export function validatePricingDraft(draft: PricingDraft, now = new Date()): { errors: string[]; input?: PricingPolicyInput } {
  const errors: string[] = [];
  const values = {} as Record<NumericField, number>;
  for (const f of FIELDS) {
    const raw = draft[f.key].trim();
    if (!/^\d+$/.test(raw)) {
      errors.push(`${f.label} must be a whole number.`);
      continue;
    }
    const n = Number(raw);
    if (f.kind === "bps" && n > 10000) errors.push(`${f.label} must be at most 10000.`);
    values[f.key] = n;
  }
  if (values.stepMeters === 0) errors.push("Distance step must be greater than 0.");
  if (values.serviceFeeMinKobo > values.serviceFeeMaxKobo) errors.push("Service fee minimum must not exceed the maximum.");
  const effective = draft.effectiveAt ? new Date(`${draft.effectiveAt}:00+01:00`) : null;
  if (!effective || Number.isNaN(effective.getTime())) errors.push("Set an effective date and time.");
  else if (effective <= now) errors.push("The effective date must be in the future.");
  if (errors.length) return { errors };
  return { errors, input: { ...values, effectiveAt: effective!.toISOString() } };
}

const emptyDraft = (): PricingDraft => ({
  ...(Object.fromEntries(FIELDS.map((f) => [f.key, ""])) as Record<NumericField, string>),
  effectiveAt: "",
});

export function PricingModule() {
  const { notify } = useAdmin();
  const policies = useAdminQuery("pricingPolicies", adminApi.listPricingPolicies);
  const [dialog, confirm] = useConfirmDialog();
  const [draft, setDraft] = useState<PricingDraft>(emptyDraft);
  const [errors, setErrors] = useState<string[]>([]);
  const me = getStoredUser()?.id;

  const submitDraft = (e: React.FormEvent) => {
    e.preventDefault();
    const { errors: errs, input } = validatePricingDraft(draft);
    setErrors(errs);
    if (!input) return;
    confirm({
      title: "Create pricing draft",
      description: "Creates a draft. It applies to new quotes from its effective time only after a different admin approves it.",
      reasonCodes: [...REASON_CODES.pricing],
      confirmLabel: "Create draft",
      run: async (reason) => {
        const created = await adminApi.createPricingPolicy(input, reason);
        policies.update((prev) => [created, ...(prev ?? [])]);
        setDraft(emptyDraft());
        notify("Pricing draft created. A different admin must approve it.");
      },
    });
  };

  const approve = (p: PricingPolicyDto) =>
    confirm({
      title: "Approve pricing policy",
      description: `Applies to new quotes from ${formatLagosDate(p.effectiveAt)} (WAT). Existing quotes and orders are unaffected.`,
      reasonCodes: [...REASON_CODES.pricingApprove],
      confirmLabel: "Approve",
      run: async (reason) => {
        const updated = await adminApi.approvePricingPolicy(p.id, reason);
        policies.update((prev) => (prev ?? []).map((x) => (x.id === p.id ? { ...x, ...updated } : x)));
        notify("Pricing policy approved.");
      },
    });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text sm:text-2xl">Pricing policies</h1>
        <p className="mt-1 text-xs text-text-muted">Prices are computed by the server from the approved policy in effect when a quote is made.</p>
      </div>
      <QueryStatus loading={policies.loading} error={policies.error} onRetry={policies.reload} />
      <ul className="space-y-3">
        {(policies.data ?? []).map((p) => {
          const isDraft = !p.approvedBy && (p.status ?? "DRAFT").toUpperCase() === "DRAFT";
          const ownDraft = Boolean(me && p.createdBy === me);
          return (
            <li key={p.id} className="rounded-card border border-border bg-surface p-4 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-text">{p.version ? `Version ${p.version}` : p.id}</p>
                  <p className="text-xs text-text-muted">Effective {formatLagosDate(p.effectiveAt)} (WAT)</p>
                </div>
                <AdminStatusBadge tone={isDraft ? "warning" : "success"}>{p.status ?? (isDraft ? "DRAFT" : "APPROVED")}</AdminStatusBadge>
              </div>
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-3">
                {FIELDS.map((f) => (
                  <div key={f.key}>
                    <dt className="text-text-muted">{f.label}</dt>
                    <dd className="font-medium">{f.kind === "kobo" ? formatNaira(p[f.key]) : f.kind === "bps" ? `${(p[f.key] / 100).toFixed(2)}%` : `${p[f.key]} m`}</dd>
                  </div>
                ))}
              </dl>
              {isDraft && (
                <div className="mt-3">
                  <button type="button" disabled={ownDraft} onClick={() => approve(p)} className="rounded-lg bg-action px-3 py-1.5 text-xs font-medium text-on-action disabled:opacity-40">Approve</button>
                  {ownDraft && <p className="mt-1 text-[11px] text-text-muted">You created this draft; a different admin must approve it.</p>}
                </div>
              )}
            </li>
          );
        })}
        {!policies.loading && !policies.error && (policies.data?.length ?? 0) === 0 && (
          <li className="rounded-card border border-border bg-surface p-6 text-center text-xs text-text-muted">No pricing policies yet.</li>
        )}
      </ul>

      <form onSubmit={submitDraft} className="rounded-card border border-border bg-surface p-4 shadow-card" noValidate>
        <h2 className="text-sm font-semibold text-text">New draft policy</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {FIELDS.map((f) => (
            <label key={f.key} className="text-xs">
              {f.label}
              <input inputMode="numeric" value={draft[f.key]} onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))} className="mt-1 block h-9 w-full rounded-lg border border-border px-2 text-sm" />
            </label>
          ))}
          <label className="text-xs">
            Effective from (WAT)
            <input type="datetime-local" value={draft.effectiveAt} onChange={(e) => setDraft((d) => ({ ...d, effectiveAt: e.target.value }))} className="mt-1 block h-9 w-full rounded-lg border border-border px-2 text-sm" />
          </label>
        </div>
        {errors.length > 0 && (
          <ul role="alert" className="mt-3 list-disc space-y-0.5 pl-5 text-xs text-danger">
            {errors.map((e) => <li key={e}>{e}</li>)}
          </ul>
        )}
        <button type="submit" className="mt-4 rounded-lg bg-action px-4 py-2 text-sm font-medium text-on-action">Create draft</button>
      </form>
      {dialog}
    </div>
  );
}
