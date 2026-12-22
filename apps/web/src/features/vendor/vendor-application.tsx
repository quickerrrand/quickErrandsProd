"use client";

import { CheckCircle2, ChevronLeft, ChevronRight, Clock3, FileText, Store, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BuyerPage } from "@/components/layout/buyer-page";
import { LocationPicker } from "@/components/maps/location-picker";
import { Button, ButtonLink } from "@/components/ui/button";
import { FormField, SelectInput, TextArea, TextInput } from "@/components/ui/form-field";
import { routes } from "@/lib/routes";
import { ApiError, getStoredToken, getStoredUser } from "@/lib/api/api-client";
import { campusApi, type CampusDto } from "@/lib/api/campus.api";
import { getServiceAvailability } from "@/lib/api/admin.api";
import { uploadPrivateFile } from "@/lib/api/private-upload.api";
import { vendorApi, type CreateVendorApplicationDto } from "@/lib/api/vendor.api";
import type { LocationDetails } from "@/lib/location";
import { hoursToServer, WEEK_DAYS } from "./vendor-state";

export const TERMS_VERSION = "2026-12";

const serviceOptions = {
  food: {
    label: "Food & Drinks",
    category: "FOOD_AND_DRINKS",
    businessTypes: ["Kitchen / restaurant", "Bakery", "Shawarma & quick bites", "Snacks & pastries", "Drinks", "Ice cream & desserts", "Mixed food seller"],
    offers: ["Quick Bites", "Bread & Bakery", "Snacks & Pastries", "Drinks", "Ice Cream & Desserts", "Shawarma & Wraps", "Meals"],
    offerLabel: "Food categories",
    fulfilment: ["Both pickup and QuickErrand delivery", "QuickErrand delivery only", "Buyer pickup only"],
    notice: "",
  },
  grocery: {
    label: "Groceries & Shops",
    category: "GROCERIES_AND_SHOPS",
    businessTypes: ["Campus provisions store", "Mini mart", "Fresh-food seller", "Specialty shop"],
    offers: ["Pantry & staples", "Fresh food", "Snacks & drinks", "Toiletries & personal care", "Stationery & study essentials"],
    offerLabel: "Store categories",
    fulfilment: ["Both pickup and QuickErrand delivery", "QuickErrand delivery only", "Buyer pickup only"],
    notice: "",
  },
  gas: {
    label: "Gas Refill Provider",
    category: "COOKING_GAS",
    businessTypes: ["Gas station", "Approved refill provider", "Cylinder exchange provider"],
    offers: ["3 kg cylinder refill", "6 kg cylinder refill", "12.5 kg cylinder refill", "Cylinder exchange"],
    offerLabel: "Services you can evidence",
    fulfilment: ["Specialist collection and return after approval"],
    notice: "Gas fulfilment never uses ordinary runners and needs separate safety approval before any order is accepted.",
  },
} as const satisfies Record<string, { category: CreateVendorApplicationDto["category"] } & Record<string, unknown>>;

type ServiceKey = keyof typeof serviceOptions;
type DocType = "CAC" | "NAFDAC" | "FOOD_PERMIT";
const DOC_LABELS: Record<DocType, string> = { CAC: "CAC registration (optional)", NAFDAC: "NAFDAC registration (optional)", FOOD_PERMIT: "Food handler / premises permit (optional)" };

const steps = ["Business", "Offer", "Operations", "Review"];
const scheduleDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const timeOptions = Array.from({ length: 18 }, (_, i) => `${String(i + 6).padStart(2, "0")}:00`);

