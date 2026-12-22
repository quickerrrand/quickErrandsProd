"use client";

import Image from "next/image";
import {
  Archive,
  AlertTriangle,
  ArrowUpDown,
  Bike,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  CreditCard,
  Flame,
  Inbox,
  KeyRound,
  Layers3,
  MessageSquare,
  Eye,
  ImagePlus,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  Store,
  Trash2,
  X,
} from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type FormEvent,
  type ReactNode,
  type SetStateAction,
} from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import {
  FormField,
  SelectInput,
  TextArea,
  TextInput,
} from "@/components/ui/form-field";
import { StatusPill } from "@/components/ui/status-pill";
import { useVendorWorkspace } from "@/features/vendor/vendor-state";
import { VendorOrderChatModal } from "./vendor-order-chat-modal";
import { formatNaira } from "@/lib/buyer/format";
import { routes } from "@/lib/routes";
import type {
  VendorCategory,
  VendorOrder,
  VendorOrderStatus,
  VendorProduct,
  VendorProductStatus,
} from "@/features/vendor/vendor-types";

function orderTone(status: VendorOrder["status"]) {
  if (status === "Completed") return "success" as const;
  if (status === "Rejected") return "warning" as const;
  if (status === "Price revision requested") return "info" as const;
  if (status === "In transit") return "info" as const;
  return "warning" as const;
}

function categoryFor(product: VendorProduct, categories: VendorCategory[]) {
  return categories.find((category) => category.id === product.categoryId);
}

function productDetail(product: VendorProduct, type: string) {
  if (type === "gas") {
    return `${product.cylinderSizes?.join(", ") || "No cylinder sizes"} · approved specialist fulfilment`;
  }
  if (type === "grocery") {
    return `${product.brand || "No brand"} · ${product.size || "No size"} · ${product.stock ?? 0} in stock`;
  }
  if (type === "pharmacy")
    return product.restricted
      ? "Restricted · operations review required"
      : `${product.stock ?? 0} in stock · permitted product`;
  return `${product.variants?.length ?? 0} variants · ${product.addOns?.length ?? 0} add-ons`;
}

export function VendorOverviewTab() {
  const {
    business,
    orders,
    inquiries,
    settlements,
    notifications,
    permissions,
  } = useVendorWorkspace();
  const needsResponse = orders.filter((order) =>
    ["Awaiting response", "Price revision requested"].includes(order.status),
  );
  const awaitingPayment = orders.filter(
    (order) => order.status === "Awaiting buyer payment",
  );
  const inProgress = orders.filter((order) =>
    [
      "Preparing",
      "Packing",
      "Refill in progress",
      "Ready for return",
      "Ready for pickup",
      "In fulfilment",
    ].includes(order.status),
  );
  const ready = orders.filter((order) =>
    ["Ready for pickup", "Ready for return"].includes(order.status),
  );
  const lowStock = business.products.filter(
    (product) =>
      product.stock !== undefined &&
      product.lowStockThreshold !== undefined &&
      product.stock <= product.lowStockThreshold &&
      product.status === "Available",
  );
  const todaySales = orders
    .filter(
      (order) =>
        order.payment === "Payment confirmed" &&
        order.status !== "Rejected" &&
        order.status !== "Cancelled",
    )
    .reduce((total, order) => total + order.totalMinor, 0);
  const attention = [...needsResponse, ...awaitingPayment].slice(0, 4);
  const pendingSettlement = settlements
    .filter((item) => item.status === "Pending reconciliation")
    .reduce((total, item) => total + item.amountMinor, 0);
  const unreadInquiries = inquiries.filter(
    (item) => item.status === "Awaiting quote" || item.unread,
  ).length;

  return (
    <div className="space-y-5">
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Metric
          label={
            business.type === "gas" ? "Pending refills" : "Needs confirmation"
          }
          value={needsResponse.length}
          icon={<ClipboardList />}
          href={routes.vendor.orders}
        />
        <Metric
          label="Awaiting payment"
          value={awaitingPayment.length}
          icon={<CreditCard />}
          href={routes.vendor.orders}
        />
        <Metric
          label={
            business.type === "grocery"
              ? "Packing"
              : business.type === "gas"
                ? "Refills in progress"
                : "In progress"
          }
          value={inProgress.length}
          icon={<Flame />}
          href={routes.vendor.orders}
        />
        <Metric
          label={business.type === "gas" ? "Ready for return" : "Ready"}
          value={ready.length}
          icon={<PackagePlus />}
          href={routes.vendor.orders}
        />
        <Metric
          label="Confirmed sales"
          value={formatNaira(todaySales)}
          detail={`${orders.filter((order) => order.payment === "Payment confirmed").length} paid orders`}
          icon={<ArrowUpDown />}
          href={routes.vendor.earnings}
        />
      </section>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(280px,.85fr)]">
        <section className="rounded-card border border-border bg-surface p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-medium">Incoming orders</h2>
              <p className="mt-1 text-sm text-text-muted">
                Review availability and any needed item or price changes.
              </p>
            </div>
            <ButtonLink
              variant="ghost"
              href={routes.vendor.orders}
              className="min-h-9 px-2 text-xs"
            >
              View all orders <ChevronRight className="size-4" />
            </ButtonLink>
          </div>
          <div className="mt-4 grid gap-3">
            {attention.length ? (
              attention.map((order) => (
                <OverviewOrder key={order.id} order={order} />
              ))
            ) : (
              <EmptyState
                title="All caught up"
                copy="New requests needing a decision will appear here."
              />
            )}
          </div>
        </section>
        <aside className="rounded-card border border-border bg-surface p-4 sm:p-5">
          <Store className="size-5 text-action" aria-hidden="true" />
          <h2 className="mt-3 text-base font-medium">Store operations</h2>
          <dl className="mt-4 grid gap-3 border-y border-border py-4 text-sm">
            <OverviewLine label="Storefront" value={business.status} />
            <OverviewLine
              label="Unread inquiries"
              value={String(unreadInquiries)}
            />
            <OverviewLine
              label="Pending settlement"
              value={formatNaira(pendingSettlement)}
            />
          </dl>
          <div className="mt-4 grid gap-2">
            <ButtonLink
              variant="secondary"
              href={routes.vendor.availability}
              className="w-full"
            >
              Manage availability
            </ButtonLink>
            <ButtonLink
              variant="ghost"
              href={routes.vendor.inquiries}
              className="w-full"
            >
              Review inquiries
            </ButtonLink>
          </div>
        </aside>
      </div>
      <div className="grid gap-5 xl:grid-cols-3">
        <OverviewPanel
          title="Catalog snapshot"
          action="Manage catalog"
          href={routes.vendor.catalog}
        >
          {business.products.slice(0, 3).map((product) => (
            <div
              key={product.id}
              className="flex items-center gap-3 border-t border-border py-3 first:border-t-0 first:pt-0"
            >
              <Image
                src={product.image}
                alt=""
                width={40}
                height={40}
                className="size-10 rounded-lg object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{product.name}</p>
                <p className="mt-0.5 text-xs text-text-muted">
                  {formatNaira(product.priceMinor)} · {product.status}
                </p>
              </div>
            </div>
          ))}
        </OverviewPanel>
        <OverviewPanel
          title="Customer inquiries"
          action="Open inbox"
          href={routes.vendor.inquiries}
        >
          {inquiries.slice(0, 3).map((inquiry) => (
            <div
              key={inquiry.id}
              className="border-t border-border py-3 first:border-t-0 first:pt-0"
            >
              <p className="text-sm font-medium">{inquiry.buyerName}</p>
              <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-text-muted">
                {inquiry.body}
              </p>
            </div>
          ))}
          {!inquiries.length && (
            <p className="text-sm text-text-muted">No recent inquiries.</p>
          )}
        </OverviewPanel>
        <OverviewPanel
          title="Operational alerts"
          action="View settings"
          href={routes.vendor.settings}
        >
          {lowStock.length
            ? lowStock
                .slice(0, 2)
                .map((product) => (
                  <AlertRow
                    key={product.id}
                    icon={<AlertTriangle />}
                    copy={`${product.name} is at low stock (${product.stock} remaining).`}
                  />
                ))
            : null}
          {notifications
            .filter((item) => !item.read)
            .slice(0, lowStock.length ? 1 : 3)
            .map((item) => (
              <AlertRow key={item.id} icon={<Inbox />} copy={item.title} />
            ))}
          {!lowStock.length && !notifications.some((item) => !item.read) && (
            <p className="text-sm text-text-muted">
              No operational alerts right now.
            </p>
          )}
          {!permissions.manageSettings && (
            <p className="mt-3 rounded-lg bg-surface-subtle p-2 text-xs text-text-muted">
              Your role can view alerts, but only an owner or manager can change
              business settings.
            </p>
          )}
        </OverviewPanel>
      </div>
    </div>
  );
}

function OverviewLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-text-muted">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}
function OverviewPanel({
  title,
  action,
  href,
  children,
}: {
  title: string;
  action: string;
  href: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-card border border-border bg-surface p-4">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-base font-medium">{title}</h2>
        <ButtonLink
          href={href}
          variant="ghost"
          className="min-h-8 px-1 text-xs"
        >
          {action}
          <ChevronRight className="size-3.5" />
        </ButtonLink>
      </div>
      {children}
    </section>
  );
}
function AlertRow({ icon, copy }: { icon: ReactNode; copy: string }) {
  return (
    <div className="flex gap-2 border-t border-border py-3 first:border-t-0 first:pt-0 text-xs leading-5 text-text-muted">
      <span className="mt-0.5 text-warning">{icon}</span>
      <span>{copy}</span>
    </div>
  );
}

function OverviewOrder({ order }: { order: VendorOrder }) {
  const isHandedOver = order.pickupHandoverComplete || order.status === "In transit";
  return (
    <article className="rounded-xl border border-border p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium">
            {order.title}{" "}
            <span className="font-normal text-text-muted">
              · {order.orderNumber ? `#${order.orderNumber}` : order.id}
            </span>
          </h3>
          <p className="mt-1 text-xs text-text-muted">
            {order.buyerName} ·{" "}
            {order.timing === "Scheduled" ? order.scheduledWindow : "ASAP"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {order.pickupPin && !isHandedOver && (order.status === "Ready for pickup" || order.status === "In fulfilment") && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-action/30 bg-surface-brand-soft px-2 py-0.5 font-mono text-xs font-bold text-action">
              <KeyRound className="size-3 text-action" /> PIN: {order.pickupPin}
            </span>
          )}
          {isHandedOver && (
            <span className="inline-flex items-center gap-1 rounded-md border border-success/30 bg-success-soft px-2 py-0.5 text-xs font-medium text-success">
              <CheckCircle2 className="size-3" /> Collected
            </span>
          )}
          <StatusPill tone={orderTone(order.status)}>{order.status}</StatusPill>
        </div>
      </div>
      <p className="mt-2 text-xs text-text-muted">{order.detail}</p>
      {order.runner && (
        <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-text-muted">
          <Bike className="size-3 text-action" />
          <span>Runner: {order.runner.name}</span>
          <span>· {isHandedOver ? "Out for delivery" : "Heading to store"}</span>
          {order.runner.eta && !isHandedOver && <span>· ETA: {order.runner.eta}</span>}
        </p>
      )}
      <p className="mt-3 text-sm font-medium">
        {formatNaira(order.totalMinor)}
      </p>
    </article>
  );
}

