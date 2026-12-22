"use client";

import Image from "next/image";
import {
  Bell,
  Building2,
  CalendarClock,
  FileCheck2,
  Landmark,
  LockKeyhole,
  Mail,
  PackageSearch,
  Pencil,
  Phone,
  Plus,
  ReceiptText,
  Search,
  Save,
  Send,
  Settings2,
  ShieldCheck,
  Store,
  UserRoundCog,
  UsersRound,
  WalletCards,
} from "lucide-react";
import {
  useState,
  useEffect,
  useMemo,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ApiError,
  financeApi,
  getStoredUser,
  inquiryApi,
  type PayableLedgerResponseDto,
  type SharedVendorInquiry,
} from "@/lib/api";
import { Button, ButtonLink } from "@/components/ui/button";
import { FormField, SelectInput, TextArea, TextInput } from "@/components/ui/form-field";
import { StatusPill } from "@/components/ui/status-pill";
import { formatLagosDate, formatNaira } from "@/lib/buyer/format";
import { routes } from "@/lib/routes";
import { useVendorWorkspace } from "./vendor-state";
import type { VendorDocument, VendorSettings, VendorStoreStatus } from "./vendor-types";

const settingsSections = [
  ["profile", "Business profile", Building2],
  ["verification", "Business verification", ShieldCheck],
  ["settlement", "Bank & settlement", Landmark],
  ["staff", "Staff & permissions", UsersRound],
  ["notifications", "Notifications", Bell],
  ["service", "Service & delivery", Settings2],
  ["security", "Account & security", LockKeyhole],
] as const;

type SettingsSection = (typeof settingsSections)[number][0];

