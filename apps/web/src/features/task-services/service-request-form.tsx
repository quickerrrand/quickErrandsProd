"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CalendarClock, MapPin, ShieldCheck, Sparkles } from "lucide-react";
import { BuyerPage } from "@/components/layout/buyer-page";
import { LocationPicker } from "@/components/maps/location-picker";
import { Button } from "@/components/ui/button";
import { FormField, SelectInput, TextArea, TextInput } from "@/components/ui/form-field";
import { isStaleQuoteError, ORDER_CREATE_ERRORS, QuoteBreakdown, useOrderQuote } from "@/features/commerce/quote";
import { apiErrorMessage } from "@/lib/api/error-message";
import { orderApi, type OrderQuoteRequestDto } from "@/lib/api/order.api";
import { paymentApi } from "@/lib/api/payment.api";
import { LAGOS_LABEL, lagosIso, lagosNow } from "@/lib/lagos-time";
import type { LocationDetails } from "@/lib/location/types";
import { routes } from "@/lib/routes";

/** Max buyer-declared item estimate in kobo (₦50,000) until the business cap is confirmed; the server enforces the real cap. */
export const MAX_ESTIMATE_KOBO = 5_000_000;
const PAYABLE = new Set(["AWAITING_PAYMENT", "PAYMENT_REQUIRED"]);

interface RequestValidationInput {
  description: string;
  pickup: LocationDetails;
  dropoff: LocationDetails;
  accepted: boolean;
  timing: "asap" | "scheduled";
  date: string;
  start: string;
  end: string;
}

export function validateServiceRequest(input: RequestValidationInput) {
  if (!input.description.trim()) return "Describe the task.";
  // Free text is never silently mapped to a default point: the buyer must pick a known landmark.
  if (!input.pickup.coordinates || !input.pickup.landmark) return "Pick the pickup landmark from the list or map.";
  if (!input.dropoff.coordinates || !input.dropoff.landmark) return "Pick the drop-off landmark from the list or map.";
  if (input.timing === "scheduled") {
    if (!input.date || !input.start || !input.end) return "Choose a date and service window.";
    if (input.end <= input.start) return "The service window must end after it starts.";
  }
  if (!input.accepted) return "Confirm the safety policy to continue.";
  return null;
}

