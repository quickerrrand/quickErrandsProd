"use client";

import { Minus, Plus, ShoppingBag } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { BuyerPage } from "@/components/layout/buyer-page";
import { ButtonLink } from "@/components/ui/button";
import { useBuyerDemo } from "@/features/buyer-state/buyer-demo-provider";
import { useSavedAddresses } from "@/hooks/use-saved-addresses";
import { formatNaira } from "@/lib/buyer/format";
import { routes } from "@/lib/routes";
import { cartToQuoteLines, QuoteBreakdown, SERVICE_TYPE_BY_CART, useOrderQuote } from "./quote";

export function CartScreen() {
  const { state, setCartQuantity } = useBuyerDemo();
  const cart = state.cart;
  const first = cart[0];
  const serviceType = first ? SERVICE_TYPE_BY_CART[first.service ?? "food"] : undefined;
  const { defaultAddress } = useSavedAddresses(cart.length > 0);
  // Same inputs checkout starts with (default address, no tip, standard), so both screens show the same numbers.
  const { quote, loading, error, retry } = useOrderQuote(
    first && serviceType && defaultAddress
      ? {
          vendorId: first.vendorId,
          serviceType,
          items: cartToQuoteLines(cart),
          dropoffLocationId: defaultAddress.id,
          tipKobo: 0,
          urgent: false,
        }
      : null,
  );

  return (
    <BuyerPage
      eyebrow="Your order"
      title="Cart"
      description="Review quantities and options before checkout."
      backHref={first ? `${routes.store(first.vendorId)}` : routes.home}
      backLabel={first?.vendorName ?? "Home"}
    >
      {!cart.length ? (
        <div className="mx-auto max-w-md rounded-2xl border border-dashed border-border bg-surface p-8 text-center">
          <ShoppingBag className="mx-auto size-8 text-text-muted" aria-hidden="true" />
          <h2 className="mt-3 font-semibold">Your cart is empty</h2>
          <p className="mt-1 text-sm text-text-muted">Explore nearby food and grocery stores to add something.</p>
          <ButtonLink href={routes.food} className="mt-5">
            Browse Food & Drinks
          </ButtonLink>
        </div>
      ) : !serviceType ? (
        <div role="alert" className="mx-auto max-w-md rounded-2xl border border-warning/25 bg-warning-soft p-6 text-sm">
          These items are from a service that is not available yet, so they can’t be ordered. Remove them to continue.
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <section aria-label="Cart items" className="space-y-3">
            <div className="rounded-xl border border-border bg-surface-brand-soft px-4 py-3 text-sm text-text-muted">
              <strong className="font-medium text-text">{first.vendorName}</strong> · One vendor per cart.
            </div>
            {cart.map((item) => (
              <article key={item.id} className="flex gap-4 rounded-2xl border border-border bg-surface p-4">
                <div className="relative size-24 shrink-0 overflow-hidden rounded-xl bg-surface-subtle">
                  {item.image && (
                    <Image src={item.image} alt={`Photo of ${item.name}`} fill className="object-cover" sizes="96px" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between gap-3">
                    <div>
                      <h2 className="font-medium">{item.name}</h2>
                      {item.options.length > 0 && <p className="mt-1 text-sm text-text-muted">{item.options.join(", ")}</p>}
                    </div>
                    <span className="text-sm font-semibold">{formatNaira(item.unitPriceMinor * item.quantity)}</span>
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={`Remove one ${item.name}`}
                      onClick={() => setCartQuantity(item.id, item.quantity - 1)}
                      className="rounded-lg border border-border p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    >
                      <Minus className="size-4" aria-hidden="true" />
                    </button>
                    <span className="min-w-6 text-center text-sm" aria-live="polite">{item.quantity}</span>
                    <button
                      type="button"
                      aria-label={`Add one ${item.name}`}
                      onClick={() => setCartQuantity(item.id, Math.min(item.quantity + 1, 20))}
                      className="rounded-lg border border-border p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    >
                      <Plus className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </section>
          <aside className="rounded-2xl border border-border bg-surface p-5 shadow-card lg:sticky lg:top-24">
            <h2 className="mb-4 text-lg font-semibold">Order summary</h2>
            <QuoteBreakdown
              quote={quote}
              loading={loading}
              error={error}
              retry={retry}
              emptyHint="Add a delivery address at checkout to see delivery, fees and your total."
            />
            {defaultAddress && (
              <p className="mt-3 text-xs text-text-muted">
                Priced for delivery to {defaultAddress.label}. You can change this at checkout.
              </p>
            )}
            <ButtonLink href={routes.checkout} className="mt-5 w-full">
              Continue to checkout
            </ButtonLink>
            <p className="mt-3 text-xs text-text-muted">
              By ordering you agree to our <Link className="underline" href={routes.terms}>Terms</Link>.
            </p>
          </aside>
        </div>
      )}
    </BuyerPage>
  );
}
