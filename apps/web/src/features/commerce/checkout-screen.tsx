"use client";

import { CalendarClock, MapPin, Zap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { BuyerPage } from "@/components/layout/buyer-page";
import { LocationPicker } from "@/components/maps/location-picker";
import { ErrorState } from "@/components/ui/async-states";
import { Button, ButtonLink } from "@/components/ui/button";
import { FormField, TextArea, TextInput } from "@/components/ui/form-field";
import { useBuyerDemo } from "@/features/buyer-state/buyer-demo-provider";
import { useSavedAddresses } from "@/hooks/use-saved-addresses";
import { apiErrorMessage } from "@/lib/api/error-message";
import { orderApi, type OrderQuoteRequestDto } from "@/lib/api/order.api";
import { paymentApi } from "@/lib/api/payment.api";
import { LAGOS_LABEL, lagosIso, lagosNow } from "@/lib/lagos-time";
import type { LocationDetails } from "@/lib/location/types";
import { routes } from "@/lib/routes";
import { cartToQuoteLines, isStaleQuoteError, ORDER_CREATE_ERRORS, QuoteBreakdown, SERVICE_TYPE_BY_CART, useOrderQuote } from "./quote";

/** Upper bound on a buyer-entered tip, in kobo (₦5,000). The server enforces its own cap too. */
export const MAX_TIP_KOBO = 500_000;
const TIP_CHOICES = [0, 20_000, 50_000, 100_000];
const PAYABLE = new Set(["AWAITING_PAYMENT", "PAYMENT_REQUIRED"]);

export function CheckoutScreen() {
  const router = useRouter();
  const { state, dispatch } = useBuyerDemo();
  const cart = state.cart;
  const first = cart[0];
  const serviceType = first ? SERVICE_TYPE_BY_CART[first.service ?? "food"] : undefined;
  const { addresses, defaultAddress, error: addressError, reload: reloadAddresses } = useSavedAddresses(cart.length > 0);

  const [addressChoice, setAddressChoice] = useState<string | null>(null); // saved address id or "picker"
  const [picked, setPicked] = useState<LocationDetails>({ address: "" });
  const [instructions, setInstructions] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [tipKobo, setTipKobo] = useState(0);
  const [customTip, setCustomTip] = useState("");
  const [timing, setTiming] = useState<"asap" | "scheduled">("asap");
  const [scheduledDate, setScheduledDate] = useState("");
  const [scheduledStart, setScheduledStart] = useState("");
  const [scheduledEnd, setScheduledEnd] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const idempotency = useRef<{ quoteId: string; key: string } | null>(null);

  const selected = addressChoice ?? defaultAddress?.id ?? (addresses?.length === 0 ? "picker" : null);
  const usePicker = selected === "picker";
  const tipError = tipKobo > MAX_TIP_KOBO ? `Tips are capped at ₦${MAX_TIP_KOBO / 100}.` : undefined;
  const scheduleError =
    timing === "scheduled" && scheduledDate && scheduledStart && scheduledEnd && scheduledEnd <= scheduledStart
      ? "The window must end after it starts."
      : undefined;

  const request = useMemo<OrderQuoteRequestDto | null>(() => {
    if (!first || !serviceType || tipError || scheduleError) return null;
    let dropoff: Pick<OrderQuoteRequestDto, "dropoffLocationId" | "dropoff">;
    if (usePicker) {
      if (!picked.coordinates || !picked.landmark) return null;
      dropoff = { dropoff: { lat: picked.coordinates.lat, lng: picked.coordinates.lng, landmark: picked.landmark } };
    } else if (selected) {
      dropoff = { dropoffLocationId: selected };
    } else {
      return null;
    }
    let scheduledWindow: OrderQuoteRequestDto["scheduledWindow"];
    if (timing === "scheduled") {
      if (!scheduledDate || !scheduledStart || !scheduledEnd) return null;
      scheduledWindow = {
        start: lagosIso(scheduledDate, scheduledStart),
        end: lagosIso(scheduledDate, scheduledEnd),
        timezone: "Africa/Lagos",
      };
    }
    return {
      vendorId: first.vendorId,
      serviceType,
      items: cartToQuoteLines(cart),
      ...dropoff,
      tipKobo,
      urgent: timing === "asap" && urgent,
      ...(scheduledWindow ? { scheduledWindow } : {}),
    };
  }, [cart, first, picked, scheduleError, scheduledDate, scheduledEnd, scheduledStart, selected, serviceType, timing, tipError, tipKobo, urgent, usePicker]);

  const { quote, loading, error: quoteError, retry } = useOrderQuote(request);

  async function placeOrder(event: FormEvent) {
    event.preventDefault();
    if (submitting || !quote || loading) return;
    setSubmitError(null);
    setSubmitting(true);
    // One key per quote: a retry of the same attempt can never create a second order.
    if (idempotency.current?.quoteId !== quote.quoteId) {
      idempotency.current = { quoteId: quote.quoteId, key: crypto.randomUUID() };
    }
    try {
      const order = await orderApi.createOrder(
        { quoteId: quote.quoteId, deliveryInstructions: instructions.trim() || undefined },
        idempotency.current.key,
      );
      dispatch({ type: "CLEAR_CART" });
      if (PAYABLE.has(order.status)) {
        const payment = await paymentApi.initializePayment(order.id, routes.order(order.id));
        window.location.assign(payment.authorizationUrl);
        return;
      }
      router.push(routes.order(order.id));
    } catch (caught) {
      setSubmitError(apiErrorMessage(caught, ORDER_CREATE_ERRORS));
      if (isStaleQuoteError(caught)) void retry();
      setSubmitting(false);
    }
  }

  if (!first) {
    return (
      <BuyerPage title="Checkout" backHref={routes.cart} backLabel="Cart">
        <div className="mx-auto max-w-md rounded-2xl border border-dashed border-border bg-surface p-8 text-center">
          <h2 className="font-semibold">Your cart is empty</h2>
          <ButtonLink href={routes.food} className="mt-4">Browse Food & Drinks</ButtonLink>
        </div>
      </BuyerPage>
    );
  }

  if (!serviceType) {
    return (
      <BuyerPage title="Checkout" backHref={routes.cart} backLabel="Cart">
        <p role="alert" className="rounded-2xl bg-warning-soft p-6 text-sm">This service is not available yet.</p>
      </BuyerPage>
    );
  }

  const { date: today } = lagosNow();

  return (
    <BuyerPage title="Checkout" description={`Order from ${first.vendorName}`} backHref={routes.cart} backLabel="Cart">
      <form onSubmit={placeOrder} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]" noValidate>
        <div className="grid gap-5">
          <section className="rounded-2xl border border-border bg-surface p-5" aria-labelledby="dropoff-heading">
            <h2 id="dropoff-heading" className="flex items-center gap-2 font-semibold">
              <MapPin className="size-4 text-action" aria-hidden="true" /> Deliver to
            </h2>
            {addressError ? (
              <div className="mt-3">
                <ErrorState title="We couldn’t load your saved places" retry={reloadAddresses} />
              </div>
            ) : !addresses ? (
              <p className="mt-3 text-sm text-text-muted" role="status">Loading your saved places…</p>
            ) : (
              <fieldset className="mt-3 grid gap-2">
                <legend className="sr-only">Delivery location</legend>
                {addresses.map((address) => (
                  <label key={address.id} className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3 has-[:checked]:border-action">
                    <input
                      type="radio"
                      name="dropoff"
                      className="mt-1 accent-action"
                      checked={selected === address.id}
                      onChange={() => setAddressChoice(address.id)}
                    />
                    <span className="text-sm">
                      <span className="font-medium">{address.label}</span>
                      <span className="block text-text-muted">{address.landmark ?? address.addressText}</span>
                    </span>
                  </label>
                ))}
                <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-border p-3 has-[:checked]:border-action">
                  <input type="radio" name="dropoff" className="accent-action" checked={usePicker} onChange={() => setAddressChoice("picker")} />
                  <span className="text-sm font-medium">Choose another location</span>
                </label>
                {usePicker && (
                  <LocationPicker label="Delivery landmark" value={picked} onChange={setPicked} pinType="dropoff" required />
                )}
                {usePicker && !picked.coordinates && (
                  <p className="text-xs text-text-muted">Pick a campus landmark so we can price delivery.</p>
                )}
              </fieldset>
            )}
            <div className="mt-4">
              <FormField label="Delivery instructions (optional)" hint="Shared with your runner only for this order.">
                <TextArea value={instructions} maxLength={280} onChange={(e) => setInstructions(e.target.value)} />
              </FormField>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-surface p-5" aria-labelledby="timing-heading">
            <h2 id="timing-heading" className="flex items-center gap-2 font-semibold">
              <CalendarClock className="size-4 text-action" aria-hidden="true" /> When
            </h2>
            <fieldset className="mt-3 flex flex-wrap gap-2">
              <legend className="sr-only">Delivery timing</legend>
              {(["asap", "scheduled"] as const).map((value) => (
                <label key={value} className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm has-[:checked]:border-action">
                  <input type="radio" name="timing" className="accent-action" checked={timing === value} onChange={() => setTiming(value)} />
                  {value === "asap" ? "As soon as possible" : "Schedule a window"}
                </label>
              ))}
            </fieldset>
            {timing === "asap" ? (
              <label className="mt-3 flex items-start gap-3 text-sm">
                <input type="checkbox" className="mt-1 accent-action" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} />
                <span>
                  <span className="flex items-center gap-1 font-medium"><Zap className="size-4 text-warning" aria-hidden="true" /> Urgent</span>
                  <span className="text-text-muted">Prioritised dispatch. The urgency fee is shown in your total.</span>
                </span>
              </label>
            ) : (
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <FormField label="Date">
                  <TextInput type="date" min={today} value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} required />
                </FormField>
                <FormField label={`From (${LAGOS_LABEL})`}>
                  <TextInput type="time" value={scheduledStart} onChange={(e) => setScheduledStart(e.target.value)} required />
                </FormField>
                <FormField label={`To (${LAGOS_LABEL})`} error={scheduleError}>
                  <TextInput type="time" value={scheduledEnd} onChange={(e) => setScheduledEnd(e.target.value)} required />
                </FormField>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-border bg-surface p-5" aria-labelledby="tip-heading">
            <h2 id="tip-heading" className="font-semibold">Tip your runner (optional)</h2>
            <p className="mt-1 text-xs text-text-muted">100% of tips go to your runner.</p>
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Tip amount">
              {TIP_CHOICES.map((amount) => (
                <button
                  key={amount}
                  type="button"
                  aria-pressed={tipKobo === amount && !customTip}
                  onClick={() => {
                    setCustomTip("");
                    setTipKobo(amount);
                  }}
                  className="min-h-10 rounded-xl border border-border px-4 text-sm aria-pressed:border-action aria-pressed:bg-surface-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  {amount ? `₦${amount / 100}` : "No tip"}
                </button>
              ))}
            </div>
            <div className="mt-3 max-w-48">
              <FormField label="Custom tip (₦)" error={tipError}>
                <TextInput
                  inputMode="numeric"
                  value={customTip}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
                    setCustomTip(digits);
                    setTipKobo(Number(digits || 0) * 100);
                  }}
                />
              </FormField>
            </div>
          </section>
        </div>

        <aside className="rounded-2xl border border-border bg-surface p-5 shadow-card lg:sticky lg:top-24">
          <h2 className="mb-4 text-lg font-semibold">Order summary</h2>
          {/* Once priced, the quote lists the items with their options. */}
          {!quote && <ul className="mb-4 space-y-1 text-sm">
            {cart.map((item) => (
              <li key={item.id} className="flex justify-between gap-2">
                <span>{item.quantity} × {item.name}</span>
              </li>
            ))}
          </ul>}
          <QuoteBreakdown
            quote={quote}
            loading={loading}
            error={quoteError}
            retry={retry}
            emptyHint="Choose where and when to deliver to see your total."
          />
          {submitError && (
            <p role="alert" className="mt-4 rounded-xl bg-danger-soft p-3 text-sm text-danger">{submitError}</p>
          )}
          <Button type="submit" className="mt-5 w-full" disabled={!quote || loading || submitting} aria-busy={submitting}>
            {submitting ? "Placing order…" : quote ? "Place order and pay" : "Place order"}
          </Button>
          <p className="mt-3 text-xs leading-5 text-text-muted">
            You’ll pay securely with Paystack. Some vendors confirm availability first; if so, we’ll ask you to pay once they accept. By placing this order you agree to our{" "}
            <Link className="underline" href={routes.terms}>Terms</Link>.
          </p>
        </aside>
      </form>
    </BuyerPage>
  );
}
