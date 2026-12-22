"use client";

import { useCallback, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Bike,
  ClipboardList,
  Clock,
  Flame,
  MapPin,
  Package,
  ShoppingCart,
  Shirt,
  Utensils,
} from "lucide-react";
import { BuyerShell } from "@/components/layout/buyer-shell";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/async-states";
import { StatusPill } from "@/components/ui/status-pill";
import { ButtonLink } from "@/components/ui/button";
import { useSession } from "@/features/session/session-provider";
import { useCampus } from "@/hooks/use-campus";
import { useResource } from "@/hooks/use-resource";
import { useServiceAvailability } from "@/hooks/use-service-availability";
import { mapBackendOrderToDemoOrder, orderApi } from "@/lib/api/order.api";
import { storefrontApi } from "@/lib/api/storefront.api";
import { vendors as demoVendors } from "@/features/commerce/catalog";
import { formatLagosDate, formatNaira } from "@/lib/buyer/format";
import { isDemoMode } from "@/lib/demo-mode";
import { greetingFor } from "@/lib/lagos-time";
import { routes } from "@/lib/routes";
import { BUYER_SERVICES, type ServiceSummary } from "@/lib/types/home";
const icons = {
  food: Utensils,
  grocery: ShoppingCart,
  package: Package,
  errand: ClipboardList,
  gas: Flame,
  laundry: Shirt,
};
const tones = {
  orange: "bg-service-food-soft text-service-food",
  green: "bg-success-soft text-action",
  blue: "bg-service-package-soft text-service-package",
  purple: "bg-service-errand-soft text-service-errand",
  red: "bg-service-gas-soft text-danger",
  slate: "bg-surface-subtle text-text-muted",
};
function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between">
      <h2 className="text-xl font-semibold tracking-[-.02em] sm:text-2xl">
        {children}
      </h2>
    </div>
  );
}
function ServiceCard({ service, enabled }: { service: ServiceSummary; enabled: boolean }) {
  const Icon = icons[service.id];
  const disabled = !enabled;
  const href = {
    food: routes.food,
    grocery: routes.groceries,
    package: routes.sendPackage,
    errand: routes.customErrand,
    gas: routes.gasRefill,
    laundry: routes.laundry,
  }[service.id];
  return (
    <Link
      href={href}
      aria-label={`${service.name}${disabled ? ", unavailable" : ""}`}
      className="flex min-h-24 items-center gap-4 rounded-card border border-border bg-surface p-4 shadow-card transition-colors hover:border-border-strong hover:bg-surface-subtle"
    >
      <span
        className={`grid size-12 shrink-0 place-items-center rounded-xl ${tones[service.tone]}`}
      >
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold sm:text-base">{service.name}</h3>
        <p className="mt-1 text-xs text-text-muted sm:text-sm">
          {service.description}
        </p>
        {disabled && (
          <StatusPill tone="neutral">
            {service.phase === "later" ? "Coming later" : "Not available yet"}
          </StatusPill>
        )}
        {!disabled && <StatusPill tone="success">Available</StatusPill>}
      </div>
      <span className="text-text-muted" aria-hidden="true">
        →
      </span>
    </Link>
  );
}
const noopSubscribe = () => () => undefined;
const loadMyOrders = async () => (await orderApi.listMyOrders()).map(mapBackendOrderToDemoOrder);

function useHomeData() {
  const { status } = useSession();
  const { campus, campusId } = useCampus();
  const loadVendors = useCallback(
    async () => (campusId ? (await storefrontApi.listVendors(campusId)).slice(0, 3) : []),
    [campusId],
  );
  const vendors = useResource(isDemoMode || !campusId ? null : loadVendors);
  const orders = useResource(!isDemoMode && status === "authenticated" ? loadMyOrders : null);
  return {
    campus,
    vendors: isDemoMode ? demoVendors.slice(0, 3) : (vendors.data ?? null),
    vendorError: !!vendors.error,
    retryVendors: vendors.retry,
    orders: orders.data ?? null,
  };
}