export function VendorOrdersTab() {
  const { business, orders, transitionOrder, requestPriceRevision, permissions } =
    useVendorWorkspace();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [sort, setSort] = useState<"Newest" | "Amount">("Newest");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<VendorOrder | null>(null);
  const [chatOrder, setChatOrder] = useState<VendorOrder | null>(null);
  const [transitioningIds, setTransitioningIds] = useState<Set<string>>(new Set());
  const visibleOrders = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return orders
      .filter((order) => {
        const matchesQuery =
          !needle ||
          `${order.title} ${order.orderNumber || ""} ${order.id} ${order.buyerName} ${order.service}`
            .toLowerCase()
            .includes(needle);
        const matchesFilter =
          filter === "All" ||
          (filter === "Needs action"
            ? ["Awaiting response", "Price revision requested"].includes(
                order.status,
              )
            : filter === "Awaiting payment"
              ? order.status === "Awaiting buyer payment"
              : filter === "In progress"
                ? [
                    "Preparing",
                    "Packing",
                    "Refill in progress",
                    "Ready for return",
                    "Ready for pickup",
                    "In fulfilment",
                    "In transit",
                  ].includes(order.status)
                : filter === "Completed"
                  ? order.status === "Completed"
                  : ["Rejected", "Cancelled", "Expired"].includes(
                      order.status,
                    ));
        return matchesQuery && matchesFilter;
      })
      .sort((first, second) =>
        sort === "Amount"
          ? second.totalMinor - first.totalMinor
          : second.placedAt.localeCompare(first.placedAt),
      );
  }, [filter, orders, query, sort]);
  const needsAction = orders.filter((order) =>
    ["Awaiting response", "Price revision requested"].includes(order.status),
  ).length;
  const inProgress = orders.filter((order) =>
    ["Preparing", "Ready for pickup"].includes(order.status),
  ).length;

  async function updateOrder(
    order: VendorOrder,
    action: "revise" | "reject" | "advance",
  ) {
    if (transitioningIds.has(order.id)) return;
    setTransitioningIds((prev) => new Set(prev).add(order.id));
    const next =
      action === "revise"
        ? "Price revision requested"
        : action === "reject"
          ? "Rejected"
          : order.status === "Preparing"
            ? business.type === "grocery"
              ? "Packing"
              : business.type === "gas"
                ? "Refill in progress"
                : "Ready for pickup"
            : order.status === "Packing"
              ? "Ready for pickup"
              : order.status === "Refill in progress"
                ? "Ready for return"
                : "Completed";
    try {
      if (action === "revise") {
        await Promise.resolve(
          requestPriceRevision(
            order.id,
            order.totalMinor,
            "Vendor requested buyer confirmation of the order total.",
          ),
        );
      } else {
        await Promise.resolve(transitionOrder(order.id, next));
      }
      setNotice(
        action === "revise"
          ? "Price change marked for buyer approval."
          : action === "reject"
            ? "Order rejected. The buyer will be notified."
            : next === "Ready for pickup" || next === "Ready for return"
              ? "Order marked ready for its next authorised handover."
              : "Order completion recorded.",
      );
    } catch {
      setNotice("Couldn’t update this order. Please try again.");
    } finally {
      setTimeout(() => {
        setTransitioningIds((prev) => {
          const nextSet = new Set(prev);
          nextSet.delete(order.id);
          return nextSet;
        });
      }, 500);
    }
  }

  async function confirmAvailability(order: VendorOrder) {
    if (transitioningIds.has(order.id)) return;
    setTransitioningIds((prev) => new Set(prev).add(order.id));
    try {
      if (order.payment !== "Payment confirmed") {
        await Promise.resolve(transitionOrder(order.id, "Awaiting buyer payment"));
        setNotice(
          "Availability confirmed. The buyer must complete payment before preparation can begin.",
        );
        return;
      }
      if (!canBeginFulfilment(order)) {
        setNotice(fulfilmentWaitingCopy(order));
        return;
      }
      const nextStatus =
        business.type === "grocery"
          ? "Packing"
          : business.type === "gas"
            ? "Refill in progress"
            : "Preparing";
      await Promise.resolve(transitionOrder(order.id, nextStatus));
      setNotice(
        `Availability and payment confirmed. ${business.type === "gas" ? "Authorised refill" : business.type === "grocery" ? "Packing" : "Preparation"} can now begin.`,
      );
    } finally {
      setTimeout(() => {
        setTransitioningIds((prev) => {
          const nextSet = new Set(prev);
          nextSet.delete(order.id);
          return nextSet;
        });
      }, 500);
    }
  }

  return (
    <section>
      <p className="sr-only" role="status">
        {notice}
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Metric label="Needs response" value={needsAction} />
        <Metric label="In progress" value={inProgress} />
        <Metric label="Total requests" value={orders.length} />
      </div>
      <div className="mt-5 flex flex-col gap-2 lg:flex-row">
        <label className="relative flex-1">
          <span className="sr-only">Search orders</span>
          <Search
            className="pointer-events-none absolute left-3 top-3.5 size-4 text-text-muted"
            aria-hidden="true"
          />
          <TextInput
            className="w-full pl-9"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search orders or request ID"
          />
        </label>
        <SelectInput
          aria-label="Filter orders"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        >
          <option>All</option>
          <option>Needs action</option>
          <option>Awaiting payment</option>
          <option>In progress</option>
          <option>Completed</option>
          <option>Cancelled / rejected</option>
        </SelectInput>
        <SelectInput
          aria-label="Sort orders"
          value={sort}
          onChange={(event) =>
            setSort(event.target.value as "Newest" | "Amount")
          }
        >
          <option>Newest</option>
          <option>Amount</option>
        </SelectInput>
      </div>
      <div className="mt-4 grid gap-3">
        {visibleOrders.length ? (
          visibleOrders.map((order) => {
            const isHandedOver =
              order.pickupHandoverComplete || order.status === "In transit";
            return (
              <article
                key={order.id}
                className="rounded-card border border-border bg-surface p-4 sm:p-5"
              >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-medium">
                    {order.title}{" "}
                    <span className="font-normal text-text-muted">
                      · {order.orderNumber ? `#${order.orderNumber}` : order.id}
                    </span>
                  </h2>
                  <p className="mt-1 text-xs text-text-muted">
                    {order.service} · {order.buyerName} ·{" "}
                    {order.timing === "Scheduled"
                      ? order.scheduledWindow
                      : "ASAP"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill tone={orderTone(order.status)}>
                    {order.status}
                  </StatusPill>
                  {order.checkoutMode === "express" && (
                    <span className="inline-flex items-center rounded-full bg-surface-brand-soft px-2.5 py-0.5 text-xs font-medium text-action">
                      Express order
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-3 grid gap-2 border-y border-border py-3 text-xs text-text-muted sm:grid-cols-3">
                <span>{order.detail}</span>
                <span>{formatNaira(order.totalMinor)}</span>
                <span>{order.payment}</span>
              </div>
              {isHandedOver && (
                <div className="mt-3 rounded-xl border border-success/30 bg-success-soft p-3 text-xs text-text">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-surface text-success shadow-xs">
                        <CheckCircle2 className="size-4" />
                      </div>
                      <div>
                        <p className="font-semibold text-success">
                          Handover Complete · Package Collected
                        </p>
                        <p className="text-[11px] text-text-muted">
                          Pickup PIN was verified. Package is now out for delivery to customer.
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-success/30 bg-surface px-2.5 py-1 text-xs font-medium text-success">
                      <Bike className="size-3.5" />
                      Out for delivery
                    </span>
                  </div>
                  {order.runner && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-success/20 pt-2 text-[11px] text-text-muted">
                      <div className="flex items-center gap-1.5">
                        <Bike className="size-3.5 text-action" />
                        <span>Assigned runner:</span>
                        <span className="font-medium text-text">{order.runner.name}</span>
                        <span>· {order.runner.vehicle || "Bicycle"}</span>
                      </div>
                      <span className="font-medium text-success">
                        In transit
                      </span>
                    </div>
                  )}
                </div>
              )}
              {!isHandedOver &&
                order.fulfillment !== "Pickup" &&
                (order.status === "Ready for pickup" ||
                  order.status === "In fulfilment" ||
                  Boolean(order.pickupPin)) &&
                order.pickupPin && (
                  <div className="mt-3 rounded-xl border border-action/30 bg-surface-brand-soft p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <KeyRound className="size-4 shrink-0 text-action" />
                        <div>
                          <p className="font-semibold text-action">
                            Runner Pickup Handover PIN
                          </p>
                          <p className="text-[11px] text-text-muted">
                            Ask arriving runner for their order number, then disclose this PIN for handover verification.
                          </p>
                        </div>
                      </div>
                      <div className="rounded-lg border border-border bg-surface px-3 py-1.5 font-mono text-base font-bold tracking-widest text-action shadow-sm">
                        {order.pickupPin}
                      </div>
                    </div>
                    {order.runner && (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-action/15 pt-2 text-[11px] text-text-muted">
                        <div className="flex items-center gap-1.5">
                          <Bike className="size-3.5 text-action" />
                          <span>Assigned runner:</span>
                          <span className="font-medium text-text">{order.runner.name}</span>
                          <span>· {order.runner.vehicle || "Bicycle"}</span>
                          {order.runner.eta && <span>· ETA: {order.runner.eta}</span>}
                        </div>
                        <span className="font-medium text-action">
                          {order.status === "In fulfilment" ? "Heading to store" : "Assigned"}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              {!isHandedOver && order.runner && (!order.pickupPin || (order.status !== "Ready for pickup" && order.status !== "In fulfilment" && !Boolean(order.pickupPin))) && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-subtle px-3 py-2 text-xs">
                  <div className="flex items-center gap-1.5 text-text-muted">
                    <Bike className="size-3.5 text-action" />
                    <span>Assigned runner:</span>
                    <strong className="font-medium text-text">{order.runner.name}</strong>
                    <span>· {order.runner.vehicle || "Bicycle"}</span>
                    {order.runner.eta && <span>· ETA: {order.runner.eta}</span>}
                  </div>
                  <span className="text-[11px] font-medium text-action">
                    {order.status === "In fulfilment" ? "Heading to store" : "Assigned"}
                  </span>
                </div>
              )}
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Button
                  variant="ghost"
                  className="min-h-9 px-3 text-xs flex items-center gap-1.5"
                  onClick={() => setChatOrder(order)}
                >
                  <MessageSquare className="size-3.5 text-action" />
                  <span>Chat</span>
                </Button>
                <Button
                  variant="ghost"
                  className="min-h-9 px-3 text-xs"
                  onClick={() => setSelected(order)}
                >
                  View details
                </Button>
                {order.status === "Awaiting response" && (
                  <>
                    <Button
                      disabled={!permissions.manageOrders}
                      className="min-h-9 px-3 text-xs"
                      onClick={() => confirmAvailability(order)}
                    >
                      {order.payment === "Payment confirmed" &&
                      !canBeginFulfilment(order)
                        ? "View coordination status"
                        : order.payment === "Payment confirmed"
                          ? "Start preparing"
                          : "Accept availability"}
                    </Button>
                    <Button
                      disabled={!permissions.manageOrders}
                      variant="secondary"
                      className="min-h-9 px-3 text-xs"
                      onClick={() => updateOrder(order, "revise")}
                    >
                      Propose change
                    </Button>
                    <Button
                      disabled={!permissions.manageOrders}
                      variant="ghost"
                      className="min-h-9 px-3 text-xs text-danger"
                      onClick={() => updateOrder(order, "reject")}
                    >
                      Reject
                    </Button>
                  </>
                )}
                {order.status === "Awaiting buyer payment" &&
                  (order.payment === "Payment confirmed" ? (
                    canBeginFulfilment(order) ? (
                      <Button
                        disabled={!permissions.manageOrders || transitioningIds.has(order.id)}
                        className="min-h-9 px-3 text-xs"
                        onClick={async () => {
                          if (transitioningIds.has(order.id)) return;
                          setTransitioningIds((prev) => new Set(prev).add(order.id));
                          try {
                            await transitionOrder(
                              order.id,
                              business.type === "grocery"
                                ? "Packing"
                                : business.type === "gas"
                                  ? "Refill in progress"
                                  : "Preparing",
                            );
                          } finally {
                            setTimeout(() => {
                              setTransitioningIds((prev) => {
                                const nextSet = new Set(prev);
                                nextSet.delete(order.id);
                                return nextSet;
                              });
                            }, 500);
                          }
                        }}
                      >
                        {transitioningIds.has(order.id)
                          ? "Updating..."
                          : `Begin ${
                              business.type === "grocery"
                                ? "packing"
                                : business.type === "gas"
                                  ? "refill"
                                  : "preparation"
                            }`}
                      </Button>
                    ) : (
                      <StatusPill tone="info">
                        {fulfilmentWaitingShort(order)}
                      </StatusPill>
                    )
                  ) : (
                    <StatusPill tone="info">Awaiting buyer payment</StatusPill>
                  ))}
                {order.status === "Price revision requested" && (
                  <StatusPill tone="info">
                    Awaiting buyer approval and payment
                  </StatusPill>
                )}
                {["Preparing", "Packing", "Refill in progress"].includes(
                  order.status,
                ) && (
                  <Button
                    disabled={!permissions.manageOrders || transitioningIds.has(order.id)}
                    className="min-h-9 px-3 text-xs"
                    onClick={() => updateOrder(order, "advance")}
                  >
                    {transitioningIds.has(order.id)
                      ? "Updating..."
                      : nextOrderAction(order, business.type)}
                  </Button>
                )}
                {["Ready for pickup", "Ready for return"].includes(
                  order.status,
                ) &&
                  (order.fulfillment === "Pickup" ? (
                    <Button
                      disabled={!permissions.manageOrders}
                      className="min-h-9 px-3 text-xs"
                      onClick={() => updateOrder(order, "advance")}
                    >
                      Record buyer collection
                    </Button>
                  ) : (
                    <StatusPill tone="info">
                      Awaiting QuickErrand fulfilment
                    </StatusPill>
                  ))}
                {order.status === "In fulfilment" && order.fulfillment !== "Pickup" && (
                  <StatusPill tone="info">
                    Runner arriving for pickup
                  </StatusPill>
                )}
                {order.status === "In transit" && (
                  <StatusPill tone="success">
                    Runner out for delivery
                  </StatusPill>
                )}
              </div>
            </article>
          );
        })
        ) : (
          <EmptyState
            title="No matching orders"
            copy="Try a different search or filter."
          />
        )}
      </div>
      {selected && (
        <OrderDetailDialog
          order={orders.find((item) => item.id === selected.id) ?? selected}
          businessType={business.type}
          close={() => setSelected(null)}
          openChat={() => setChatOrder(orders.find((item) => item.id === selected.id) ?? selected)}
        />
      )}
      {chatOrder && (
        <VendorOrderChatModal
          order={chatOrder}
          onClose={() => setChatOrder(null)}
        />
      )}
    </section>
  );
}

function nextOrderAction(order: VendorOrder, type: string) {
  if (order.status === "Preparing")
    return type === "grocery"
      ? "Start packing"
      : type === "gas"
        ? "Start refill"
        : "Mark ready";
  if (order.status === "Packing") return "Mark ready";
  if (order.status === "Refill in progress") return "Mark ready for return";
  return type === "gas" ? "Record authorised handover" : "Record handover";
}

function canBeginFulfilment(order: VendorOrder) {
  return (
    order.fulfillment === "Pickup" || order.fulfillmentReadiness === "ready"
  );
}

function fulfilmentWaitingShort(order: VendorOrder) {
  return order.fulfillmentReadiness === "specialist_review"
    ? "Awaiting specialist approval"
    : "Awaiting fulfilment coordination";
}

function fulfilmentWaitingCopy(order: VendorOrder) {
  return order.fulfillmentReadiness === "specialist_review"
    ? "Payment is confirmed. Preparation will begin after the authorised specialist fulfilment check is complete."
    : "Payment is confirmed. QuickErrand is coordinating eligible fulfilment before preparation begins.";
}

function getMilestoneDescription(item: string, isHandedOver: boolean): string {
  if (item === "Handover to runner") {
    return isHandedOver ? "Completed" : "Provide 4-digit pickup PIN to arriving runner";
  }
  if (item === "Out for delivery") {
    return "Runner is on the way to customer · No vendor action needed";
  }
  if (item === "Collection") {
    return isHandedOver ? "Completed" : "Waiting for customer collection at counter";
  }
  if (item === "Ready" || item === "Ready for return") {
    return "Order packaged and ready for collection";
  }
  if (item === "Preparation") {
    return "Kitchen is preparing the order";
  }
  if (item === "Packing") {
    return "Store is packing the items";
  }
  if (item === "Refill") {
    return "Refill in progress";
  }
  if (item === "Completed") {
    return "Awaiting customer delivery confirmation";
  }
  return "Current step";
}

function getVendorMilestoneIndex(
  milestones: string[],
  status: VendorOrderStatus,
  isExpress: boolean,
  isHandedOver: boolean = false,
): number {
  if (status === "Completed") return milestones.length - 1;
  if (status === "Rejected" || status === "Cancelled" || status === "Expired") return 0;

  if (status === "Preparing") {
    const idx = milestones.findIndex((m) => m === "Preparation");
    if (idx !== -1) return idx;
  }
  if (status === "Packing") {
    const idx = milestones.findIndex((m) => m === "Packing");
    if (idx !== -1) return idx;
  }
  if (status === "Refill in progress") {
    const idx = milestones.findIndex((m) => m === "Refill");
    if (idx !== -1) return idx;
  }
  if (status === "Ready for pickup" || status === "Ready for return") {
    if (isHandedOver) {
      const deliveryIdx = milestones.findIndex((m) => m === "Out for delivery");
      if (deliveryIdx !== -1) return deliveryIdx;
    }
    const handoverIdx = milestones.findIndex(
      (m) => m === "Handover to runner" || m === "Collection" || m.includes("Handover"),
    );
    if (handoverIdx !== -1) return handoverIdx;

    const readyIdx = milestones.findIndex((m) => m === "Ready" || m === "Ready for return");
    if (readyIdx !== -1) return readyIdx;
  }
  if (status === "In fulfilment") {
    if (isHandedOver) {
      const deliveryIdx = milestones.findIndex((m) => m === "Out for delivery");
      if (deliveryIdx !== -1) return deliveryIdx;
    }
    const handoverIdx = milestones.findIndex(
      (m) => m === "Handover to runner" || m === "Collection" || m.includes("Handover"),
    );
    if (handoverIdx !== -1) return handoverIdx;
  }
  if (status === "In transit") {
    const deliveryIdx = milestones.findIndex((m) => m === "Out for delivery");
    if (deliveryIdx !== -1) return deliveryIdx;
  }
  if (status === "Awaiting buyer payment") {
    const idx = milestones.findIndex((m) => m === "Buyer payment");
    if (idx !== -1) return idx;
  }
  if (status === "Awaiting response" || status === "Price revision requested") {
    return isExpress ? 0 : 1;
  }
  return 0;
}

function OrderDetailDialog({
  order,
  businessType,
  close,
  openChat,
}: {
  order: VendorOrder;
  businessType: string;
  close: () => void;
  openChat?: () => void;
}) {
  const isExpress = order.checkoutMode === "express";
  const isPickup = order.fulfillment === "Pickup";
  const isHandedOver = order.pickupHandoverComplete || order.status === "In transit";

  const milestones =
    businessType === "gas"
      ? [
          "Request received",
          "Provider confirmation",
          "Buyer payment",
          "Authorised collection",
          "Refill",
          "Ready for return",
          "Completed",
        ]
      : businessType === "grocery"
        ? [
            "Request received",
            "Stock check",
            "Buyer payment",
            "Packing",
            "Ready",
            ...(isPickup ? ["Collection"] : ["Handover to runner", "Out for delivery"]),
            "Completed",
          ]
        : isExpress
          ? [
              "Payment confirmed",
              "Preparation",
              "Ready",
              ...(isPickup ? ["Collection"] : ["Handover to runner", "Out for delivery"]),
              "Completed",
            ]
          : [
              "Request received",
              "Vendor confirmation",
              "Buyer payment",
              "Preparation",
              "Ready",
              ...(isPickup ? ["Collection"] : ["Handover to runner", "Out for delivery"]),
              "Completed",
            ];
  const current = getVendorMilestoneIndex(milestones, order.status, isExpress, isHandedOver);
  const orderTitle = order.orderNumber ? `Order #${order.orderNumber}` : `Order ${order.id}`;
  return (
    <VendorDialog title={orderTitle} close={close}>
      <div className="grid gap-5 text-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-medium">{order.title}</p>
            <p className="mt-1 text-xs text-text-muted">
              {order.service} · {order.buyerName} ·{" "}
              {order.timing === "Scheduled" ? order.scheduledWindow : "ASAP"}
              {isExpress ? " · Express order" : ""}
            </p>
            <p className="mt-0.5 text-[11px] text-text-muted">Ref: {order.id}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={orderTone(order.status)}>{order.status}</StatusPill>
            {isExpress && (
              <span className="inline-flex items-center rounded-full bg-surface-brand-soft px-2.5 py-0.5 text-xs font-medium text-action">
                Express order
              </span>
            )}
            {openChat && (
              <Button
                variant="secondary"
                className="min-h-8 px-2.5 text-xs flex items-center gap-1.5"
                onClick={openChat}
              >
                <MessageSquare className="size-3.5 text-action" />
                <span>Chat</span>
              </Button>
            )}
          </div>
        </div>

        {!isPickup && isHandedOver && (
          <section className="rounded-xl border border-success/30 bg-success-soft p-3 text-xs">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-4 text-success shrink-0" />
                <div>
                  <p className="font-semibold text-success">Counter Handover Verified</p>
                  <p className="mt-0.5 text-[11px] text-text-muted">
                    Runner verified pickup PIN ({order.pickupPin || "✓"}) and the order was collected.
                  </p>
                </div>
              </div>
              <StatusPill tone="success">Collected</StatusPill>
            </div>
          </section>
        )}

        {!isPickup && !isHandedOver && (order.status === "Ready for pickup" || order.status === "In fulfilment" || Boolean(order.pickupPin)) && (
          <section className="rounded-xl border border-action/30 bg-surface-brand-soft p-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-action flex items-center gap-1.5">
                  <KeyRound className="size-3.5" /> Runner Pickup Handover PIN
                </p>
                <p className="mt-1 text-[11px] text-text-muted">
                  Ask arriving runner for their order number, then disclose this 4-digit PIN for counter handover verification.
                </p>
              </div>
              <div className="rounded-lg border border-border bg-surface px-3 py-1.5 font-mono text-base font-bold tracking-widest text-action shadow-sm">
                {order.pickupPin || "1234"}
              </div>
            </div>
          </section>
        )}

        {order.runner && (
          <section className="rounded-xl border border-border bg-surface-subtle p-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bike className="size-4 text-action" />
                <div>
                  <p className="font-medium text-text">
                    Assigned Runner: {order.runner.name}
                  </p>
                  <p className="text-[11px] text-text-muted">
                    {order.runner.vehicle || "Bicycle"}
                    {!isHandedOver && order.runner.eta ? ` · ETA: ${order.runner.eta}` : ""}
                  </p>
                </div>
              </div>
              <StatusPill tone={isHandedOver ? "success" : "info"}>
                {isHandedOver
                  ? "Out for delivery"
                  : order.status === "In fulfilment"
                    ? "Heading to store"
                    : "Assigned"}
              </StatusPill>
            </div>
          </section>
        )}

        <section>
          <h3 className="text-sm font-medium">Order summary</h3>
          <div className="mt-3 rounded-xl border border-border p-3">
            <p>{order.detail}</p>
            <dl className="mt-3 grid gap-2 border-t border-border pt-3 text-xs">
              <OverviewLine
                label="Goods / service total"
                value={formatNaira(order.totalMinor)}
              />
              <OverviewLine label="Payment" value={order.payment} />
              <OverviewLine
                label="Fulfilment"
                value={
                  order.fulfillment ??
                  (businessType === "gas"
                    ? "Authorised provider arrangement"
                    : "QuickErrand delivery or pickup")
                }
              />
            </dl>
          </div>
        </section>
        <section>
          <h3 className="text-sm font-medium">Progress</h3>
          <ol className="mt-3 space-y-2 border-l border-border pl-4">
            {milestones.map((item, index) => {
              const isCompletedStep =
                index < current ||
                (index === current && order.status === "Completed") ||
                (item === "Handover to runner" && isHandedOver);
              const isCurrentStep = index === current && !isCompletedStep;

              return (
                <li
                  key={item}
                  className={`relative text-xs ${
                    index <= current ? "text-text" : "text-text-muted"
                  }`}
                >
                  <span
                    className={`absolute -left-[1.33rem] top-1 grid size-3 place-items-center rounded-full border ${
                      isCompletedStep
                        ? "border-action bg-action"
                        : isCurrentStep
                          ? "border-action bg-surface"
                          : "border-border bg-surface"
                    }`}
                  >
                    {isCompletedStep && <Check className="size-2 text-white" />}
                  </span>
                  <p className="font-medium">{item}</p>
                  <p className="mt-0.5 leading-5 text-text-muted">
                    {isCompletedStep
                      ? "Completed"
                      : isCurrentStep
                        ? getMilestoneDescription(item, isHandedOver)
                        : "Upcoming"}
                  </p>
                </li>
              );
            })}
          </ol>
        </section>
        <section className="rounded-xl bg-surface-subtle p-3 text-xs leading-5 text-text-muted">
          QuickErrand coordinates runner matching and delivery. This workspace
          can confirm goods, preparation, and authorised handover only.
        </section>
      </div>
    </VendorDialog>
  );
}

export function VendorCatalogTab() {
  const {
    business,
    saveProduct,
    setProductStatus,
    archiveProduct,
    saveCategory,
    setCategoryStatus,
    permissions,
  } = useVendorWorkspace();
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState("all");
  const [status, setStatus] = useState("All");
  const [productEditor, setProductEditor] = useState<
    VendorProduct | "new" | null
  >(null);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const isLaundry = business.type === "laundry";
  const catalogTitle =
    business.type === "food"
      ? "Food & Drinks menu"
      : business.type === "grocery"
        ? "Store catalog"
        : business.type === "pharmacy"
          ? "Permitted products"
          : business.type === "gas"
            ? "Refill services"
            : "Product catalog";
  const visibleProducts = useMemo(
    () =>
      business.products.filter((product) => {
        const queryMatch =
          !query ||
          `${product.name} ${product.description} ${product.brand || ""}`
            .toLowerCase()
            .includes(query.toLowerCase());
        return (
          queryMatch &&
          (categoryId === "all" || product.categoryId === categoryId) &&
          (status === "All" || product.status === status)
        );
      }),
    [business.products, categoryId, query, status],
  );
  const activeCategories = business.categories.filter(
    (category) => category.status === "Active",
  );

  if (isLaundry) {
    return (
      <section className="rounded-card border border-warning/25 bg-warning-soft p-5">
        <h2 className="text-base font-medium">
          Laundry catalog is not activated
        </h2>
        <p className="mt-2 text-sm leading-6 text-text-muted">
          Laundry service packages, intake details, and return handling remain a
          future-service preview.
        </p>
      </section>
    );
  }

  return (
    <section>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-medium">{catalogTitle}</h2>
          <p className="mt-1 text-sm text-text-muted">
            {business.type === "food"
              ? "Manage meals, quick bites, bakery items, snacks, drinks and treats from one Food & Drinks business."
              : business.type === "gas"
                ? "Manage approved refill offers, cylinder sizes, and price per kg."
                : business.type === "pharmacy"
                  ? "Manage permitted products; restricted medicine remains unavailable."
                  : "Manage what buyers can browse from your storefront."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={!permissions.manageCatalog}
            variant="secondary"
            onClick={() => setCategoriesOpen(true)}
          >
            <Layers3 className="size-4" />
            Manage categories
          </Button>
          <Button
            disabled={!permissions.manageCatalog}
            onClick={() => setProductEditor("new")}
          >
            <PackagePlus className="size-4" />
            Add{" "}
            {business.type === "food"
              ? "menu item"
              : business.type === "gas"
                ? "refill service"
                : "product"}
          </Button>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-text-muted">
        <span>
          <strong className="font-medium text-text">
            {
              business.products.filter(
                (product) => product.status !== "Archived",
              ).length
            }
          </strong>{" "}
          products
        </span>
        <span>
          <strong className="font-medium text-text">
            {
              business.products.filter(
                (product) => product.status === "Available",
              ).length
            }
          </strong>{" "}
          available
        </span>
        <span>
          <strong className="font-medium text-text">
            {activeCategories.length}
          </strong>{" "}
          categories
        </span>
      </div>
      {business.type === "gas" && (
        <div className="mt-4 rounded-xl border border-warning/25 bg-warning-soft px-4 py-3 text-sm text-text-muted">
          Gas offerings describe approved refill services only. This workspace
          cannot approve a station, specialist transport, or ordinary-runner
          delivery.
        </div>
      )}
      {business.type === "pharmacy" && (
        <div className="mt-4 rounded-xl border border-warning/25 bg-warning-soft px-4 py-3 text-sm text-text-muted">
          Only permitted OTC, first-aid, personal-care, and wellness items can
          be made available. Restricted products remain hidden until a
          compliance workflow is approved.
        </div>
      )}
      <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <label className="relative">
          <span className="sr-only">Search products</span>
          <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-text-muted" />
          <TextInput
            className="w-full pl-9"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search products"
          />
        </label>
        <SelectInput
          aria-label="Filter catalog category"
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
        >
          <option value="all">All categories</option>
          {business.categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </SelectInput>
        <SelectInput
          aria-label="Filter catalog availability"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          <option>All</option>
          <option>Available</option>
          <option>Out of stock</option>
          <option>Hidden</option>
          <option>Archived</option>
        </SelectInput>
      </div>
      <div className="mt-4 overflow-hidden rounded-card border border-border bg-surface">
        <div className="hidden grid-cols-[minmax(200px,1.5fr)_minmax(100px,.7fr)_110px_minmax(130px,1fr)_130px_150px] gap-3 border-b border-border bg-surface-subtle px-4 py-3 text-xs font-medium text-text-muted lg:grid">
          <span>Product</span>
          <span>Category</span>
          <span>Price</span>
          <span>Options / stock</span>
          <span>Availability</span>
          <span>Actions</span>
        </div>
        {visibleProducts.length ? (
          visibleProducts.map((product) => (
            <CatalogRow
              key={product.id}
              product={product}
              category={categoryFor(product, business.categories)}
              type={business.type}
              canManage={permissions.manageCatalog}
              onEdit={() => setProductEditor(product)}
              onStatus={setProductStatus}
              onArchive={archiveProduct}
            />
          ))
        ) : (
          <EmptyState
            title="No products match these filters"
            copy="Try another search or filter."
          />
        )}
      </div>
      <p className="mt-3 text-xs leading-5 text-text-muted">
        Existing orders keep their saved item and price snapshots. Hiding a
        product only removes it from new buyer browsing.
      </p>
      {productEditor && (
        <ProductEditor
          product={productEditor === "new" ? undefined : productEditor}
          businessType={business.type}
          categories={activeCategories}
          close={() => setProductEditor(null)}
          save={saveProduct}
        />
      )}
      {categoriesOpen && (
        <CategoryManager
          categories={business.categories}
          close={() => setCategoriesOpen(false)}
          save={saveCategory}
          setStatus={setCategoryStatus}
        />
      )}
    </section>
  );
}

function CatalogRow({
  product,
  category,
  type,
  canManage,
  onEdit,
  onStatus,
  onArchive,
}: {
  product: VendorProduct;
  category?: VendorCategory;
  type: string;
  canManage: boolean;
  onEdit: () => void;
  onStatus: (id: string, status: VendorProductStatus) => void;
  onArchive: (id: string, archive: boolean) => void;
}) {
  return (
    <article className="grid gap-3 border-t border-border px-4 py-4 lg:grid-cols-[minmax(200px,1.5fr)_minmax(100px,.7fr)_110px_minmax(130px,1fr)_130px_150px] lg:items-center">
      <div className="flex min-w-0 items-center gap-3">
        <Image
          src={product.image}
          alt=""
          width={48}
          height={48}
          className="size-12 rounded-lg object-cover"
        />
        <div className="min-w-0">
          <h3 className="truncate text-sm font-medium">{product.name}</h3>
          <p className="mt-0.5 text-xs text-text-muted">
            {product.description}
          </p>
        </div>
      </div>
      <span className="text-xs text-text-muted">
        {category?.name ?? "Uncategorised"}
      </span>
      <strong className="text-sm font-medium">
        {formatNaira(product.priceMinor)}
        {type === "gas" ? " / kg" : ""}
      </strong>
      <span className="text-xs leading-5 text-text-muted">
        {productDetail(product, type)}
      </span>
      <SelectInput
        aria-label={`Availability for ${product.name}`}
        className="min-h-9 w-full px-2 text-xs"
        value={product.status}
        disabled={
          !canManage ||
          product.status === "Archived" ||
          Boolean(product.restricted)
        }
        onChange={(event) =>
          onStatus(product.id, event.target.value as VendorProductStatus)
        }
      >
        <option>Available</option>
        <option>Out of stock</option>
        <option>Hidden</option>
        {product.status === "Archived" && <option>Archived</option>}
      </SelectInput>
      <div className="flex flex-wrap gap-1.5">
        <Button
          disabled={!canManage}
          variant="secondary"
          className="min-h-9 px-2.5 text-xs"
          onClick={onEdit}
        >
          <Pencil className="size-3.5" />
          Edit
        </Button>
        <Button
          disabled={!canManage}
          variant="ghost"
          className="min-h-9 px-2.5 text-xs"
          onClick={() => onArchive(product.id, product.status !== "Archived")}
        >
          <Archive className="size-3.5" />
          {product.status === "Archived" ? "Restore" : "Archive"}
        </Button>
      </div>
    </article>
  );
}

type MenuOption = { id: string; name: string; priceMinor: number };

function ProductEditor({
  product,
  businessType,
  categories,
  close,
  save,
}: {
  product?: VendorProduct;
  businessType: string;
  categories: VendorCategory[];
  close: () => void;
  save: (product: VendorProduct) => void;
}) {
  const [error, setError] = useState("");
  const fallbackImage =
    businessType === "grocery"
      ? "/images/catalog/catalog-bread.webp"
      : businessType === "pharmacy"
        ? "/images/pharmacy/wellcare-store.svg"
        : businessType === "gas"
          ? "/images/gas-cylinder.svg"
          : "/images/catalog/mamat-jollof.webp";
  const [image, setImage] = useState(product?.image ?? fallbackImage);
  const [preview, setPreview] = useState(false);
  const [name, setName] = useState(product?.name ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [price, setPrice] = useState(
    product ? String(product.priceMinor / 100) : "",
  );
  const [status, setStatus] = useState<VendorProductStatus>(
    product?.status ?? "Available",
  );
  const [mealPeriod, setMealPeriod] = useState<VendorProduct["mealPeriod"]>(
    product?.mealPeriod ?? "All day",
  );
  const [preparationMinutes, setPreparationMinutes] = useState(
    product?.preparationMinutes ? String(product.preparationMinutes) : "20",
  );
  const [variants, setVariants] = useState<MenuOption[]>(() =>
    (product?.variants ?? []).map((item, index) => ({
      id: `${index}-${item.name}`,
      name: item.name,
      priceMinor: item.priceMinor,
    })),
  );
  const [addOns, setAddOns] = useState<MenuOption[]>(() =>
    (product?.addOns ?? []).map((item, index) => ({
      id: `${index}-${item.name}`,
      name: item.name,
      priceMinor: item.priceMinor,
    })),
  );
  const [addOnRequired, setAddOnRequired] = useState(
    product?.addOnSelection?.required ?? false,
  );
  const [minSelections, setMinSelections] = useState(
    String(product?.addOnSelection?.minSelections ?? 0),
  );
  const [maxSelections, setMaxSelections] = useState(
    String(
      product?.addOnSelection?.maxSelections ??
        Math.max(product?.addOns?.length ?? 0, 1),
    ),
  );
  const permittedPharmacyCategories = [
    "permitted otc",
    "first aid",
    "personal care",
    "wellness",
  ];
  const selectableCategories =
    businessType === "pharmacy"
      ? categories.filter((category) =>
          permittedPharmacyCategories.includes(
            category.name.trim().toLowerCase(),
          ),
        )
      : categories;
  const isMenuItem = businessType === "food";
  const itemLabel = isMenuItem ? "menu item" : "product";
  const newOption = (): MenuOption => ({
    id: `${Date.now()}-${Math.random()}`,
    name: "",
    priceMinor: 0,
  });

  function updateOption(
    setter: Dispatch<SetStateAction<MenuOption[]>>,
    id: string,
    patch: Partial<MenuOption>,
  ) {
    setter((options) =>
      options.map((option) =>
        option.id === id ? { ...option, ...patch } : option,
      ),
    );
  }
  function removeOption(
    setter: Dispatch<SetStateAction<MenuOption[]>>,
    id: string,
  ) {
    setter((options) => options.filter((option) => option.id !== id));
  }
  function readImage(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file for the menu item.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImage(String(reader.result));
    reader.readAsDataURL(file);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const selectedCategory = categories.find(
      (category) => category.id === String(data.get("categoryId")),
    );
    const basePrice = Number(price);
    const prepMinutes = Number(preparationMinutes);
    const min = Number(minSelections);
    const max = Number(maxSelections);
    if (
      !name.trim() ||
      !description.trim() ||
      !Number.isFinite(basePrice) ||
      basePrice <= 0
    ) {
      setError("Add a name, description, and a price greater than ₦0.");
      return;
    }
    if (
      businessType === "pharmacy" &&
      (!selectedCategory ||
        !permittedPharmacyCategories.includes(
          selectedCategory.name.trim().toLowerCase(),
        ) ||
        product?.restricted)
    ) {
      setError(
        "Only approved permitted categories can be available. Restricted or unclassified pharmacy products remain hidden pending operations review.",
      );
      return;
    }
    if (isMenuItem && (!Number.isInteger(prepMinutes) || prepMinutes < 1)) {
      setError("Estimated preparation time must be at least one minute.");
      return;
    }
    if (
      isMenuItem &&
      [...variants, ...addOns].some(
        (option) =>
          !option.name.trim() ||
          !Number.isFinite(option.priceMinor) ||
          option.priceMinor < 0,
      )
    ) {
      setError(
        "Every variant and add-on needs a name and a valid price adjustment.",
      );
      return;
    }
    if (
      isMenuItem &&
      (!Number.isInteger(min) ||
        !Number.isInteger(max) ||
        min < 0 ||
        max < min ||
        max > addOns.length ||
        (addOnRequired && min < 1))
    ) {
      setError(
        "Choose valid add-on selection limits. Required add-ons need a minimum of at least one.",
      );
      return;
    }
    save({
      id: product?.id ?? `product-${Date.now()}`,
      name: name.trim(),
      description: description.trim(),
      image,
      categoryId: String(data.get("categoryId")),
      priceMinor: Math.round(basePrice * 100),
      status,
      ...(isMenuItem
        ? {
            variants: variants.map(({ name: optionName, priceMinor }) => ({
              name: optionName.trim(),
              priceMinor,
              required: true,
            })),
            variantSelection: { required: variants.length > 0 },
            addOns: addOns.map(({ name: optionName, priceMinor }) => ({
              name: optionName.trim(),
              priceMinor,
            })),
            addOnSelection: {
              required: addOnRequired,
              minSelections: min,
              maxSelections: max,
            },
            preparationMinutes: prepMinutes,
            mealPeriod,
          }
        : {}),
      ...(businessType === "grocery"
        ? {
            brand: String(data.get("brand")),
            size: String(data.get("size")),
            stock: Number(data.get("stock")),
            lowStockThreshold: Number(data.get("lowStockThreshold")),
          }
        : {}),
      ...(businessType === "pharmacy"
        ? {
            stock: Number(data.get("stock")),
            expiryDate: String(data.get("expiryDate")),
            restricted: false,
            regulated: false,
          }
        : {}),
      ...(businessType === "gas"
        ? {
            cylinderSizes: String(data.get("cylinderSizes"))
              .split(",")
              .map((entry) => entry.trim())
              .filter(Boolean),
            pricePerKgMinor: Math.round(basePrice * 100),
          }
        : {}),
    });
    close();
  }

  return (
    <VendorDialog
      title={
        product
          ? `Edit ${isMenuItem ? "menu item" : "product"}`
          : `Add ${isMenuItem ? "menu item" : "product"}`
      }
      close={close}
    >
      <form className="grid gap-4" onSubmit={submit}>
        {!product?.restricted && (
          <section className="rounded-xl border border-border bg-surface-subtle p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-medium">
                  {isMenuItem ? "Food image" : "Product image"}
                </h3>
                <p className="mt-0.5 text-xs text-text-muted">
                  Use a clear, representative image.
                </p>
              </div>
              <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-text hover:bg-surface">
                <ImagePlus className="size-3.5" />
                Replace
                <input
                  className="sr-only"
                  type="file"
                  accept="image/*"
                  onChange={(event) => readImage(event.target.files?.[0])}
                />
              </label>
            </div>
            <div className="mt-3 flex items-center gap-3">
              <Image
                src={image}
                alt={`${isMenuItem ? "Menu item" : "Product"} preview`}
                width={64}
                height={64}
                unoptimized
                className="size-16 rounded-lg border border-border object-cover"
              />
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex min-h-8 cursor-pointer items-center rounded-lg border border-border bg-surface px-2.5 text-xs text-text-muted hover:bg-surface">
                  <ImagePlus className="mr-1 size-3.5" />
                  Upload
                  <input
                    className="sr-only"
                    type="file"
                    accept="image/*"
                    onChange={(event) => readImage(event.target.files?.[0])}
                  />
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-8 px-2.5 text-xs text-danger"
                  onClick={() => setImage(fallbackImage)}
                >
                  Remove
                </Button>
              </div>
            </div>
          </section>
        )}
        <section className="grid gap-3">
          <h3 className="text-sm font-medium">Basic details</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label={`${isMenuItem ? "Item" : "Product"} name`}>
              <TextInput
                name="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </FormField>
            <FormField
              label={
                businessType === "gas" ? "Price per kg (₦)" : "Base price (₦)"
              }
            >
              <TextInput
                name="price"
                type="number"
                min="1"
                step="1"
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                required
              />
            </FormField>
          </div>
          <FormField label="Description">
            <TextArea
              name="description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              required
            />
          </FormField>
          <div
            className={`grid gap-3 ${isMenuItem ? "sm:grid-cols-3" : "sm:grid-cols-1"}`}
          >
            <FormField label="Category">
              <SelectInput
                name="categoryId"
                defaultValue={
                  product?.categoryId ?? selectableCategories[0]?.id
                }
                required
                disabled={
                  businessType === "pharmacy" && Boolean(product?.restricted)
                }
              >
                {selectableCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </SelectInput>
            </FormField>
            {isMenuItem && (
              <>
                <FormField label="Prep time (minutes)">
                  <TextInput
                    type="number"
                    min="1"
                    value={preparationMinutes}
                    onChange={(event) =>
                      setPreparationMinutes(event.target.value)
                    }
                  />
                </FormField>
                <FormField label="Meal period">
                  <SelectInput
                    value={mealPeriod}
                    onChange={(event) =>
                      setMealPeriod(
                        event.target.value as VendorProduct["mealPeriod"],
                      )
                    }
                  >
                    <option>All day</option>
                    <option>Breakfast</option>
                    <option>Lunch</option>
                    <option>Dinner</option>
                  </SelectInput>
                </FormField>
              </>
            )}
          </div>
        </section>
        {businessType === "pharmacy" && product?.restricted && (
          <p className="rounded-xl border border-warning/25 bg-warning-soft p-3 text-xs leading-5 text-text-muted">
            This restricted product cannot be edited into an available listing.
            It remains hidden until a separate authorised compliance workflow
            exists.
          </p>
        )}
        {isMenuItem && (
          <>
            <OptionBuilder
              title="Variants"
              hint="Let buyers choose a meal size or serving. Price adjustments are added to the base price."
              options={variants}
              setOptions={setVariants}
              updateOption={updateOption}
              removeOption={removeOption}
              addLabel="Add variant"
            />
            <section className="rounded-xl border border-border p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-medium">Add-ons</h3>
                  <p className="mt-0.5 text-xs leading-5 text-text-muted">
                    Optional extras, such as proteins or drinks.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-8 px-2.5 text-xs"
                  onClick={() => setAddOns((items) => [...items, newOption()])}
                >
                  <Plus className="size-3.5" />
                  Add add-on
                </Button>
              </div>
              <div className="mt-3 grid gap-2">
                {addOns.map((option) => (
                  <OptionRow
                    key={option.id}
                    option={option}
                    onChange={(patch) =>
                      updateOption(setAddOns, option.id, patch)
                    }
                    onRemove={() => removeOption(setAddOns, option.id)}
                  />
                ))}
                {!addOns.length && (
                  <p className="text-xs text-text-muted">No add-ons yet.</p>
                )}
              </div>
              <div className="mt-3 grid gap-3 border-t border-border pt-3 sm:grid-cols-[auto_1fr_1fr]">
                <label className="flex min-h-9 items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={addOnRequired}
                    onChange={(event) => setAddOnRequired(event.target.checked)}
                  />
                  Required selection
                </label>
                <FormField label="Minimum">
                  <TextInput
                    type="number"
                    min="0"
                    max={addOns.length}
                    value={minSelections}
                    onChange={(event) => setMinSelections(event.target.value)}
                  />
                </FormField>
                <FormField label="Maximum">
                  <TextInput
                    type="number"
                    min="0"
                    max={addOns.length}
                    value={maxSelections}
                    onChange={(event) => setMaxSelections(event.target.value)}
                  />
                </FormField>
              </div>
            </section>
            <section className="rounded-xl border border-border p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-medium">Availability</h3>
                  <p className="mt-0.5 text-xs text-text-muted">
                    Control whether buyers can order this item.
                  </p>
                </div>
                <div className="flex rounded-lg border border-border p-0.5 text-xs">
                  <button
                    type="button"
                    className={`min-h-8 rounded-md px-3 ${status === "Available" ? "bg-action text-white" : "text-text-muted"}`}
                    onClick={() => setStatus("Available")}
                  >
                    Available
                  </button>
                  <button
                    type="button"
                    className={`min-h-8 rounded-md px-3 ${status === "Out of stock" ? "bg-danger-soft text-danger" : "text-text-muted"}`}
                    onClick={() => setStatus("Out of stock")}
                  >
                    Sold out
                  </button>
                </div>
              </div>
            </section>
            <section className="rounded-xl border border-border bg-surface-subtle p-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-medium">Buyer preview</h3>
                  <p className="mt-0.5 text-xs text-text-muted">
                    Check the storefront card before saving.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-8 px-2.5 text-xs"
                  onClick={() => setPreview((value) => !value)}
                >
                  <Eye className="size-3.5" />
                  {preview ? "Hide" : "Preview"}
                </Button>
              </div>
              {preview && (
                <div className="mt-3 flex gap-3 rounded-lg border border-border bg-surface p-3">
                  <Image
                    src={image}
                    alt=""
                    width={64}
                    height={64}
                    unoptimized
                    className="size-16 rounded-lg object-cover"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {name || "Your menu item"}
                    </p>
                    <p className="mt-1 line-clamp-2 text-xs text-text-muted">
                      {description ||
                        "Add a clear, helpful description for buyers."}
                    </p>
                    <p className="mt-2 text-sm font-medium">
                      {formatNaira(Math.max(0, Number(price) || 0) * 100)}
                    </p>
                    <p className="mt-1 text-xs text-text-muted">
                      {preparationMinutes || "—"} mins · {mealPeriod}
                    </p>
                  </div>
                </div>
              )}
            </section>
          </>
        )}
        {businessType === "grocery" && (
          <div className="grid gap-3 sm:grid-cols-4">
            <FormField label="Brand">
              <TextInput name="brand" defaultValue={product?.brand} />
            </FormField>
            <FormField label="Size">
              <TextInput name="size" defaultValue={product?.size} />
            </FormField>
            <FormField label="Stock">
              <TextInput
                name="stock"
                type="number"
                min="0"
                defaultValue={product?.stock ?? 0}
              />
            </FormField>
            <FormField label="Low-stock alert">
              <TextInput
                name="lowStockThreshold"
                type="number"
                min="0"
                defaultValue={product?.lowStockThreshold ?? 5}
              />
            </FormField>
          </div>
        )}
        {businessType === "pharmacy" && (
          <>
            <p className="rounded-xl border border-warning/25 bg-warning-soft p-3 text-xs leading-5 text-text-muted">
              Only permitted OTC, first-aid, personal-care, and wellness
              products may be submitted here. Any restricted or unclassified
              item must remain hidden pending operations review.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Stock">
                <TextInput
                  name="stock"
                  type="number"
                  min="0"
                  defaultValue={product?.stock ?? 0}
                />
              </FormField>
              <FormField label="Expiry date">
                <TextInput
                  name="expiryDate"
                  type="date"
                  defaultValue={product?.expiryDate}
                />
              </FormField>
            </div>
          </>
        )}
        {businessType === "gas" && (
          <FormField label="Supported cylinder sizes">
            <TextInput
              name="cylinderSizes"
              defaultValue={product?.cylinderSizes?.join(", ")}
              placeholder="3 kg, 6 kg, 12.5 kg"
            />
          </FormField>
        )}
        {error && (
          <p
            role="alert"
            className="rounded-xl border border-danger/20 bg-danger-soft p-3 text-xs leading-5 text-danger"
          >
            {error}
          </p>
        )}
        <footer className="sticky bottom-0 -mx-5 mt-1 flex justify-end gap-2 border-t border-border bg-surface px-5 py-3">
          <Button type="button" variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={
              businessType === "pharmacy" && Boolean(product?.restricted)
            }
          >
            {product ? `Save ${itemLabel}` : `Add ${itemLabel}`}
          </Button>
        </footer>
      </form>
    </VendorDialog>
  );
}

function OptionBuilder({
  title,
  hint,
  options,
  setOptions,
  updateOption,
  removeOption,
  addLabel,
}: {
  title: string;
  hint: string;
  options: MenuOption[];
  setOptions: Dispatch<SetStateAction<MenuOption[]>>;
  updateOption: (
    setter: Dispatch<SetStateAction<MenuOption[]>>,
    id: string,
    patch: Partial<MenuOption>,
  ) => void;
  removeOption: (
    setter: Dispatch<SetStateAction<MenuOption[]>>,
    id: string,
  ) => void;
  addLabel: string;
}) {
  return (
    <section className="rounded-xl border border-border p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium">{title}</h3>
          <p className="mt-0.5 text-xs leading-5 text-text-muted">{hint}</p>
        </div>
        <Button
          type="button"
          variant="secondary"
          className="min-h-8 px-2.5 text-xs"
          onClick={() =>
            setOptions((items) => [
              ...items,
              { id: `${Date.now()}-${Math.random()}`, name: "", priceMinor: 0 },
            ])
          }
        >
          <Plus className="size-3.5" />
          {addLabel}
        </Button>
      </div>
      <div className="mt-3 grid gap-2">
        {options.map((option) => (
          <OptionRow
            key={option.id}
            option={option}
            onChange={(patch) => updateOption(setOptions, option.id, patch)}
            onRemove={() => removeOption(setOptions, option.id)}
          />
        ))}
        {!options.length && (
          <p className="text-xs text-text-muted">No options yet.</p>
        )}
      </div>
    </section>
  );
}

function OptionRow({
  option,
  onChange,
  onRemove,
}: {
  option: MenuOption;
  onChange: (patch: Partial<MenuOption>) => void;
  onRemove: () => void;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_7rem_auto] gap-2">
      <TextInput
        aria-label="Option name"
        value={option.name}
        onChange={(event) => onChange({ name: event.target.value })}
        placeholder="Option name"
      />
      <TextInput
        aria-label="Price adjustment"
        type="number"
        min="0"
        step="1"
        value={option.priceMinor / 100}
        onChange={(event) =>
          onChange({
            priceMinor: Math.round(Number(event.target.value || 0) * 100),
          })
        }
        placeholder="₦0"
      />
      <Button
        type="button"
        variant="ghost"
        className="min-h-9 px-2 text-danger"
        onClick={onRemove}
        aria-label={`Remove ${option.name || "option"}`}
      >
        <Trash2 className="size-4" />
      </Button>
    </div>
  );
}

function CategoryManager({
  categories,
  close,
  save,
  setStatus,
}: {
  categories: VendorCategory[];
  close: () => void;
  save: (category: VendorCategory) => void;
  setStatus: (id: string, status: VendorCategory["status"]) => void;
}) {
  const [name, setName] = useState("");
  return (
    <VendorDialog title="Manage categories" close={close}>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) return;
          save({
            id: `category-${Date.now()}`,
            name: name.trim(),
            status: "Active",
          });
          setName("");
        }}
      >
        <TextInput
          className="min-w-0 flex-1"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="New category"
          aria-label="New category name"
        />
        <Button>Add</Button>
      </form>
      <div className="mt-4 divide-y divide-border">
        {categories.map((category) => (
          <div key={category.id} className="flex items-center gap-3 py-3">
            <span className="min-w-0 flex-1 text-sm font-medium">
              {category.name}
            </span>
            <SelectInput
              className="min-h-9 px-2 text-xs"
              aria-label={`Status for ${category.name}`}
              value={category.status}
              onChange={(event) =>
                setStatus(
                  category.id,
                  event.target.value as VendorCategory["status"],
                )
              }
            >
              <option>Active</option>
              <option>Hidden</option>
              <option>Archived</option>
            </SelectInput>
          </div>
        ))}
      </div>
      <p className="mt-4 text-xs leading-5 text-text-muted">
        Hidden and archived categories are not available in buyer browsing.
      </p>
    </VendorDialog>
  );
}

function Metric({
  label,
  value,
  detail,
  icon,
  href,
}: {
  label: string;
  value: string | number;
  detail?: string;
  icon?: ReactNode;
  href?: string;
}) {
  const content = (
    <>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-text-muted">{label}</p>
        {icon && (
          <span className="grid size-9 place-items-center rounded-xl bg-surface-brand-soft text-action">
            {icon}
          </span>
        )}
      </div>
      <strong className="mt-2 block text-xl font-medium">{value}</strong>
      {detail && <p className="mt-1 text-xs text-text-muted">{detail}</p>}
    </>
  );
  return href ? (
    <ButtonLink
      href={href}
      variant="ghost"
      className="block h-auto rounded-card border border-border bg-surface p-4 text-left hover:bg-surface-subtle"
    >
      {content}
    </ButtonLink>
  ) : (
    <article className="rounded-card border border-border bg-surface p-4">
      {content}
    </article>
  );
}
function EmptyState({ title, copy }: { title: string; copy: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-surface-subtle p-5 text-center">
      <CheckCircle2 className="mx-auto size-5 text-action" aria-hidden="true" />
      <h3 className="mt-2 text-sm font-medium">{title}</h3>
      <p className="mt-1 text-xs leading-5 text-text-muted">{copy}</p>
    </div>
  );
}

function VendorDialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => {
      if (element?.open) element.close();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={close}
      className="m-auto max-h-[calc(100dvh_-_2rem)] w-[min(42rem,calc(100vw_-_2rem))] overflow-y-auto rounded-card border border-border bg-surface p-0 text-text shadow-card backdrop:bg-text/30"
    >
      <section className="px-5 pb-5">
        <header className="sticky top-0 z-10 -mx-5 mb-4 flex items-center justify-between gap-3 border-b border-border bg-surface px-5 py-3">
          <h2 id={titleId} className="text-base font-medium">
            {title}
          </h2>
          <button
            type="button"
            className="grid size-9 place-items-center rounded-lg text-text-muted hover:bg-surface-subtle"
            onClick={close}
            aria-label="Close dialog"
          >
            <X className="size-4" />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  );
}
