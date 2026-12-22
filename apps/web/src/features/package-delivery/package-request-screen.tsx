"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Box,
  CalendarClock,
  Camera,
  Check,
  ChevronLeft,
  Clock3,
  Map as MapIcon,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Sparkles,
  WalletCards,
} from "lucide-react";
import { InteractiveCampusMap } from "@/components/maps/interactive-campus-map";
import {
  buildRoutePreview,
  formatDistance,
} from "@/lib/location/abu-landmarks";
import { Coordinates } from "@/lib/location/types";
import { BuyerPage } from "@/components/layout/buyer-page";
import { Button } from "@/components/ui/button";
import {
  FormField,
  SelectInput,
  TextArea,
  TextInput,
} from "@/components/ui/form-field";
import { useSession } from "@/features/session/session-provider";
import { isStaleQuoteError, ORDER_CREATE_ERRORS, QuoteBreakdown, useOrderQuote } from "@/features/commerce/quote";
import { routes } from "@/lib/routes";
import { apiErrorMessage } from "@/lib/api/error-message";
import { orderApi, type OrderQuoteRequestDto } from "@/lib/api/order.api";
import { paymentApi } from "@/lib/api/payment.api";
import { LAGOS_LABEL, lagosIso } from "@/lib/lagos-time";
import { ABU_LANDMARKS } from "@/lib/location/abu-landmarks";
import {
  packageSnapshotOptions,
  resolveLandmark,
  tipKobo,
  todayLagosDate,
  validatePackageRequest,
  type PackageRequestValues,
  type TipChoice,
} from "./package-request";

const PAYABLE = new Set(["AWAITING_PAYMENT", "PAYMENT_REQUIRED"]);

const initialValues = (user: { fullName: string; phone: string } | null): PackageRequestValues => ({
  packageType: "Documents",
  description: "",
  sizeWeight: "Small · up to 2 kg",
  photoName: "",
  fragile: false,
  pickup: "",
  senderName: user?.fullName ?? "",
  senderPhone: user?.phone ?? "",
  recipientName: "",
  recipientPhone: "",
  dropoff: "",
  pickupLandmark: "",
  dropoffLandmark: "",
  instructions: "",
  timing: "asap",
  scheduleDate: "",
  scheduleTime: "",
  scheduleEndTime: "",
  urgent: false,
  tipChoice: "none",
  customTip: "",
  safetyAccepted: false,
});

