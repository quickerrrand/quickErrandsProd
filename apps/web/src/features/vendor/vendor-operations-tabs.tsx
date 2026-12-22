"use client";

import { useCallback, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { FormField, TextArea, TextInput } from "@/components/ui/form-field";
import { StatusPill } from "@/components/ui/status-pill";
import { financeApi, type PayableLedgerResponseDto } from "@/lib/api/finance.api";
import { vendorApi, type VendorInquiryDto } from "@/lib/api/vendor.api";
import { formatLagosDate, formatNaira } from "@/lib/buyer/format";
import { usePolling } from "@/features/runner/use-polling";
import { apiErrorText, EmptyState, Metric, parseNairaToKobo } from "./vendor-commerce-tabs";
import { hoursFromServer, hoursToServer, useVendorWorkspace, type HoursRow } from "./vendor-state";

export function VendorInquiriesTab() {
  const { vendor, can } = useVendorWorkspace();
  const [inquiries, setInquiries] = useState<VendorInquiryDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!vendor) return;
    try {
      setInquiries(await vendorApi.listInquiries(vendor.id));
      setError(null);
    } catch (err) {
      setError("Inquiries could not be refreshed. Retrying…");
      throw err;
    }
  }, [vendor]);
  usePolling(load, { enabled: Boolean(vendor), baseMs: 15000 });
  if (!vendor) return null;
  const selected = inquiries?.find((i) => i.id === selectedId) ?? null;
  const replace = (u: VendorInquiryDto) => setInquiries((prev) => (prev ?? []).map((x) => (x.id === u.id ? u : x)));

  return (
    <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
      <div className="space-y-2">
        {error && <p role="status" className="rounded-xl bg-warning-soft p-3 text-xs text-warning">{error}</p>}
        {inquiries === null && !error && <p role="status" className="text-sm text-text-muted">Loading inquiries…</p>}
        {inquiries?.length === 0 && <EmptyState title="No inquiries" copy="Buyer questions appear here." />}
        <ul className="space-y-2">
          {(inquiries ?? []).map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => setSelectedId(i.id)} aria-current={i.id === selectedId} className={`w-full rounded-xl border p-3 text-left ${i.id === selectedId ? "border-action bg-surface-brand-soft" : "border-border bg-surface"}`}>
                <p className="text-sm font-medium">{i.buyerName}</p>
                <p className="truncate text-xs text-text-muted">{i.body}</p>
                <p className="mt-1 text-[11px] text-text-muted">{i.status} · {formatLagosDate(i.createdAt)}</p>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {selected ? <InquiryDetail key={selected.id} inquiry={selected} canReply={can("orders:update")} onUpdated={replace} /> : <EmptyState title="Select an inquiry" copy="Pick a buyer question to reply or send a quote." />}
    </div>
  );
}

