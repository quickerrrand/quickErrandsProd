"use client";

import React from "react";
import { adminApi } from "@/lib/api/admin.api";
import { useAdminQuery } from "../admin-context";
import { AdminStatusBadge } from "../components/admin-status-badge";
import { NotAvailableButton, QueryStatus } from "../components/not-available";

const SERVICES: { type: string; name: string; note?: string }[] = [
  { type: "FOOD_AND_DRINKS", name: "Food & Drinks" },
  { type: "GROCERIES", name: "Groceries & Shops" },
  { type: "SEND_PACKAGE", name: "Send Package" },
  { type: "CUSTOM_ERRAND", name: "Custom Errand" },
  {
    type: "COOKING_GAS",
    name: "Cooking Gas Refill",
    note: "Compliance/safety-gated. Enabled only by server configuration after safety approval, and only runners with current, separately approved gas evidence receive gas jobs.",
  },
  { type: "LAUNDRY", name: "Laundry & Dry Cleaning", note: "Planned for a later phase." },
];

/** Read-only view of GET /services/availability. Toggling services is server configuration, not an admin click. */
export function ServicesModule() {
  const availability = useAdminQuery("serviceAvailability", adminApi.getServiceAvailability);
  const byType = new Map((availability.data ?? []).map((a) => [a.serviceType, a]));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text sm:text-2xl">Services</h1>
        <p className="mt-1 text-xs text-text-muted">Availability as reported by the server. Read-only.</p>
      </div>
      <QueryStatus loading={availability.loading} error={availability.error} onRetry={availability.reload} />
      <ul className="grid gap-3 sm:grid-cols-2">
        {SERVICES.map((s) => {
          const a = byType.get(s.type);
          return (
            <li key={s.type} className="rounded-card border border-border bg-surface p-4 shadow-card">
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-text">{s.name}</p>
                <AdminStatusBadge tone={a ? (a.enabled ? "success" : "neutral") : "neutral"}>{a ? (a.enabled ? "Enabled" : "Disabled") : "Unknown"}</AdminStatusBadge>
              </div>
              {a?.reason && <p className="mt-1 text-xs text-text-muted">{a.reason}</p>}
              {s.note && <p className="mt-2 text-xs text-text-muted">{s.note}</p>}
              <div className="mt-3"><NotAvailableButton label="Toggle service" /></div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
