"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  CheckCircle2,
  Map as MapIcon,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { InteractiveCampusMap } from "@/components/maps/interactive-campus-map";
import {
  searchLandmarks,
  buildRoutePreview,
  formatDistance,
} from "@/lib/location/abu-landmarks";
import { BuyerPage } from "@/components/layout/buyer-page";
import { Button } from "@/components/ui/button";
import { DemoNotice } from "@/components/ui/demo-notice";
import {
  FormField,
  SelectInput,
  TextArea,
  TextInput,
} from "@/components/ui/form-field";
import { useBuyerDemo } from "@/features/buyer-state/buyer-demo-provider";
import { formatNaira } from "@/lib/buyer/format";
import { routes } from "@/lib/routes";
import { orderApi, getStoredToken } from "@/lib/api";

type RequestKind = "package" | "errand";

interface RequestValidationInput {
  description: string;
  pickup: string;
  dropoff: string;
  accepted: boolean;
  timing: "asap" | "scheduled";
  schedule: string;
}

export function validateServiceRequest(input: RequestValidationInput) {
  if (
    !input.description.trim() ||
    !input.pickup.trim() ||
    !input.dropoff.trim() ||
    !input.accepted
  ) {
    return "Complete the required details and confirm the safety policy.";
  }
  if (input.timing === "scheduled" && !input.schedule) {
    return "Choose a service window for this scheduled request.";
  }
  return null;
}

const copy = {
  package: {
    eyebrow: "Campus delivery",
    title: "Send a package",
    description:
      "Share the pickup and drop-off details. QuickErrand will calculate a clear delivery fee before you confirm.",
    itemLabel: "What are you sending?",
    itemPlaceholder: "For example, sealed study notes in an envelope",
    totalMinor: 130000,
  },
  errand: {
    eyebrow: "Safe custom tasks",
    title: "Request an errand",
    description:
      "Choose a supported task and describe what you need. Ambiguous or prohibited requests are reviewed before matching.",
    itemLabel: "Task instructions",
    itemPlaceholder:
      "Explain the task, handover details and anything the runner should know",
    totalMinor: 150000,
  },
} as const;

