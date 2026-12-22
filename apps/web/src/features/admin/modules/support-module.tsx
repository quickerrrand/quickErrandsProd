"use client";

import React, { useState } from "react";
import {
  Headset,
  AlertTriangle,
  CheckCircle,
  Clock,
  ShieldAlert,
  MessageSquare,
  FileText,
  User,
  Plus,
  ArrowRight,
} from "lucide-react";
import { useAdmin } from "../admin-context";
import { AdminFilterBar } from "../components/admin-filter-bar";
import { AdminStatusBadge } from "../components/admin-status-badge";
import { AdminModal } from "../components/admin-modal";
import { AdminConfirmDialog } from "../components/admin-confirm-dialog";
import type { SupportTicket } from "../types";

export function SupportModule() {
  const { tickets, supportTicketsLoading, supportTicketsError, resolveTicket, escalateSafetyTicket, notify } = useAdmin();

  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);

  // Resolution note state
  const [resolveNote, setResolveNote] = useState("");
  const [newInternalNote, setNewInternalNote] = useState("");

  const filteredTickets = tickets.filter((t) => {
    const matchesSearch =
      t.reference.toLowerCase().includes(search.toLowerCase()) ||
      t.reporterName.toLowerCase().includes(search.toLowerCase()) ||
      t.subject.toLowerCase().includes(search.toLowerCase()) ||
      t.description.toLowerCase().includes(search.toLowerCase());

    const matchesPriority =
      priorityFilter === "all" || t.priority === priorityFilter;

    const matchesStatus =
      statusFilter === "all" || t.status === statusFilter;

    return matchesSearch && matchesPriority && matchesStatus;
  });

  const handleAddInternalNote = (ticketId: string) => {
    if (!newInternalNote.trim()) return;
    notify(`Internal note added to ticket ${ticketId}.`);
    if (selectedTicket) {
      setSelectedTicket({
        ...selectedTicket,
        internalNotes: [
          ...selectedTicket.internalNotes,
          { author: "Super Admin", time: "Just now", text: newInternalNote.trim() },
        ],
      });
    }
    setNewInternalNote("");
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-semibold text-text sm:text-2xl tracking-tight">
          Support & Safety Incident Desk
        </h1>
        <p className="mt-1 text-xs text-text-muted">
          Buyer complaints, delivery delay investigations, damaged item disputes, and safety escalations.
        </p>
      </div>

      {supportTicketsLoading && (
        <p className="rounded-xl border border-border bg-surface p-3 text-xs text-text-muted">Loading live support tickets…</p>
      )}
      {supportTicketsError && (
        <p role="status" className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-xs text-text-muted">{supportTicketsError} Showing locally available records.</p>
      )}

      {/* Filter Bar */}
      <AdminFilterBar
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search ticket ID, reporter name, subject, or issue description..."
        primaryFilter={{
          label: "Priority",
          value: priorityFilter,
          options: [
            { label: "All Priorities", value: "all" },
            { label: "Critical / Safety", value: "critical" },
            { label: "High Priority", value: "high" },
            { label: "Medium", value: "medium" },
            { label: "Low", value: "low" },
          ],
          onChange: setPriorityFilter,
        }}
        secondaryFilter={{
          label: "Status",
          value: statusFilter,
          options: [
            { label: "All Statuses", value: "all" },
            { label: "Open", value: "open" },
            { label: "Investigating", value: "investigating" },
            { label: "Resolved", value: "resolved" },
          ],
          onChange: setStatusFilter,
        }}
        totalCount={tickets.length}
        filteredCount={filteredTickets.length}
        onReset={() => {
          setSearch("");
          setPriorityFilter("all");
          setStatusFilter("all");
        }}
      />

      {/* Tickets Table */}
      <div className="overflow-hidden rounded-card border border-border bg-surface shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-surface-subtle text-text-muted font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-5 py-3.5">Ticket ID & Subject</th>
                <th className="px-4 py-3.5">Reporter & Role</th>
                <th className="px-4 py-3.5">Category</th>
                <th className="px-4 py-3.5">Related Order</th>
                <th className="px-4 py-3.5">Priority</th>
                <th className="px-4 py-3.5">Assigned Agent</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredTickets.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-text-muted">
                    No support tickets match the specified criteria.
                  </td>
                </tr>
              ) : (
                filteredTickets.map((ticket) => (
                  <tr key={ticket.id} className="hover:bg-surface-subtle/60 transition-colors">
                    <td className="px-5 py-3.5 font-semibold text-text">
                      <div>{ticket.reference}</div>
                      <div className="font-normal text-text-muted truncate max-w-[200px]">
                        {ticket.subject}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-text-muted">
                      <div className="font-medium text-text">{ticket.reporterName}</div>
                      <div className="text-[11px] capitalize">
                        {ticket.reporterRole} ({ticket.reporterPhone})
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-medium text-text">
                      {ticket.category}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[11px] text-action">
                      {ticket.orderId || "General"}
                    </td>
                    <td className="px-4 py-3.5">
                      <AdminStatusBadge
                        tone={
                          ticket.priority === "critical"
                            ? "danger"
                            : ticket.priority === "high"
                              ? "warning"
                              : "neutral"
                        }
                      >
                        {ticket.priority.toUpperCase()}
                      </AdminStatusBadge>
                    </td>
                    <td className="px-4 py-3.5 text-text-muted">
                      {ticket.assignedStaff || "Unassigned"}
                    </td>
                    <td className="px-4 py-3.5">
                      <AdminStatusBadge
                        tone={ticket.status === "resolved" ? "success" : "warning"}
                      >
                        {ticket.status}
                      </AdminStatusBadge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => {
                          setSelectedTicket(ticket);
                          setResolveNote("");
                        }}
                        className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text hover:bg-surface-subtle"
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Ticket Details & Resolution Drawer */}
      {selectedTicket && (
        <AdminModal
          isOpen={Boolean(selectedTicket)}
          onClose={() => setSelectedTicket(null)}
          title={`Ticket ${selectedTicket.reference}: ${selectedTicket.subject}`}
          description={`Filed on ${selectedTicket.createdAt} by ${selectedTicket.reporterName} (${selectedTicket.reporterRole.toUpperCase()})`}
          size="drawer"
          footer={
            <div className="flex items-center justify-between w-full">
              <span className="text-xs text-text-muted">
                Status: <span className="font-semibold text-text uppercase">{selectedTicket.status}</span>
              </span>
              <div className="flex items-center gap-2">
                {!selectedTicket.safetyEscalated && (
                  <button
                    onClick={() => {
                      const reason = prompt("Enter the safety escalation reason:");
                      if (reason && reason.trim()) {
                        escalateSafetyTicket(selectedTicket.id, reason.trim());
                        setSelectedTicket({
                          ...selectedTicket,
                          priority: "critical",
                          safetyEscalated: true,
                        });
                      }
                    }}
                    className="rounded-lg border border-danger/40 bg-danger-soft px-3 py-1.5 text-xs font-medium text-danger hover:bg-danger/20"
                  >
                    Escalate Safety
                  </button>
                )}
                {selectedTicket.status !== "resolved" && (
                  <button
                    onClick={async () => {
                      if (!resolveNote.trim()) {
                        alert("Please type a resolution note before resolving this ticket.");
                        return;
                      }
                      const saved = await resolveTicket(selectedTicket.id, resolveNote.trim());
                      if (!saved) return;
                      setSelectedTicket({
                        ...selectedTicket,
                        status: "resolved",
                        resolutionNote: resolveNote.trim(),
                      });
                      setResolveNote("");
                    }}
                    className="rounded-lg bg-success px-4 py-1.5 text-xs font-semibold text-white hover:bg-success/90"
                  >
                    Resolve with Note
                  </button>
                )}
              </div>
            </div>
          }
        >
          <div className="space-y-5 text-xs">
            {/* Safety Escalation Banner */}
            {selectedTicket.safetyEscalated && (
              <div className="rounded-xl border border-danger/30 bg-danger-soft p-3.5 text-danger flex items-start gap-2.5">
                <ShieldAlert className="size-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">CRITICAL SAFETY INCIDENT ESCALATED</p>
                  <p className="mt-0.5 leading-relaxed">
                    This ticket has been routed to the Compliance & Safety Officer. Involves potential physical harm, loss of goods, or safety non-compliance.
                  </p>
                </div>
              </div>
            )}

            {/* Description Card */}
            <div className="rounded-xl border border-border p-4 space-y-2 bg-surface-subtle">
              <h3 className="font-semibold text-text">Customer Incident Statement</h3>
              <p className="text-sm font-medium text-text leading-relaxed">
                "{selectedTicket.description}"
              </p>
              <div className="text-[11px] text-text-muted pt-2 border-t border-border flex justify-between">
                <span>Reporter Phone: {selectedTicket.reporterPhone}</span>
                <span>Related Order: {selectedTicket.orderId || "None"}</span>
              </div>
            </div>

            {/* Resolution Form if Open */}
            {selectedTicket.status !== "resolved" ? (
              <div className="rounded-xl border border-border p-4 space-y-3">
                <h3 className="font-semibold text-text">Record Resolution Decision</h3>
                <textarea
                  rows={3}
                  value={resolveNote}
                  onChange={(e) => setResolveNote(e.target.value)}
                  placeholder="Explain the corrective action taken (e.g. runner contacted, partial refund approved, delivered)..."
                  className="w-full rounded-lg border border-border bg-surface p-2.5 text-xs text-text focus:outline-none focus:border-action"
                />
              </div>
            ) : (
              <div className="rounded-xl border border-success/30 bg-success-soft p-4 text-success space-y-1">
                <p className="font-semibold">Official Resolution:</p>
                <p>{selectedTicket.resolutionNote}</p>
              </div>
            )}

            {/* Internal Notes History */}
            <div className="rounded-xl border border-border p-4 space-y-3">
              <h3 className="font-semibold text-text">Internal Administrative Notes</h3>
              <div className="space-y-2">
                {selectedTicket.internalNotes.length === 0 ? (
                  <p className="text-text-muted">No internal notes added yet.</p>
                ) : (
                  selectedTicket.internalNotes.map((note, idx) => (
                    <div key={idx} className="rounded-lg bg-surface-subtle p-2.5 space-y-1">
                      <div className="flex justify-between font-semibold text-text text-[11px]">
                        <span>{note.author}</span>
                        <span className="text-text-muted font-normal">{note.time}</span>
                      </div>
                      <p className="text-text-muted">{note.text}</p>
                    </div>
                  ))
                )}
              </div>

              {/* Add Note Input */}
              <div className="flex gap-2 pt-2">
                <input
                  type="text"
                  value={newInternalNote}
                  onChange={(e) => setNewInternalNote(e.target.value)}
                  placeholder="Type an internal note..."
                  className="flex-1 h-9 rounded-lg border border-border bg-surface px-3 text-xs text-text focus:outline-none focus:border-action"
                />
                <button
                  onClick={() => handleAddInternalNote(selectedTicket.id)}
                  className="rounded-lg border border-border px-3 text-xs font-medium text-text hover:bg-surface-subtle"
                >
                  Post Note
                </button>
              </div>
            </div>
          </div>
        </AdminModal>
      )}
    </div>
  );
}
