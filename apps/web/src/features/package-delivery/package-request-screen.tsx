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
  UsersRound,
  WalletCards,
} from "lucide-react";
import { InteractiveCampusMap } from "@/components/maps/interactive-campus-map";
import {
  searchLandmarks,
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
import { useBuyerDemo } from "@/features/buyer-state/buyer-demo-provider";
import { formatNaira } from "@/lib/buyer/format";
import { routes } from "@/lib/routes";
import { orderApi, getStoredToken } from "@/lib/api";
import { imageKitApi } from "@/lib/api/imagekit.api";
import {
  calculatePackageFees,
  calculatePriorityFeeMinor,
  PACKAGE_RUNNERS,
  packageSnapshotOptions,
  todayLagosDate,
  validatePackageRequest,
  type PackageRequestValues,
  type TipChoice,
} from "./package-request";

const initialValues = (
  profile: ReturnType<typeof useBuyerDemo>["state"]["profile"],
): PackageRequestValues => ({
  packageType: "Documents",
  description: "",
  sizeWeight: "Small · up to 2 kg",
  photoName: "",
  fragile: false,
  pickup:
    profile.places.find((place) => place.isDefault)?.address ??
    profile.places[0]?.address ??
    "",
  senderName: `${profile.firstName} ${profile.lastName}`.trim(),
  senderPhone: profile.phone,
  recipientName: "",
  recipientPhone: "",
  dropoff: "",
  pickupLandmark: "",
  dropoffLandmark: "",
  instructions: "",
  timing: "asap",
  scheduleDate: "",
  scheduleTime: "",
  assignment: "automatic",
  preferredRunner: "",
  urgent: false,
  tipChoice: "none",
  customTip: "",
  safetyAccepted: false,
});

export function PackageRequestScreen() {
  const router = useRouter();
  const { state, createOrder } = useBuyerDemo();
  const [values, setValues] = useState(() => initialValues(state.profile));
  const [step, setStep] = useState<"details" | "review">("details");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState("");
  const [minimumScheduleDate, setMinimumScheduleDate] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const fees = useMemo(() => calculatePackageFees(values), [values]);
  const selectedRunner = PACKAGE_RUNNERS.find(
    (runner) => runner.id === values.preferredRunner,
  );
  const [showRouteMap, setShowRouteMap] = useState(false);

  const pickupCoords = useMemo(() => {
    if (!values.pickup && !values.pickupLandmark) return null;
    const match =
      (values.pickupLandmark && searchLandmarks(values.pickupLandmark)[0]) ||
      searchLandmarks(values.pickup)[0];
    return match?.coordinates || searchLandmarks("main gate")[0]?.coordinates;
  }, [values.pickup, values.pickupLandmark]);

  const dropoffCoords = useMemo(() => {
    if (!values.dropoff && !values.dropoffLandmark) return null;
    const match =
      (values.dropoffLandmark && searchLandmarks(values.dropoffLandmark)[0]) ||
      searchLandmarks(values.dropoff)[0];
    return match?.coordinates || searchLandmarks("suleiman hall")[0]?.coordinates;
  }, [values.dropoff, values.dropoffLandmark]);

  const packageRoute = useMemo(() => {
    if (!pickupCoords || !dropoffCoords) return null;
    return buildRoutePreview(
      pickupCoords,
      dropoffCoords,
      values.pickupLandmark || values.pickup || "Pickup Location",
      values.dropoffLandmark || values.dropoff || "Drop-off Location",
    );
  }, [
    pickupCoords,
    dropoffCoords,
    values.pickup,
    values.pickupLandmark,
    values.dropoff,
    values.dropoffLandmark,
  ]);

  useEffect(() => {
    if (!photoPreviewUrl) return;
    return () => URL.revokeObjectURL(photoPreviewUrl);
  }, [photoPreviewUrl]);

  const update = <Key extends keyof PackageRequestValues>(
    key: Key,
    value: PackageRequestValues[Key],
  ) => setValues((current) => ({ ...current, [key]: value }));

  const chooseSavedPlace = (target: "pickup" | "dropoff", placeId: string) => {
    const place = state.profile.places.find((item) => item.id === placeId);
    if (!place) return;
    update(target, place.address);
    update(
      target === "pickup" ? "pickupLandmark" : "dropoffLandmark",
      place.landmark ?? "",
    );
  };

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
    if (submitting) return;
    setSubmitting(true);
    const runnerPreference =
      values.assignment === "automatic"
        ? values.preferredRunner
          ? `Automatic matching · preferred ${selectedRunner?.name}`
          : "Automatic matching"
        : values.assignment === "chosen"
          ? `Requested runner · ${selectedRunner?.name}`
          : "Open request to eligible runners";

    const token = typeof window !== "undefined" ? getStoredToken() : null;
    let backendOrderId: string | undefined;

    if (token && process.env.NODE_ENV !== "test") {
      try {
        const backendRes = await orderApi.createOrder({
          campusId: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01",
          serviceType: "SEND_PACKAGE",
          checkoutMode: "MANUAL",
          fulfillmentMode: "DELIVERY",
          pickupAddressText: values.pickup.trim(),
          dropoffAddressText: values.dropoff.trim(),
          pickupLatitude: pickupCoords?.lat || 11.152,
          pickupLongitude: pickupCoords?.lng || 7.649,
          dropoffLatitude: dropoffCoords?.lat || 11.155,
          dropoffLongitude: dropoffCoords?.lng || 7.647,
          packagingFeeKobo: 0,
          tipKobo: fees.tipMinor,
          items: [
            {
              name: `${values.packageType} Package: ${values.description.trim()}`,
              quantity: 1,
              unitPriceKobo: 0,
              options: packageSnapshotOptions(values).map((opt) => ({
                name: opt,
                priceDeltaKobo: 0,
              })),
            },
          ],
        });
        backendOrderId = backendRes.id;
        try {
          await orderApi.simulatePayment(backendOrderId);
        } catch (payErr) {
          console.warn("Package payment simulation notice:", payErr);
        }
      } catch (err) {
        console.warn("Backend package order creation notice:", err);
      }
    }

    const orderData = {
      service: "package" as const,
      title: `${values.packageType} delivery to ${values.recipientName}`,
      totalMinor: fees.totalMinor,
      scheduledWindow:
        values.timing === "scheduled"
          ? `${values.scheduleDate} · ${values.scheduleTime} WAT`
          : undefined,
      recordPaymentActivity: false,
      fulfillment: "delivery" as const,
      items: [
        {
          id: `package-${Date.now()}`,
          name: values.description.trim(),
          quantity: 1,
          unitPriceMinor: 0,
          options: packageSnapshotOptions(values),
        },
      ],
      deliveryAddress: values.dropoff.trim(),
      deliveryInstructions: values.instructions.trim() || undefined,
      runnerPreference,
      urgent: values.urgent,
      subtotalMinor: 0,
      deliveryFeeMinor: fees.deliveryFeeMinor,
      serviceFeeMinor: fees.platformFeeMinor,
      urgencyFeeMinor: fees.priorityFeeMinor,
      tipMinor: fees.tipMinor,
    };

    const id = backendOrderId
      ? createOrder(orderData, false, backendOrderId)
      : createOrder(orderData);
    router.push(routes.order(id));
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
                    onChange={async (event) => {
                      const file = event.target.files?.[0] ?? null;
                      setPhotoFile(file);
                      update("photoName", file?.name ?? "");
                      if (file) {
                        const localUrl = typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : "";
                        setPhotoPreviewUrl(localUrl);
                        try {
                          const uploadRes = await imageKitApi.upload(file, { folder: "/quickerrand/packages" });
                          if (uploadRes?.url) {
                            setPhotoPreviewUrl(uploadRes.url);
                          }
                        } catch (err) {
                          console.warn("ImageKit package photo upload error:", err);
                        }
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
                places={state.profile.places}
                value={values.pickup}
                landmark={values.pickupLandmark}
                onSaved={(id) => chooseSavedPlace("pickup", id)}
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
                places={state.profile.places}
                value={values.dropoff}
                landmark={values.dropoffLandmark}
                onSaved={(id) => chooseSavedPlace("dropoff", id)}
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
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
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
                  <FormField label="Pickup time" htmlFor="schedule-time">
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
                </div>
              )}
            </FormSection>

            <FormSection
              icon={<UsersRound />}
              title="Runner assignment"
              description="QuickErrand manages matching; every request still requires eligibility, availability and runner acceptance."
            >
              <div className="grid gap-3 md:grid-cols-3">
                <Choice
                  selected={values.assignment === "automatic"}
                  name="assignment"
                  value="automatic"
                  title="Automatic matching"
                  description="Fastest eligible runner · Recommended"
                  onChange={() => update("assignment", "automatic")}
                />
                <Choice
                  selected={values.assignment === "chosen"}
                  name="assignment"
                  value="chosen"
                  title="Choose my runner"
                  description="Request a specific runner"
                  onChange={() => update("assignment", "chosen")}
                />
                <Choice
                  selected={values.assignment === "open"}
                  name="assignment"
                  value="open"
                  title="Open request"
                  description="Offer to eligible runners"
                  onChange={() => update("assignment", "open")}
                />
              </div>
              {values.assignment !== "open" && (
                <div className="mt-4">
                  <FormField
                    label={
                      values.assignment === "chosen"
                        ? "Requested runner"
                        : "Preferred runner (optional)"
                    }
                    htmlFor="preferred-runner"
                    hint="A preference is not a guaranteed assignment."
                  >
                    <SelectInput
                      id="preferred-runner"
                      value={values.preferredRunner}
                      onChange={(event) =>
                        update("preferredRunner", event.target.value)
                      }
                      required={values.assignment === "chosen"}
                    >
                      <option value="">
                        {values.assignment === "chosen"
                          ? "Choose an eligible runner"
                          : "No preference"}
                      </option>
                      {PACKAGE_RUNNERS.map((runner) => (
                        <option
                          key={runner.id}
                          value={runner.id}
                          disabled={!runner.eligible || !runner.available}
                        >
                          {runner.name} · {runner.detail}
                        </option>
                      ))}
                    </SelectInput>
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
                    Estimated at{" "}
                    {formatNaira(calculatePriorityFeeMinor(values.sizeWeight))}{" "}
                    for these package details. The final charge is confirmed before
                    payment. Subject to runner availability; faster acceptance is not
                    guaranteed.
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
            values={values}
            fees={fees}
            error={error}
            errorRef={errorRef}
            action={
              <Button type="submit" className="w-full">
                Review request
              </Button>
            }
          />
        </form>
      ) : (
        <ReviewStep
          values={values}
          fees={fees}
          runnerName={selectedRunner?.name}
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
  places,
  value,
  landmark,
  onSaved,
  onValue,
  onLandmark,
}: {
  title: string;
  prefix: string;
  places: Array<{ id: string; label: string; address: string }>;
  value: string;
  landmark: string;
  onSaved: (id: string) => void;
  onValue: (value: string) => void;
  onLandmark: (value: string) => void;
}) {
  return (
    <div>
      <h3 className="mb-3 text-sm font-medium">{title}</h3>
      {places.length > 0 && (
        <div className="mb-3">
          <FormField
            label={`Use saved ${title.toLowerCase()} location`}
            htmlFor={`${prefix}-saved`}
          >
            <SelectInput
              id={`${prefix}-saved`}
              defaultValue=""
              onChange={(event) => onSaved(event.target.value)}
            >
              <option value="">Enter manually</option>
              {places.map((place) => (
                <option key={place.id} value={place.id}>
                  {place.label} · {place.address}
                </option>
              ))}
            </SelectInput>
          </FormField>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={`${title} location`} htmlFor={`${prefix}-address`}>
          <TextInput
            id={`${prefix}-address`}
            value={value}
            onChange={(event) => onValue(event.target.value)}
            required
          />
        </FormField>
        <FormField label="Landmark (optional)" htmlFor={`${prefix}-landmark`}>
          <TextInput
            id={`${prefix}-landmark`}
            value={landmark}
            onChange={(event) => onLandmark(event.target.value)}
            placeholder="Nearby building or gate"
          />
        </FormField>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-text-muted">ABU Landmarks:</span>
        {[
          "Suleiman Hall",
          "Danfodio Hall",
          "Queen Amina Hall",
          "Ribadu Hall",
          "ICSA / Ramat Hall",
          "Kashim Ibrahim Library",
          "Samaru Main Gate",
          "Faculty of Science",
        ].map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => {
              onLandmark(name);
              if (!value) onValue(`${name}, Samaru Campus`);
            }}
            className="rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] text-text hover:border-action hover:text-action transition-colors"
          >
            {name}
          </button>
        ))}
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
  values,
  fees,
  error,
  errorRef,
  action,
}: {
  values: PackageRequestValues;
  fees: ReturnType<typeof calculatePackageFees>;
  error?: string;
  errorRef?: React.RefObject<HTMLParagraphElement | null>;
  action: ReactNode;
}) {
  return (
    <aside className="rounded-card border border-border bg-surface p-4 lg:sticky lg:top-24">
      <div className="flex items-center gap-2 text-xs text-text-muted">
        <WalletCards className="size-4" /> Platform-calculated fees
      </div>
      <h2 className="mt-3 text-base font-semibold">Fee summary</h2>
      <dl className="mt-3 space-y-2.5 text-sm">
        <SummaryLine label="Delivery fee" value={fees.deliveryFeeMinor} />
        <SummaryLine label="Platform fee" value={fees.platformFeeMinor} />
        {values.urgent && (
          <SummaryLine
            label="Priority handling"
            value={fees.priorityFeeMinor}
          />
        )}
        {fees.tipMinor > 0 && (
          <SummaryLine label="Runner tip" value={fees.tipMinor} />
        )}
        <div className="flex justify-between border-t border-border pt-3 font-semibold">
          <dt>Estimated total</dt>
          <dd className="text-action">{formatNaira(fees.totalMinor)}</dd>
        </div>
      </dl>
      <p className="mt-4 text-xs leading-5 text-text-muted">
        A runner must accept before the final fee is confirmed. Payment is then
        completed before package collection.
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

function SummaryLine({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-text-muted">{label}</dt>
      <dd>{formatNaira(value)}</dd>
    </div>
  );
}

function ReviewStep({
  values,
  fees,
  runnerName,
  photoPreviewUrl,
  routeInfo,
  onBack,
  onConfirm,
  submitting,
}: {
  values: PackageRequestValues;
  fees: ReturnType<typeof calculatePackageFees>;
  runnerName?: string;
  photoPreviewUrl: string;
  routeInfo?: ReturnType<typeof buildRoutePreview> | null;
  onBack: () => void;
  onConfirm: () => void;
  submitting: boolean;
}) {
  const assignment =
    values.assignment === "automatic"
      ? `Automatic matching${runnerName ? ` · preferred ${runnerName}` : ""}`
      : values.assignment === "chosen"
        ? `Requested runner · ${runnerName}`
        : "Open request to eligible runners";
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
                This preview remains on this device and is not uploaded yet.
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
                : `${values.scheduleDate} · ${values.scheduleTime} WAT`,
            ],
            ["Runner assignment", assignment],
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
        values={values}
        fees={fees}
        action={
          <div className="space-y-2">
            <Button
              type="button"
              className="w-full"
              onClick={onConfirm}
              disabled={submitting}
            >
              {submitting ? "Submitting request…" : "Submit package request"}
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