function InquiryDetail({ inquiry, canReply, onUpdated }: { inquiry: VendorInquiryDto; canReply: boolean; onUpdated: (i: VendorInquiryDto) => void }) {
  const [reply, setReply] = useState("");
  const [quote, setQuote] = useState({ item: "", quantity: "1", price: "", hours: "24" });
  const [pending, setPending] = useState<"reply" | "quote" | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(kind: "reply" | "quote", fn: () => Promise<VendorInquiryDto>, success: string) {
    if (pending) return;
    setPending(kind);
    setStatus(null);
    try {
      onUpdated(await fn());
      setStatus({ ok: true, text: success });
      if (kind === "reply") setReply("");
    } catch (err) {
      setStatus({ ok: false, text: apiErrorText(err, "Not sent. Try again.") });
    } finally {
      setPending(null);
    }
  }

  function sendQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const priceMinor = parseNairaToKobo(quote.price);
    const quantity = Number(quote.quantity);
    const hours = Number(quote.hours);
    if (!quote.item.trim() || priceMinor === null || !Number.isInteger(quantity) || quantity < 1 || !Number.isInteger(hours) || hours < 1 || hours > 168) {
      setStatus({ ok: false, text: "Enter an item, a whole quantity, a valid price and an expiry between 1 and 168 hours." });
      return;
    }
    void run("quote", () => vendorApi.quoteInquiry(inquiry.id, { item: quote.item.trim(), quantity, priceMinor, expiresAt: new Date(Date.now() + hours * 3600_000).toISOString() }), "Quote sent");
  }

  return (
    <section className="space-y-4 rounded-card border border-border bg-surface p-4" aria-label={`Inquiry from ${inquiry.buyerName}`}>
      <ol className="space-y-2">
        <li className="rounded-xl bg-surface-subtle p-3 text-sm">{inquiry.body}</li>
        {(inquiry.messages ?? []).map((m) => (
          <li key={m.id} className={`max-w-[85%] rounded-xl p-3 text-sm ${m.author === "vendor" ? "ml-auto bg-surface-brand-soft" : "bg-surface-subtle"}`}>{m.body}</li>
        ))}
      </ol>
      {inquiry.quote && <p className="text-xs text-text-muted">Quote: {inquiry.quote.quantity} × {inquiry.quote.item} · {formatNaira(inquiry.quote.priceMinor)} · expires {formatLagosDate(inquiry.quote.expiresAt)}</p>}
      {canReply ? (
        <>
          <form onSubmit={(e) => { e.preventDefault(); if (reply.trim()) void run("reply", () => vendorApi.replyToInquiry(inquiry.id, reply.trim()), "Reply sent"); }} className="space-y-2">
            <FormField label="Reply" htmlFor="inquiry-reply"><TextArea id="inquiry-reply" rows={3} value={reply} onChange={(e) => setReply(e.target.value)} /></FormField>
            <Button type="submit" disabled={!reply.trim() || pending !== null}>{pending === "reply" ? "Sending…" : "Send reply"}</Button>
          </form>
          <form onSubmit={sendQuote} className="grid gap-2 sm:grid-cols-2">
            <FormField label="Quote item" htmlFor="quote-item"><TextInput id="quote-item" value={quote.item} onChange={(e) => setQuote({ ...quote, item: e.target.value })} /></FormField>
            <FormField label="Quantity" htmlFor="quote-qty"><TextInput id="quote-qty" inputMode="numeric" value={quote.quantity} onChange={(e) => setQuote({ ...quote, quantity: e.target.value })} /></FormField>
            <FormField label="Total price (₦)" htmlFor="quote-price"><TextInput id="quote-price" inputMode="decimal" value={quote.price} onChange={(e) => setQuote({ ...quote, price: e.target.value })} /></FormField>
            <FormField label="Expires in (hours)" htmlFor="quote-hours"><TextInput id="quote-hours" inputMode="numeric" value={quote.hours} onChange={(e) => setQuote({ ...quote, hours: e.target.value })} /></FormField>
            <div className="sm:col-span-2"><Button type="submit" variant="secondary" disabled={pending !== null}>{pending === "quote" ? "Sending…" : "Send quote"}</Button></div>
          </form>
        </>
      ) : (
        <p className="text-xs text-text-muted">Your role cannot reply to inquiries.</p>
      )}
      {status && <p role={status.ok ? "status" : "alert"} className={`text-xs ${status.ok ? "text-success" : "text-danger"}`}>{status.text}</p>}
    </section>
  );
}

