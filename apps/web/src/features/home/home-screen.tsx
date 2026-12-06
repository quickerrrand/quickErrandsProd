"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Bike,
  ClipboardList,
  Clock,
  Flame,
  Map as MapIcon,
  MapPin,
  Package,
  Pill,
  ShoppingCart,
  Shirt,
  Star,
  Utensils,
} from "lucide-react";
import { InteractiveCampusMap } from "@/components/maps/interactive-campus-map";
import { BuyerShell } from "@/components/layout/buyer-shell";
import { EmptyState } from "@/components/ui/async-states";
import { StatusPill } from "@/components/ui/status-pill";
import { ButtonLink } from "@/components/ui/button";
import { routes } from "@/lib/routes";
import { useBuyerDemo } from "@/features/buyer-state/buyer-demo-provider";
import type { HomeData, ServiceSummary } from "@/lib/types/home";
const icons = {
  food: Utensils,
  grocery: ShoppingCart,
  package: Package,
  errand: ClipboardList,
  gas: Flame,
  laundry: Shirt,
  pharmacy: Pill,
};
const tones = {
  orange: "bg-service-food-soft text-service-food",
  green: "bg-success-soft text-action",
  blue: "bg-service-package-soft text-service-package",
  purple: "bg-service-errand-soft text-service-errand",
  red: "bg-service-gas-soft text-danger",
  slate: "bg-surface-subtle text-text-muted",
};
const vendorSlugs: Record<string, string> = {
  mamat: "mama-iya-delicacies",
  samaru: "samaru-fresh-mart",
  shawarma: "campus-shawarma",
};
const demoRunnerImages: Record<string, string> = {
  sulaiman: "/images/runners/runner-1.svg",
  habib: "/images/runners/runner-2.svg",
  daniel: "/images/runners/runner-3.svg",
};
const money = (minor: number) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(minor / 100);
function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between">
      <h2 className="text-xl font-semibold tracking-[-.02em] sm:text-2xl">
        {children}
      </h2>
    </div>
  );
}
function ServiceCard({ service }: { service: ServiceSummary }) {
  const Icon = icons[service.id];
  const disabled = service.availability !== "available";
  const href = {
    food: routes.food,
    grocery: routes.groceries,
    package: routes.sendPackage,
    errand: routes.customErrand,
    gas: routes.gasRefill,
    laundry: routes.laundry,
    pharmacy: routes.pharmacy,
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
            {service.availability === "later"
              ? "Coming later"
              : "Activation pending"}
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
const APPROX_NEARBY_RUNNERS = [
  { lat: 11.1510, lng: 7.6450 }, // Near Suleiman Hall
  { lat: 11.1530, lng: 7.6465 }, // Near Danfodio Hall
  { lat: 11.1495, lng: 7.6490 }, // Near Queen Amina Hall
  { lat: 11.1465, lng: 7.6495 }, // Near Community Market / Sub Annex
  { lat: 11.1535, lng: 7.6525 }, // Near Kashim Ibrahim Library
];

export function HomeScreen({ data }: { data: HomeData }) {
  const { state } = useBuyerDemo();
  const { profile } = state;
  const [runnerViewMode, setRunnerViewMode] = useState<"list" | "map">("list");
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
              className="text-2xl font-semibold tracking-[-.03em] sm:text-3xl"
            >
              {data.user.greeting}, {profile.firstName}!
            </h1>
            <p className="mt-4 flex items-center gap-2 text-sm text-on-action/90">
              <MapPin className="size-5 shrink-0" aria-hidden="true" />
              {profile.campus}
            </p>
          </div>
          <div
            aria-hidden="true"
            className="absolute -bottom-16 left-[42%] size-52 rounded-full bg-hero-shape"
          />
          <div
            aria-hidden="true"
            className="absolute -right-14 -top-6 size-60 rounded-full border-[28px] border-white/5"
          />
          <p className="absolute right-[20%] top-1/2 hidden -translate-y-1/2 rotate-[-3deg] text-sm italic text-white lg:block">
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
        {data.activeRequest && (
          <aside className="mt-3 flex items-center gap-3 rounded-card border border-border-strong bg-surface px-4 py-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-brand-soft text-action">
              <Package className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-medium">
                {data.activeRequest.title}
              </h2>
              <p className="truncate text-xs text-text-muted sm:text-sm">
                {data.activeRequest.detail}
              </p>
            </div>
            <ButtonLink
              href={routes.order("QE-24018")}
              variant="ghost"
              className="shrink-0 px-2"
            >
              View progress <span aria-hidden="true">→</span>
            </ButtonLink>
          </aside>
        )}
        <section className="mt-8">
          <SectionTitle>Services</SectionTitle>
          {data.services.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.services.map((s) => (
                <ServiceCard key={s.id} service={s} />
              ))}
            </div>
          ) : (
            <EmptyState
              title="No services available"
              description="Campus services will appear here when they are available."
            />
          )}
        </section>
        <section className="mt-8">
          <SectionTitle>Nearby Vendors</SectionTitle>
          {data.vendors.length ? (
            <div className="grid gap-4 md:grid-cols-3">
              {data.vendors.map((v, index) => (
                <Link
                  key={v.id}
                  href={`${routes.store(vendorSlugs[v.id] ?? v.id)}?from=home`}
                  className="overflow-hidden rounded-card border border-border bg-surface shadow-card"
                >
                  <div className="relative aspect-[2/1]">
                    <Image
                      src={v.image}
                      alt={`${v.name} storefront selection`}
                      fill
                      priority={index === 0}
                      sizes="(min-width: 768px) 33vw, 100vw"
                      className="object-cover"
                    />
                    <span className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-medium">
                      <Star className="size-3 fill-star text-star" />
                      {v.rating}
                    </span>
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
                      <span className="flex items-center gap-1">
                        <Clock className="size-4" />
                        {v.eta}
                      </span>
                      <span className="flex items-center gap-1 text-action">
                        <Bike className="size-4" />
                        Delivery
                      </span>
                      <span className="ml-auto font-medium text-text">
                        {money(v.deliveryFromMinor)}+
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No nearby vendors"
              description="Try again later as campus stores update their availability."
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
              Verified runners for safe tasks.
            </p>
          </div>
          <ButtonLink href={routes.customErrand} className="shrink-0">
            Post new errand <span aria-hidden="true">→</span>
          </ButtonLink>
        </aside>
        <section className="mt-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold tracking-[-.02em] sm:text-2xl">
              Runner Preview & Campus Presence
            </h2>
            <div className="inline-flex rounded-lg bg-surface border border-border p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => setRunnerViewMode("list")}
                className={`px-3 py-1 rounded-md transition-all ${
                  runnerViewMode === "list"
                    ? "bg-action text-on-action shadow-xs"
                    : "text-text-muted hover:text-text"
                }`}
              >
                List view
              </button>
              <button
                type="button"
                onClick={() => setRunnerViewMode("map")}
                className={`px-3 py-1 rounded-md transition-all flex items-center gap-1.5 ${
                  runnerViewMode === "map"
                    ? "bg-action text-on-action shadow-xs"
                    : "text-text-muted hover:text-text"
                }`}
              >
                <MapIcon className="size-3.5" />
                <span>Campus map</span>
              </button>
            </div>
          </div>

          {runnerViewMode === "map" ? (
            <div className="space-y-2">
              <InteractiveCampusMap
                nearbyRunners={APPROX_NEARBY_RUNNERS}
                interactiveMode="none"
                heightClass="h-[340px] sm:h-[400px]"
              />
              <p className="text-[11px] text-text-muted px-1 flex items-center gap-1">
                <span className="size-1.5 rounded-full bg-success inline-block" />
                Runner locations are shown as approximate campus coverage zones to protect runner privacy.
              </p>
            </div>
          ) : data.runners.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.runners.map((r) => (
                <article
                  key={r.id}
                  className="flex items-center gap-3 rounded-card border border-border bg-surface p-4"
                >
                  <Image
                    src={demoRunnerImages[r.id] ?? r.image}
                    alt={`Portrait of ${r.name}, a fictional demo runner`}
                    width={56}
                    height={56}
                    className="size-14 rounded-full object-cover"
                  />
                  <div>
                    <h3 className="text-sm font-semibold">{r.name}</h3>
                    <p className="mt-1 text-xs text-text-muted">
                      <Star className="mr-1 inline size-3 fill-star text-star" />
                      {r.rating} · {r.transport} · {r.area} ({r.distance})
                    </p>
                    <StatusPill>{r.verificationLabel}</StatusPill>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No runner previews"
              description="Sample runner profiles will appear here when available."
            />
          )}
        </section>
        <section className="mt-8 pb-8">
          <SectionTitle>Recent Activity</SectionTitle>
          {data.activities.length ? (
            <div className="grid gap-3 md:grid-cols-3">
              {data.activities.map((a) => (
                <article
                  key={a.id}
                  className="flex items-center gap-3 rounded-card border border-border bg-surface p-3"
                >
                  <Image
                    src={a.image}
                    alt=""
                    width={48}
                    height={48}
                    className="size-12 rounded-lg object-cover"
                  />

                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-medium">{a.title}</h3>
                    <p className="truncate text-xs text-text-muted">
                      {a.provider} · {a.time}
                    </p>
                  </div>

                  <StatusPill
                    tone={
                      a.status === "Delivered"
                        ? "success"
                        : a.status === "On the way"
                          ? "info"
                          : "warning"
                    }
                  >
                    {a.status}
                  </StatusPill>
                </article>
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
