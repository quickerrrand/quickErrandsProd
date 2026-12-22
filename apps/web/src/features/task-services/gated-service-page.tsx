"use client";

import { Construction, Flame, ShieldCheck, Shirt } from "lucide-react";
import { BuyerPage } from "@/components/layout/buyer-page";
import { Skeleton } from "@/components/ui/async-states";
import { ButtonLink } from "@/components/ui/button";
import { useServiceAvailability } from "@/hooks/use-service-availability";
import { routes } from "@/lib/routes";

/**
 * Gas is compliance-gated and laundry is a later phase. Neither offers an order path from this page:
 * gas ordering opens only once the server enables it and a server-priced gas flow ships.
 */
export function GatedServicePage({ service }: { service: "gas" | "laundry" }) {
  const isGas = service === "gas";
  const Icon = isGas ? Flame : Shirt;
  const availability = useServiceAvailability();
  const gasEnabled = isGas && availability.isEnabled("COOKING_GAS");

  return (
    <BuyerPage
      eyebrow={isGas ? "Cooking gas" : "Laundry"}
      title={isGas ? "Cooking gas refill" : "Laundry & dry cleaning"}
      description={
        isGas
          ? "Gas refills will be handled only by specially approved runners and licensed refill stations."
          : "Pickup and return laundry is planned for a later release."
      }
    >
      {isGas && availability.loading ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <section className="mx-auto grid max-w-xl justify-items-center gap-3 rounded-card border border-border bg-surface p-8 text-center shadow-card">
          <span className="grid size-12 place-items-center rounded-full bg-surface-subtle text-text-muted">
            <Icon className="size-6" aria-hidden="true" />
          </span>
          <h2 className="text-lg font-semibold">
            {gasEnabled ? "Gas ordering is opening soon" : isGas ? "Not available yet" : "Coming later"}
          </h2>
          <p className="text-sm leading-6 text-text-muted">
            {isGas
              ? "We’re completing safety and licensing checks. Until then, gas refills can’t be ordered through QuickErrand, and ordinary runners will never be sent gas jobs."
              : "We’ll let you know when laundry pickup is available on your campus."}
          </p>
          {isGas && (
            <p className="flex items-center gap-2 text-xs text-text-muted">
              <ShieldCheck className="size-4" aria-hidden="true" />
              Never ask a runner to carry a gas cylinder through a custom errand.
            </p>
          )}
          {!isGas && <Construction className="size-5 text-text-muted" aria-hidden="true" />}
          <ButtonLink href={routes.home} variant="secondary">
            Back to services
          </ButtonLink>
        </section>
      )}
    </BuyerPage>
  );
}