export function PackageRequestScreen() {
  const router = useRouter();
  const { user } = useSession();
  const [values, setValues] = useState(() => initialValues(user));
  const [step, setStep] = useState<"details" | "review">("details");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState("");
  const [minimumScheduleDate, setMinimumScheduleDate] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const idempotency = useRef<{ quoteId: string; key: string } | null>(null);
  const [showRouteMap, setShowRouteMap] = useState(false);

  const pickupLandmark = resolveLandmark(values.pickupLandmark);
  const dropoffLandmark = resolveLandmark(values.dropoffLandmark);
  const pickupCoords: Coordinates | null = pickupLandmark?.coordinates ?? null;
  const dropoffCoords: Coordinates | null = dropoffLandmark?.coordinates ?? null;

  const packageRoute = useMemo(() => {
    if (!pickupCoords || !dropoffCoords) return null;
    return buildRoutePreview(pickupCoords, dropoffCoords, pickupLandmark?.name, dropoffLandmark?.name);
  }, [pickupCoords, dropoffCoords, pickupLandmark?.name, dropoffLandmark?.name]);

  // Quote once the request is valid on the review step; prices only ever come from the server.
  const request = useMemo<OrderQuoteRequestDto | null>(() => {
    if (step !== "review" || !pickupLandmark || !dropoffLandmark) return null;
    return {
      serviceType: "SEND_PACKAGE",
      items: [{ description: `${values.packageType}: ${values.description.trim()} (${packageSnapshotOptions(values).join("; ")})`, quantity: 1 }],
      pickup: { ...pickupLandmark.coordinates, landmark: pickupLandmark.name },
      dropoff: { ...dropoffLandmark.coordinates, landmark: dropoffLandmark.name },
      recipient: { name: values.recipientName.trim(), phone: values.recipientPhone.trim() },
      notes: values.instructions.trim() || undefined,
      tipKobo: tipKobo(values),
      urgent: values.timing === "asap" && values.urgent,
      ...(values.timing === "scheduled"
        ? {
            scheduledWindow: {
              start: lagosIso(values.scheduleDate, values.scheduleTime),
              end: lagosIso(values.scheduleDate, values.scheduleEndTime),
              timezone: "Africa/Lagos" as const,
            },
          }
        : {}),
    };
  }, [dropoffLandmark, pickupLandmark, step, values]);
  const quote = useOrderQuote(request);

  useEffect(() => {
    if (!photoPreviewUrl) return;
    return () => URL.revokeObjectURL(photoPreviewUrl);
  }, [photoPreviewUrl]);

  const update = <Key extends keyof PackageRequestValues>(
    key: Key,
    value: PackageRequestValues[Key],
  ) => setValues((current) => ({ ...current, [key]: value }));

  const review = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationError = validatePackageRequest(values);
    if (validationError) {
      setError(validationError);
      requestAnimationFrame(() => errorRef.current?.focus());
      return;
    }
    setError("");
    setStep("review");
  };

  const confirm = async () => {
    const current = quote.quote;
    if (submitting || !current) return;
    setSubmitting(true);
    setError("");
    if (idempotency.current?.quoteId !== current.quoteId) {
      idempotency.current = { quoteId: current.quoteId, key: crypto.randomUUID() };
    }
    try {
      const order = await orderApi.createOrder({ quoteId: current.quoteId }, idempotency.current.key);
      if (PAYABLE.has(order.status)) {
        const payment = await paymentApi.initializePayment(order.id, routes.order(order.id));
        window.location.assign(payment.authorizationUrl);
        return;
      }
      router.push(routes.order(order.id));
    } catch (caught) {
      // No local order on failure: show the reason and keep the review open for a retry.
      setError(apiErrorMessage(caught, ORDER_CREATE_ERRORS, "We couldn’t submit your package request. Please try again."));
      if (isStaleQuoteError(caught)) void quote.retry();
      setSubmitting(false);
    }
  };

  return (
    <BuyerPage
      eyebrow="Campus delivery"
      title="Send a package"
      description="Plan a safe pickup and recipient handover. QuickErrand manages matching and confirms the final fee before payment."
    >
      <div
        className="mb-5 flex items-center gap-2 text-xs text-text-muted"
        aria-label="Request progress"
      >
        <span className="inline-flex items-center gap-1.5 font-medium text-action">
          <span className="grid size-5 place-items-center rounded-full bg-action text-on-action">
            1
          </span>{" "}
          Details
        </span>
        <span className="h-px w-8 bg-border" />
        <span
          className={`inline-flex items-center gap-1.5 ${step === "review" ? "font-medium text-action" : ""}`}
        >
          <span
            className={`grid size-5 place-items-center rounded-full ${step === "review" ? "bg-action text-on-action" : "bg-surface-subtle"}`}
          >
            2
          </span>{" "}
          Review
        </span>
      </div>

      {step === "details" ? (
        <form
          onSubmit={review}
          className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]"
        >
          <div className="space-y-4">
            <FormSection
              icon={<PackageCheck />}
              title="Package details"
              description="Describe the item so an eligible runner can assess it safely."
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Package type" htmlFor="package-type">
                  <SelectInput
                    id="package-type"
                    value={values.packageType}
                    onChange={(event) =>
                      update("packageType", event.target.value)
                    }
                  >
                    <option>Documents</option>
                    <option>Small parcel</option>
                    <option>Gift or personal item</option>
                    <option>Clothing</option>
                    <option>Electronics accessory</option>
                  </SelectInput>
                </FormField>
                <FormField label="Size / weight" htmlFor="package-size">
                  <SelectInput
                    id="package-size"
                    value={values.sizeWeight}
                    onChange={(event) =>
                      update("sizeWeight", event.target.value)
                    }
                  >
                    <option>Small · up to 2 kg</option>
                    <option>Medium · 2–5 kg</option>
                    <option>Large · 5–10 kg</option>
                  </SelectInput>
                </FormField>
              </div>
              <div className="mt-4">
                <FormField
                  label="Package description"
                  htmlFor="package-description"
                >
                  <TextArea
                    id="package-description"
                    value={values.description}
                    onChange={(event) =>
                      update("description", event.target.value)
                    }
                    placeholder="For example, sealed study notes in a brown envelope"
                    rows={3}
                    required
                  />
                </FormField>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border px-3 text-sm">
                  <Camera className="size-4 text-action" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">
                    {values.photoName || "Add a package photo (optional)"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      setPhotoFile(file);
                      update("photoName", file?.name ?? "");
                      if (file) {
                        const localUrl = typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : "";
                        setPhotoPreviewUrl(localUrl);
                      } else {
                        setPhotoPreviewUrl("");
                      }
                    }}
                  />
                </label>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border px-3 text-sm">
                  <input
                    type="checkbox"
                    checked={values.fragile}
                    onChange={(event) =>
                      update("fragile", event.target.checked)
                    }
                    className="size-4 accent-action"
                  />
                  <span>
                    <span className="font-medium">Fragile item</span>
                    <span className="block text-xs text-text-muted">
                      Requires careful handling
                    </span>
                  </span>
                </label>
              </div>
              {values.photoName && (
                <div className="mt-3 flex items-center gap-3 rounded-xl bg-surface-subtle p-3">
                  {photoFile && photoPreviewUrl && (
                    <Image
                      src={photoPreviewUrl}
                      alt="Selected package preview"
                      width={64}
                      height={64}
                      unoptimized
                      className="size-16 rounded-lg object-cover"
                    />
                  )}
                  <p className="text-xs leading-5 text-text-muted">
                    <span className="block font-medium text-text">
                      {values.photoName}
                    </span>
                    This preview stays on this device and is not uploaded with
                    the request yet.
                  </p>
                </div>
              )}
            </FormSection>

            <FormSection
              icon={<MapPin />}
              title="Pickup & drop-off"
              description="Use saved places or enter the handover locations."
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-text-muted">
                  Specify campus points or preview the delivery path.
                </span>
                <button
                  type="button"
                  onClick={() => setShowRouteMap(!showRouteMap)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-action hover:bg-surface-brand-soft border border-border transition-colors"
                >
                  <MapIcon className="size-3.5" />
                  <span>{showRouteMap ? "Hide Campus Map" : "View Route on Map"}</span>
                </button>
              </div>

              {showRouteMap && (
                <div className="mb-5 space-y-2">
                  <InteractiveCampusMap
                    pickupCoords={pickupCoords}
                    dropoffCoords={dropoffCoords}
                    route={packageRoute?.polyline}
                    routeInfo={packageRoute}
                    interactiveMode="none"
                    heightClass="h-[280px] sm:h-[320px]"
                  />
                  {packageRoute && (
                    <div className="flex items-center justify-between px-1 text-xs text-text-muted">
                      <span>
                        Pickup: <strong className="text-text">{packageRoute.originLabel}</strong>
                      </span>
                      <span>
                        Drop-off: <strong className="text-text">{packageRoute.destinationLabel}</strong>
                      </span>
                      <span>
                        Distance: <strong className="text-action">{formatDistance(packageRoute.distanceMeters)}</strong> (~{packageRoute.estimatedMinutes} mins)
                      </span>
                    </div>
                  )}
                </div>
              )}

              <LocationFields
                title="Pickup"
                prefix="pickup"
                value={values.pickup}
                landmark={values.pickupLandmark}
                onValue={(value) => update("pickup", value)}
                onLandmark={(value) => update("pickupLandmark", value)}
              />
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <FormField label="Sender name" htmlFor="sender-name">
                  <TextInput
                    id="sender-name"
                    value={values.senderName}
                    onChange={(event) =>
                      update("senderName", event.target.value)
                    }
                    required
                  />
                </FormField>
                <FormField label="Sender phone" htmlFor="sender-phone">
                  <TextInput
                    id="sender-phone"
                    inputMode="tel"
                    value={values.senderPhone}
                    onChange={(event) =>
                      update("senderPhone", event.target.value)
                    }
                    required
                  />
                </FormField>
              </div>
              <div className="my-5 border-t border-border" />
              <LocationFields
                title="Drop-off"
                prefix="dropoff"
                value={values.dropoff}
                landmark={values.dropoffLandmark}
                onValue={(value) => update("dropoff", value)}
                onLandmark={(value) => update("dropoffLandmark", value)}
              />
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <FormField label="Recipient name" htmlFor="recipient-name">
                  <TextInput
                    id="recipient-name"
                    value={values.recipientName}
                    onChange={(event) =>
                      update("recipientName", event.target.value)
                    }
                    required
                  />
                </FormField>
                <FormField label="Recipient phone" htmlFor="recipient-phone">
                  <TextInput
                    id="recipient-phone"
                    inputMode="tel"
                    value={values.recipientPhone}
                    onChange={(event) =>
                      update("recipientPhone", event.target.value)
                    }
                    required
                  />
                </FormField>
              </div>
              <div className="mt-4">
                <FormField
                  label="Delivery instructions (optional)"
                  htmlFor="delivery-instructions"
                >
                  <TextArea
                    id="delivery-instructions"
                    value={values.instructions}
                    onChange={(event) =>
                      update("instructions", event.target.value)
                    }
                    placeholder="Gate, call-on-arrival or recipient handover notes"
                    rows={2}
                  />
                </FormField>
              </div>
            </FormSection>

            <FormSection
              icon={<CalendarClock />}
              title="Pickup time"
              description="Choose ASAP or a later pickup window."
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Choice
                  selected={values.timing === "asap"}
                  name="timing"
                  value="asap"
                  title="ASAP"
                  description="Match when an eligible runner is available"
                  onChange={() => update("timing", "asap")}
                />
                <Choice
                  selected={values.timing === "scheduled"}
                  name="timing"
                  value="scheduled"
                  title="Schedule for later"
                  description="Request a date and time in WAT"
                  onChange={() => update("timing", "scheduled")}
                />
              </div>
              {values.timing === "scheduled" && (
                <div className="mt-4 grid gap-4 sm:grid-cols-3">
                  <FormField label="Pickup date" htmlFor="schedule-date">
                    <TextInput
                      id="schedule-date"
                      type="date"
                      min={minimumScheduleDate || undefined}
                      onFocus={() =>
                        setMinimumScheduleDate(
                          (current) => current || todayLagosDate(),
                        )
                      }
                      value={values.scheduleDate}
                      onChange={(event) =>
                        update("scheduleDate", event.target.value)
                      }
                      required
                    />
                  </FormField>
                  <FormField label={`Window from (${LAGOS_LABEL})`} htmlFor="schedule-time">
                    <TextInput
                      id="schedule-time"
                      type="time"
                      value={values.scheduleTime}
                      onChange={(event) =>
                        update("scheduleTime", event.target.value)
                      }
                      required
                    />
                  </FormField>
                  <FormField label={`Window to (${LAGOS_LABEL})`} htmlFor="schedule-end-time">
                    <TextInput
                      id="schedule-end-time"
                      type="time"
                      value={values.scheduleEndTime}
                      onChange={(event) =>
                        update("scheduleEndTime", event.target.value)
                      }
                      required
                    />
                  </FormField>
                </div>
              )}
            </FormSection>

            <FormSection
              icon={<Sparkles />}
              title="Extras"
              description="Optional priority handling and runner tip."
            >
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3 text-sm">
                <input
                  type="checkbox"
                  checked={values.urgent}
                  onChange={(event) => update("urgent", event.target.checked)}
                  className="mt-1 size-4 accent-action"
                />
                <span>
                  <span className="font-medium">Request priority handling</span>
                  <span className="mt-0.5 block text-xs leading-5 text-text-muted">
                    Any priority fee is shown in your price before you pay. Subject to
                    runner availability; faster acceptance is not guaranteed.
                  </span>
                </span>
              </label>
              <fieldset className="mt-4">
                <legend className="text-sm font-medium">Runner tip</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(
                    ["none", "200", "500", "1000", "custom"] as TipChoice[]
                  ).map((tip) => (
                    <button
                      key={tip}
                      type="button"
                      aria-pressed={values.tipChoice === tip}
                      onClick={() => update("tipChoice", tip)}
                      className={`min-h-11 rounded-xl border px-3 text-sm ${values.tipChoice === tip ? "border-action bg-surface-brand-soft text-action" : "border-border bg-surface"}`}
                    >
                      {tip === "none"
                        ? "No tip"
                        : tip === "custom"
                          ? "Custom"
                          : `₦${Number(tip).toLocaleString()}`}
                    </button>
                  ))}
                </div>
              </fieldset>
              {values.tipChoice === "custom" && (
                <div className="mt-3 max-w-xs">
                  <FormField
                    label="Custom tip amount"
                    htmlFor="custom-tip"
                    hint="Enter amount in naira"
                  >
                    <TextInput
                      id="custom-tip"
                      type="number"
                      min="1"
                      inputMode="decimal"
                      value={values.customTip}
                      onChange={(event) =>
                        update("customTip", event.target.value)
                      }
                    />
                  </FormField>
                </div>
              )}
            </FormSection>

            <FormSection
              icon={<ShieldCheck />}
              title="Safety confirmation"
              description="Runners may refuse unsafe, oversized or prohibited packages."
            >
              <div className="rounded-xl bg-warning-soft p-3 text-xs leading-5 text-text-muted">
                <strong className="font-medium text-text">Do not send:</strong>{" "}
                cash, weapons, illegal substances, live animals, leaking items,
                open food, regulated medicines or anything dangerous. Seal the
                package and disclose fragile contents.
              </div>
              <label className="mt-3 flex cursor-pointer items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={values.safetyAccepted}
                  onChange={(event) =>
                    update("safetyAccepted", event.target.checked)
                  }
                  className="mt-1 size-4 accent-action"
                />
                <span>
                  I confirm the package is sealed, accurately described and
                  contains no prohibited item.
                </span>
              </label>
            </FormSection>
          </div>
          <FeeSummary
            quote={null}
            error={error}
            errorRef={errorRef}
            action={
              <Button type="submit" className="w-full">
                Review and get price
              </Button>
            }
          />
        </form>
      ) : (
        <ReviewStep
          values={values}
          quote={quote}
          error={error}
          photoPreviewUrl={photoPreviewUrl}
          routeInfo={packageRoute}
          onBack={() => {
            setStep("details");
            setSubmitting(false);
          }}
          onConfirm={confirm}
          submitting={submitting}
        />
      )}
    </BuyerPage>
  );
}