export function VendorInquiriesTab() {
  const { business, inquiries, sendQuote } = useVendorWorkspace();
  const [filter, setFilter] = useState<"All" | "Awaiting quote" | "Quoted">("All");
  const [quotingId, setQuotingId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");

  const [liveInquiries, setLiveInquiries] = useState<SharedVendorInquiry[]>(() =>
    inquiryApi.getInquiries(business.id),
  );

  useEffect(() => {
    let isMounted = true;
    let isFetching = false;

    const handleUpdate = () => {
      if (isMounted) setLiveInquiries(inquiryApi.getInquiries(business.id));
    };

    const fetchVendorInquiries = async () => {
      if (!isMounted || isFetching) return;
      isFetching = true;
      try {
        await inquiryApi.syncVendorInquiries(business.id);
        if (isMounted) setLiveInquiries(inquiryApi.getInquiries(business.id));
      } catch {
        // silent
      } finally {
        isFetching = false;
      }
    };

    handleUpdate();
    fetchVendorInquiries();

    window.addEventListener("quickerrand_inquiry_updated", handleUpdate);
    const interval = setInterval(fetchVendorInquiries, 5000);

    return () => {
      isMounted = false;
      clearInterval(interval);
      window.removeEventListener("quickerrand_inquiry_updated", handleUpdate);
    };
  }, [business.id]);

  const allInquiries = useMemo(() => {
    const mappedLive = liveInquiries.map((inq) => ({
      id: inq.id,
      businessId: inq.businessId,
      buyerName: inq.buyerName,
      body: inq.body,
      status: (inq.status === "Answered" ? "Awaiting quote" : inq.status) as any,
      createdAt: inq.createdAt,
      unread: inq.unread,
      quote: inq.quote
        ? {
            item: inq.quote.item,
            quantity: inq.quote.quantity,
            priceMinor: inq.quote.priceMinor,
            expiresAt: inq.quote.expiresAt,
            status: inq.quote.status,
          }
        : undefined,
      messages: inq.messages,
    }));

    const mockRemaining = inquiries.filter(
      (m) => !mappedLive.some((l) => l.id === m.id || l.businessId === m.businessId && l.body === m.body),
    );
    return [...mappedLive, ...mockRemaining];
  }, [liveInquiries, inquiries]);

  const [selectedId, setSelectedId] = useState<string | null>(() => allInquiries[0]?.id ?? null);

  const visible = allInquiries.filter(
    (inquiry) =>
      (filter === "All" ? true : inquiry.status === filter) &&
      `${inquiry.buyerName} ${inquiry.body} ${inquiry.id}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const selected = allInquiries.find((inquiry) => inquiry.id === selectedId) ?? visible[0];
  const awaiting = allInquiries.filter((item) => item.status === "Awaiting quote").length;
  const quoted = allInquiries.filter((item) => item.status === "Quoted").length;

  function submitQuote(event: FormEvent<HTMLFormElement>, inquiryId: string) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const quoteData = {
      item: String(values.get("item")).trim(),
      quantity: Math.max(1, Number(values.get("quantity"))),
      priceMinor: Math.round(Number(values.get("price")) * 100),
      expiresAt: String(values.get("expiresAt")),
    };

    const isRevision = Boolean(selected?.quote && selected?.quote?.status !== "approved");
    sendQuote(inquiryId, {
      ...quoteData,
      status: "pending",
    });
    inquiryApi.recordVendorQuote(inquiryId, quoteData);
    setQuotingId(null);
    setNotice(
      isRevision
        ? "Revised quote sent for buyer approval."
        : "Structured quote sent for buyer approval.",
    );
  }

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    if (!selected || !body) return;

    inquiryApi.recordVendorReply(selected.id, body);
    setDraft("");
    setNotice("Reply sent to customer.");
  }

  const askLabel =
    business.type === "food"
      ? "Ask Kitchen"
      : business.type === "grocery"
      ? "Ask Store"
      : business.type === "pharmacy"
      ? "Ask Pharmacy"
      : "Ask Provider";

  const selectedMessages =
    selected?.messages?.length
      ? selected.messages
      : selected
      ? [{ id: `${selected.id}-buyer`, author: "buyer" as const, body: selected.body, createdAt: selected.createdAt }]
      : [];

  return (
    <section className="space-y-5">
      <MetricGrid
        values={[
          ["Awaiting quote", awaiting],
          ["Quoted", quoted],
          ["Total inquiries", inquiries.length],
        ]}
      />
      {notice && <p className="rounded-xl bg-surface-brand-soft px-3 py-2 text-sm text-action" role="status">{notice}</p>}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-3 size-4 text-text-muted" /><span className="sr-only">Search conversations</span><TextInput className="w-full pl-9" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search customer conversations" /></label>
        <p className="text-xs text-text-muted">Storefront label: {askLabel}</p>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(["All", "Awaiting quote", "Quoted"] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={filter === option}
            onClick={() => setFilter(option)}
            className={`min-h-10 rounded-xl border px-3 text-sm ${
              filter === option
                ? "border-border-strong bg-surface-brand-soft text-action"
                : "border-border bg-surface text-text-muted hover:bg-surface-subtle"
            }`}
          >
            {option}
          </button>
        ))}
      </div>
      {visible.length && selected ? <div className="grid overflow-hidden rounded-card border border-border bg-surface lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className="max-h-[32rem] overflow-y-auto border-b border-border lg:border-r lg:border-b-0" aria-label="Conversations">
          {visible.map((inquiry) => <button key={inquiry.id} type="button" onClick={() => setSelectedId(inquiry.id)} className={`w-full border-b border-border p-3 text-left last:border-0 ${selected.id === inquiry.id ? "bg-surface-brand-soft" : "hover:bg-surface-subtle"}`}><div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-medium">{inquiry.buyerName}</span>{inquiry.unread && <span className="size-2 rounded-full bg-action" aria-label="Unread" />}</div><p className="mt-1 line-clamp-2 text-xs leading-5 text-text-muted">{inquiry.body}</p><p className="mt-1 text-[11px] text-text-muted">{formatLagosDate(inquiry.createdAt)}</p></button>)}
        </aside>
        <article className="min-w-0 p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-medium">{selected.buyerName}</p><p className="mt-1 text-xs text-text-muted">{askLabel} · {selected.id}</p></div><StatusPill tone={selected.status === "Quoted" ? "success" : "warning"}>{selected.status}</StatusPill></div><div className="mt-4 grid gap-3" aria-live="polite">{selectedMessages.map((message) => <div key={message.id} className={`max-w-[90%] rounded-xl px-3 py-2 text-sm ${message.author === "vendor" ? "ml-auto bg-surface-brand-soft text-text" : "border border-border bg-surface-subtle text-text"}`}><p>{message.body}</p><p className="mt-1 text-[11px] text-text-muted">{message.author === "vendor" ? "You" : selected.buyerName} · {formatLagosDate(message.createdAt)}</p></div>)}</div>
        {quotingId === selected.id ? (
          <form
            className="mt-4 grid gap-3 rounded-xl border border-border bg-surface-subtle p-3 sm:grid-cols-2"
            onSubmit={(event) => submitQuote(event, selected.id)}
          >
            <div className="sm:col-span-2 flex items-center justify-between pb-1 border-b border-border">
              <span className="text-xs font-medium text-text">
                {selected.quote && selected.quote.status !== "approved"
                  ? "Edit / Revise quote"
                  : selected.quote && selected.quote.status === "approved"
                  ? "Create another quote"
                  : "Send structured quote"}
              </span>
              <button
                type="button"
                onClick={() => setQuotingId(null)}
                className="text-xs text-text-muted hover:text-text"
              >
                ✕ Cancel
              </button>
            </div>
            <FormField label="Item or bundled items">
              <TextInput
                name="item"
                defaultValue={
                  selected.quote && selected.quote.status !== "approved"
                    ? selected.quote.item
                    : business.type === "grocery"
                    ? "Suggested replacement"
                    : "Requested item"
                }
                required
              />
            </FormField>
            <FormField label="Quantity">
              <TextInput
                name="quantity"
                type="number"
                min="1"
                defaultValue={
                  selected.quote && selected.quote.status !== "approved"
                    ? String(selected.quote.quantity)
                    : "1"
                }
                required
              />
            </FormField>
            <FormField label="Quoted price (₦)">
              <TextInput
                name="price"
                type="number"
                min="1"
                defaultValue={
                  selected.quote && selected.quote.status !== "approved"
                    ? String(selected.quote.priceMinor / 100)
                    : ""
                }
                required
              />
            </FormField>
            <FormField label="Quote expiry">
              <SelectInput
                name="expiresAt"
                defaultValue={
                  selected.quote && selected.quote.status !== "approved"
                    ? selected.quote.expiresAt
                    : "30 minutes"
                }
              >
                <option>15 minutes</option>
                <option>30 minutes</option>
                <option>1 hour</option>
              </SelectInput>
            </FormField>
            <div className="sm:col-span-2 flex flex-wrap justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setQuotingId(null)}>
                Cancel
              </Button>
              <Button type="submit">
                <Send className="size-4" />
                {selected.quote && selected.quote.status !== "approved"
                  ? "Send revised quote"
                  : "Send structured quote"}
              </Button>
            </div>
          </form>
        ) : selected.quote ? (
          <div className="mt-4 rounded-xl border border-success/20 bg-success-soft p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-medium">Quote: {selected.quote.item}</p>
                <p className="mt-1 text-text-muted">
                  {selected.quote.quantity} × {formatNaira(selected.quote.priceMinor)} · Expires {selected.quote.expiresAt}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {selected.quote.status === "approved" ? (
                  <StatusPill tone="success">Approved · In cart</StatusPill>
                ) : (
                  <StatusPill tone="warning">Pending approval</StatusPill>
                )}
                {selected.quote.status === "approved" ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setQuotingId(selected.id)}
                    className="h-8 gap-1 text-xs"
                  >
                    <Plus className="size-3.5" /> Send another quote
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setQuotingId(selected.id)}
                    className="h-8 gap-1 text-xs"
                  >
                    <Pencil className="size-3.5" /> Edit / Revise
                  </Button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setQuotingId(selected.id)}>
              <ReceiptText className="size-4" />
              Send structured quote
            </Button>
            <Button
              variant="ghost"
              onClick={() => setNotice("Support escalation has been recorded for this conversation.")}
            >
              Escalate to support
            </Button>
          </div>
        )}
        <form className="mt-4 flex gap-2 border-t border-border pt-4" onSubmit={sendMessage}><label className="min-w-0 flex-1"><span className="sr-only">Reply to {selected.buyerName}</span><TextInput value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Write a reply" /></label><Button type="submit"><Send className="size-4" />Send</Button></form></article>
      </div> : <EmptyState title="No matching inquiries" copy="Buyers can ask this business about an unlisted item from its storefront." />}
      <p className="rounded-xl border border-border bg-surface px-4 py-3 text-xs leading-5 text-text-muted">
        A chat message cannot change an order price. A buyer must approve a structured quote before checkout.
      </p>
    </section>
  );
}

export function VendorAvailabilityTab() {
  const { business } = useVendorWorkspace();
  return <VendorAvailabilityContent key={business.id} />;
}

function VendorAvailabilityContent() {
  const { business, setStoreStatus, saveHours, permissions } = useVendorWorkspace();
  const [hours, setHours] = useState(business.hours);
  const [notice, setNotice] = useState("");
  const [pauseReason, setPauseReason] = useState("");
  const [schedulingEnabled, setSchedulingEnabled] = useState(business.capabilities.supportsScheduledOrders);
  const operationsControlled = business.capabilities.requiresComplianceReview && business.settings.verification !== "verified";
  const canManageAvailability = permissions.manageSettings && !operationsControlled;
  const restrictionCopy = operationsControlled
    ? "Availability is controlled by QuickErrand operations until this business completes its required review."
    : "Your current workspace role cannot change availability or business hours.";

  function updateHour(index: number, update: Partial<(typeof hours)[number]>) {
    setHours((current) => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, ...update } : entry));
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canManageAvailability) {
      setNotice(restrictionCopy);
      return;
    }
    const invalid = hours.some((entry) => entry.enabled && entry.open >= entry.close);
    if (invalid) {
      setNotice("Closing time must be later than opening time for each open day.");
      return;
    }
    saveHours(hours);
    setNotice("Weekly business hours saved.");
  }

  return (
    <section className="space-y-5">
      <section className="rounded-card border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="font-medium">Storefront status</h2>
            <p className="mt-1 text-sm leading-6 text-text-muted">Status controls whether buyers can start a new order. Scheduled requests still require near-time capacity confirmation.</p>
          </div>
          <StatusPill tone={business.status === "Open" ? "success" : "warning"}>{business.status}</StatusPill>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {(["Open", "Busy", "Paused", "Closed"] as VendorStoreStatus[]).map((status) => (
            <button key={status} type="button" disabled={!canManageAvailability} aria-pressed={business.status === status} onClick={() => { setStoreStatus(status); setNotice(`Storefront status set to ${status}. Existing accepted orders remain manageable.`); }} className={`min-h-11 rounded-xl border px-4 text-sm disabled:cursor-not-allowed disabled:opacity-60 ${business.status === status ? "border-border-strong bg-surface-brand-soft text-action" : "border-border bg-surface hover:bg-surface-subtle"}`}>
              {status}
            </button>
          ))}
        </div>
        {!canManageAvailability && <p className="mt-4 rounded-xl border border-warning/20 bg-warning-soft p-3 text-xs leading-5 text-text-muted">{restrictionCopy}</p>}
      </section>
      <section className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:grid-cols-2 sm:p-5">
        <div><h2 className="font-medium">Temporary pause</h2><p className="mt-1 text-sm leading-6 text-text-muted">Pause new requests without hiding accepted orders. A reason helps customer support explain the change.</p></div>
        <form className="grid gap-2 sm:items-end" onSubmit={(event) => { event.preventDefault(); if (!canManageAvailability) return setNotice(restrictionCopy); if (!pauseReason.trim()) return setNotice("Add a short reason before pausing."); setStoreStatus("Paused"); setNotice("New requests paused. Existing accepted orders remain available to manage."); }}><FormField label="Pause reason"><TextInput value={pauseReason} onChange={(event) => setPauseReason(event.target.value)} placeholder="e.g. Short staffing" disabled={!canManageAvailability} /></FormField><Button type="submit" variant="secondary" disabled={!canManageAvailability}>Pause new requests</Button></form>
        </section>
      <section className="rounded-card border border-border bg-surface p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-medium">Scheduled orders</h2><p className="mt-1 text-sm leading-6 text-text-muted">Scheduled requests are rechecked near the service window; this does not reserve a runner.</p></div><label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={schedulingEnabled} disabled={!business.capabilities.supportsScheduledOrders || !canManageAvailability} onChange={(event) => { if (!canManageAvailability) return setNotice(restrictionCopy); setSchedulingEnabled(event.target.checked); setNotice(`Scheduled requests ${event.target.checked ? "enabled" : "disabled"}.`); }} className="size-4 accent-action" />Allow scheduling</label></div>{(!business.capabilities.supportsScheduledOrders || !canManageAvailability) && <p className="mt-3 rounded-xl border border-warning/20 bg-warning-soft p-3 text-xs leading-5 text-text-muted">{!business.capabilities.supportsScheduledOrders ? "Scheduling is not active for this business type or approval state." : restrictionCopy}</p>}</section>
      <form onSubmit={submit} className="rounded-card border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="font-medium">Weekly business hours</h2>
            <p className="mt-1 text-sm text-text-muted">Times use the campus local timezone, Africa/Lagos.</p>
          </div>
          <Button type="submit" disabled={!canManageAvailability}><Save className="size-4" />Save hours</Button>
        </div>
        {notice && <p className="mt-4 rounded-xl bg-surface-brand-soft px-3 py-2 text-sm text-action" role="status">{notice}</p>}
        <div className="mt-4 divide-y divide-border">
          {hours.map((entry, index) => (
            <div key={entry.day} className="grid gap-3 py-3 sm:grid-cols-[minmax(9rem,1fr)_auto_auto_auto] sm:items-center">
              <label className="flex min-h-10 items-center gap-2 text-sm font-medium"><input type="checkbox" checked={entry.enabled} disabled={!canManageAvailability} onChange={(event) => updateHour(index, { enabled: event.target.checked })} className="size-4 accent-action" />{entry.day}</label>
              <TextInput aria-label={`${entry.day} opening time`} type="time" value={entry.open} disabled={!entry.enabled || !canManageAvailability} onChange={(event) => updateHour(index, { open: event.target.value })} />
              <span className="hidden text-sm text-text-muted sm:inline">to</span>
              <TextInput aria-label={`${entry.day} closing time`} type="time" value={entry.close} disabled={!entry.enabled || !canManageAvailability} onChange={(event) => updateHour(index, { close: event.target.value })} />
            </div>
          ))}
        </div>
      </form>
    </section>
  );
}

export function VendorEarningsTab() {
  const { business, orders, settlements, permissions } = useVendorWorkspace();
  const [tab, setTab] = useState<"Overview" | "Transactions" | "Settlements" | "Refunds & adjustments" | "Reports">("Overview");
  const [ledger, setLedger] = useState<PayableLedgerResponseDto | null>(null);
  const [ledgerNotice, setLedgerNotice] = useState("");
  const storedUser = getStoredUser();
  const canReadLedger = storedUser?.activeRole === "VENDOR_OWNER" || storedUser?.roles.includes("VENDOR_OWNER") === true;
  useEffect(() => {
    let mounted = true;
    if (!canReadLedger) return;
    financeApi.getVendorLedger(business.id)
      .then((result) => {
        if (mounted) setLedger(result);
      })
      .catch((error: unknown) => {
        if (mounted && error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          setLedgerNotice("Settlement ledger is available only to the verified business owner.");
        }
      });
    return () => { mounted = false; };
  }, [business.id, canReadLedger]);
  const captured = orders.filter((order) => order.payment === "Payment confirmed").reduce((sum, order) => sum + order.totalMinor, 0);
  const paidOrders = orders.filter((order) => order.payment === "Payment confirmed");
  const pending = settlements.filter((item) => item.status === "Pending reconciliation").reduce((sum, item) => sum + item.amountMinor, 0);
  if (!permissions.viewEarnings) return <section className="rounded-card border border-border bg-surface p-6 text-center"><WalletCards className="mx-auto size-6 text-action" /><h2 className="mt-3 text-base font-medium">Earnings access is limited</h2><p className="mx-auto mt-1 max-w-md text-sm leading-6 text-text-muted">Ask the business owner to grant Finance Staff, Manager, or Owner access for settlement information.</p></section>;
  return (
    <section className="space-y-5">
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Earnings sections">{(["Overview", "Transactions", "Settlements", "Refunds & adjustments", "Reports"] as const).map((item) => <button key={item} type="button" role="tab" aria-selected={tab === item} onClick={() => setTab(item)} className={`min-h-10 shrink-0 rounded-xl border px-3 text-sm ${tab === item ? "border-border-strong bg-surface-brand-soft text-action" : "border-border bg-surface text-text-muted"}`}>{item}</button>)}</div>
      <MetricGrid values={[["Accepted orders", orders.filter((item) => !["Awaiting response", "Rejected"].includes(item.status)).length], ["Captured value", formatNaira(captured)], ["Pending reconciliation", formatNaira(pending)]]} />
      {ledgerNotice && <p className="rounded-xl border border-warning/20 bg-warning-soft px-4 py-3 text-xs leading-5 text-text-muted">{ledgerNotice}</p>}
      {tab === "Overview" && <section className="grid gap-3 sm:grid-cols-3"><InfoLine icon={<ReceiptText />} label="Gross product sales" value={formatNaira(captured)} /><InfoLine icon={<WalletCards />} label="Refunds & adjustments" value="No recorded adjustment" /><InfoLine icon={<Landmark />} label="Net settlement tracking" value={ledger ? `${formatNaira(ledger.balanceKobo)} payable tracking` : `${formatNaira(Math.max(0, captured - pending))} reconciled`} /></section>}
      {(tab === "Settlements" || tab === "Overview") && <section className="overflow-hidden rounded-card border border-border bg-surface">
        <div className="border-b border-border px-4 py-4 sm:px-5"><h2 className="font-medium">Settlement history</h2><p className="mt-1 text-sm text-text-muted">Provider settlement is reconciled separately after a buyer payment is captured.</p></div>
        <div className="divide-y divide-border">
          {ledger ? ledger.entries.map((entry) => (
            <div key={entry.transactionId} className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-5">
              <span className="grid size-10 place-items-center rounded-xl bg-surface-brand-soft text-action"><WalletCards className="size-5" /></span>
              <div className="min-w-0 flex-1"><p className="text-sm font-medium">{entry.referenceId}</p><p className="mt-1 text-xs text-text-muted">{formatLagosDate(entry.occurredAt)} · {entry.description}</p></div>
              <strong className="text-sm font-medium">{formatNaira(entry.amountKobo)}</strong>
              <StatusPill tone="info">Payable tracking</StatusPill>
            </div>
          )) : settlements.length ? settlements.map((settlement) => (
            <div key={settlement.id} className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-5">
              <span className="grid size-10 place-items-center rounded-xl bg-surface-brand-soft text-action"><WalletCards className="size-5" /></span>
              <div className="min-w-0 flex-1"><p className="text-sm font-medium">{settlement.reference}</p><p className="mt-1 text-xs text-text-muted">{formatLagosDate(settlement.occurredAt)}</p></div>
              <strong className="text-sm font-medium">{formatNaira(settlement.amountMinor)}</strong>
              <StatusPill tone={settlement.status === "Settled" ? "success" : settlement.status === "Adjustment" ? "info" : "warning"}>{settlement.status}</StatusPill>
            </div>
          )) : <EmptyState title="No settlement records" copy="Captured order records will appear here for reconciliation." />}
        </div>
      </section>}
      {tab === "Transactions" && <section className="overflow-hidden rounded-card border border-border bg-surface"><div className="border-b border-border px-4 py-4"><h2 className="font-medium">Paid order records</h2><p className="mt-1 text-sm text-text-muted">Product values only. Delivery charges are separate from the vendor’s goods record.</p></div><div className="divide-y divide-border">{paidOrders.length ? paidOrders.map((order) => <div key={order.id} className="flex flex-wrap items-center gap-3 p-4"><div className="min-w-0 flex-1"><p className="text-sm font-medium">{order.title}</p><p className="mt-1 text-xs text-text-muted">{order.id} · {formatLagosDate(order.placedAt)} · {order.status}</p></div><strong className="text-sm font-medium">{formatNaira(order.totalMinor)}</strong><StatusPill tone="success">Payment confirmed</StatusPill></div>) : <EmptyState title="No paid order records" copy="Paid order records appear when a buyer payment is confirmed." />}</div></section>}
      {tab === "Refunds & adjustments" && <EmptyState title="No recorded refunds or adjustments" copy="Any provider-confirmed refund or support adjustment will appear here; vendors cannot create a successful refund from this workspace." />}
      {tab === "Reports" && <section className="rounded-card border border-border bg-surface p-4 sm:p-5"><h2 className="font-medium">Reports</h2><p className="mt-1 text-sm leading-6 text-text-muted">Date-range reports and CSV export require the finance integration. This frontend preview does not fabricate a completed export.</p><Button className="mt-4" variant="secondary" disabled>Export CSV (when available)</Button></section>}
      <p className="rounded-xl border border-warning/20 bg-warning-soft px-4 py-3 text-xs leading-5 text-text-muted">Settlement records are operational tracking data. They are not bank statements and do not confirm a bank transfer.</p>
    </section>
  );
}

export function VendorSettingsTab() {
  const { business } = useVendorWorkspace();
  return <VendorSettingsContent key={business.id} />;
}

function VendorSettingsContent() {
  const { business, updateSettings, submitDocument, inviteStaff, updateStaffRole, revokeStaff, permissions } = useVendorWorkspace();
  const [section, setSection] = useState<SettingsSection>("profile");
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");
  const settings = business.settings;
  const isLaundry = business.type === "laundry";
  const isGas = business.type === "gas";
  const isPharmacy = business.type === "pharmacy";

  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const values = new FormData(event.currentTarget);
    updateSettings({ profile: { ...settings.profile, name: String(values.get("name")), category: String(values.get("category")), description: String(values.get("description")), address: String(values.get("address")), phone: String(values.get("phone")), email: String(values.get("email")) } });
    setEditing(false); setNotice("Business profile saved. A changed public phone remains subject to verification.");
  }
  function saveSettlement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const values = new FormData(event.currentTarget); const account = String(values.get("account"));
    updateSettings({ settlement: { ...settings.settlement, bank: String(values.get("bank")), accountName: String(values.get("accountName")), last4: account.slice(-4), cadence: String(values.get("cadence")) as "Daily" | "Weekly", status: "pending" } });
    setEditing(false); setNotice("Settlement destination request saved for verification.");
  }
  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const values = new FormData(event.currentTarget);
    if (!permissions.manageStaff) return setNotice("Only a business owner can invite or change team access.");
    inviteStaff({ id: `staff-${Date.now()}`, name: String(values.get("name")), email: String(values.get("email")), role: String(values.get("role")) as "Manager" | "Order Staff" | "Catalog Staff" | "Finance Staff", status: "Invited" });
    event.currentTarget.reset(); setNotice("Team invitation created.");
  }
  function saveToggles(event: FormEvent<HTMLFormElement>, group: "notifications" | "security") {
    event.preventDefault(); const values = new FormData(event.currentTarget);
    if (group === "notifications") updateSettings({ notifications: { orders: values.has("orders"), inquiries: values.has("inquiries"), messages: values.has("messages"), cancellations: values.has("cancellations"), settlements: values.has("settlements") } });
    else updateSettings({ security: { twoFactor: values.has("twoFactor"), loginAlerts: values.has("loginAlerts") } });
    setEditing(false); setNotice("Preferences saved.");
  }
  function saveService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const values = new FormData(event.currentTarget);
    updateSettings({ service: { ...settings.service, pickup: isGas ? false : values.has("pickup"), delivery: isGas ? settings.service.delivery : values.has("delivery"), inquiries: values.has("inquiries"), ...(business.type === "food" ? { prepMinutes: Number(values.get("prepMinutes")) } : {}), handlingNote: String(values.get("handlingNote")) } });
    setEditing(false); setNotice("Service preferences saved.");
  }

  return (
    <section className="space-y-5">
      <section className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:grid-cols-[3rem_minmax(0,1fr)_auto] sm:items-center">
        <Image src={settings.profile.logo} alt="" width={48} height={48} className="size-12 rounded-xl object-cover" />
        <div className="min-w-0"><p className="text-sm font-medium">{settings.profile.name}</p><p className="mt-1 text-xs text-text-muted">{settings.profile.category} · {settings.profile.address}</p></div>
        <StatusPill tone={settings.verification === "verified" ? "success" : "warning"}>{settings.verification === "verified" ? "Approved" : "Pending review"}</StatusPill>
      </section>
      {notice && <p className="rounded-xl bg-surface-brand-soft px-4 py-3 text-sm text-action" role="status">{notice}</p>}
      <div className="grid gap-5 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="Business settings sections" className="flex gap-1 overflow-x-auto rounded-card border border-border bg-surface p-2 lg:flex-col">
          {settingsSections.map(([id, label, Icon]) => <button key={id} type="button" onClick={() => { setSection(id); setEditing(false); }} aria-current={section === id ? "page" : undefined} className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg px-3 text-left text-sm ${section === id ? "bg-surface-brand-soft font-medium text-action" : "text-text-muted hover:bg-surface-subtle"}`}><Icon className="size-4" />{label}</button>)}
        </nav>
        <section className="rounded-card border border-border bg-surface p-4 sm:p-5">
          {section === "profile" && (editing ? <form className="grid gap-4" onSubmit={saveProfile}><PanelHeading title="Business profile" copy="What buyers see on your storefront, with private contact details kept separate." /><div className="grid gap-4 sm:grid-cols-2"><FormField label="Business name"><TextInput name="name" defaultValue={settings.profile.name} required /></FormField><FormField label="Business category"><TextInput name="category" defaultValue={settings.profile.category} required /></FormField><FormField label="Campus address"><TextInput name="address" defaultValue={settings.profile.address} required /></FormField><FormField label="Public phone"><TextInput name="phone" type="tel" defaultValue={settings.profile.phone} required /></FormField><FormField label="Contact email"><TextInput name="email" type="email" defaultValue={settings.profile.email} required /></FormField><FormField label="Storefront description"><TextArea name="description" defaultValue={settings.profile.description} required /></FormField></div><p className="rounded-xl border border-warning/20 bg-warning-soft p-3 text-xs leading-5 text-text-muted">Any change to the public phone is subject to operations review before it is shown as verified.</p><FormActions close={() => setEditing(false)} label="Save profile" /></form> : <SettingsPreview title="Business profile" copy="What buyers see on your storefront, with private contact details kept separate." edit={() => setEditing(true)} canEdit={permissions.manageSettings}><InfoLine icon={<Store />} label="Storefront description" value={settings.profile.description} /><InfoLine icon={<Phone />} label="Public phone" value={`${settings.profile.phone} · Verification is managed by operations`} /><InfoLine icon={<Mail />} label="Business email" value={settings.profile.email} /><ButtonLink href={routes.vendor.catalog} variant="secondary" className="mt-1">Preview customer catalog</ButtonLink></SettingsPreview>)}
          {section === "verification" && <VerificationPanel settings={settings} isGas={isGas} isLaundry={isLaundry} onSubmitDocument={submitDocument} />}
          {section === "settlement" && (editing ? <form className="grid gap-4" onSubmit={saveSettlement}><PanelHeading title="Bank & settlement" copy="Payout routing preferences only. Verification and transfers are handled outside this workspace." /><div className="grid gap-4 sm:grid-cols-2"><FormField label="Bank"><SelectInput name="bank" defaultValue={settings.settlement.bank}><option>Not connected</option><option>Zenith Bank</option><option>Access Bank</option><option>GTBank</option></SelectInput></FormField><FormField label="Account name"><TextInput name="accountName" defaultValue={settings.settlement.accountName} required /></FormField><FormField label="Account number" hint="Only the final four digits are retained in this preview."><TextInput name="account" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} required /></FormField><FormField label="Settlement cycle"><SelectInput name="cadence" defaultValue={settings.settlement.cadence}><option>Weekly</option><option>Daily</option></SelectInput></FormField></div><FormActions close={() => setEditing(false)} label="Save settlement request" /></form> : <SettingsPreview title="Bank & settlement" copy="Payout routing preferences only; saving a request does not approve or move money." edit={() => setEditing(true)}><InfoLine icon={<Landmark />} label={settings.settlement.bank} value={`${settings.settlement.accountName} · ${settings.settlement.last4 ? `•••• ${settings.settlement.last4}` : "No account on file"}`} /><InfoLine icon={<WalletCards />} label="Account verification" value={`${settings.settlement.status} · ${settings.settlement.cadence} preference`} /><ButtonLink href={routes.vendor.earnings} variant="secondary" className="mt-4">View earnings</ButtonLink></SettingsPreview>)}
          {section === "staff" && <StaffPanel settings={settings} onInvite={invite} onRole={updateStaffRole} onRevoke={revokeStaff} canManage={permissions.manageStaff} />}
          {section === "notifications" && (editing ? <ToggleForm title="Notifications" copy="Choose which business updates appear in this workspace." initial={settings.notifications} fields={[["orders", "New orders"], ["inquiries", "Customer inquiries"], ["messages", "Messages"], ["cancellations", "Cancellations"], ["settlements", "Settlement updates"]]} onSubmit={(event) => saveToggles(event, "notifications")} close={() => setEditing(false)} label="Save notifications" /> : <SettingsPreview title="Notifications" copy="Choose which business updates appear in this workspace." edit={() => setEditing(true)}>{Object.entries(settings.notifications).map(([key, enabled]) => <InfoLine key={key} icon={<Bell />} label={key[0].toUpperCase() + key.slice(1)} value={enabled ? "On" : "Off"} />)}</SettingsPreview>)}
          {section === "service" && (editing ? <form className="grid gap-4" onSubmit={saveService}><PanelHeading title="Service & delivery" copy="Hours and product availability live in their own sections." />{(isGas || isLaundry || isPharmacy) && <p className="rounded-xl border border-warning/20 bg-warning-soft p-3 text-xs leading-5 text-text-muted">{isGas ? "Gas collection, refill and return are specialist and operations-controlled. This business cannot enable ordinary runner delivery here." : isPharmacy ? "Permitted OTC and wellness items only. Restricted products and delivery eligibility remain controlled by operations and the pharmacy workflow." : "Laundry is a later-phase preview. These choices do not activate public ordering."}</p>}<div className="grid gap-3 rounded-xl border border-border p-3 text-sm"><Toggle name="pickup" label="Customer pickup" description="Allow buyer collection where permitted" checked={settings.service.pickup} disabled={isGas} /><Toggle name="delivery" label={isGas ? "Approved specialist delivery" : "Runner delivery"} description={isGas ? "Admin-controlled specialist eligibility is required" : "Offer delivery alongside pickup"} checked={isGas ? false : settings.service.delivery} disabled={isGas} /><Toggle name="inquiries" label={business.type === "grocery" ? "Unlisted-product inquiries" : "Customer inquiries"} description="Allow questions before a structured quote" checked={settings.service.inquiries} /></div><div className="grid gap-4 sm:grid-cols-2">{business.type === "food" && <FormField label="Typical preparation estimate (minutes)"><TextInput name="prepMinutes" type="number" min="5" max="180" defaultValue={settings.service.prepMinutes} required /></FormField>}<FormField label={isGas ? "Station handover note" : "Service note"}><TextArea name="handlingNote" defaultValue={settings.service.handlingNote} /></FormField></div><FormActions close={() => setEditing(false)} label="Save preferences" /></form> : <SettingsPreview title="Service & delivery" copy="How this business fulfils eligible orders." edit={() => setEditing(true)} canEdit={permissions.manageSettings}><InfoLine icon={<PackageSearch />} label="Current methods" value={isGas ? `Pickup: Off · Specialist delivery: pending operations approval · Inquiries: ${settings.service.inquiries ? "Enabled" : "Off"}` : `Pickup: ${settings.service.pickup ? "Enabled" : "Off"} · Delivery: ${settings.service.delivery ? "Enabled" : "Off"} · Inquiries: ${settings.service.inquiries ? "Enabled" : "Off"}`} /><InfoLine icon={<CalendarClock />} label="Operating details" value={settings.service.handlingNote || "No additional handling note."} /></SettingsPreview>)}
          {section === "security" && (editing ? <ToggleForm title="Account & security" copy="Protect staff access and keep business approval separate from sign-in preferences." initial={settings.security} fields={[["twoFactor", "Two-step sign-in preference"], ["loginAlerts", "New sign-in alerts"]]} onSubmit={(event) => saveToggles(event, "security")} close={() => setEditing(false)} label="Save security preferences" /> : <SettingsPreview title="Account & security" copy="Protect staff access and keep business approval separate from sign-in preferences." edit={() => setEditing(true)}><InfoLine icon={<LockKeyhole />} label="Sign-in protection" value={`Two-step preference: ${settings.security.twoFactor ? "On" : "Off"} · New sign-in alerts: ${settings.security.loginAlerts ? "On" : "Off"}`} /><p className="mt-4 rounded-xl border border-border bg-surface-subtle p-3 text-xs leading-5 text-text-muted">Password changes must use the identity provider when authentication is connected.</p></SettingsPreview>)}
        </section>
      </div>
    </section>
  );
}

