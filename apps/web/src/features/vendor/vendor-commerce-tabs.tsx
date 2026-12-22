"use client";

import { useCallback, useState, type FormEvent } from "react";
import { MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField, TextArea, TextInput } from "@/components/ui/form-field";
import { StatusPill } from "@/components/ui/status-pill";
import { ApiError } from "@/lib/api/api-client";
import { vendorApi, type BackendCatalogItemDto } from "@/lib/api/vendor.api";
import type { BackendOrderDto } from "@/lib/api/order.api";
import { formatLagosDate, formatNaira } from "@/lib/buyer/format";
import { usePolling } from "@/features/runner/use-polling";
import {
  ACTIVE_ORDER_STATUSES,
  NEEDS_RESPONSE_STATUSES,
  useVendorWorkspace,
  vendorOrderActions,
  vendorOrderStatusLabel,
  type VendorOrderAction,
} from "./vendor-state";
import { VendorOrderChatModal } from "./vendor-order-chat-modal";
import { OptionGroupsDialog } from "./vendor-option-groups";

export function apiErrorText(err: unknown, fallback: string): string {
  return err instanceof ApiError && err.message ? err.message : fallback;
}

/** "1,250.50" → 125050 kobo. Returns null for anything that is not a positive amount with ≤ 2 decimals. */
export function parseNairaToKobo(input: string): number | null {
  const clean = input.replace(/[,\s₦]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [whole, frac = ""] = clean.split(".");
  const kobo = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return kobo > 0 && Number.isSafeInteger(kobo) ? kobo : null;
}

/** Shared vendor orders loader: one polling loop, paused when hidden/offline. */
function useVendorOrders() {
  const { vendor } = useVendorWorkspace();
  const [orders, setOrders] = useState<BackendOrderDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!vendor) return;
    try {
      setOrders(await vendorApi.listVendorOrders(vendor.id));
      setError(null);
    } catch (err) {
      setError("Orders could not be refreshed. Retrying…");
      throw err;
    }
  }, [vendor]);
  usePolling(load, { enabled: Boolean(vendor), baseMs: 10000 });
  return { orders, error, setOrders, reload: load };
}