export function VendorApplication() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [step, setStep] = useState(0);
  const [submitted, setSubmitted] = useState<{ hoursSaved: boolean } | null>(null);
  const [error, setError] = useState("");
  const [service, setService] = useState<ServiceKey>("food");
  const [gasEnabled, setGasEnabled] = useState(false);
  const [businessType, setBusinessType] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [phone] = useState(() => getStoredUser()?.phone ?? "");
  const [categories, setCategories] = useState<string[]>([]);
  const [campuses, setCampuses] = useState<CampusDto[] | null>(null);
  const [campusId, setCampusId] = useState("");
  const [location, setLocation] = useState<LocationDetails>({ address: "" });
  const [openDays, setOpenDays] = useState<string[]>(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
  const [openingTime, setOpeningTime] = useState("09:00");
  const [closingTime, setClosingTime] = useState("20:00");
  const [hoursOpen, setHoursOpen] = useState(false);
  const [fulfilment, setFulfilment] = useState<string>(serviceOptions.food.fulfilment[0]);
  const [description, setDescription] = useState("");
  const [documents, setDocuments] = useState<Partial<Record<DocType, File>>>({});
  const [consent, setConsent] = useState(false);
  const serviceConfig = serviceOptions[service];
  const hours = formatOperatingHours(openDays, openingTime, closingTime);

  useEffect(() => {
    campusApi
      .listCampuses()
      .then((list) => setCampuses(list.filter((c) => c.isActive)))
      .catch(() => setCampuses([]));
    getServiceAvailability()
      .then((list) => setGasEnabled(list.some((s) => s.serviceType === "COOKING_GAS" && s.enabled)))
      .catch(() => setGasEnabled(false));
  }, []);

  const availableServices = (Object.keys(serviceOptions) as ServiceKey[]).filter((k) => k !== "gas" || gasEnabled);

  function changeService(nextService: ServiceKey) {
    setService(nextService);
    setBusinessType("");
    setCategories([]);
    setFulfilment(serviceOptions[nextService].fulfilment[0]);
    setError("");
  }

  function validateCurrentStep() {
    if (step === 0 && (!businessType || !businessName.trim())) return "Add your business type and business name.";
    if (step === 0 && !phone) return "Add a phone number to your profile before applying.";
    if (step === 1 && !categories.length) return `Choose at least one ${serviceConfig.offerLabel.toLowerCase()} your business offers.`;
    if (step === 2 && (!campusId || !location.coordinates || !openDays.length || !description.trim()))
      return "Choose your campus, pick your location on the map, set operating hours and add a short description.";
    if (step === 3 && !consent) return "Accept the Terms and Privacy Policy to submit.";
    return "";
  }

  async function submit() {
    if (!getStoredToken()) {
      router.push(`${routes.login}?from=${encodeURIComponent(routes.vendor.apply)}`);
      return;
    }
    setSubmitting(true);
    try {
      const uploaded = await Promise.all(
        (Object.entries(documents) as [DocType, File][]).map(async ([type, file]) => ({ type, key: await uploadPrivateFile("VENDOR_DOCUMENT", file) })),
      );
      const vendor = await vendorApi.createVendor({
        campusId,
        name: businessName.trim(),
        category: serviceConfig.category,
        description: [description.trim(), `Type: ${businessType}.`, `Offers: ${categories.join(", ")}.`, `Fulfilment: ${fulfilment}.`].join(" "),
        addressText: location.landmark ? `${location.address} (${location.landmark})` : location.address,
        latitude: location.coordinates!.lat,
        longitude: location.coordinates!.lng,
        phone,
        acceptedTermsVersion: TERMS_VERSION,
        ...(uploaded.length ? { documents: uploaded } : {}),
      });
      const rows = WEEK_DAYS.map((day) => ({ day, enabled: openDays.includes(day.slice(0, 3)), open: openingTime, close: closingTime }));
      const hoursSaved = await vendorApi.setHours(vendor.id, hoursToServer(rows)).then(() => true, () => false);
      setSubmitted({ hoursSaved });
    } catch (err) {
      setError(err instanceof ApiError && err.message ? err.message : "Your application was not submitted. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function next() {
    const validationError = validateCurrentStep();
    setError(validationError);
    if (validationError) return;
    if (step === steps.length - 1) await submit();
    else setStep((current) => current + 1);
  }

  if (submitted) {
    return (
      <BuyerPage eyebrow="Vendor application" title="Application submitted" description="Operations will review your application before your business can receive orders.">
        <section className="mx-auto max-w-2xl rounded-card border border-border bg-surface p-5 shadow-card sm:p-7">
          <span className="flex size-11 items-center justify-center rounded-xl bg-success-soft text-success"><CheckCircle2 className="size-6" aria-hidden="true" /></span>
          <h2 className="mt-4 text-xl font-medium">{businessName} is awaiting review</h2>
          <p className="mt-2 text-sm leading-6 text-text-muted">
            You can set up your catalog now in the vendor workspace. Buyers will not see your business until operations approves it. Add your payout bank account in Settings after approval.
          </p>
          {!submitted.hoursSaved && <p className="mt-2 text-sm text-warning">Your opening hours were not saved. Set them in Availability.</p>}
          <div className="mt-5 flex flex-wrap gap-2">
            <ButtonLink href={routes.vendor.overview}>Go to vendor workspace</ButtonLink>
            <ButtonLink href={routes.home} variant="secondary">Return home</ButtonLink>
          </div>
        </section>
      </BuyerPage>
    );
  }

  const campusName = campuses?.find((c) => c.id === campusId)?.name ?? "—";

  return (
    <BuyerPage eyebrow="Partner with QuickErrand" title="Become a vendor" description="Apply to sell to students. Operations reviews every application before your business goes live.">
      <div className="mx-auto max-w-3xl">
        <ol className="grid grid-cols-4 gap-2" aria-label="Application progress">
          {steps.map((label, index) => (
            <li key={label} className={`rounded-lg px-2 py-2 text-center text-xs font-medium ${index === step ? "bg-action text-on-action" : index < step ? "bg-success-soft text-success" : "bg-surface-subtle text-text-muted"}`} aria-current={index === step ? "step" : undefined}>
              {index + 1}<span className="hidden sm:inline"> · {label}</span>
            </li>
          ))}
        </ol>
        <section className="mt-4 rounded-card border border-border bg-surface p-5 shadow-card sm:p-7">
          {step === 0 && (
            <div className="grid gap-4">
              <SectionHeading icon={<Store className="size-5" />} title="Your business" copy="Choose the service you plan to offer." />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Service type">
                  <SelectInput value={service} onChange={(e) => changeService(e.target.value as ServiceKey)}>
                    {availableServices.map((value) => <option key={value} value={value}>{serviceOptions[value].label}</option>)}
                  </SelectInput>
                </FormField>
                <FormField label="Business type">
                  <SelectInput value={businessType} onChange={(e) => { setBusinessType(e.target.value); setError(""); }}>
                    <option value="">Choose a business type</option>
                    {serviceConfig.businessTypes.map((type) => <option key={type}>{type}</option>)}
                  </SelectInput>
                </FormField>
                <FormField label="Business name">
                  <TextInput value={businessName} onChange={(e) => { setBusinessName(e.target.value); setError(""); }} placeholder="e.g. Samaru Quick Bites" />
                </FormField>
                <FormField label="Phone number" hint="From your profile. Update it in your profile if it is wrong.">
                  <TextInput type="tel" value={phone || "—"} readOnly />
                </FormField>
              </div>
              <p className="text-xs text-text-muted">Laundry partners and other services will open later.</p>
            </div>
          )}
          {step === 1 && (
            <div>
              <SectionHeading icon={<Store className="size-5" />} title="What will you offer?" copy={`Choose every ${serviceConfig.offerLabel.toLowerCase()} you plan to offer.`} />
              {serviceConfig.notice && <p className="mt-4 rounded-xl border border-warning/20 bg-warning-soft p-3 text-sm leading-6 text-text-muted">{serviceConfig.notice}</p>}
              <fieldset className="mt-5">
                <legend className="sr-only">{serviceConfig.offerLabel}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {serviceConfig.offers.map((category) => (
                    <label key={category} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm ${categories.includes(category) ? "border-action bg-surface-brand-soft" : "border-border"}`}>
                      <input type="checkbox" checked={categories.includes(category)} onChange={() => { setCategories((c) => (c.includes(category) ? c.filter((x) => x !== category) : [...c, category])); setError(""); }} className="size-4 accent-action" />
                      {category}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          )}
          {step === 2 && (
            <div className="grid gap-4">
              <SectionHeading icon={<Store className="size-5" />} title="Operations and location" copy="Where buyers or runners collect orders, and when you are open." />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Campus">
                  <SelectInput value={campusId} onChange={(e) => setCampusId(e.target.value)}>
                    <option value="">{campuses === null ? "Loading campuses…" : campuses.length ? "Choose your campus" : "No campuses available"}</option>
                    {(campuses ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </SelectInput>
                </FormField>
                <div className="grid gap-1.5 text-sm font-medium text-text">
                  <span>Operating hours (WAT)</span>
                  <button type="button" aria-label="Edit operating hours" aria-haspopup="dialog" aria-expanded={hoursOpen} onClick={() => setHoursOpen(true)} className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3 text-left font-normal hover:border-border-strong focus:border-action">
                    <span>{hours || "Choose operating days and times"}</span>
                    <Clock3 className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                  </button>
                </div>
                <FormField label="Fulfilment preference">
                  <SelectInput value={fulfilment} onChange={(e) => setFulfilment(e.target.value)}>
                    {serviceConfig.fulfilment.map((option) => <option key={option}>{option}</option>)}
                  </SelectInput>
                </FormField>
              </div>
              <LocationPicker label="Business location" value={location} onChange={setLocation} pinType="pickup" required />
              {hoursOpen && (
                <div className="fixed inset-0 z-50 flex items-end justify-center bg-text/35 sm:items-center sm:p-5" onClick={() => setHoursOpen(false)}>
                  <section role="dialog" aria-modal="true" aria-labelledby="hours-dialog-title" className="max-h-[calc(100dvh-1rem)] w-full overflow-y-auto rounded-t-card border border-border bg-surface p-5 shadow-card sm:max-w-md sm:rounded-card" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 id="hours-dialog-title" className="text-lg font-medium">Operating hours</h3>
                        <p className="mt-1 text-sm text-text-muted">Choose your open days, then set one schedule (West Africa Time).</p>
                      </div>
                      <button type="button" onClick={() => setHoursOpen(false)} className="rounded-lg p-2 text-text-muted hover:bg-surface-subtle" aria-label="Close operating hours"><X className="size-4" aria-hidden="true" /></button>
                    </div>
                    <fieldset className="mt-5">
                      <legend className="text-sm font-medium">Open days</legend>
                      <div className="mt-3 grid grid-cols-4 gap-2">
                        {scheduleDays.map((day) => (
                          <label key={day} className={`flex min-h-10 cursor-pointer items-center justify-center rounded-lg border text-sm ${openDays.includes(day) ? "border-action bg-surface-brand-soft text-action" : "border-border text-text-muted"}`}>
                            <input className="sr-only" type="checkbox" checked={openDays.includes(day)} onChange={() => setOpenDays((c) => (c.includes(day) ? c.filter((x) => x !== day) : [...c, day]))} />
                            {day}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <div className="mt-5 grid grid-cols-2 gap-3">
                      <FormField label="Opens at"><SelectInput value={openingTime} onChange={(e) => setOpeningTime(e.target.value)}>{timeOptions.map((t) => <option key={t}>{t}</option>)}</SelectInput></FormField>
                      <FormField label="Closes at"><SelectInput value={closingTime} onChange={(e) => setClosingTime(e.target.value)}>{timeOptions.map((t) => <option key={t}>{t}</option>)}</SelectInput></FormField>
                    </div>
                    <p className="mt-4 rounded-xl bg-surface-subtle p-3 text-sm text-text-muted">{hours || "Select at least one open day."}</p>
                    <Button className="mt-5 w-full" type="button" disabled={!openDays.length} onClick={() => setHoursOpen(false)}>Save operating hours</Button>
                  </section>
                </div>
              )}
              <FormField label="Short business description" hint="What you offer and how you serve students.">
                <TextArea aria-label="Short business description" value={description} onChange={(e) => setDescription(e.target.value)} />
              </FormField>
            </div>
          )}
          {step === 3 && (
            <div className="grid gap-4">
              <SectionHeading icon={<FileText className="size-5" />} title="Documents and review" copy="Documents are optional now; operations may request them during review. Files are stored privately." />
              <div className="grid gap-3">
                {(Object.keys(DOC_LABELS) as DocType[]).map((type) => (
                  <label key={type} className="grid gap-1 text-sm">
                    <span className="font-medium">{DOC_LABELS[type]}</span>
                    <input type="file" accept="application/pdf,image/*" onChange={(e) => setDocuments((d) => { const next = { ...d }; const file = e.target.files?.[0]; if (file) next[type] = file; else delete next[type]; return next; })} className="text-xs" />
                  </label>
                ))}
              </div>
              <dl className="grid gap-3 rounded-xl bg-surface-subtle p-4 text-sm sm:grid-cols-2">
                <Summary label="Business" value={businessName || "—"} />
                <Summary label="Service" value={serviceConfig.label} />
                <Summary label="Type" value={businessType || "—"} />
                <Summary label={serviceConfig.offerLabel} value={categories.join(", ") || "—"} />
                <Summary label="Location" value={`${campusName} · ${location.landmark || location.address || "—"}`} />
                <Summary label="Operating hours" value={hours || "—"} />
              </dl>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-4 text-sm">
                <input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); setError(""); }} className="mt-0.5 size-4 accent-action" />
                <span>
                  I agree to the <Link href={routes.terms} className="text-action underline" target="_blank">Terms of Service</Link> and{" "}
                  <Link href={routes.privacy} className="text-action underline" target="_blank">Privacy Policy</Link>, and confirm the details above are accurate.
                </span>
              </label>
            </div>
          )}
          {error && <p className="mt-5 rounded-xl border border-danger/20 bg-danger-soft p-3 text-sm text-danger" role="alert">{error}</p>}
          <footer className="mt-6 flex flex-wrap justify-between gap-3 border-t border-border pt-5">
            <Button type="button" variant="secondary" disabled={step === 0 || submitting} onClick={() => { setStep((c) => c - 1); setError(""); }}>
              <ChevronLeft className="size-4" aria-hidden="true" />Back
            </Button>
            <Button type="button" disabled={submitting} onClick={next}>
              {submitting ? "Submitting application…" : step === steps.length - 1 ? "Submit application" : "Continue"}
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </footer>
        </section>
      </div>
    </BuyerPage>
  );
}

function formatOperatingHours(selectedDays: string[], openingTime: string, closingTime: string) {
  if (!selectedDays.length) return "";
  const orderedDays = scheduleDays.filter((day) => selectedDays.includes(day));
  const dayLabel = orderedDays.length === scheduleDays.length ? "Daily" : orderedDays.join(",") === "Mon,Tue,Wed,Thu,Fri,Sat" ? "Mon–Sat" : orderedDays.join(", ");
  return `${dayLabel} · ${openingTime}–${closingTime}`;
}

function SectionHeading({ icon, title, copy }: { icon: ReactNode; title: string; copy: string }) {
  return (
    <div className="flex gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-brand-soft text-action">{icon}</span>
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