function VerificationPanel({ settings, isGas, isLaundry, onSubmitDocument }: { settings: VendorSettings; isGas: boolean; isLaundry: boolean; onSubmitDocument: (document: VendorDocument) => void }) {
  const [notice, setNotice] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    onSubmitDocument({
      id: `document-${Date.now()}`,
      type: String(values.get("type")),
      name: String(values.get("label")).trim(),
      expiry: String(values.get("expiry")),
      status: "pending",
    });
    setNotice(`${String(values.get("type"))} request for “${String(values.get("label"))}” has been sent for operations review.`);
    event.currentTarget.reset();
  }
  return <><PanelHeading title="Business verification" copy="Operations controls approval; document submissions create a review request only." /><p className="mt-4 rounded-xl border border-warning/20 bg-warning-soft p-3 text-xs leading-5 text-text-muted">{isGas ? "Gas permits, station approval and specialist transport eligibility are separate admin-controlled checks. This vendor cannot activate gas service here." : isLaundry ? "Laundry is a later-phase service. Operations approval is required before public activation." : settings.profile.category.toLowerCase().includes("pharmacy") ? "Professional eligibility and restricted-product controls are managed by QuickErrand operations. Submitting evidence does not activate regulated medicine sales." : "Only QuickErrand operations can approve or renew a business."}</p><div className="mt-4 grid gap-3">{settings.documents.map((document) => <InfoLine key={document.id} icon={<FileCheck2 />} label={document.type} value={`${document.name} · Expires ${document.expiry} · ${document.status}`} />)}</div><form className="mt-4 grid gap-3 rounded-xl border border-border bg-surface-subtle p-3 sm:grid-cols-3" onSubmit={submit}><FormField label="Document type"><SelectInput name="type"><option>Business registration</option>{settings.profile.category.toLowerCase().includes("pharmacy") && <option>Professional licence evidence</option>}{isGas && <><option>Station permit</option><option>Safety certificate</option></>}<option>Address evidence</option></SelectInput></FormField><FormField label="Document label"><TextInput name="label" placeholder="e.g. Updated registration" required /></FormField><FormField label="Expiry date"><TextInput name="expiry" type="date" required /></FormField><div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-text-muted">Submitting does not approve the business or activate a regulated service.</p><Button type="submit" variant="secondary"><FileCheck2 className="size-4" />Submit for review</Button></div></form>{notice && <p className="mt-3 rounded-xl bg-surface-brand-soft px-3 py-2 text-sm text-action" role="status">{notice}</p>}</>;
}

