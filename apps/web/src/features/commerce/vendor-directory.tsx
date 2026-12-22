"use client";

import { Search, SlidersHorizontal, Star } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { BuyerPage } from "@/components/layout/buyer-page";
import { ErrorState, Skeleton } from "@/components/ui/async-states";
import { useCampus } from "@/hooks/use-campus";
import { useResource } from "@/hooks/use-resource";
import { storefrontApi } from "@/lib/api/storefront.api";
import { formatNaira } from "@/lib/buyer/format";
import { isDemoMode } from "@/lib/demo-mode";
import { routes } from "@/lib/routes";
import {
  availableMenuPreview,
  foodCategories,
  productSearchText,
  vendorMatchesFoodCategory,
  vendors as demoVendors,
  type VendorKind,
} from "./catalog";

function useVendors() {
  const { campusId, error: campusError, retry: retryCampus } = useCampus();
  const load = useCallback(
    () => (campusId ? storefrontApi.listVendors(campusId) : Promise.resolve([])),
    [campusId],
  );
  const live = useResource(isDemoMode || !campusId ? null : load);
  return {
    vendors: isDemoMode ? demoVendors : (live.data ?? null),
    error: live.error ?? campusError,
    retry: campusError ? retryCampus : live.retry,
  };
}

export function VendorDirectory({ kind }: { kind: VendorKind }) {
  const urlQuery = useSyncExternalStore(
    () => () => undefined,
    () => new URLSearchParams(window.location.search).get("query") ?? "",
    () => "",
  );
  const [queryOverride, setQueryOverride] = useState<string | null>(null);
  const query = queryOverride ?? urlQuery;
  const [status, setStatus] = useState("All");
  const [category, setCategory] = useState("all");
  const [showFilters, setShowFilters] = useState(false);

  const food = kind === "food";
  const { vendors, error, retry } = useVendors();
  const available = useMemo(
    () =>
      (vendors ?? []).filter(
        (vendor) =>
          vendor.kind === kind &&
          (status === "All" || vendor.status === status) &&
          (!food ||
            category === "all" ||
            vendorMatchesFoodCategory(vendor, category)) &&
          `${vendor.name} ${vendor.category} ${vendor.products.map(productSearchText).join(" ")}`
            .toLowerCase()
            .includes(query.toLowerCase()),
      ),
    [category, food, kind, query, status, vendors],
  );
  return (
    <BuyerPage
      eyebrow={food ? "Food & Drinks" : "Explore campus"}
      title={food ? "Good food, right around you." : "Groceries & Shops"}
      description={
        food
          ? "Discover food around your campus"
          : "Shop everyday essentials from trusted stores around campus."
      }
    >
      <div className="flex flex-col gap-3 lg:flex-row">
        <label className="relative flex-1">
          <span className="sr-only">Search vendors or products</span>
          <Search
            aria-hidden
            className="absolute left-4 top-1/2 size-5 -translate-y-1/2 text-text-muted"
          />
          <input
            value={query}
            onChange={(event) => setQueryOverride(event.target.value)}
            placeholder={food ? "What would you like to eat?" : "Search vendors or products"}
            className="min-h-12 w-full rounded-xl border border-border bg-surface pl-12 pr-12 text-sm outline-none focus:border-focus focus-visible:ring-2 focus-visible:ring-focus"
          />
          {food && (
            <button
              type="button"
              onClick={() => setShowFilters((visible) => !visible)}
              aria-label={showFilters ? "Hide food filters" : "Show food filters"}
              aria-expanded={showFilters}
              className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-action"
            >
              <SlidersHorizontal className="size-4" aria-hidden="true" />
            </button>
          )}
        </label>
        <div className={`${food && !showFilters ? "hidden" : "flex"} gap-2 overflow-x-auto`} aria-label="Filter by status">
          {["All", "Open", "Busy", "Closed"].map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={status === item}
              onClick={() => setStatus(item)}
              className={`min-h-12 rounded-xl border px-5 text-sm font-medium ${status === item ? "border-border-strong bg-surface-brand-soft text-action" : "border-border bg-surface text-text-muted"}`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>
      {food && (
        <section className="mt-4" aria-label="Browse food categories">
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
            {foodCategories.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={category === item.id}
                onClick={() => setCategory(item.id)}
                className={`min-h-12 rounded-xl border px-1 text-[11px] font-medium leading-tight sm:min-h-11 sm:px-3 sm:text-sm ${category === item.id ? "border-border-strong bg-surface-brand-soft text-action" : "border-border bg-surface text-text-muted"}`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </section>
      )}
      {error ? (
        <div className="mt-6">
          <ErrorState title="We couldn’t load vendors" retry={retry} />
        </div>
      ) : !vendors ? (
        <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Loading vendors">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-72 w-full" />
          ))}
        </div>
      ) : available.length ? (
        <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {available.map((vendor, index) => (
            <Link
              href={`${routes.store(vendor.slug)}?from=${kind}`}
              key={vendor.id}
              className="group overflow-hidden rounded-2xl border border-border bg-surface shadow-[var(--shadow-card)] transition hover:border-border-strong"
            >
              <div className="relative h-44 overflow-hidden bg-surface-subtle">
                {vendor.image && (
                  <Image
                    src={vendor.image}
                    alt={`${vendor.name} storefront`}
                    fill
                    sizes="(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw"
                    priority={index === 0}
                    className="object-cover transition duration-300 group-hover:scale-[1.02]"
                  />
                )}
                {vendor.rating ? (
                  <span className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-surface px-3 py-1 text-sm font-medium">
                    <Star className="size-4 fill-star text-star" aria-hidden="true" />
                    <span className="sr-only">Rating </span>
                    {vendor.rating}
                  </span>
                ) : null}
              </div>
              <div className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{vendor.name}</h2>
                    <p className="mt-1 text-sm text-text-muted">
                      {vendor.category}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-medium ${vendor.status === "Open" ? "bg-success-soft text-success" : vendor.status === "Busy" ? "bg-warning-soft text-warning" : "bg-surface-subtle text-text-muted"}`}
                  >
                    {vendor.status}
                  </span>
                </div>
                <div className="mt-4 flex items-center justify-between text-sm text-text-muted">
                  <span>{vendor.hoursToday ?? vendor.eta ?? ""}</span>
                  <span>
                    {vendor.status === "Closed"
                      ? "Unavailable"
                      : vendor.deliveryMinor
                        ? `Delivery from ${formatNaira(vendor.deliveryMinor)}`
                        : "Delivery fee shown at checkout"}
                  </span>
                </div>
                {food && availableMenuPreview(vendor, category).length > 0 && (
                  <p className="mt-3 line-clamp-2 text-xs leading-5 text-text-muted">
                    {availableMenuPreview(vendor, category)
                      .slice(0, 3)
                      .map((product) => product.name)
                      .join(" · ")}
                  </p>
                )}
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="mt-8 rounded-2xl border border-dashed border-border p-10 text-center">
          <p className="font-medium">
            {vendors.length ? "No vendors match these filters." : "No vendors are listed on your campus yet."}
          </p>
          <button
            type="button"
            onClick={() => {
              setQueryOverride("");
              setStatus("All");
            }}
            className="mt-2 text-sm font-medium text-action"
          >
            Clear filters
          </button>
        </div>
      )}
    </BuyerPage>
  );
}
