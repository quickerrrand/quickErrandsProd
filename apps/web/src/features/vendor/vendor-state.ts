"use client";

import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { getStoredUser, SESSION_CHANGE_EVENT } from "@/lib/api/api-client";
import { vendorApi, type BackendVendorDto, type VendorMembershipDto } from "@/lib/api/vendor.api";
import type { BackendOrderDto } from "@/lib/api/order.api";

export type VendorPermission = "orders:read" | "orders:update" | "orders:revise" | "catalog:write" | "settings:write" | "payouts:write" | "staff:manage";

interface VendorWorkspaceValue {
  loading: boolean;
  error: string | null;
  vendors: BackendVendorDto[];
  /** The selected vendor (real UUID from GET /vendors/mine), or null if the account owns/belongs to none. */
  vendor: BackendVendorDto | null;
  membership: VendorMembershipDto | null;
  can: (permission: VendorPermission) => boolean;
  selectVendor: (id: string) => void;
  /** Merge a server response for the selected vendor into local state. */
  applyVendorUpdate: (updated: Partial<BackendVendorDto>) => void;
  reload: () => void;
}

const VendorWorkspaceContext = createContext<VendorWorkspaceValue | null>(null);

function subscribeSession(onChange: () => void) {
  window.addEventListener(SESSION_CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SESSION_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Re-mounts (and so resets) all vendor state whenever the signed-in user changes or logs out. */
export function VendorWorkspaceProvider({ children }: { children: ReactNode }) {
  const userId = useSyncExternalStore(subscribeSession, () => getStoredUser()?.id ?? "", () => "");
  return createElement(VendorSessionProvider, { key: userId || "anonymous" }, children);
}

function VendorSessionProvider({ children }: { children?: ReactNode }) {
  const [vendors, setVendors] = useState<BackendVendorDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [membership, setMembership] = useState<VendorMembershipDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    vendorApi
      .listMyVendors()
      .then((list) => {
        if (cancelled) return;
        setVendors(list);
        setSelectedId((id) => (id && list.some((v) => v.id === id) ? id : (list[0]?.id ?? null)));
        setError(null);
      })
      .catch(() => !cancelled && setError("We couldn’t load your business. Check your connection and try again."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [nonce]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    vendorApi
      .getMyMembership(selectedId)
      .then((m) => !cancelled && setMembership(m))
      // No membership → no permissions; never default to Owner.
      .catch(() => !cancelled && setMembership(null));
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const can = useCallback((p: VendorPermission) => Boolean(membership?.permissions.includes(p)), [membership]);
  const selectVendor = useCallback((id: string) => {
    setMembership(null);
    setSelectedId(id);
  }, []);
  const applyVendorUpdate = useCallback(
    (updated: Partial<BackendVendorDto>) => setVendors((list) => list.map((v) => (v.id === selectedId ? { ...v, ...updated } : v))),
    [selectedId],
  );
  const reload = useCallback(() => setNonce((n) => n + 1), []);

  const value = useMemo<VendorWorkspaceValue>(
    () => ({
      loading,
      error,
      vendors,
      vendor: vendors.find((v) => v.id === selectedId) ?? null,
      membership,
      can,
      selectVendor,
      applyVendorUpdate,
      reload,
    }),
    [loading, error, vendors, selectedId, membership, can, selectVendor, applyVendorUpdate, reload],
  );
  return createElement(VendorWorkspaceContext.Provider, { value }, children);
}

export function useVendorWorkspace() {
  const value = useContext(VendorWorkspaceContext);
  if (!value) throw new Error("useVendorWorkspace must be used within VendorWorkspaceProvider");
  return value;
}

/* ---------- Orders: explicit server status mapping + allowed vendor actions ---------- */

const STATUS_LABELS: Record<string, string> = {
  SUBMITTED: "Submitted",
  AWAITING_VENDOR_CONFIRMATION: "Awaiting your response",
  PRICE_REVISION_REQUESTED: "Price revision sent",
  PAYMENT_REQUIRED: "Awaiting buyer payment",
  AWAITING_PAYMENT: "Awaiting buyer payment",
  PAYMENT_CONFIRMED: "Paid",
  CONFIRMED: "Paid – start preparing",
  PREPARING: "Preparing",
  PACKING: "Packing",
  READY_FOR_PICKUP: "Ready",
  RUNNER_ASSIGNED: "Runner assigned",
  IN_TRANSIT: "In transit",
  DELIVERED: "Completed",
  CANCELLED: "Cancelled",
  REJECTED: "Rejected",
  EXPIRED: "Expired",
};

/** Human label for a server order status; unknown statuses are shown as-is, never coerced. */
export function vendorOrderStatusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

export type VendorOrderAction =
  | { kind: "status"; to: string; label: string; needsReason?: boolean }
  | { kind: "revise"; label: string }
  | { kind: "handover"; label: string };

/** Mirrors the server's VENDOR transition table (order-state.ts). Payment/dispatch states are never vendor actions. */
export function vendorOrderActions(order: Pick<BackendOrderDto, "status" | "fulfillmentMode">, can: (p: VendorPermission) => boolean): VendorOrderAction[] {
  if (!can("orders:update")) return [];
  const cancel = { kind: "status", to: "CANCELLED", label: "Cancel order", needsReason: true } as const;
  switch (order.status) {
    case "AWAITING_VENDOR_CONFIRMATION":
      return [
        { kind: "status", to: "PAYMENT_REQUIRED", label: "Accept order" },
        ...(can("orders:revise") ? [{ kind: "revise", label: "Revise price" } as const] : []),
        { kind: "status", to: "REJECTED", label: "Reject", needsReason: true },
      ];
    case "CONFIRMED":
      return [{ kind: "status", to: "PREPARING", label: "Start preparing" }, { kind: "status", to: "PACKING", label: "Start packing" }, { kind: "status", to: "READY_FOR_PICKUP", label: "Mark ready" }, cancel];
    case "PREPARING":
      return [{ kind: "status", to: "PACKING", label: "Start packing" }, { kind: "status", to: "READY_FOR_PICKUP", label: "Mark ready" }, cancel];
    case "PACKING":
      return [{ kind: "status", to: "READY_FOR_PICKUP", label: "Mark ready" }, cancel];
    case "READY_FOR_PICKUP":
      return order.fulfillmentMode === "PICKUP" ? [{ kind: "handover", label: "Hand over (buyer PIN)" }] : [];
    case "RUNNER_ASSIGNED":
      return order.fulfillmentMode === "PICKUP" ? [] : [{ kind: "handover", label: "Hand over to runner" }];
    default:
      return [];
  }
}

export const ACTIVE_ORDER_STATUSES = new Set(["CONFIRMED", "PAYMENT_CONFIRMED", "PREPARING", "PACKING", "READY_FOR_PICKUP", "RUNNER_ASSIGNED", "IN_TRANSIT"]);
export const NEEDS_RESPONSE_STATUSES = new Set(["SUBMITTED", "AWAITING_VENDOR_CONFIRMATION"]);

/* ---------- Hours: server dayOfWeek 0 = Sunday; UI starts Monday ---------- */

export const WEEK_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

export interface HoursRow {
  day: string;
  enabled: boolean;
  open: string;
  close: string;
}

export function hoursFromServer(hours: BackendVendorDto["hours"]): HoursRow[] {
  return WEEK_DAYS.map((day, index) => {
    const source = hours?.find((h) => h.dayOfWeek === (index + 1) % 7);
    return { day, enabled: source ? !source.isClosed : false, open: source?.openTime?.slice(0, 5) || "08:00", close: source?.closeTime?.slice(0, 5) || "20:00" };
  });
}

export function hoursToServer(rows: HoursRow[]) {
  return rows.map((row, index) => ({ dayOfWeek: (index + 1) % 7, openTime: row.open, closeTime: row.close, isClosed: !row.enabled }));
}
