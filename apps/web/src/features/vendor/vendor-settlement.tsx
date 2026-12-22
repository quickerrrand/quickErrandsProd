"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { FormField, TextInput } from "@/components/ui/form-field";
import { StatusPill } from "@/components/ui/status-pill";
import { vendorApi, type BankDto, type VendorPayoutDto } from "@/lib/api/vendor.api";
import { formatLagosDate, formatNaira } from "@/lib/buyer/format";
import { usePolling } from "@/features/runner/use-polling";
import { apiErrorText } from "./vendor-commerce-tabs";
import { useVendorWorkspace } from "./vendor-state";

const HOLD_MS = 48 * 3600_000;

/** True while the 48h post-change hold applies. */
export function bankHoldActive(changedAt: string | null | undefined, now = Date.now()): boolean {
  return Boolean(changedAt) && now - new Date(changedAt!).getTime() < HOLD_MS;
}

/** Owner-only bank change: pick bank → verify the account name with the bank → confirm with password. */
export function BankAccountPanel() {
  const { vendor, applyVendorUpdate } = useVendorWorkspace();
  const [banks, setBanks] = useState<BankDto[] | null>(null);
  const [banksError, setBanksError] = useState<string | null>(null);
  const [form, setForm] = useState({ bankCode: "", accountNumber: "", password: "" });
  const [resolvedName, setResolvedName] = useState<string | null>(null);
  const [pending, setPending] = useState<"verify" | "save" | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const fetchBanks = useCallback(() => vendorApi.listBanks().then(setBanks, (err) => setBanksError(apiErrorText(err, "The bank list could not be loaded."))), []);
  useEffect(() => void fetchBanks(), [fetchBanks]);
  const loadBanks = () => {
    setBanksError(null);
    void fetchBanks();
  };
  if (!vendor) return null;

  const edit = (patch: Partial<typeof form>) => {
    if (patch.bankCode !== undefined || patch.accountNumber !== undefined) setResolvedName(null);
    setForm({ ...form, ...patch });
  };

  async function verify() {
    if (pending) return;
    if (!form.bankCode || !/^\d{10}$/.test(form.accountNumber)) return setMessage({ ok: false, text: "Choose your bank and enter the 10-digit account number." });
    setPending("verify");
    setMessage(null);
    try {
      setResolvedName((await vendorApi.resolveBankAccount(form.bankCode, form.accountNumber)).accountName);
    } catch (err) {
      setMessage({ ok: false, text: apiErrorText(err, "We couldn't confirm this account with the bank. Check the details and try again.") });
    } finally {
      setPending(null);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !resolvedName) return;
    if (!form.password) return setMessage({ ok: false, text: "Enter your password to confirm." });
    setPending("save");
    setMessage(null);
    try {
      const saved = await vendorApi.changeBankAccount(vendor!.id, { bankCode: form.bankCode, accountNumber: form.accountNumber, password: form.password, accountName: resolvedName });
      applyVendorUpdate({ bankCode: saved.bankCode, bankAccountLast4: saved.bankAccountLast4, bankAccountChangedAt: saved.bankAccountChangedAt });
      setForm({ bankCode: "", accountNumber: "", password: "" });
      setResolvedName(null);
      setMessage({ ok: true, text: `Bank account updated to ${saved.accountName ?? saved.bankAccountName ?? resolvedName}. Payouts are held for 48 hours.` });
    } catch (err) {
      setMessage({ ok: false, text: apiErrorText(err, "Bank account was not changed.") });
    } finally {
      setPending(null);
    }
  }

  const bankName = (code?: string | null) => banks?.find((b) => b.code === code)?.name ?? (code ? `Bank ${code}` : "—");

  return (
    <section className="rounded-card border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-medium">Payout bank account</h2>
        <StatusPill tone={vendor.bankAccountLast4 ? "success" : "neutral"}>{vendor.bankAccountLast4 ? `${bankName(vendor.bankCode)} · ••••${vendor.bankAccountLast4}` : "Not set"}</StatusPill>
      </div>
      <p className="mt-1 text-xs text-text-muted">For your security, payouts are held for 48 hours after a bank change. Only the bank and the last 4 digits are stored.</p>
      {bankHoldActive(vendor.bankAccountChangedAt) && (
        <p role="status" className="mt-2 rounded-xl bg-warning-soft p-2 text-xs text-warning">Bank changed {formatLagosDate(vendor.bankAccountChangedAt!)} – payouts are on hold for 48 hours from then.</p>
      )}
      {banksError && (
        <p role="alert" className="mt-2 text-xs text-danger">{banksError} <button type="button" className="underline" onClick={loadBanks}>Retry</button></p>
      )}
      <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-2">
        <FormField label="Bank" htmlFor="bank-code">
          <select id="bank-code" value={form.bankCode} onChange={(e) => edit({ bankCode: e.target.value })} disabled={!banks} className="min-h-11 w-full rounded-lg border border-border bg-surface px-2 text-sm">
            <option value="">{banks ? "Choose bank…" : "Loading banks…"}</option>
            {(banks ?? []).map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
          </select>
        </FormField>
        <FormField label="Account number" htmlFor="bank-account"><TextInput id="bank-account" inputMode="numeric" autoComplete="off" value={form.accountNumber} onChange={(e) => edit({ accountNumber: e.target.value.replace(/\D/g, "").slice(0, 10) })} /></FormField>
        {!resolvedName ? (
          <div className="sm:col-span-2"><Button type="button" variant="secondary" onClick={verify} disabled={pending !== null}>{pending === "verify" ? "Checking…" : "Verify account name"}</Button></div>
        ) : (
          <>
            <p className="rounded-xl bg-surface-subtle p-3 text-sm sm:col-span-2" role="status">Account name: <strong>{resolvedName}</strong>. Only continue if this is your business account.</p>
            <FormField label="Your password" htmlFor="bank-password"><TextInput id="bank-password" type="password" autoComplete="current-password" value={form.password} onChange={(e) => edit({ password: e.target.value })} /></FormField>
            <div className="flex items-end"><Button type="submit" disabled={pending !== null}>{pending === "save" ? "Saving…" : "Confirm bank account"}</Button></div>
          </>
        )}
      </form>
      {message && <p role={message.ok ? "status" : "alert"} className={`mt-2 text-xs ${message.ok ? "text-success" : "text-danger"}`}>{message.text}</p>}
    </section>
  );
}

const PAYOUT_TONE: Record<VendorPayoutDto["status"], "success" | "warning" | "neutral"> = {
  PAID: "success", PENDING: "neutral", PROCESSING: "neutral", HELD: "warning", FAILED: "warning", REVERSED: "warning",
};

export function VendorPayoutsPanel() {
  const { vendor } = useVendorWorkspace();
  const [state, setState] = useState<{ payouts: VendorPayoutDto[]; payoutsEnabled: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!vendor) return;
    try {
      setState(await vendorApi.listVendorPayouts(vendor.id));
      setError(null);
    } catch (err) {
      setError("Payouts could not be loaded.");
      throw err;
    }
  }, [vendor]);
  usePolling(load, { enabled: Boolean(vendor), baseMs: 60000 });
  if (!vendor) return null;
  return (
    <section className="space-y-2 rounded-card border border-border bg-surface p-4" aria-label="Payouts">
      <h2 className="font-medium">Payouts</h2>
      {state && !state.payoutsEnabled && (
        <p role="status" className="rounded-xl bg-warning-soft p-2 text-xs text-warning">Payouts paused until launch approval. Your balance stays recorded in the ledger.</p>
      )}
      {bankHoldActive(vendor.bankAccountChangedAt) && <p className="text-xs text-text-muted">Payouts are held for 48 hours after a bank account change.</p>}
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      {state === null && !error && <p role="status" className="text-sm text-text-muted">Loading payouts…</p>}
      {state?.payouts.length === 0 && <p className="text-sm text-text-muted">No payouts yet.</p>}
      <ul className="divide-y divide-border">
        {(state?.payouts ?? []).map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span>
              <span className="block font-medium">{formatNaira(p.amountKobo)}</span>
              <span className="text-xs text-text-muted">
                {p.paidAt ? `Paid ${formatLagosDate(p.paidAt)}` : p.scheduledFor ? `Scheduled ${formatLagosDate(p.scheduledFor)}` : "Not scheduled"}
                {p.failureReason ? ` · ${p.failureReason}` : ""}
              </span>
            </span>
            <StatusPill tone={PAYOUT_TONE[p.status] ?? "neutral"}>{p.status}</StatusPill>
          </li>
        ))}
      </ul>
    </section>
  );
}