function FormSection({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-card border border-border bg-surface p-4 sm:p-5">
      <header className="mb-4 flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-brand-soft text-action [&_svg]:size-4">
          {icon}
        </span>
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="mt-0.5 text-xs leading-5 text-text-muted">
            {description}
          </p>
        </div>
      </header>
      {children}
    </section>
  );
}

function LocationFields({
  title,
  prefix,
  value,
  landmark,
  onValue,
  onLandmark,
}: {
  title: string;
  prefix: string;
  value: string;
  landmark: string;
  onValue: (value: string) => void;
  onLandmark: (value: string) => void;
}) {
  const unknown = landmark.trim() !== "" && !resolveLandmark(landmark);
  return (
    <div>
      <h3 className="mb-3 text-sm font-medium">{title}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label={`${title} landmark`}
          htmlFor={`${prefix}-landmark`}
          error={unknown ? "We don’t recognise that landmark. Pick one from the list." : undefined}
        >
          <TextInput
            id={`${prefix}-landmark`}
            list={`${prefix}-landmarks`}
            value={landmark}
            onChange={(event) => onLandmark(event.target.value)}
            placeholder="Start typing a hall, faculty or gate"
            required
          />
        </FormField>
        <datalist id={`${prefix}-landmarks`}>
          {ABU_LANDMARKS.map((item) => (
            <option key={item.id} value={item.name} />
          ))}
        </datalist>
        <FormField label="Room or exact spot (optional)" htmlFor={`${prefix}-address`}>
          <TextInput id={`${prefix}-address`} value={value} onChange={(event) => onValue(event.target.value)} />
        </FormField>
      </div>
    </div>
  );
}

