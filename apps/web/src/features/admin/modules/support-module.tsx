"use client";

import React, { useState } from "react";
import { adminApi, type BackendSupportTicketDto } from "@/lib/api/admin.api";
import { formatLagosDate } from "@/lib/buyer/format";
import { errorMessage, useAdmin, useAdminQuery } from "../admin-context";
import { AdminStatusBadge } from "../components/admin-status-badge";
import { MIN_NOTE_LENGTH } from "../components/admin-confirm-dialog";
import { NotAvailableButton, QueryStatus } from "../components/not-available";

type Status = BackendSupportTicketDto["status"];

export function SupportModule() {
  const { notify } = useAdmin();
  const tickets = useAdminQuery("supportTickets", () => adminApi.listSupportTickets(100));
  const [filter, setFilter] = useState<Status | "">("");
  const [openId, setOpenId] = useState<string | null>(null);
  const list = (tickets.data ?? []).filter((t) => !filter || t.status === filter);

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text sm:text-2xl">Support</h1>
          <p className="mt-1 text-xs text-text-muted">Tickets from buyers, vendors and runners. Safety tickets are listed first.</p>
        </div>
        <button type="button" onClick={tickets.reload} className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium">Refresh</button>
      </div>
      <div className="flex items-center gap-2">
        <label htmlFor="ticket-status" className="text-xs font-medium">Status</label>
        <select id="ticket-status" value={filter} onChange={(e) => setFilter(e.target.value as Status | "")} className="h-9 rounded-lg border border-border bg-surface px-2 text-xs">
          <option value="">All</option>
          {(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <QueryStatus loading={tickets.loading} error={tickets.error} onRetry={tickets.reload} />
      <ul className="space-y-3">
        {[...list].sort((a, b) => Number(b.category === "safety") - Number(a.category === "safety")).map((t) => (
          <li key={t.id} className={`rounded-card border bg-surface p-4 shadow-card ${t.category === "safety" ? "border-danger/40" : "border-border"}`}>
            <button type="button" onClick={() => setOpenId(openId === t.id ? null : t.id)} aria-expanded={openId === t.id} className="flex w-full items-start justify-between gap-3 text-left">
              <div>
                <p className="font-semibold text-text">{t.subject}</p>
                <p className="text-xs text-text-muted">
                  {t.category} · {formatLagosDate(t.createdAt)}{t.orderId ? ` · order ${t.orderId.slice(0, 8)}` : ""}
                </p>
              </div>
              <AdminStatusBadge tone={t.status === "RESOLVED" || t.status === "CLOSED" ? "success" : t.category === "safety" ? "danger" : "warning"}>{t.status}</AdminStatusBadge>
            </button>
            {openId === t.id && (
              <TicketDetail
                ticket={t}
                onSaved={(u) => {
                  tickets.update((prev) => (prev ?? []).map((x) => (x.id === u.id ? u : x)));
                  notify(`Ticket ${u.status === "RESOLVED" ? "resolved" : "updated"}.`);
                }}
              />
            )}
          </li>
        ))}
        {!tickets.loading && !tickets.error && list.length === 0 && (
          <li className="rounded-card border border-border bg-surface p-6 text-center text-xs text-text-muted">No tickets.</li>
        )}
      </ul>
    </div>
  );
}

function TicketDetail({ ticket, onSaved }: { ticket: BackendSupportTicketDto; onSaved: (t: BackendSupportTicketDto) => void }) {
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = ticket.status === "RESOLVED" || ticket.status === "CLOSED";

  const save = async (status: Status) => {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      onSaved(await adminApi.updateSupportTicket(ticket.id, status, status === "RESOLVED" ? note.trim() : undefined));
      setNote("");
    } catch (err) {
      setError(errorMessage(err, "The ticket was not updated."));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="mt-3 space-y-3 border-t border-border pt-3 text-xs">
      <p className="whitespace-pre-wrap text-text">{ticket.description}</p>
      {ticket.resolutionNote && <p className="rounded-lg bg-surface-subtle p-2"><span className="font-medium">Resolution:</span> {ticket.resolutionNote}</p>}
      {!done && (
        <>
          <label htmlFor={`resolve-${ticket.id}`} className="block font-medium">Resolution note</label>
          <textarea id={`resolve-${ticket.id}`} rows={3} value={note} onChange={(e) => setNote(e.target.value)} className="w-full rounded-lg border border-border p-2" />
          <div className="flex flex-wrap gap-2">
            {ticket.status === "OPEN" && (
              <button type="button" disabled={pending} onClick={() => save("IN_PROGRESS")} className="rounded-lg border border-border px-3 py-1.5 font-medium disabled:opacity-40">Mark in progress</button>
            )}
            <button type="button" disabled={pending || note.trim().length < MIN_NOTE_LENGTH} onClick={() => save("RESOLVED")} className="rounded-lg bg-action px-3 py-1.5 font-medium text-on-action disabled:opacity-40">
              {pending ? "Saving…" : "Resolve"}
            </button>
          </div>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <NotAvailableButton label="Add internal note" />
        <NotAvailableButton label="Escalate safety incident" />
      </div>
      {error && <p role="alert" className="text-danger">{error}</p>}
    </div>
  );
}
