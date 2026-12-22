"use client";

import { Search, SlidersHorizontal } from "lucide-react";
import { useMemo, useState } from "react";
import { useResource } from "@/hooks/use-resource";
import { BuyerPage } from "@/components/layout/buyer-page";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/async-states";
import { Button } from "@/components/ui/button";
import { SelectInput } from "@/components/ui/form-field";
import { SegmentedTab, SegmentedTabs } from "@/components/ui/segmented-tabs";
import { useBuyerDemo } from "@/features/buyer-state/buyer-demo-provider";
import type { BuyerService, OrderStatus } from "@/lib/buyer/types";
import { orderApi, mapBackendOrderToDemoOrder } from "@/lib/api/order.api";
import { isDemoMode } from "@/lib/demo-mode";
import { OrderCard } from "./order-card";

type StatusFilter = "all" | OrderStatus;

const loadMyOrders = async () => (await orderApi.listMyOrders()).map(mapBackendOrderToDemoOrder);

export function OrdersScreen() {
  const { state } = useBuyerDemo();
  const [status, setStatus] = useState<StatusFilter>("all");
  const [service, setService] = useState<"all" | BuyerService>("all");
  const [query, setQuery] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  const live = useResource(isDemoMode ? null : loadMyOrders);
  const liveOrders = live.data ?? null;
  const loadError = !!live.error;
  const refreshLiveOrders = live.retry;
  const allOrders = useMemo(() => (isDemoMode ? state.orders : (liveOrders ?? [])), [liveOrders, state.orders]);
  const orders = useMemo(() => {
    const term = query.trim().toLowerCase();
    return allOrders.filter(
      (order) =>
        (status === "all" || order.status === status) &&
        (service === "all" || order.service === service) &&
        (!term ||
          [order.title, order.id, order.vendor, order.stage]
            .filter(Boolean)
            .some((value) => value?.toLowerCase().includes(term))),
    );
  }, [allOrders, query, service, status]);
  const clearFilters = () => {
    setStatus("all");
    setService("all");
    setQuery("");
  };

  return (
    <BuyerPage
      eyebrow="Buyer activity"
      title="Orders & Requests"
      description="Track current requests, scheduled windows and order history."
    >
      <section className="lg:rounded-card lg:border lg:border-border lg:bg-surface lg:p-2">
        <SegmentedTabs
          label="Filter orders by status"
          className="[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <SegmentedTab
            active={status === "all"}
            onClick={() => setStatus("all")}
            compact
          >
            All
          </SegmentedTab>
          {(["active", "scheduled", "completed", "cancelled"] as const).map(
            (item) => (
              <SegmentedTab
                key={item}
                active={status === item}
                onClick={() => setStatus(item)}
                compact
              >
                {item[0].toUpperCase() + item.slice(1)}
              </SegmentedTab>
            ),
          )}
        </SegmentedTabs>
      </section>
      <section
        className="mt-4 hidden flex-col gap-3 lg:flex lg:flex-row lg:items-center lg:justify-between"
        aria-label="Order filters"
      >
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            className="hidden"
            onClick={() => setShowFilters((visible) => !visible)}
            aria-expanded={showFilters}
          >
            <SlidersHorizontal className="size-4" aria-hidden="true" /> Filters
          </Button>
          <label
            className={`${showFilters ? "flex" : "hidden"} items-center gap-2 text-sm text-text-muted lg:flex`}
          >
            <span className="sr-only sm:not-sr-only">Service</span>
            <SelectInput
              aria-label="Filter by service"
              value={service}
              onChange={(event) =>
                setService(event.target.value as typeof service)
              }
              className="min-w-48"
            >
              <option value="all">All services</option>
              <option value="food">Food & Drinks</option>
              <option value="grocery">Groceries & Shops</option>
              <option value="package">Send Package</option>
              <option value="errand">Custom Errand</option>
              <option value="gas">Gas Refill</option>
            </SelectInput>
          </label>
        </div>
        <label className="relative block w-full lg:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" />
          <span className="sr-only">Search orders</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search orders"
            className="min-h-11 w-full rounded-xl border border-border bg-surface pl-10 pr-3 text-sm outline-none placeholder:text-text-muted focus:border-action focus-visible:ring-2 focus-visible:ring-focus"
          />
        </label>
      </section>
      <div className="mt-4 hidden items-center justify-between text-sm text-text-muted lg:flex">
        <p>
          {orders.length} {orders.length === 1 ? "request" : "requests"} found
        </p>
        {(status !== "all" || service !== "all" || query) && (
          <button
            className="font-medium text-action hover:underline"
            onClick={clearFilters}
          >
            Clear filters
          </button>
        )}
      </div>
      {loadError ? (
        <div className="mt-4">
          <ErrorState title="We couldn’t load your orders" retry={refreshLiveOrders} />
        </div>
      ) : !isDemoMode && !liveOrders ? (
        <div className="mt-4 space-y-3" role="status" aria-label="Loading orders">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
      ) : !allOrders.length ? (
        <div className="mt-6">
          <EmptyState title="No orders yet" description="Your orders and requests will appear here once you place one." />
        </div>
      ) : orders.length ? (
        <div className="mt-4 space-y-4 lg:mt-3 lg:space-y-3">
          {orders.map((order) => (
            <OrderCard key={order.id} order={order} onOrderChanged={refreshLiveOrders} />
          ))}
        </div>
      ) : (
        <EmptyOrders clearFilters={clearFilters} />
      )}
    </BuyerPage>
  );
}

function EmptyOrders({ clearFilters }: { clearFilters: () => void }) {
  return (
    <div className="mx-auto mt-10 max-w-sm rounded-card border border-dashed border-border-strong bg-surface px-6 py-9 text-center">
      <span className="mx-auto grid size-11 place-items-center rounded-full bg-surface-brand-soft text-action">
        <Search className="size-5" />
      </span>
      <h2 className="mt-3 text-base font-semibold">No matching requests</h2>
      <p className="mt-1 text-sm leading-6 text-text-muted">
        Try changing your search or filters to see another order.
      </p>
      <Button variant="secondary" className="mt-4" onClick={clearFilters}>
        Clear filters
      </Button>
    </div>
  );
}