export function ServiceRequestForm({ kind }: { kind: "errand" }) {
  const router = useRouter();
  const [timing, setTiming] = useState<"asap" | "scheduled">("asap");
  const [category, setCategory] = useState("campus-pickup");
  const [description, setDescription] = useState("");
  const [estimate, setEstimate] = useState("");
  const [pickup, setPickup] = useState<LocationDetails>({ address: "" });
  const [dropoff, setDropoff] = useState<LocationDetails>({ address: "" });
  const [date, setDate] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const idempotency = useRef<{ quoteId: string; key: string } | null>(null);

  const estimateKobo = Number(estimate || 0) * 100;
  const estimateError = estimateKobo > MAX_ESTIMATE_KOBO ? `Estimates are capped at ₦${MAX_ESTIMATE_KOBO / 100}.` : undefined;
  const validation = validateServiceRequest({ description, pickup, dropoff, accepted: true, timing, date, start, end });

  const request = useMemo<OrderQuoteRequestDto | null>(() => {
    if (validation || estimateError || !pickup.coordinates || !dropoff.coordinates) return null;
    return {
      serviceType: "CUSTOM_ERRAND",
      items: [
        {
          description: `[${category}] ${description.trim()}`,
          quantity: 1,
          ...(estimateKobo ? { estimatedItemCostKobo: estimateKobo } : {}),
        },
      ],
      pickup: { lat: pickup.coordinates.lat, lng: pickup.coordinates.lng, landmark: pickup.landmark ?? "" },
      dropoff: { lat: dropoff.coordinates.lat, lng: dropoff.coordinates.lng, landmark: dropoff.landmark ?? "" },
      tipKobo: 0,
      urgent: timing === "asap" && urgent,
      ...(timing === "scheduled"
        ? { scheduledWindow: { start: lagosIso(date, start), end: lagosIso(date, end), timezone: "Africa/Lagos" as const } }
        : {}),
    };
  }, [category, date, description, dropoff, end, estimateError, estimateKobo, pickup, start, timing, urgent, validation]);

  const { quote, loading, error: quoteError, retry } = useOrderQuote(request);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const validationError = validateServiceRequest({ description, pickup, dropoff, accepted, timing, date, start, end });
    if (validationError || !quote) {
      setError(validationError ?? "Wait for the price to load, then try again.");
      requestAnimationFrame(() => errorRef.current?.focus());
      return;
    }
    setError("");
    setSubmitting(true);
    if (idempotency.current?.quoteId !== quote.quoteId) {
      idempotency.current = { quoteId: quote.quoteId, key: crypto.randomUUID() };
    }
    try {
      const order = await orderApi.createOrder({ quoteId: quote.quoteId }, idempotency.current.key);
      if (PAYABLE.has(order.status)) {
        const payment = await paymentApi.initializePayment(order.id, routes.order(order.id));
        window.location.assign(payment.authorizationUrl);
        return;
      }
      router.push(routes.order(order.id));
    } catch (caught) {
      // No local "order" is created on failure: show why and let the buyer retry the same attempt.
      setError(apiErrorMessage(caught, ORDER_CREATE_ERRORS, "We couldn’t create your request. Please try again."));
      if (isStaleQuoteError(caught)) void retry();
      setSubmitting(false);
      requestAnimationFrame(() => errorRef.current?.focus());
    }
  }

  const { date: today } = lagosNow();

  return (
    <BuyerPage
      eyebrow="Safe custom tasks"
      title="Request an errand"
      description="Describe what you need. Ambiguous or prohibited requests are reviewed before a runner is matched."
    >
      <form onSubmit={submit} noValidate className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]" data-kind={kind}>
        <div className="space-y-5">
          <section className="rounded-card border border-border bg-surface p-5 shadow-card sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-surface-brand-soft text-action">
                <Sparkles className="size-5" aria-hidden="true" />
              </span>
              <h2 className="font-medium">Request details</h2>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Task category">
                <SelectInput value={category} onChange={(event) => setCategory(event.target.value)}>
                  <option value="campus-pickup">Campus pickup</option>
                  <option value="document-help">Document or print help</option>
                  <option value="queue">Safe queue task</option>
                  <option value="other-safe">Other supported task</option>
                </SelectInput>
              </FormField>
              <FormField label="Timing">
                <SelectInput value={timing} onChange={(event) => setTiming(event.target.value as "asap" | "scheduled")}>
                  <option value="asap">As soon as possible</option>
                  <option value="scheduled">Schedule a service window</option>
                </SelectInput>
              </FormField>
            </div>
            <div className="mt-4 grid gap-4">
              <FormField label="Task instructions">
                <TextArea
                  value={description}
                  maxLength={1000}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Explain the task, handover details and anything the runner should know"
                  rows={4}
                  required
                />
              </FormField>
              <FormField
                label="Estimated cost of items to buy (₦, optional)"
                hint="An estimate only. The runner confirms the actual cost and you approve any change before it’s charged."
                error={estimateError}
              >
                <TextInput inputMode="numeric" value={estimate} onChange={(event) => setEstimate(event.target.value.replace(/\D/g, "").slice(0, 7))} />
              </FormField>
            </div>
          </section>

          <section className="rounded-card border border-border bg-surface p-5 shadow-card sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <MapPin className="size-5 text-action" aria-hidden="true" />
              <h2 className="font-medium">Route and handover</h2>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <LocationPicker label="Pickup landmark" value={pickup} onChange={setPickup} pinType="pickup" required />
              <LocationPicker label="Drop-off landmark" value={dropoff} onChange={setDropoff} pinType="dropoff" required />
            </div>
            {timing === "scheduled" && (
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <FormField label="Date">
                  <TextInput type="date" min={today} value={date} onChange={(event) => setDate(event.target.value)} required />
                </FormField>
                <FormField label={`From (${LAGOS_LABEL})`}>
                  <TextInput type="time" value={start} onChange={(event) => setStart(event.target.value)} required />
                </FormField>
                <FormField label={`To (${LAGOS_LABEL})`}>
                  <TextInput type="time" value={end} onChange={(event) => setEnd(event.target.value)} required />
                </FormField>
              </div>
            )}
            {timing === "asap" && (
              <label className="mt-4 flex items-start gap-3 text-sm">
                <input type="checkbox" className="mt-1 size-4 accent-action" checked={urgent} onChange={(event) => setUrgent(event.target.checked)} />
                <span>Urgent — prioritised dispatch. Any urgency fee shows in your total.</span>
              </label>
            )}
          </section>

          <section className="rounded-card border border-border bg-surface p-5 shadow-card sm:p-6">
            <div className="mb-4 flex items-center gap-3">
              <ShieldCheck className="size-5 text-action" aria-hidden="true" />
              <h2 className="font-medium">Safety</h2>
            </div>
            <label className="flex cursor-pointer items-start gap-3 text-sm text-text-muted">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(event) => setAccepted(event.target.checked)}
                className="mt-1 size-4 accent-action"
                aria-invalid={Boolean(error && !accepted)}
                aria-describedby={error ? "request-error" : undefined}
              />
              <span>
                I confirm this request involves no cash handling and no dangerous, prohibited or regulated item, and follows the{" "}
                <Link className="text-action underline" href={routes.terms}>Terms</Link>.
              </span>
            </label>
          </section>
        </div>

        <aside className="rounded-card border border-border bg-surface p-5 shadow-card lg:sticky lg:top-24">
          <div className="flex items-center gap-2 text-sm text-text-muted">
            <CalendarClock className="size-4" aria-hidden="true" />
            {timing === "asap" ? "As soon as possible" : `Scheduled window (${LAGOS_LABEL})`}
          </div>
          <h2 className="mb-4 mt-4 text-lg font-medium">Price</h2>
          <QuoteBreakdown quote={quote} loading={loading} error={quoteError} retry={retry} emptyHint="Complete the task and route to see your price." />
          {error && (
            <p id="request-error" ref={errorRef} tabIndex={-1} className="mt-4 rounded-xl bg-danger-soft p-3 text-sm text-danger" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" className="mt-5 w-full" disabled={submitting || loading} aria-busy={submitting}>
            {submitting ? "Creating request…" : error ? "Retry" : "Create request"}
          </Button>
          <p className="mt-3 text-xs leading-5 text-text-muted">A runner is not reserved until matching succeeds.</p>
        </aside>
      </form>
    </BuyerPage>
  );
}