export function HomeScreen() {
  const { user } = useSession();
  const { campus, vendors, vendorError, retryVendors, orders } = useHomeData();
  const availability = useServiceAvailability();
  // Null during SSR/hydration, then the viewer's local clock decides the greeting.
  const greeting = useSyncExternalStore(noopSubscribe, () => greetingFor(), () => null);
  const firstName = user?.fullName.split(" ")[0];
  const activeOrder = orders?.find((order) => order.status === "active");
  const recent = orders?.slice(0, 3) ?? [];

  return (
    <BuyerShell>
      <div className="mx-auto max-w-345 px-4 py-4 sm:px-6 lg:px-8">
        <section
          className="relative flex min-h-40 overflow-hidden rounded-[1.25rem] bg-brand-hero px-5 py-6 text-on-action sm:min-h-48 sm:px-9"
          aria-labelledby="home-heading"
        >
          <div className="relative z-10 max-w-[62%] self-center sm:max-w-[55%]">
            <p className="mb-2 text-[11px] font-medium tracking-[.1em] text-on-action/80">
              WELCOME TO QUICKERRAND
            </p>
            <h1
              id="home-heading"
              className="min-h-9 text-2xl font-semibold tracking-[-.03em] sm:text-3xl"
            >
              {greeting ? `${greeting}${firstName ? `, ${firstName}` : ""}!` : <Skeleton className="h-8 w-56 bg-on-action/20" />}
            </h1>
            {campus && (
              <p className="mt-4 flex items-center gap-2 text-sm text-on-action/90">
                <MapPin className="size-5 shrink-0" aria-hidden="true" />
                {campus.name}
              </p>
            )}
          </div>
          <div
            aria-hidden="true"
            className="absolute -bottom-16 left-[42%] size-52 rounded-full bg-hero-shape"
          />
          <div
            aria-hidden="true"
            className="absolute -right-14 -top-6 size-60 rounded-full border-[28px] border-on-action/5"
          />
          <p className="absolute right-[20%] top-1/2 hidden -translate-y-1/2 rotate-[-3deg] text-sm italic text-on-action lg:block">
            Your campus
            <br />
            errands, made easy.
          </p>
          <Image
            src="/images/hero-student.webp"
            alt=""
            width={360}
            height={360}
            className="absolute bottom-0 right-0 h-[95%] w-auto max-w-[42%] object-contain sm:right-5 sm:max-w-none"
            priority
          />
        </section>
        {activeOrder && (
          <aside className="mt-3 flex items-center gap-3 rounded-card border border-border-strong bg-surface px-4 py-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-brand-soft text-action">
              <Package className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-medium">{activeOrder.title}</h2>
              <p className="truncate text-xs text-text-muted sm:text-sm">{activeOrder.nextStep}</p>
            </div>
            <ButtonLink href={routes.order(activeOrder.id)} variant="ghost" className="shrink-0 px-2">
              View progress <span aria-hidden="true">→</span>
            </ButtonLink>
          </aside>
        )}
        <section className="mt-8">
          <SectionTitle>Services</SectionTitle>
          {availability.loading ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading services">
              {BUYER_SERVICES.map((service) => (
                <Skeleton key={service.id} className="h-24 w-full" />
              ))}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {BUYER_SERVICES.map((service) => (
                <ServiceCard
                  key={service.id}
                  service={service}
                  enabled={
                    service.phase === "mvp"
                      ? availability.failed || availability.isEnabled(service.serviceType)
                      : service.phase === "gated" && availability.isEnabled(service.serviceType)
                  }
                />
              ))}
            </div>
          )}
        </section>
        <section className="mt-8">
          <SectionTitle>Nearby Vendors</SectionTitle>
          {vendorError ? (
            <ErrorState title="We couldn’t load vendors" retry={retryVendors} />
          ) : !vendors ? (
            <div className="grid gap-4 md:grid-cols-3" role="status" aria-label="Loading vendors">
              {Array.from({ length: 3 }, (_, index) => (
                <Skeleton key={index} className="h-64 w-full" />
              ))}
            </div>
          ) : vendors.length ? (
            <div className="grid gap-4 md:grid-cols-3">
              {vendors.map((v, index) => (
                <Link
                  key={v.id}
                  href={`${routes.store(v.slug)}?from=home`}
                  className="overflow-hidden rounded-card border border-border bg-surface shadow-card"
                >
                  <div className="relative aspect-[2/1] bg-surface-subtle">
                    {v.image && (
                      <Image
                        src={v.image}
                        alt={`${v.name} storefront`}
                        fill
                        priority={index === 0}
                        sizes="(min-width: 768px) 33vw, 100vw"
                        className="object-cover"
                      />
                    )}
                  </div>
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold">{v.name}</h3>
                        <p className="text-sm text-text-muted">{v.category}</p>
                      </div>
                      <StatusPill>{v.status}</StatusPill>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-text-muted">
                      {(v.hoursToday ?? v.eta) && (
                        <span className="flex items-center gap-1">
                          <Clock className="size-4" aria-hidden="true" />
                          {v.hoursToday ?? v.eta}
                        </span>
                      )}
                      <span className="flex items-center gap-1 text-action">
                        <Bike className="size-4" aria-hidden="true" />
                        Delivery
                      </span>
                      {v.deliveryMinor ? (
                        <span className="ml-auto font-medium text-text">{formatNaira(v.deliveryMinor)}+</span>
                      ) : null}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No vendors yet"
              description="Campus stores will appear here once they’re approved."
            />
          )}
        </section>
        <aside className="mt-8 flex flex-col gap-4 rounded-card border border-border-strong bg-surface-brand-soft p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-medium tracking-[.08em] text-action">
              NEED SOMETHING URGENT?
            </p>
            <h2 className="mt-1 text-lg font-semibold sm:text-xl">
              Post a custom errand and get it done fast.
            </h2>
            <p className="mt-1 text-sm text-text-muted">
              Verified runners for safe, legal tasks.
            </p>
          </div>
          <ButtonLink href={routes.customErrand} className="shrink-0">
            Post new errand <span aria-hidden="true">→</span>
          </ButtonLink>
        </aside>
        <section className="mt-8 pb-8">
          <SectionTitle>Recent Activity</SectionTitle>
          {recent.length ? (
            <div className="grid gap-3 md:grid-cols-3">
              {recent.map((order) => (
                <Link
                  key={order.id}
                  href={routes.order(order.id)}
                  className="flex items-center gap-3 rounded-card border border-border bg-surface p-3 hover:border-border-strong"
                >
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-medium">{order.title}</h3>
                    <p className="truncate text-xs text-text-muted">{formatLagosDate(order.placedAt)}</p>
                  </div>
                  <StatusPill tone={order.status === "completed" ? "success" : order.status === "active" ? "info" : "warning"}>
                    {order.stage}
                  </StatusPill>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No recent activity"
              description="Your completed and active requests will appear here."
            />
          )}
        </section>
      </div>
    </BuyerShell>
  );
}