function Choice({
  selected,
  name,
  value,
  title,
  description,
  onChange,
}: {
  selected: boolean;
  name: string;
  value: string;
  title: string;
  description: string;
  onChange: () => void;
}) {
  return (
    <label
      className={`flex min-h-20 cursor-pointer items-start gap-3 rounded-xl border p-3 ${selected ? "border-action bg-surface-brand-soft" : "border-border bg-surface"}`}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={selected}
        onChange={onChange}
        className="mt-1 size-4 accent-action"
      />
      <span>
        <span className="block text-sm font-medium">{title}</span>
        <span className="mt-0.5 block text-xs leading-5 text-text-muted">
          {description}
        </span>
      </span>
    </label>
  );
}

function FeeSummary({
  quote,
  error,
  errorRef,
  action,
}: {
  quote: ReturnType<typeof useOrderQuote> | null;
  error?: string;
  errorRef?: React.RefObject<HTMLParagraphElement | null>;
  action: ReactNode;
}) {
  return (
    <aside className="rounded-card border border-border bg-surface p-4 lg:sticky lg:top-24">
      <div className="flex items-center gap-2 text-xs text-text-muted">
        <WalletCards className="size-4" aria-hidden="true" /> Server-calculated price
      </div>
      <h2 className="mb-3 mt-3 text-base font-semibold">Price</h2>
      {quote ? (
        <QuoteBreakdown quote={quote.quote} loading={quote.loading} error={quote.error} retry={quote.retry} />
      ) : (
        <p className="text-sm text-text-muted">Your price is calculated when you review the request.</p>
      )}
      <p className="mt-4 text-xs leading-5 text-text-muted">
        We’ll share the recipient’s number with the assigned runner only for this delivery.
      </p>
      {error && (
        <p
          id="package-request-error"
          ref={errorRef}
          tabIndex={-1}
          role="alert"
          className="mt-3 rounded-xl bg-danger-soft p-3 text-sm text-danger"
        >
          {error}
        </p>
      )}
      <div className="mt-4">{action}</div>
    </aside>
  );
}