export function VendorOverviewTab() {
  const { vendor } = useVendorWorkspace();
  const { orders, error } = useVendorOrders();
  if (!vendor) return null;
  const list = orders ?? [];
  const count = (set: Set<string>) => (orders ? list.filter((o) => set.has(o.status)).length : "—");
  return (
    <div className="space-y-4">
      {error && <p role="status" className="rounded-xl bg-warning-soft p-3 text-xs text-warning">{error}</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Metric label="Needs your response" value={count(NEEDS_RESPONSE_STATUSES)} />
        <Metric label="In progress" value={count(ACTIVE_ORDER_STATUSES)} />
        <Metric label="Completed" value={orders ? list.filter((o) => o.status === "DELIVERED").length : "—"} />
      </div>
      <p className="text-xs text-text-muted">Earnings are shown on the Earnings page from the ledger.</p>
    </div>
  );
}

const FILTERS: Record<string, (s: string) => boolean> = {
  "Needs response": (s) => NEEDS_RESPONSE_STATUSES.has(s),
  Active: (s) => ACTIVE_ORDER_STATUSES.has(s),
  Completed: (s) => s === "DELIVERED",
  Closed: (s) => ["CANCELLED", "REJECTED", "EXPIRED"].includes(s),
  All: () => true,
};

export function VendorOrdersTab() {
  const { vendor, can } = useVendorWorkspace();
  const { orders, error, setOrders } = useVendorOrders();
  const [filter, setFilter] = useState("Needs response");
  const [pendingAction, setPendingAction] = useState<{ order: BackendOrderDto; action: VendorOrderAction } | null>(null);
  const [chat, setChat] = useState<BackendOrderDto | null>(null);
  if (!vendor) return null;
  const visible = (orders ?? []).filter((o) => FILTERS[filter](o.status));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter orders">
        {Object.keys(FILTERS).map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`min-h-9 rounded-full border px-3 text-xs ${filter === f ? "border-action bg-surface-brand-soft text-action" : "border-border text-text-muted"}`}>{f}</button>
        ))}
      </div>
      {error && <p role="status" className="rounded-xl bg-warning-soft p-3 text-xs text-warning">{error}</p>}
      {orders === null && !error && <p role="status" className="text-sm text-text-muted">Loading orders…</p>}
      {orders && visible.length === 0 && <EmptyState title="No orders here" copy="New orders appear automatically." />}
      <ul className="space-y-3">
        {visible.map((o) => (
          <li key={o.id} className="rounded-card border border-border bg-surface p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-medium">#{o.orderNumber} · {o.serviceType.replaceAll("_", " ")}</p>
                <p className="text-xs text-text-muted">{o.fulfillmentMode === "PICKUP" ? "Buyer pickup" : "QuickErrand delivery"}{o.scheduledWindowStart ? ` · scheduled ${formatLagosDate(o.scheduledWindowStart)}` : ""}</p>
              </div>
              <div className="text-right">
                <StatusPill tone={o.status === "DELIVERED" ? "success" : ["CANCELLED", "REJECTED", "EXPIRED"].includes(o.status) ? "neutral" : "warning"}>{vendorOrderStatusLabel(o.status)}</StatusPill>
                <p className="mt-1 text-sm font-medium">{formatNaira(o.totalKobo)}</p>
              </div>
            </div>
            {o.lineSnapshots?.length ? (
              <ul className="mt-2 text-xs text-text-muted">
                {o.lineSnapshots.map((l) => <li key={l.id}>{l.quantity} × {l.name}{l.optionsSnapshot?.length ? ` (${l.optionsSnapshot.map((x) => x.name).join(", ")})` : ""}</li>)}
              </ul>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              {vendorOrderActions(o, can).map((a) => (
                <Button key={a.label} variant={a.kind === "status" && a.needsReason ? "secondary" : "primary"} className="min-h-9 px-3 text-xs" onClick={() => setPendingAction({ order: o, action: a })}>{a.label}</Button>
              ))}
              <Button variant="ghost" className="min-h-9 px-3 text-xs" onClick={() => setChat(o)}><MessageSquare className="size-3.5" />Message buyer</Button>
            </div>
          </li>
        ))}
      </ul>
      {pendingAction && (
        <OrderActionDialog
          vendorId={vendor.id}
          {...pendingAction}
          onClose={() => setPendingAction(null)}
          onDone={(updated) => {
            setOrders((prev) => (prev ?? []).map((x) => (x.id === updated.id ? { ...x, ...updated } : x)));
            setPendingAction(null);
          }}
        />
      )}
      {chat && <VendorOrderChatModal orderId={chat.id} orderNumber={chat.orderNumber} onClose={() => setChat(null)} />}
    </div>
  );
}