export function ServiceRequestForm({ kind }: { kind: RequestKind }) {
  const details = copy[kind];
  const router = useRouter();
  const { createOrder, state } = useBuyerDemo();
  const [timing, setTiming] = useState<"asap" | "scheduled">("asap");
  const [category, setCategory] = useState(
    kind === "package" ? "documents" : "campus-pickup",
  );
  const [description, setDescription] = useState("");
  const [pickup, setPickup] = useState(state.profile.places[0]?.address ?? "");
  const [dropoff, setDropoff] = useState("");
  const [schedule, setSchedule] = useState("");
  const [matching, setMatching] = useState("automatic");
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState("");
  const errorRef = useRef<HTMLParagraphElement>(null);
  const [showMap, setShowMap] = useState(false);

  const pickupCoords = useMemo(() => {
    if (!pickup.trim()) return null;
    const match = searchLandmarks(pickup)[0];
    return match?.coordinates || searchLandmarks("samaru market")[0]?.coordinates;
  }, [pickup]);

  const dropoffCoords = useMemo(() => {
    if (!dropoff.trim()) return null;
    const match = searchLandmarks(dropoff)[0];
    return match?.coordinates || searchLandmarks("suleiman hall")[0]?.coordinates;
  }, [dropoff]);

  const errandRoute = useMemo(() => {
    if (!pickupCoords || !dropoffCoords) return null;
    return buildRoutePreview(
      pickupCoords,
      dropoffCoords,
      pickup.trim() || "Pickup Point",
      dropoff.trim() || "Drop-off Point",
    );
  }, [pickupCoords, dropoffCoords, pickup, dropoff]);

  const quote = useMemo(() => {
    const scheduleFee = timing === "scheduled" ? 20000 : 0;
    return details.totalMinor + scheduleFee;
  }, [details.totalMinor, timing]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validationError = validateServiceRequest({
      description,
      pickup,
      dropoff,
      accepted,
      timing,
      schedule,
    });
    if (validationError) {
      setError(validationError);
      requestAnimationFrame(() => errorRef.current?.focus());
      return;
    }

    const token = typeof window !== "undefined" ? getStoredToken() : null;
    let backendOrderId: string | undefined;

    if (token && process.env.NODE_ENV !== "test") {
      try {
        const backendRes = await orderApi.createOrder({
          campusId: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01",
          serviceType: kind === "package" ? "SEND_PACKAGE" : "CUSTOM_ERRAND",
          checkoutMode: "MANUAL",
          fulfillmentMode: "DELIVERY",
          pickupAddressText: pickup.trim(),
          dropoffAddressText: dropoff.trim(),
          pickupLatitude: pickupCoords?.lat || 11.152,
          pickupLongitude: pickupCoords?.lng || 7.649,
          dropoffLatitude: dropoffCoords?.lat || 11.155,
          dropoffLongitude: dropoffCoords?.lng || 7.647,
          packagingFeeKobo: 0,
          tipKobo: 0,
          items: [
            {
              name: `${kind === "package" ? "Package Delivery" : "Custom Errand"}: ${description.trim()}`,
              quantity: 1,
              unitPriceKobo: 0,
            },
          ],
        });
        backendOrderId = backendRes.id;
        try {
          await orderApi.simulatePayment(backendOrderId);
        } catch (payErr) {
          console.warn("Errand payment simulation notice:", payErr);
        }
      } catch (err) {
        console.warn("Backend errand order creation notice:", err);
      }
    }

    const orderData = {
      service: kind,
      title:
        kind === "package" ? `Send ${description.trim()}` : description.trim(),
      totalMinor: quote,
      scheduledWindow:
        timing === "scheduled"
          ? new Date(schedule).toLocaleString()
          : undefined,
    };
    const orderId = backendOrderId
      ? createOrder(orderData, false, backendOrderId)
      : createOrder(orderData);
    router.push(routes.order(orderId));
  }

  return (
    <BuyerPage
      eyebrow={details.eyebrow}
      title={details.title}
      description={details.description}
    >
      <DemoNotice>
        This is a functional frontend preview. The fee and matching result are
        simulated; no payment or live runner request is made.
      </DemoNotice>

      <form
        onSubmit={submit}
        className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]"
      >
        <div className="space-y-5">
          <section className="rounded-card border border-border bg-surface p-5 shadow-card sm:p-6">
            <div className="mb-5 flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-surface-brand-soft text-action">
                {kind === "package" ? (
                  <PackageCheck className="size-5" aria-hidden="true" />
                ) : (
                  <Sparkles className="size-5" aria-hidden="true" />
                )}
              </span>
              <div>
                <h2 className="font-medium">Request details</h2>
                <p className="text-sm text-text-muted">
                  Clear details help the right runner respond.
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label={kind === "package" ? "Package type" : "Task category"}
                htmlFor="request-category"
              >
                <SelectInput
                  id="request-category"
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                >
                  {kind === "package" ? (
                    <>
                      <option value="documents">Documents</option>
                      <option value="small-parcel">Small parcel</option>
                      <option value="gift">Gift or personal item</option>
                    </>
                  ) : (
                    <>
                      <option value="campus-pickup">Campus pickup</option>
                      <option value="document-help">
                        Document or print help
                      </option>
                      <option value="queue">Safe queue task</option>
                      <option value="other-safe">Other supported task</option>
                    </>
                  )}
                </SelectInput>
              </FormField>
              <FormField label="Timing" htmlFor="request-timing">
                <SelectInput
                  id="request-timing"
                  value={timing}
                  onChange={(event) =>
                    setTiming(event.target.value as "asap" | "scheduled")
                  }
                >
                  <option value="asap">ASAP</option>
                  <option value="scheduled">Schedule a service window</option>
                </SelectInput>
              </FormField>
            </div>

            <div className="mt-4">
              <FormField
                label={details.itemLabel}
                htmlFor="request-description"
              >
                <TextArea
                  id="request-description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder={details.itemPlaceholder}
                  rows={4}
                  required
                  aria-invalid={Boolean(error && !description.trim())}
                  aria-describedby={error ? "request-error" : undefined}
                />
              </FormField>
            </div>
          </section>

          <section className="rounded-card border border-border bg-surface p-5 shadow-card sm:p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <MapPin className="size-5 text-action" aria-hidden="true" />
                <h2 className="font-medium">Route and handover</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowMap(!showMap)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-action hover:bg-surface-brand-soft border border-border transition-colors"
              >
                <MapIcon className="size-3.5" />
                <span>{showMap ? "Hide Campus Map" : "Select on Campus Map"}</span>
              </button>
            </div>

            {showMap && (
              <div className="mb-5 space-y-2">
                <InteractiveCampusMap
                  pickupCoords={pickupCoords}
                  dropoffCoords={dropoffCoords}
                  route={errandRoute?.polyline}
                  routeInfo={errandRoute}
                  interactiveMode="pickup"
                  onSelectCoordinates={(coords, landmark) => {
                    if (!pickup.trim()) {
                      setPickup(`${landmark.name}, ${landmark.zone} Campus`);
                    } else if (!dropoff.trim()) {
                      setDropoff(`${landmark.name}, ${landmark.zone} Campus`);
                    } else {
                      setPickup(`${landmark.name}, ${landmark.zone} Campus`);
                    }
                  }}
                  heightClass="h-[280px] sm:h-[320px]"
                />
                <div className="flex items-center justify-between px-1 text-xs text-text-muted">
                  <span>
                    Tap map to select landmark or snap pin
                  </span>
                  {errandRoute && (
                    <span>
                      Est. Distance: <strong className="text-action">{formatDistance(errandRoute.distanceMeters)}</strong> (~{errandRoute.estimatedMinutes} mins)
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FormField label="Pickup location" htmlFor="request-pickup">
                  <TextInput
                    id="request-pickup"
                    value={pickup}
                    onChange={(event) => setPickup(event.target.value)}
                    placeholder="Hostel, faculty or landmark"
                    required
                    aria-invalid={Boolean(error && !pickup.trim())}
                    aria-describedby={error ? "request-error" : undefined}
                  />
                </FormField>
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  <span className="text-[10px] text-text-muted">Popular:</span>
                  {["Suleiman Hall", "Danfodio Hall", "Main Gate", "Sub Annex"].map((lm) => (
                    <button
                      key={lm}
                      type="button"
                      onClick={() => setPickup(`${lm}, Samaru Campus`)}
                      className="rounded-full border border-border px-2 py-0.5 text-[10px] text-text hover:border-action hover:text-action transition-colors"
                    >
                      {lm}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <FormField label="Drop-off location" htmlFor="request-dropoff">
                  <TextInput
                    id="request-dropoff"
                    value={dropoff}
                    onChange={(event) => setDropoff(event.target.value)}
                    placeholder="Recipient location"
                    required
                    aria-invalid={Boolean(error && !dropoff.trim())}
                    aria-describedby={error ? "request-error" : undefined}
                  />
                </FormField>
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  <span className="text-[10px] text-text-muted">Popular:</span>
                  {["Amina Hall", "Ribadu Hall", "KIL Library", "Faculty of Science"].map((lm) => (
                    <button
                      key={lm}
                      type="button"
                      onClick={() => setDropoff(`${lm}, Samaru Campus`)}
                      className="rounded-full border border-border px-2 py-0.5 text-[10px] text-text hover:border-action hover:text-action transition-colors"
                    >
                      {lm}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {timing === "scheduled" && (
              <div className="mt-4">
                <FormField
                  label="Preferred service window"
                  htmlFor="request-schedule"
                  hint="The demo treats this as a window, not an exact-time guarantee."
                >
                  <TextInput
                    id="request-schedule"
                    type="datetime-local"
                    value={schedule}
                    onChange={(event) => setSchedule(event.target.value)}
                    required
                    aria-invalid={Boolean(error && !schedule)}
                    aria-describedby={error ? "request-error" : undefined}
                  />
                </FormField>
              </div>
            )}
          </section>

          <section className="rounded-card border border-border bg-surface p-5 shadow-card sm:p-6">
            <div className="mb-4 flex items-center gap-3">
              <ShieldCheck className="size-5 text-action" aria-hidden="true" />
              <h2 className="font-medium">Runner preference and safety</h2>
            </div>
            <FormField label="Matching mode" htmlFor="request-matching">
              <SelectInput
                id="request-matching"
                value={matching}
                onChange={(event) => setMatching(event.target.value)}
              >
                <option value="automatic">Automatic — recommended</option>
                <option value="preferred">Preferred runner</option>
                <option value="open">Open request</option>
              </SelectInput>
            </FormField>
            <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm text-text-muted">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(event) => setAccepted(event.target.checked)}
                className="mt-1 size-4 accent-action"
                aria-invalid={Boolean(error && !accepted)}
                aria-describedby={error ? "request-error" : undefined}
              />
              <span>
                I confirm this request contains no cash handling, dangerous,
                prohibited or regulated item and follows the campus safety
                policy.
              </span>
            </label>
          </section>
        </div>

        <aside className="rounded-card border border-border bg-surface p-5 shadow-card lg:sticky lg:top-24">
          <div className="flex items-center gap-2 text-sm text-text-muted">
            <CalendarClock className="size-4" aria-hidden="true" />
            {timing === "asap" ? "ASAP request" : "Scheduled service window"}
          </div>
          <h2 className="mt-4 text-lg font-medium">Fee summary</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-text-muted">Service and distance</dt>
              <dd>{formatNaira(details.totalMinor)}</dd>
            </div>
            {timing === "scheduled" && (
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">Scheduling</dt>
                <dd>{formatNaira(20000)}</dd>
              </div>
            )}
            <div className="flex justify-between gap-4 border-t border-border pt-3 font-medium">
              <dt>Estimated total</dt>
              <dd>{formatNaira(quote)}</dd>
            </div>
          </dl>
          <p className="mt-4 text-xs leading-5 text-text-muted">
            Your final quote is confirmed before payment authorization. A runner
            is not reserved until matching succeeds.
          </p>
          {error && (
            <p
              id="request-error"
              ref={errorRef}
              tabIndex={-1}
              className="mt-4 rounded-xl bg-danger-soft p-3 text-sm text-danger"
              role="alert"
            >
              {error}
            </p>
          )}
          <Button type="submit" className="mt-5 w-full">
            Review and create demo request
          </Button>
          <p className="mt-3 flex items-center justify-center gap-2 text-xs text-success">
            <CheckCircle2 className="size-4" aria-hidden="true" />
            System-calculated fee
          </p>
        </aside>
      </form>
    </BuyerPage>
  );
}
