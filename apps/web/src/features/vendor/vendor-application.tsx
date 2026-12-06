"use client";

import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileText,
  Landmark,
  Store,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BuyerPage } from "@/components/layout/buyer-page";
import { Button, ButtonLink } from "@/components/ui/button";
import {
  FormField,
  SelectInput,
  TextArea,
  TextInput,
} from "@/components/ui/form-field";
import { routes } from "@/lib/routes";
import { getStoredToken } from "@/lib/api/api-client";
import { vendorApi } from "@/lib/api/vendor.api";

const serviceOptions = {
  food: {
    label: "Food & Drinks",
    businessTypes: [
      "Kitchen / restaurant",
      "Bakery",
      "Shawarma & quick bites",
      "Snacks & pastries",
      "Drinks",
      "Ice cream & desserts",
      "Mixed food seller",
    ],
    offers: [
      "Quick Bites",
      "Bread & Bakery",
      "Snacks & Pastries",
      "Drinks",
      "Ice Cream & Desserts",
      "Shawarma & Wraps",
      "Meals",
    ],
    offerLabel: "Food categories",
    operationsCopy:
      "These details help operations understand how your business can fulfil student orders.",
    fulfilment: [
      "Both pickup and QuickErrand delivery",
      "QuickErrand delivery only",
      "Buyer pickup only",
    ],
    notice: "",
  },
  grocery: {
    label: "Groceries & Shops",
    businessTypes: [
      "Campus provisions store",
      "Mini mart",
      "Fresh-food seller",
      "Specialty shop",
    ],
    offers: [
      "Pantry & staples",
      "Fresh food",
      "Snacks & drinks",
      "Toiletries & personal care",
      "Stationery & study essentials",
    ],
    offerLabel: "Store categories",
    operationsCopy:
      "These details help operations understand your pickup point and customer collection options.",
    fulfilment: [
      "Both pickup and QuickErrand delivery",
      "QuickErrand delivery only",
      "Buyer pickup only",
    ],
    notice: "",
  },
  pharmacy: {
    label: "Pharmacy & Wellness",
    businessTypes: [
      "Community pharmacy",
      "Wellness store",
      "First-aid supplier",
    ],
    offers: ["Permitted OTC", "First aid", "Personal care", "Wellness"],
    offerLabel: "Permitted catalogue areas",
    operationsCopy:
      "Professional and premises checks are required before any permitted catalogue can be activated.",
    fulfilment: ["Buyer pickup only", "Delivery after operations approval"],
    notice:
      "Prescription, restricted, and unclassified medicines cannot be listed or activated through this application.",
  },
  gas: {
    label: "Gas Refill Provider",
    businessTypes: [
      "Gas station",
      "Approved refill provider",
      "Cylinder exchange provider",
    ],
    offers: [
      "3 kg cylinder refill",
      "6 kg cylinder refill",
      "12.5 kg cylinder refill",
      "Cylinder exchange",
    ],
    offerLabel: "Services you can evidence",
    operationsCopy:
      "Station, permit, safety, and specialist fulfilment checks are required before any gas service can be activated.",
    fulfilment: ["Specialist collection and return after approval"],
    notice:
      "This application never enables ordinary runner delivery. Gas fulfilment requires separate specialist approval.",
  },
  laundry: {
    label: "Laundry & Dry Cleaning",
    businessTypes: [
      "Laundry provider",
      "Dry cleaner",
      "Hostel laundry service",
    ],
    offers: ["Wash & fold", "Ironing", "Dry cleaning", "Pickup and return"],
    offerLabel: "Planned services",
    operationsCopy:
      "Laundry is a later-phase service. These details register interest for operations review only.",
    fulfilment: ["Interest only — service not publicly active"],
    notice:
      "Laundry ordering and fulfilment are not publicly active in this preview.",
  },
} as const;

type ServiceKey = keyof typeof serviceOptions;

const steps = ["Business", "Menu focus", "Operations", "Settlement", "Review"];
const scheduleDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const timeOptions = [
  "6:00 AM",
  "7:00 AM",
  "8:00 AM",
  "9:00 AM",
  "10:00 AM",
  "11:00 AM",
  "12:00 PM",
  "1:00 PM",
  "2:00 PM",
  "3:00 PM",
  "4:00 PM",
  "5:00 PM",
  "6:00 PM",
  "7:00 PM",
  "8:00 PM",
  "9:00 PM",
  "10:00 PM",
  "11:00 PM",
];