function StaffPanel({ settings, onInvite, onRole, onRevoke, canManage }: { settings: VendorSettings; onInvite: (event: FormEvent<HTMLFormElement>) => void; onRole: (id: string, role: "Manager" | "Order Staff" | "Catalog Staff" | "Finance Staff") => void; onRevoke: (id: string) => void; canManage: boolean }) {
  return <><PanelHeading title="Staff & permissions" copy="Invite a teammate, change a limited role, or revoke access." /><div className="mt-4 divide-y divide-border rounded-xl border border-border">{settings.staff.map((member) => <div key={member.id} className="flex flex-wrap items-center gap-3 p-3"><span className="grid size-10 place-items-center rounded-xl bg-surface-brand-soft text-action"><UserRoundCog className="size-5" /></span><div className="min-w-0 flex-1"><p className="text-sm font-medium">{member.name}</p><p className="mt-0.5 text-xs text-text-muted">{member.email} · {member.status}</p></div>{member.role === "Owner" ? <StatusPill tone="neutral">Owner</StatusPill> : <><SelectInput disabled={!canManage} aria-label={`Role for ${member.name}`} className="min-h-10" value={member.role} onChange={(event) => onRole(member.id, event.target.value as "Manager" | "Order Staff" | "Catalog Staff" | "Finance Staff")}><option>Manager</option><option>Order Staff</option><option>Catalog Staff</option><option>Finance Staff</option></SelectInput><Button disabled={!canManage} variant="ghost" className="min-h-10 px-3 text-danger" onClick={() => onRevoke(member.id)}>Revoke</Button></>}</div>)}</div>{canManage ? <form className="mt-4 grid gap-3 rounded-xl border border-border bg-surface-subtle p-3 sm:grid-cols-3" onSubmit={onInvite}><FormField label="Team member name"><TextInput name="name" required /></FormField><FormField label="Email"><TextInput name="email" type="email" required /></FormField><FormField label="Role"><SelectInput name="role"><option>Order Staff</option><option>Catalog Staff</option><option>Finance Staff</option><option>Manager</option></SelectInput></FormField><div className="sm:col-span-3 flex justify-end"><Button type="submit"><Plus className="size-4" />Send invite</Button></div></form> : <p className="mt-4 text-xs text-text-muted">Only the business owner can invite staff or update roles.</p>}</>;
}