function ReviewStep({
  values,
  quote,
  error,
  photoPreviewUrl,
  routeInfo,
  onBack,
  onConfirm,
  submitting,
}: {
  values: PackageRequestValues;
  quote: ReturnType<typeof useOrderQuote>;
  error: string;
  photoPreviewUrl: string;
  routeInfo?: ReturnType<typeof buildRoutePreview> | null;
  onBack: () => void;
  onConfirm: () => void;
  submitting: boolean;
}) {
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-4">
        <section className="rounded-card border border-border bg-surface p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Review request</h2>
              <p className="mt-1 text-xs text-text-muted">
                Check the package and handover details before submitting.
              </p>
            </div>
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-11 items-center gap-1 px-2 text-sm font-medium text-action"
            >
              <ChevronLeft className="size-4" /> Edit
            </button>
          </div>
        </section>
        {routeInfo && (
          <section className="space-y-2 rounded-card border border-border bg-surface p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <span className="text-action [&_svg]:size-4"><MapPin /></span>
              Delivery Route Preview
            </h2>
            <InteractiveCampusMap
              pickupCoords={routeInfo.origin}
              dropoffCoords={routeInfo.destination}
              route={routeInfo.polyline}
              routeInfo={routeInfo}
              interactiveMode="none"
              heightClass="h-[240px]"
            />
          </section>
        )}
        <ReviewCard
          title="Package"
          icon={<Box />}
          rows={[
            ["Type", values.packageType],
            ["Description", values.description],
            ["Size / weight", values.sizeWeight],
            ["Handling", values.fragile ? "Fragile" : "Standard"],
            ...(values.photoName ? [["Photo", values.photoName]] : []),
          ]}
        />
        {values.photoName && photoPreviewUrl && (
          <section className="rounded-card border border-border bg-surface p-4 sm:p-5">
            <h2 className="text-sm font-semibold">Package photo</h2>
            <div className="mt-3 flex items-center gap-3">
              <Image
                src={photoPreviewUrl}
                alt="Selected package preview"
                width={80}
                height={80}
                unoptimized
                className="size-20 rounded-xl object-cover"
              />
              <p className="text-xs leading-5 text-text-muted">
                This preview stays on this device and is not uploaded.
              </p>
            </div>
          </section>
        )}
        <ReviewCard
          title="Route & contacts"
          icon={<MapPin />}
          rows={[
            [
              "Pickup",
              [values.pickup, values.pickupLandmark]
                .filter(Boolean)
                .join(" · "),
            ],
            ["Sender", `${values.senderName} · ${values.senderPhone}`],
            [
              "Drop-off",
              [values.dropoff, values.dropoffLandmark]
                .filter(Boolean)
                .join(" · "),
            ],
            ["Recipient", `${values.recipientName} · ${values.recipientPhone}`],
            ...(values.instructions
              ? [["Instructions", values.instructions]]
              : []),
          ]}
        />
        <ReviewCard
          title="Timing & matching"
          icon={<Clock3 />}
          rows={[
            [
              "Pickup time",
              values.timing === "asap"
                ? "ASAP"
                : `${values.scheduleDate} · ${values.scheduleTime}–${values.scheduleEndTime} ${LAGOS_LABEL}`,
            ],
            [
              "Priority",
              values.urgent
                ? "Requested · subject to availability"
                : "Standard handling",
            ],
          ]}
        />
        <div className="rounded-card border border-success/20 bg-success-soft p-4 text-sm">
          <p className="flex items-center gap-2 font-medium">
            <Check className="size-4" /> Safety confirmation recorded
          </p>
          <p className="mt-1 text-xs leading-5 text-text-muted">
            The runner can still decline a package that is unsafe, prohibited or
            materially different from this description.
          </p>
        </div>
      </div>
      <FeeSummary
        quote={quote}
        error={error}
        action={
          <div className="space-y-2">
            <Button
              type="button"
              className="w-full"
              onClick={onConfirm}
              disabled={submitting || !quote.quote || quote.loading}
              aria-busy={submitting}
            >
              {submitting ? "Submitting request…" : error ? "Retry" : "Submit and pay"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              onClick={onBack}
            >
              Back to edit
            </Button>
          </div>
        }
      />
    </div>
  );
}

function ReviewCard({
  title,
  icon,
  rows,
}: {
  title: string;
  icon: ReactNode;
  rows: string[][];
}) {
  return (
    <section className="rounded-card border border-border bg-surface p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <span className="text-action [&_svg]:size-4">{icon}</span>
        {title}
      </h2>
      <dl className="mt-3 divide-y divide-border">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="grid gap-1 py-2.5 text-sm sm:grid-cols-[9rem_1fr]"
          >
            <dt className="text-text-muted">{label}</dt>
            <dd className="font-medium text-text">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