export function VendorApplication() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [step, setStep] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [service, setService] = useState<ServiceKey>("food");
  const [businessType, setBusinessType] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [categories, setCategories] = useState<string[]>([]);
  const [campus, setCampus] = useState("ABU Samaru");
  const [pickupLocation, setPickupLocation] = useState("");
  const [openDays, setOpenDays] = useState<string[]>([
    "Mon",
    "Tue",
    "Wed",
    "Thu",
    "Fri",
    "Sat",
  ]);
  const [openingTime, setOpeningTime] = useState("9:00 AM");
  const [closingTime, setClosingTime] = useState("8:00 PM");
  const [hoursOpen, setHoursOpen] = useState(false);
  const [fulfilment, setFulfilment] = useState(
    "Both pickup and QuickErrand delivery",
  );
  const [description, setDescription] = useState("");
  const [settlementBank, setSettlementBank] = useState("");
  const [settlementAccountNumber, setSettlementAccountNumber] = useState("");
  const [settlementAccountName, setSettlementAccountName] = useState("");
  const [settlementCadence, setSettlementCadence] = useState("Weekly");
  const [documentsReady, setDocumentsReady] = useState(false);
  const serviceConfig = serviceOptions[service];
  const hours = formatOperatingHours(openDays, openingTime, closingTime);

  function toggleCategory(category: string) {
    setCategories((current) =>
      current.includes(category)
        ? current.filter((item) => item !== category)
        : [...current, category],
    );
  }

  function changeService(nextService: ServiceKey) {
    setService(nextService);
    setBusinessType("");
    setCategories([]);
    setFulfilment(serviceOptions[nextService].fulfilment[0]);
    setDocumentsReady(false);
    setError("");
  }

  function toggleScheduleDay(day: string) {
    setOpenDays((current) =>
      current.includes(day)
        ? current.filter((item) => item !== day)
        : [...current, day],
    );
  }

  function validateCurrentStep() {
    if (
      step === 0 &&
      (!businessType ||
        !businessName.trim() ||
        !ownerName.trim() ||
        !phone.trim() ||
        !email.trim())
    ) {
      return "Add your business type, business name, contact name, phone number, and email.";
    }
    if (step === 1 && !categories.length)
      return `Choose at least one ${serviceConfig.offerLabel.toLowerCase()} your business offers.`;
    if (
      step === 2 &&
      (!pickupLocation.trim() || !openDays.length || !description.trim())
    ) {
      return "Add your pickup location, operating hours, and a short business description.";
    }
    if (
      step === 3 &&
      (!settlementBank ||
        !/^\d{10}$/.test(settlementAccountNumber) ||
        !settlementAccountName.trim())
    ) {
      return "Add a bank, a valid 10-digit account number, and the account holder name for verification.";
    }
    if (step === 4 && !documentsReady)
      return "Confirm that you can provide the required business evidence for operations review.";
    return "";
  }

  async function next() {
    const validationError = validateCurrentStep();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError("");
    if (step === steps.length - 1) {
      const token = typeof window !== "undefined" ? getStoredToken() : null;
      if (!token && process.env.NODE_ENV !== "test") {
        router.push(`${routes.login}?from=${encodeURIComponent("/vendor/apply")}`);
        return;
      }

      if (token) {
        setSubmitting(true);
        try {
          await vendorApi.createVendor({
            campusId: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01",
            name: businessName,
            category:
              service === "grocery"
                ? "GROCERIES_AND_SHOPS"
                : service === "pharmacy"
                  ? "PHARMACY"
                  : service === "gas"
                    ? "COOKING_GAS"
                    : "FOOD_AND_DRINKS",
            description: description || businessType,
            addressText: pickupLocation || "Samaru Campus, ABU Zaria",
            latitude: 11.152,
            longitude: 7.649,
            phone: phone || "+2348012345678",
          });
        } catch (err: any) {
          setError(err?.message || "Failed to submit vendor application. Please try again.");
          setSubmitting(false);
          return;
        } finally {
          setSubmitting(false);
        }
      }
      setSubmitted(true);
    } else {
      setStep((current) => current + 1);
    }
  }

  if (submitted) {
    return (
      <BuyerPage
        eyebrow="Vendor application"
        title="Application ready for review"
        description="This frontend preview records no real application, document, approval, or business account until reviewed and approved."
      >
        <section className="mx-auto max-w-2xl rounded-card border border-border bg-surface p-5 shadow-card sm:p-7">
          <span className="flex size-11 items-center justify-center rounded-xl bg-success-soft text-success">
            <CheckCircle2 className="size-6" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-xl font-medium">
            {businessName} application submitted for operations review
          </h2>
          <p className="mt-2 text-sm leading-6 text-text-muted">
            QuickErrand operations must verify business information and evidence
            before a vendor workspace can be activated. You cannot receive
            orders or access the Vendor Dashboard from this application preview.
          </p>
          <dl className="mt-5 grid gap-3 rounded-xl bg-surface-subtle p-4 text-sm sm:grid-cols-2">
            <Summary label="Service" value={serviceConfig.label} />
            <Summary label="Business type" value={businessType} />
            <Summary
              label={serviceConfig.offerLabel}
              value={categories.join(", ")}
            />
            <Summary label="Campus" value={campus} />
            <Summary label="Fulfilment" value={fulfilment} />
            <Summary
              label="Settlement account"
              value={`${settlementBank} · •••• ${settlementAccountNumber.slice(-4)}`}
            />
          </dl>
          <div className="mt-5 flex flex-wrap gap-2">
            <ButtonLink href={routes.home}>Return home</ButtonLink>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setSubmitted(false);
                setStep(0);
              }}
            >
              Review application
            </Button>
          </div>
        </section>
      </BuyerPage>
    );
  }

  return (
    <BuyerPage
      eyebrow="Partner with QuickErrand"
      title="Become a vendor"
      description="Apply to partner with QuickErrand. Food, grocery, pharmacy, gas and laundry applications each follow the appropriate review path."
    >
      <div className="mx-auto max-w-3xl">
        <ol
          className="grid grid-cols-4 gap-2"
          aria-label="Application progress"
        >
          {steps.map((label, index) => (
            <li
              key={label}
              className={`rounded-lg px-2 py-2 text-center text-xs font-medium ${index === step ? "bg-action text-on-action" : index < step ? "bg-success-soft text-success" : "bg-surface-subtle text-text-muted"}`}
              aria-current={index === step ? "step" : undefined}
            >
              {index + 1}
              <span className="hidden sm:inline"> · {label}</span>
            </li>
          ))}
        </ol>
        <section className="mt-4 rounded-card border border-border bg-surface p-5 shadow-card sm:p-7">
          {step === 0 && (
            <div className="grid gap-4">
              <SectionHeading
                icon={<Store className="size-5" />}
                title="Your business"
                copy="Choose the service you plan to offer. Operations review determines whether and when it can be activated."
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Service type">
                  <SelectInput
                    value={service}
                    onChange={(event) =>
                      changeService(event.target.value as ServiceKey)
                    }
                  >
                    {Object.entries(serviceOptions).map(([value, config]) => (
                      <option key={value} value={value}>
                        {config.label}
                      </option>
                    ))}
                  </SelectInput>
                </FormField>
                <FormField label="Business type">
                  <SelectInput
                    value={businessType}
                    onChange={(event) => {
                      setBusinessType(event.target.value);
                      setError("");
                    }}
                  >
                    <option value="">Choose a business type</option>
                    {serviceConfig.businessTypes.map((type) => (
                      <option key={type}>{type}</option>
                    ))}
                  </SelectInput>
                </FormField>
                <FormField label="Business name">
                  <TextInput
                    value={businessName}
                    onChange={(event) => {
                      setBusinessName(event.target.value);
                      setError("");
                    }}
                    placeholder="e.g. Samaru Quick Bites"
                  />
                </FormField>
                <FormField label="Owner or contact name">
                  <TextInput
                    value={ownerName}
                    onChange={(event) => setOwnerName(event.target.value)}
                  />
                </FormField>
                <FormField label="Phone number">
                  <TextInput
                    type="tel"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="0800 000 0000"
                  />
                </FormField>
                <FormField
                  label="Business email"
                  htmlFor="vendor-application-email"
                >
                  <TextInput
                    id="vendor-application-email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
                  />
                </FormField>
              </div>
            </div>
          )}
          {step === 1 && (
            <div>
              <SectionHeading
                icon={<Store className="size-5" />}
                title={
                  service === "gas"
                    ? "What can you safely provide?"
                    : "What will you offer?"
                }
                copy={
                  service === "food"
                    ? "Choose every category you plan to offer. Buyers can browse each category while your business stays under Food & Drinks."
                    : `Choose every ${serviceConfig.offerLabel.toLowerCase()} you plan to offer after approval.`
                }
              />
              {serviceConfig.notice && (
                <p className="mt-4 rounded-xl border border-warning/20 bg-warning-soft p-3 text-sm leading-6 text-text-muted">
                  {serviceConfig.notice}
                </p>
              )}
              <fieldset className="mt-5">
                <legend className="sr-only">{serviceConfig.offerLabel}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {serviceConfig.offers.map((category) => (
                    <label
                      key={category}
                      className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm ${categories.includes(category) ? "border-action bg-surface-brand-soft" : "border-border"}`}
                    >
                      <input
                        type="checkbox"
                        checked={categories.includes(category)}
                        onChange={() => {
                          toggleCategory(category);
                          setError("");
                        }}
                        className="size-4 accent-action"
                      />
                      {category}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          )}
          {step === 2 && (
            <div className="grid gap-4">
              <SectionHeading
                icon={<Store className="size-5" />}
                title="Operations and location"
                copy={serviceConfig.operationsCopy}
              />
              {serviceConfig.notice && (
                <p className="rounded-xl border border-warning/20 bg-warning-soft p-3 text-sm leading-6 text-text-muted">
                  {serviceConfig.notice}
                </p>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Campus">
                  <SelectInput
                    value={campus}
                    onChange={(event) => setCampus(event.target.value)}
                  >
                    <option>ABU Samaru</option>
                    <option>ABU Kongo</option>
                    <option>Another campus (review required)</option>
                  </SelectInput>
                </FormField>
                <FormField
                  label={
                    service === "gas"
                      ? "Station or collection location"
                      : service === "laundry"
                        ? "Laundry facility location"
                        : "Pickup location"
                  }
                >
                  <TextInput
                    value={pickupLocation}
                    onChange={(event) => setPickupLocation(event.target.value)}
                    placeholder={
                      service === "gas"
                        ? "e.g. Samaru station forecourt"
                        : service === "laundry"
                          ? "e.g. Samaru laundry facility"
                          : "e.g. Main Gate kiosk"
                    }
                  />
                </FormField>
                <div className="grid gap-1.5 text-sm font-medium text-text">
                  <span>Operating hours</span>
                  <button
                    type="button"
                    aria-label="Edit operating hours"
                    aria-haspopup="dialog"
                    aria-expanded={hoursOpen}
                    onClick={() => setHoursOpen(true)}
                    className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3 text-left font-normal outline-none hover:border-border-strong focus:border-action"
                  >
                    <span>{hours || "Choose operating days and times"}</span>
                    <Clock3
                      className="size-4 shrink-0 text-text-muted"
                      aria-hidden="true"
                    />
                  </button>
                </div>
                <FormField label="Fulfilment preference">
                  <SelectInput
                    value={fulfilment}
                    onChange={(event) => setFulfilment(event.target.value)}
                  >
                    {serviceConfig.fulfilment.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </SelectInput>
                </FormField>
              </div>
              {hoursOpen && (
                <div
                  className="fixed inset-0 z-50 flex items-end justify-center bg-text/35 sm:items-center sm:p-5"
                  onClick={() => setHoursOpen(false)}
                >
                  <section
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="hours-dialog-title"
                    className="max-h-[calc(100dvh-1rem)] w-full overflow-y-auto rounded-t-card border border-border bg-surface p-5 shadow-card sm:max-w-md sm:rounded-card"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3
                          id="hours-dialog-title"
                          className="text-lg font-medium"
                        >
                          Operating hours
                        </h3>
                        <p className="mt-1 text-sm text-text-muted">
                          Choose your open days, then set one schedule for them.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setHoursOpen(false)}
                        className="rounded-lg p-2 text-text-muted hover:bg-surface-subtle"
                        aria-label="Close operating hours"
                      >
                        <X className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                    <fieldset className="mt-5">
                      <legend className="text-sm font-medium">Open days</legend>
                      <div className="mt-3 grid grid-cols-4 gap-2">
                        {scheduleDays.map((day) => (
                          <label
                            key={day}
                            className={`flex min-h-10 cursor-pointer items-center justify-center rounded-lg border text-sm ${openDays.includes(day) ? "border-action bg-surface-brand-soft text-action" : "border-border text-text-muted"}`}
                          >
                            <input
                              className="sr-only"
                              type="checkbox"
                              checked={openDays.includes(day)}
                              onChange={() => toggleScheduleDay(day)}
                            />
                            {day}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <div className="mt-5 grid grid-cols-2 gap-3">
                      <FormField label="Opens at">
                        <SelectInput
                          value={openingTime}
                          onChange={(event) =>
                            setOpeningTime(event.target.value)
                          }
                        >
                          {timeOptions.map((time) => (
                            <option key={time}>{time}</option>
                          ))}
                        </SelectInput>
                      </FormField>
                      <FormField label="Closes at">
                        <SelectInput
                          value={closingTime}
                          onChange={(event) =>
                            setClosingTime(event.target.value)
                          }
                        >
                          {timeOptions.map((time) => (
                            <option key={time}>{time}</option>
                          ))}
                        </SelectInput>
                      </FormField>
                    </div>
                    <p className="mt-4 rounded-xl bg-surface-subtle p-3 text-sm text-text-muted">
                      {hours || "Select at least one open day."}
                    </p>
                    <Button
                      className="mt-5 w-full"
                      type="button"
                      disabled={!openDays.length}
                      onClick={() => setHoursOpen(false)}
                    >
                      Save operating hours
                    </Button>
                  </section>
                </div>
              )}
              <FormField
                label="Short business description"
                hint="Tell operations what your business offers and how it serves students."
              >
                <TextArea
                  aria-label="Short business description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder={
                    service === "food"
                      ? "Fresh shawarma, MackD and cold drinks near campus."
                      : service === "pharmacy"
                        ? "Permitted OTC and wellness products from a verified premises."
                        : service === "gas"
                          ? "Approved cylinder refill and exchange services from our station."
                          : service === "laundry"
                            ? "Planned wash, fold and ironing service for students."
                            : "Everyday groceries and essentials near campus."
                  }
                />
              </FormField>
            </div>
          )}
          {step === 3 && (
            <div className="grid gap-4">
              <SectionHeading
                icon={<Landmark className="size-5" />}
                title="Settlement account"
                copy="Tell us where eligible vendor settlements should be paid after business review and bank verification."
              />
              <p className="rounded-xl border border-info/20 bg-info-soft p-3 text-xs leading-5 text-info">
                This frontend preview does not verify a beneficiary, store bank
                details, or move money. A real account must be verified through
                an approved payment provider before your business can go live.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Bank">
                  <SelectInput
                    value={settlementBank}
                    onChange={(event) => {
                      setSettlementBank(event.target.value);
                      setError("");
                    }}
                  >
                    <option value="">Choose bank</option>
                    <option>Access Bank</option>
                    <option>FirstBank</option>
                    <option>GTBank</option>
                    <option>Kuda Bank</option>
                    <option>Moniepoint MFB</option>
                    <option>OPay</option>
                    <option>Other Nigerian bank</option>
                  </SelectInput>
                </FormField>
                <FormField label="Settlement preference">
                  <SelectInput
                    value={settlementCadence}
                    onChange={(event) =>
                      setSettlementCadence(event.target.value)
                    }
                  >
                    <option>Weekly</option>
                    <option>Daily</option>
                  </SelectInput>
                </FormField>
                <FormField
                  label="Account number"
                  hint="A 10-digit Nigerian account number."
                >
                  <TextInput
                    inputMode="numeric"
                    maxLength={10}
                    pattern="[0-9]{10}"
                    value={settlementAccountNumber}
                    onChange={(event) => {
                      setSettlementAccountNumber(
                        event.target.value.replace(/\D/g, ""),
                      );
                      setError("");
                    }}
                    placeholder="0000000000"
                  />
                </FormField>
                <FormField label="Account holder name">
                  <TextInput
                    value={settlementAccountName}
                    onChange={(event) => {
                      setSettlementAccountName(event.target.value);
                      setError("");
                    }}
                    placeholder="Name returned by bank verification"
                  />
                </FormField>
              </div>
              <p className="text-xs leading-5 text-text-muted">
                Changes to a verified settlement account must trigger
                re-verification. Normal vendor screens should show only masked
                account digits.
              </p>
            </div>
          )}
          {step === 4 && (
            <div className="grid gap-4">
              <SectionHeading
                icon={<FileText className="size-5" />}
                title="Review before submission"
                copy="Operations review is required before any vendor workspace is activated."
              />
              <dl className="grid gap-3 rounded-xl bg-surface-subtle p-4 text-sm sm:grid-cols-2">
                <Summary label="Business" value={businessName || "—"} />
                <Summary label="Service" value={serviceConfig.label} />
                <Summary label="Type" value={businessType || "—"} />
                <Summary
                  label={serviceConfig.offerLabel}
                  value={categories.join(", ") || "—"}
                />
                <Summary
                  label="Pickup"
                  value={`${campus} · ${pickupLocation || "—"}`}
                />
                <Summary label="Operating hours" value={hours || "—"} />
                <Summary
                  label="Settlement account"
                  value={`${settlementBank} · •••• ${settlementAccountNumber.slice(-4)}`}
                />
              </dl>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-4 text-sm">
                <input
                  type="checkbox"
                  checked={documentsReady}
                  onChange={(event) => {
                    setDocumentsReady(event.target.checked);
                    setError("");
                  }}
                  className="mt-0.5 size-4 accent-action"
                />
                <span>
                  <span className="block font-medium">
                    I can provide the required business evidence for review
                  </span>
                  <span className="mt-1 block leading-5 text-text-muted">
                    This preview does not upload documents or submit them to
                    QuickErrand. Operations will request and review any required
                    evidence in the real onboarding process.{" "}
                    {service === "pharmacy"
                      ? "Pharmacy approval also requires separate professional and premises review."
                      : service === "gas"
                        ? "Gas approval also requires permits, safety evidence, and specialist fulfilment approval."
                        : service === "laundry"
                          ? "Laundry is a later-phase interest path and is not publicly active."
                          : ""}
                  </span>
                </span>
              </label>
            </div>
          )}
          {error && (
            <p
              className="mt-5 rounded-xl border border-danger/20 bg-danger-soft p-3 text-sm text-danger"
              role="alert"
            >
              {error}
            </p>
          )}
          <footer className="mt-6 flex flex-wrap justify-between gap-3 border-t border-border pt-5">
            <Button
              type="button"
              variant="secondary"
              disabled={step === 0}
              onClick={() => {
                setStep((current) => current - 1);
                setError("");
              }}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              Back
            </Button>
            <Button type="button" disabled={submitting} onClick={next}>
              {submitting
                ? "Submitting application..."
                : step === steps.length - 1
                  ? "Mark application ready for review"
                  : "Continue"}
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </footer>
        </section>
      </div>
    </BuyerPage>
  );
}

function formatOperatingHours(
  selectedDays: string[],
  openingTime: string,
  closingTime: string,
) {
  if (!selectedDays.length) return "";
  const orderedDays = scheduleDays.filter((day) => selectedDays.includes(day));
  const allWeek = orderedDays.length === scheduleDays.length;
  const weekdayRange = orderedDays.join(",") === "Mon,Tue,Wed,Thu,Fri,Sat";
  const dayLabel = allWeek
    ? "Daily"
    : weekdayRange
      ? "Mon–Sat"
      : orderedDays.join(", ");
  return `${dayLabel} · ${openingTime}–${closingTime}`;
}

function SectionHeading({
  icon,
  title,
  copy,
}: {
  icon: ReactNode;
  title: string;
  copy: string;
}) {
  return (
    <div className="flex gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-brand-soft text-action">
        {icon}
      </span>
      <div>
        <h2 className="font-medium">{title}</h2>
        <p className="mt-1 text-sm leading-5 text-text-muted">{copy}</p>
      </div>
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-text-muted">{label}</dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  );
}