function ToggleForm({ title, copy, initial, fields, onSubmit, close, label }: { title: string; copy: string; initial: Record<string, boolean>; fields: Array<[string, string]>; onSubmit: (event: FormEvent<HTMLFormElement>) => void; close: () => void; label: string }) {
  return <form className="grid gap-4" onSubmit={onSubmit}><PanelHeading title={title} copy={copy} /><div className="divide-y divide-border rounded-xl border border-border">{fields.map(([name, itemLabel]) => <Toggle key={name} name={name} label={itemLabel} description="Notify business staff when this event occurs" checked={initial[name]} />)}</div><FormActions close={close} label={label} /></form>;
}

function Toggle({ name, label, description, checked, disabled = false }: { name: string; label: string; description: string; checked: boolean; disabled?: boolean }) {
  return <label className="flex min-h-14 items-center gap-3 p-3"><span className="min-w-0 flex-1"><span className="block text-sm font-medium">{label}</span><span className="mt-0.5 block text-xs text-text-muted">{description}</span></span><input name={name} type="checkbox" defaultChecked={checked} disabled={disabled} className="size-4 accent-action" /></label>;
}

function SettingsPreview({ title, copy, edit, children, canEdit = true }: { title: string; copy: string; edit: () => void; children: ReactNode; canEdit?: boolean }) {
  return <><div className="flex flex-wrap items-start justify-between gap-3"><PanelHeading title={title} copy={copy} /><Button variant="secondary" disabled={!canEdit} onClick={edit}><Pencil className="size-4" />Edit details</Button></div><div className="mt-4 grid gap-3">{children}</div>{!canEdit && <p className="mt-3 text-xs text-text-muted">Your current workspace role cannot change this section.</p>}</>;
}