export function VendorAvailabilityTab() {
  const { vendor, can, applyVendorUpdate } = useVendorWorkspace();
  const [rows, setRows] = useState<HoursRow[] | null>(null);
  const [pending, setPending] = useState<"open" | "hours" | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  if (!vendor) return null;
  const hours = rows ?? hoursFromServer(vendor.hours);
  const canEdit = can("settings:write");

  async function run(kind: "open" | "hours", fn: () => Promise<void>, ok: string) {
    if (pending) return;
    setPending(kind);
    setMessage(null);
    try {
      await fn();
      setMessage({ ok: true, text: ok });
    } catch (err) {
      setMessage({ ok: false, text: apiErrorText(err, "Not saved. Try again.") });
    } finally {
      setPending(null);
    }
  }

  const toggleOpen = () =>
    run("open", async () => {
      const saved = await vendorApi.updateVendor(vendor.id, { isOpen: !vendor.isOpen });
      applyVendorUpdate({ isOpen: saved.isOpen ?? !vendor.isOpen });
    }, vendor.isOpen ? "Store closed for new orders." : "Store open for new orders.");

  const saveHours = () =>
    run("hours", async () => {
      const saved = await vendorApi.setHours(vendor.id, hoursToServer(hours));
      applyVendorUpdate({ hours: saved.map((h) => ({ ...h, isClosed: h.isClosed ?? false })) });
      setRows(null);
    }, "Opening hours saved.");

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface p-4">
        <div>
          <h2 className="font-medium">Accepting orders</h2>
          <p className="text-sm text-text-muted">{vendor.isOpen ? "Open – buyers can order during your hours." : "Closed – buyers cannot place new orders."}</p>
        </div>
        <Button onClick={toggleOpen} disabled={!canEdit || pending !== null} aria-pressed={vendor.isOpen}>{pending === "open" ? "Saving…" : vendor.isOpen ? "Close store" : "Open store"}</Button>
      </section>
      <section className="rounded-card border border-border bg-surface p-4">
        <h2 className="font-medium">Opening hours</h2>
        <p className="text-xs text-text-muted">All times are West Africa Time (WAT, Africa/Lagos).</p>
        <div className="mt-3 space-y-2">
          {hours.map((row, index) => (
            <fieldset key={row.day} className="flex flex-wrap items-center gap-3 text-sm" disabled={!canEdit}>
              <legend className="sr-only">{row.day}</legend>
              <label className="flex w-32 items-center gap-2"><input type="checkbox" checked={row.enabled} onChange={(e) => setRows(hours.map((r, i) => (i === index ? { ...r, enabled: e.target.checked } : r)))} />{row.day}</label>
              <label className="flex items-center gap-1 text-xs">Opens<input type="time" value={row.open} disabled={!row.enabled} onChange={(e) => setRows(hours.map((r, i) => (i === index ? { ...r, open: e.target.value } : r)))} className="rounded-lg border border-border px-2 py-1" /></label>
              <label className="flex items-center gap-1 text-xs">Closes<input type="time" value={row.close} disabled={!row.enabled} onChange={(e) => setRows(hours.map((r, i) => (i === index ? { ...r, close: e.target.value } : r)))} className="rounded-lg border border-border px-2 py-1" /></label>
            </fieldset>
          ))}
        </div>
        {canEdit && <Button className="mt-4" onClick={saveHours} disabled={pending !== null || rows === null}>{pending === "hours" ? "Saving…" : "Save hours"}</Button>}
      </section>
      {message && <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-success" : "text-danger"}`}>{message.text}</p>}
    </div>
  );
}

export function VendorEarningsTab() {
  const { vendor } = useVendorWorkspace();
  const [ledger, setLedger] = useState<PayableLedgerResponseDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!vendor) return;
    try {
      setLedger(await financeApi.getVendorLedger(vendor.id));
      setError(null);
    } catch (err) {
      setError("Ledger could not be loaded.");
      throw err;
    }
  }, [vendor]);
  usePolling(load, { enabled: Boolean(vendor), baseMs: 60000 });
  if (!vendor) return null;
  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-xs text-danger">{error}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Metric label="Payable balance (ledger)" value={ledger ? formatNaira(ledger.balanceKobo) : "—"} />
        <Metric label="Ledger entries" value={ledger ? ledger.entries.length : "—"} />
      </div>
      <p className="text-xs text-text-muted">The balance is what the ledger records as owed to you. It is not a statement that money has been paid out.</p>
      <ul className="divide-y divide-border rounded-card border border-border bg-surface">
        {(ledger?.entries ?? []).map((e) => (
          <li key={e.transactionId} className="flex justify-between gap-3 p-3 text-sm">
            <span><span className="block">{e.description}</span><span className="text-xs text-text-muted">{formatLagosDate(e.occurredAt)}</span></span>
            <span className="font-medium">{formatNaira(e.amountKobo)}</span>
          </li>
        ))}
        {ledger && ledger.entries.length === 0 && <li className="p-6 text-center text-sm text-text-muted">No ledger entries yet.</li>}
      </ul>
    </div>
  );
}

