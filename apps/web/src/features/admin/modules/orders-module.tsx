"use client";

import React, { useState } from "react";
import Link from "next/link";
import { routes } from "@/lib/routes";
import type { BackendOrderDto } from "@/lib/api/order.api";
import { adminApi, type Page } from "@/lib/api/admin.api";
import { formatLagosDate, formatNaira } from "@/lib/buyer/format";
import { useAdmin, useAdminQuery } from "../admin-context";
import { AdminStatusBadge } from "../components/admin-status-badge";
import { REASON_CODES, useConfirmDialog } from "../components/admin-confirm-dialog";
import { QueryStatus } from "../components/not-available";
import { Pager } from "./users-module";

const PAGE_SIZE = 50;

export const ORDER_STATUSES = [
  "SUBMITTED", "AWAITING_VENDOR_CONFIRMATION", "PRICE_REVISION_REQUESTED", "PAYMENT_REQUIRED", "AWAITING_PAYMENT",
  "PAYMENT_CONFIRMED", "CONFIRMED", "PREPARING", "PACKING", "READY_FOR_PICKUP", "RUNNER_ASSIGNED", "IN_TRANSIT",
  "DELIVERED", "CANCELLED", "REJECTED", "EXPIRED",
] as const;

const TERMINAL = new Set(["DELIVERED", "CANCELLED", "REJECTED", "EXPIRED"]);
const UNPAID = new Set(["DRAFT", "SUBMITTED", "AWAITING_VENDOR_CONFIRMATION", "PRICE_REVISION_REQUESTED", "PAYMENT_REQUIRED", "AWAITING_PAYMENT"]);

/** Payment has been captured once an order leaves the pre-payment states. */
export function isOrderPaid(status: string): boolean {
  return !UNPAID.has(status) && status !== "REJECTED" && status !== "EXPIRED";
}

export function OrdersModule() {
  const { notify } = useAdmin();
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const orders = useAdminQuery<Page<BackendOrderDto>>(`orders:${status}:${page}`, () => adminApi.listOrders(status, page, PAGE_SIZE));
  const [dialog, confirm] = useConfirmDialog();

  const cancel = (o: BackendOrderDto) =>
    confirm({
      title: `Cancel order ${o.orderNumber}`,
      description: isOrderPaid(o.status)
        ? `This order is paid. A refund of ${formatNaira(o.totalKobo)} will be issued to the buyer's original payment method; it shows as refunded only once the payment provider confirms.`
        : "This order has not been paid. No refund is needed.",
      reasonCodes: [...REASON_CODES.cancelOrder],
      confirmLabel: "Cancel order",
      tone: "danger",
      run: async (reason) => {
        const updated = await adminApi.cancelOrder(o.id, reason);
        orders.update((prev) => ({
          total: prev?.total ?? 0,
          data: (prev?.data ?? []).map((x) => (x.id === o.id ? { ...x, ...updated, status: updated?.status ?? "CANCELLED" } : x)),
        }));
        notify(`Order ${o.orderNumber} cancelled.`);
      },
    });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text sm:text-2xl">Orders</h1>
        <p className="mt-1 text-xs text-text-muted">Live orders from the server. Amounts in NGN.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="order-status" className="text-xs font-medium">Status</label>
        <select id="order-status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="h-9 rounded-lg border border-border bg-surface px-2 text-xs">
          <option value="">All</option>
          {ORDER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <Link href={routes.admin.dispatch} className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-action">Retry or reassign in Dispatch centre</Link>
      </div>
      <QueryStatus loading={orders.loading} error={orders.error} onRetry={orders.reload} />
      <div className="overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full text-left text-xs">
          <thead className="bg-surface-subtle text-text-muted">
            <tr>
              <th className="p-3 font-medium">Order</th>
              <th className="p-3 font-medium">Service</th>
              <th className="p-3 font-medium">Vendor</th>
              <th className="p-3 font-medium">Created</th>
              <th className="p-3 font-medium">Total</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {(orders.data?.data ?? []).map((o) => (
              <tr key={o.id} className="border-t border-border">
                <td className="p-3 font-mono">{o.orderNumber}</td>
                <td className="p-3">{o.serviceType}</td>
                <td className="p-3">{o.vendor?.name || "—"}</td>
                <td className="p-3">{(o as { createdAt?: string }).createdAt ? formatLagosDate((o as { createdAt?: string }).createdAt!) : "—"}</td>
                <td className="p-3">{formatNaira(o.totalKobo)}</td>
                <td className="p-3"><AdminStatusBadge tone={o.status === "CANCELLED" ? "danger" : o.status === "DELIVERED" ? "success" : "info"}>{o.status}</AdminStatusBadge></td>
                <td className="p-3 text-right">
                  {!TERMINAL.has(o.status) && (
                    <button type="button" onClick={() => cancel(o)} className="font-medium text-danger hover:underline">Cancel</button>
                  )}
                </td>
              </tr>
            ))}
            {!orders.loading && !orders.error && (orders.data?.data.length ?? 0) === 0 && (
              <tr><td colSpan={7} className="p-6 text-center text-text-muted">No orders.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <Pager page={page} total={orders.data?.total ?? 0} pageSize={PAGE_SIZE} onPage={setPage} />
      {dialog}
    </div>
  );
}