function PanelHeading({ title, copy }: { title: string; copy: string }) { return <div><h2 className="font-medium">{title}</h2><p className="mt-1 text-sm leading-6 text-text-muted">{copy}</p></div>; }
function InfoLine({ icon, label, value }: { icon: ReactNode; label: string; value: string }) { return <div className="flex gap-3 rounded-xl border border-border p-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-brand-soft text-action">{icon}</span><div className="min-w-0"><p className="text-sm font-medium">{label}</p><p className="mt-0.5 text-xs leading-5 text-text-muted">{value}</p></div></div>; }
function FormActions({ close, label }: { close: () => void; label: string }) { return <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="secondary" onClick={close}>Cancel</Button><Button type="submit">{label}</Button></div>; }
function MetricGrid({ values }: { values: Array<[string, string | number]> }) { return <div className="grid gap-3 sm:grid-cols-3">{values.map(([label, value]) => <article key={label} className="rounded-card border border-border bg-surface p-4"><p className="text-xs text-text-muted">{label}</p><p className="mt-2 text-xl font-medium">{value}</p></article>)}</div>; }
function EmptyState({ title, copy }: { title: string; copy: string }) { return <div className="rounded-card border border-border bg-surface p-8 text-center"><PackageSearch className="mx-auto size-6 text-action" /><p className="mt-3 text-sm font-medium">{title}</p><p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-text-muted">{copy}</p></div>; }