export function VendorSettingsTab() {
  const { vendor, membership, can } = useVendorWorkspace();
  if (!vendor) return null;
  const row = (label: string, value?: string | null) => (
    <div className="flex justify-between gap-3 py-2 text-sm"><dt className="text-text-muted">{label}</dt><dd className="text-right">{value || "—"}</dd></div>
  );
  return (
    <div className="space-y-4">
      <section className="rounded-card border border-border bg-surface p-4">
        <h2 className="font-medium">Business profile</h2>
        <dl className="mt-2 divide-y divide-border">
          {row("Name", vendor.name)}
          {row("Category", vendor.category.replaceAll("_", " "))}
          {row("Address", vendor.addressText)}
          {row("Phone", vendor.phone)}
          {row("Approval", vendor.status ?? (vendor.isVerified ? "APPROVED" : "PENDING"))}
          {row("Your role", membership?.role)}
        </dl>
      </section>
      {can("payouts:write") && <BankAccountPanel />}
      <section className="rounded-card border border-border bg-surface p-4">
        <h2 className="font-medium">Staff</h2>
        <p className="mt-1 text-sm text-text-muted">Inviting and removing staff is not available yet.</p>
        <div className="mt-3 flex gap-2">
          <Button variant="secondary" disabled>Invite staff · Not available yet</Button>
          <Button variant="secondary" disabled>Revoke access · Not available yet</Button>
        </div>
      </section>
    </div>
  );
}

function BankAccountPanel() {
  const { vendor, applyVendorUpdate } = useVendorWorkspace();
  const [form, setForm] = useState({ bankCode: "", accountNumber: "", password: "" });
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  if (!vendor) return null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!/^\d{3,6}$/.test(form.bankCode) || !/^\d{10}$/.test(form.accountNumber) || !form.password) {
      setMessage({ ok: false, text: "Enter the bank code, a 10-digit account number and your password." });
      return;
    }
    setPending(true);
    setMessage(null);
    try {
      const saved = await vendorApi.changeBankAccount(vendor!.id, form);
      applyVendorUpdate({ bankCode: saved.bankCode, bankAccountLast4: saved.bankAccountLast4, bankAccountChangedAt: saved.bankAccountChangedAt });
      setForm({ bankCode: "", accountNumber: "", password: "" });
      setMessage({ ok: true, text: "Bank account updated. Payouts are held for 48 hours." });
    } catch (err) {
      setMessage({ ok: false, text: apiErrorText(err, "Bank account was not changed.") });
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="rounded-card border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-medium">Payout bank account</h2>
        <StatusPill tone={vendor.bankAccountLast4 ? "success" : "neutral"}>{vendor.bankAccountLast4 ? `Bank ${vendor.bankCode ?? "—"} · ••••${vendor.bankAccountLast4}` : "Not set"}</StatusPill>
      </div>
      <p className="mt-1 text-xs text-text-muted">For your security, payouts are held for 48 hours after a bank change. Only the bank and the last 4 digits are stored.</p>
      <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-3">
        <FormField label="Bank code" htmlFor="bank-code"><TextInput id="bank-code" inputMode="numeric" value={form.bankCode} onChange={(e) => setForm({ ...form, bankCode: e.target.value.trim() })} /></FormField>
        <FormField label="Account number" htmlFor="bank-account"><TextInput id="bank-account" inputMode="numeric" autoComplete="off" value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value.replace(/\D/g, "").slice(0, 10) })} /></FormField>
        <FormField label="Your password" htmlFor="bank-password"><TextInput id="bank-password" type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></FormField>
        <div className="sm:col-span-3"><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Change bank account"}</Button></div>
      </form>
      {message && <p role={message.ok ? "status" : "alert"} className={`mt-2 text-xs ${message.ok ? "text-success" : "text-danger"}`}>{message.text}</p>}
    </section>
  );
}