function OrderActionDialog({ vendorId, order, action, onClose, onDone }: { vendorId: string; order: BackendOrderDto; action: VendorOrderAction; onClose: () => void; onDone: (o: BackendOrderDto) => void }) {
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needsReason = action.kind === "revise" || (action.kind === "status" && action.needsReason);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(null);
    let run: () => Promise<BackendOrderDto>;
    if (action.kind === "revise") {
      const kobo = parseNairaToKobo(value);
      if (kobo === null) return setError("Enter a valid new total in naira.");
      run = () => vendorApi.reviseOrderPrice(vendorId, order.id, { revisedTotalKobo: kobo, reason: reason.trim() });
    } else if (action.kind === "handover") {
      if (!/^\d{4,6}$/.test(value)) return setError("Enter the 4–6 digit PIN.");
      run = () => vendorApi.handOverPickup(vendorId, order.id, value);
    } else {
      run = () => vendorApi.updateOrderStatus(vendorId, order.id, action.to, reason.trim() || undefined);
    }
    if (needsReason && reason.trim().length < 3) return setError("Add a short reason for the buyer.");
    setPending(true);
    try {
      const updated = await run();
      onDone({ ...order, ...updated });
    } catch (err) {
      setError(apiErrorText(err, "The order was not updated. Refresh and try again."));
    } finally {
      setPending(false);
    }
  }

  return (
    <VendorDialog title={`${action.label} · #${order.orderNumber}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        {action.kind === "status" && action.to === "CANCELLED" && <p className="text-xs text-text-muted">If the buyer has paid, the server refunds the original payment method.</p>}
        {action.kind === "revise" && (
          <FormField label="New order total (₦)" htmlFor="revise-total"><TextInput id="revise-total" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} /></FormField>
        )}
        {action.kind === "handover" && (
          <FormField
            label={order.fulfillmentMode === "PICKUP" ? "Buyer's pickup PIN" : "Runner's pickup PIN"}
            htmlFor="handover-pin"
            hint={`Ask the ${order.fulfillmentMode === "PICKUP" ? "buyer" : "runner"} to read out the PIN shown in their app.`}
          ><TextInput id="handover-pin" inputMode="numeric" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, 6))} /></FormField>
        )}
        {needsReason && (
          <FormField label="Reason" htmlFor="order-action-reason"><TextArea id="order-action-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></FormField>
        )}
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" disabled={pending} aria-busy={pending}>{pending ? "Saving…" : action.label}</Button>
        </div>
      </form>
    </VendorDialog>
  );
}

export function VendorCatalogTab() {
  const { vendor, can } = useVendorWorkspace();
  const [items, setItems] = useState<BackendCatalogItemDto[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<BackendCatalogItemDto | "new" | null>(null);
  const [optionsFor, setOptionsFor] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!vendor) return;
    try {
      setItems(await vendorApi.getVendorCatalog(vendor.id));
      setLoadError(null);
    } catch (err) {
      setLoadError("The catalog could not be loaded.");
      throw err;
    }
  }, [vendor]);
  usePolling(load, { enabled: Boolean(vendor), baseMs: 60000 });
  if (!vendor) return null;
  const canEdit = can("catalog:write");

  async function mutate(id: string, run: () => Promise<void>, failure: string) {
    setBusyId(id);
    setRowError(null);
    try {
      await run();
    } catch (err) {
      setRowError(apiErrorText(err, failure));
    } finally {
      setBusyId(null);
    }
  }

  const toggleVisibility = (item: BackendCatalogItemDto) =>
    mutate(item.id, async () => {
      const saved = await vendorApi.updateCatalogItem(vendor.id, item.id, { isAvailable: !item.isAvailable });
      setItems((prev) => (prev ?? []).map((x) => (x.id === item.id ? { ...x, ...saved } : x)));
    }, "Visibility was not changed.");

  const archive = (item: BackendCatalogItemDto) => {
    if (!window.confirm(`Archive “${item.name}”? Buyers will no longer see it.`)) return;
    void mutate(item.id, async () => {
      await vendorApi.deleteCatalogItem(vendor.id, item.id);
      setItems((prev) => (prev ?? []).filter((x) => x.id !== item.id));
    }, "The item was not archived.");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-text-muted">{canEdit ? "Changes are saved to the server before they appear here." : "Your role can view the catalog but not edit it."}</p>
        <div className="flex gap-2">
          <Button variant="secondary" disabled title="Not available yet">Categories · Not available yet</Button>
          {canEdit && <Button onClick={() => setEditing("new")}>Add item</Button>}
        </div>
      </div>
      {loadError && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-xs text-danger">{loadError}</p>}
      {rowError && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-xs text-danger">{rowError}</p>}
      {items === null && !loadError && <p role="status" className="text-sm text-text-muted">Loading catalog…</p>}
      {items && items.length === 0 && <EmptyState title="No items yet" copy="Add items buyers can order." />}
      <ul className="divide-y divide-border rounded-card border border-border bg-surface">
        {(items ?? []).map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="font-medium">{item.name}</p>
              <p className="text-xs text-text-muted">{formatNaira(item.priceKobo)} · {item.isAvailable ? "Visible to buyers" : "Hidden"}{item.optionGroups?.length ? ` · ${item.optionGroups.length} option groups` : ""}</p>
            </div>
            {canEdit && (
              <div className="flex gap-2">
                <Button variant="secondary" className="min-h-9 px-3 text-xs" disabled={busyId === item.id} onClick={() => setEditing(item)}>Edit</Button>
                <Button variant="secondary" className="min-h-9 px-3 text-xs" disabled={busyId === item.id} onClick={() => setOptionsFor(item.id)}>Options</Button>
                <Button variant="secondary" className="min-h-9 px-3 text-xs" disabled={busyId === item.id} onClick={() => toggleVisibility(item)}>{item.isAvailable ? "Hide" : "Show"}</Button>
                <Button variant="ghost" className="min-h-9 px-3 text-xs text-danger" disabled={busyId === item.id} onClick={() => archive(item)}>Archive</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {optionsFor && items?.some((x) => x.id === optionsFor) && (
        <OptionGroupsDialog
          vendorId={vendor.id}
          item={items.find((x) => x.id === optionsFor)!}
          onClose={() => setOptionsFor(null)}
          onChange={(groups) => setItems((prev) => (prev ?? []).map((x) => (x.id === optionsFor ? { ...x, optionGroups: groups } : x)))}
        />
      )}
      {editing && (
        <ProductEditor
          vendorId={vendor.id}
          item={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setItems((prev) => (prev?.some((x) => x.id === saved.id) ? prev.map((x) => (x.id === saved.id ? { ...x, ...saved } : x)) : [...(prev ?? []), saved]));
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function ProductEditor({ vendorId, item, onClose, onSaved }: { vendorId: string; item: BackendCatalogItemDto | null; onClose: () => void; onSaved: (i: BackendCatalogItemDto) => void }) {
  const [name, setName] = useState(item?.name ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [price, setPrice] = useState(item ? (item.priceKobo / 100).toFixed(2) : "");
  const [visible, setVisible] = useState(item?.isAvailable ?? true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const priceKobo = parseNairaToKobo(price);
    if (!name.trim()) return setError("Enter a name.");
    if (priceKobo === null) return setError("Enter a valid price in naira.");
    setPending(true);
    setError(null);
    const dto = { name: name.trim(), description: description.trim() || undefined, priceKobo, isAvailable: visible };
    try {
      onSaved(item ? await vendorApi.updateCatalogItem(vendorId, item.id, dto) : await vendorApi.addCatalogItem(vendorId, dto));
    } catch (err) {
      setError(apiErrorText(err, "The item was not saved."));
    } finally {
      setPending(false);
    }
  }

  return (
    <VendorDialog title={item ? "Edit item" : "Add item"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <FormField label="Name" htmlFor="item-name"><TextInput id="item-name" value={name} onChange={(e) => setName(e.target.value)} /></FormField>
        <FormField label="Description" htmlFor="item-description"><TextArea id="item-description" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></FormField>
        <FormField label="Price (₦)" htmlFor="item-price"><TextInput id="item-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></FormField>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />Visible to buyers</label>
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save item"}</Button>
        </div>
      </form>
    </VendorDialog>
  );
}

export function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <article className="rounded-card border border-border bg-surface p-4">
      <p className="text-xs text-text-muted">{label}</p>
      <p className="mt-2 text-xl font-medium">{value}</p>
    </article>
  );
}

export function EmptyState({ title, copy }: { title: string; copy: string }) {
  return (
    <div className="rounded-card border border-border bg-surface p-8 text-center">
      <p className="text-sm font-medium">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-text-muted">{copy}</p>
    </div>
  );
}

export function VendorDialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={title} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="w-full max-w-md rounded-card border border-border bg-surface p-5 shadow-card">
        <h2 className="mb-3 text-base font-medium">{title}</h2>
        {children}
      </div>
    </div>
  );
}
