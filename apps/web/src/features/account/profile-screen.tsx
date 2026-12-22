"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bike,
  ChevronRight,
  ClipboardList,
  Copy,
  Download,
  FileText,
  LifeBuoy,
  LockKeyhole,
  LogOut,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  Star,
  Trash2,
  WalletCards,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { BuyerPage } from "@/components/layout/buyer-page";
import { ErrorState, Skeleton } from "@/components/ui/async-states";
import { Button, ButtonLink } from "@/components/ui/button";
import { FormField, SelectInput, TextInput } from "@/components/ui/form-field";
import { LocationPicker } from "@/components/maps/location-picker";
import { useSession } from "@/features/session/session-provider";
import { useCampus } from "@/hooks/use-campus";
import { useSavedAddresses } from "@/hooks/use-saved-addresses";
import { authApi } from "@/lib/api/auth.api";
import { campusApi, type SavedAddressDto } from "@/lib/api/campus.api";
import { apiErrorMessage } from "@/lib/api/error-message";
import { runnerApi, type OnboardRunnerInputDto } from "@/lib/api/runner.api";
import { uploadsApi } from "@/lib/api/uploads.api";
import type { LocationDetails } from "@/lib/location/types";
import { isNigerianMobile } from "@/lib/phone";
import { routes } from "@/lib/routes";

type Panel = "address" | "privacy" | "runner" | "phone" | "email" | null;
type Notice = { tone: "success" | "danger"; text: string } | null;

export function ProfileScreen() {
  const router = useRouter();
  const { user, refresh } = useSession();
  const { campus } = useCampus();
  const { addresses, error: addressError, reload } = useSavedAddresses(Boolean(user));
  const [panel, setPanel] = useState<Panel>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [editing, setEditing] = useState<SavedAddressDto | null>(null);
  const [editingName, setEditingName] = useState(false);
  const isRunner = user?.roles.includes("RUNNER") ?? false;

  async function removeAddress(id: string, label: string) {
    setBusyId(id);
    try {
      await campusApi.deleteSavedAddress(id);
      reload();
      setNotice({ tone: "success", text: `${label} removed from saved places.` });
    } catch (caught) {
      setNotice({ tone: "danger", text: apiErrorMessage(caught, {}, `We couldn’t remove ${label}. Please try again.`) });
    } finally {
      setBusyId(null);
    }
  }

  async function makeDefault(id: string, label: string) {
    setBusyId(id);
    try {
      await campusApi.setDefaultSavedAddress(id);
      reload();
      setNotice({ tone: "success", text: `${label} is now your default place.` });
    } catch (caught) {
      setNotice({ tone: "danger", text: apiErrorMessage(caught, {}, `We couldn’t make ${label} your default. Please try again.`) });
    } finally {
      setBusyId(null);
    }
  }

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    // authApi.logout clears the session even if the request fails; the buyer provider wipes local data on sign-out.
    await authApi.logout().catch(() => undefined);
    router.push(routes.login);
  }

  return (
    <BuyerPage eyebrow="Account" title="Profile" description="Your details, saved places, privacy controls and account settings.">
      {notice && (
        <div
          role={notice.tone === "danger" ? "alert" : "status"}
          className={`mb-5 flex items-center justify-between gap-4 rounded-xl px-4 py-3 text-sm ${notice.tone === "danger" ? "bg-danger-soft text-danger" : "bg-success-soft text-success"}`}
        >
          <span>{notice.text}</span>
          <button type="button" className="rounded p-1 hover:bg-surface" onClick={() => setNotice(null)} aria-label="Dismiss message">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(330px,.95fr)]">
        <div className="space-y-5">
          <section className="rounded-card border border-border bg-surface p-5 sm:p-6" aria-label="Your details">
            {user ? (
              <>
                {editingName ? (
                  <NameForm
                    initial={user.fullName}
                    cancel={() => setEditingName(false)}
                    saved={async () => {
                      await refresh();
                      setEditingName(false);
                      setNotice({ tone: "success", text: "Name updated." });
                    }}
                  />
                ) : (
                  <div className="flex items-center gap-2">
                    <h2 className="text-xl font-semibold">{user.fullName}</h2>
                    <button
                      type="button"
                      className="grid min-h-11 min-w-11 place-items-center rounded-lg text-action hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                      onClick={() => setEditingName(true)}
                      aria-label="Edit name"
                    >
                      <Pencil className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
                <dl className="mt-2 grid gap-1 text-sm text-text-muted">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <dt className="sr-only">Email</dt>
                    <dd>{user.email}</dd>
                    <dd>
                      <button type="button" className="min-h-11 rounded-lg px-2 text-action underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" onClick={() => setPanel("email")}>
                        Change email
                      </button>
                    </dd>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2">
                    <dt className="sr-only">Phone</dt>
                    <dd>
                      {user.phone} · {(user.phoneVerified ?? Boolean(user.phoneVerifiedAt)) ? <span className="text-success">Verified</span> : <span className="text-warning">Not verified</span>}
                    </dd>
                    <dd>
                      <button type="button" className="min-h-11 rounded-lg px-2 text-action underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" onClick={() => setPanel("phone")}>
                        Change phone
                      </button>
                    </dd>
                  </div>
                  {campus && (
                    <div className="flex items-center gap-1.5"><dt className="sr-only">Campus</dt><MapPin className="size-4" aria-hidden="true" /><dd>{campus.name}</dd></div>
                  )}
                </dl>
              </>
            ) : (
              <Skeleton className="h-16 w-2/3" />
            )}
          </section>

          <section className="rounded-card border border-border bg-surface p-5 sm:p-6" aria-labelledby="places-title">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 id="places-title" className="font-semibold">Saved places</h2>
                <p className="mt-1 text-sm text-text-muted">Pick one at checkout for faster ordering.</p>
              </div>
              <Button className="shrink-0" onClick={() => setPanel("address")}>
                <Plus className="size-4" aria-hidden="true" /> Add place
              </Button>
            </div>
            <div className="mt-5">
              {addressError ? (
                <ErrorState title="We couldn’t load your saved places" retry={reload} />
              ) : !addresses ? (
                <Skeleton className="h-14 w-full" />
              ) : addresses.length === 0 ? (
                <p className="text-sm text-text-muted">No saved places yet.</p>
              ) : (
                <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                  {addresses.map((address) => (
                    <li key={address.id} className="flex items-center gap-3 p-4">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">
                          {address.label}
                          {address.isDefault && <span className="ml-2 rounded-full bg-success-soft px-2 py-0.5 text-xs text-success">Default</span>}
                        </p>
                        <p className="mt-1 text-sm text-text-muted">{[address.landmark, address.addressText].filter(Boolean).join(" · ")}</p>
                      </div>
                      {!address.isDefault && (
                        <Button variant="secondary" disabled={busyId === address.id} onClick={() => void makeDefault(address.id, address.label)} aria-label={`Make ${address.label} default`}>
                          <Star className="size-4" aria-hidden="true" /> Make default
                        </Button>
                      )}
                      <button
                        type="button"
                        className="grid min-h-11 min-w-11 place-items-center rounded-lg text-action hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
                        disabled={busyId === address.id}
                        onClick={() => setEditing(address)}
                        aria-label={`Edit ${address.label}`}
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="grid min-h-11 min-w-11 place-items-center rounded-lg text-danger hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
                        disabled={busyId === address.id}
                        onClick={() => void removeAddress(address.id, address.label)}
                        aria-label={`Delete ${address.label}`}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <h2 className="font-semibold">Earn as a runner</h2>
              <p className="mt-1 text-sm text-text-muted">Complete errands around campus once your application is approved.</p>
            </div>
            {isRunner ? (
              <ButtonLink variant="secondary" href={routes.runner.dashboard}>Switch to runner <ChevronRight className="size-4" aria-hidden="true" /></ButtonLink>
            ) : (
              <Button variant="secondary" onClick={() => setPanel("runner")}>Apply to be a runner <ChevronRight className="size-4" aria-hidden="true" /></Button>
            )}
          </section>

          <section className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <h2 className="font-semibold">Grow as a vendor</h2>
              <p className="mt-1 text-sm text-text-muted">Apply to sell food, groceries and more on campus.</p>
            </div>
            <ButtonLink variant="secondary" href={routes.vendor.apply}>Become a vendor <ChevronRight className="size-4" aria-hidden="true" /></ButtonLink>
          </section>
        </div>

        <div className="space-y-5">
          <SettingsGroup title="Account">
            <SettingsRow icon={<LockKeyhole className="size-5" />} title="Privacy & security" description="Download your data or delete your account" onClick={() => setPanel("privacy")} />
            <SettingsLink icon={<ClipboardList className="size-5" />} title="Orders" description="Current and past requests" href={routes.orders} />
            <SettingsLink icon={<WalletCards className="size-5" />} title="Wallet" description="Payments and refund history" href={routes.wallet} />
          </SettingsGroup>
          <SettingsGroup title="Help & legal">
            <SettingsLink icon={<MessageCircle className="size-5" />} title="Messages" description="Order and store conversations" href={routes.messages} />
            <SettingsLink icon={<LifeBuoy className="size-5" />} title="Report an issue" description="Safety, payment or delivery problem" href={`${routes.messages}?conversation=support`} />
            <SettingsLink icon={<FileText className="size-5" />} title="Terms of Service" description="Draft, pending legal review" href={routes.terms} />
            <SettingsLink icon={<FileText className="size-5" />} title="Privacy Policy" description="Draft, pending legal review" href={routes.privacy} />
          </SettingsGroup>
          <button
            type="button"
            disabled={loggingOut}
            className="flex min-h-14 w-full items-center gap-3 rounded-card border border-border bg-surface px-5 text-left text-danger hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
            onClick={() => void logout()}
          >
            <LogOut className="size-5" aria-hidden="true" />
            <span className="text-sm font-medium">{loggingOut ? "Logging out…" : "Log out"}</span>
          </button>
        </div>
      </div>

      {panel === "address" && (
        <AddressDialog
          close={() => setPanel(null)}
          isFirst={(addresses?.length ?? 0) === 0}
          campusId={campus?.id}
          saved={(label) => {
            setPanel(null);
            reload();
            setNotice({ tone: "success", text: `${label} saved.` });
          }}
        />
      )}
      {editing && (
        <EditAddressDialog
          address={editing}
          close={() => setEditing(null)}
          saved={(label) => {
            setEditing(null);
            reload();
            setNotice({ tone: "success", text: `${label} updated.` });
          }}
        />
      )}
      {panel === "phone" && (
        <PhoneChangeDialog
          currentPhone={user?.phone ?? ""}
          close={() => setPanel(null)}
          changed={async () => {
            setPanel(null);
            await refresh();
            setNotice({ tone: "success", text: "Phone number changed. Other devices were signed out." });
          }}
        />
      )}
      {panel === "email" && (
        <EmailChangeDialog
          close={() => setPanel(null)}
          changed={async () => {
            setPanel(null);
            await refresh();
            setNotice({ tone: "success", text: "Email confirmed. Receipts will go to your new address." });
          }}
        />
      )}
      {panel === "privacy" && <PrivacyDialog close={() => setPanel(null)} onDeleted={() => router.push(routes.welcome)} />}
      {panel === "runner" && (
        <RunnerApplicationDialog
          campusId={campus?.id}
          close={() => setPanel(null)}
          submitted={() => {
            setPanel(null);
            setNotice({ tone: "success", text: "Application submitted. We’ll notify you after review. You can’t take jobs until you’re approved." });
          }}
        />
      )}
    </BuyerPage>
  );
}

function AddressDialog({ close, saved, isFirst, campusId }: { close: () => void; saved: (label: string) => void; isFirst: boolean; campusId?: string }) {
  const [label, setLabel] = useState("");
  const [location, setLocation] = useState<LocationDetails>({ address: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!label.trim()) return setError("Give this place a label, such as Hostel.");
    // Coordinates come only from the picker; we never invent a location.
    if (!location.coordinates) return setError("Pick the location from the campus list or map.");
    setSaving(true);
    setError("");
    try {
      await campusApi.createSavedAddress({
        label: label.trim(),
        campusId,
        addressText: location.address,
        landmark: location.landmark,
        deliveryInstructions: location.instructions,
        latitude: location.coordinates.lat,
        longitude: location.coordinates.lng,
        isDefault: isFirst,
      });
      saved(label.trim());
    } catch (caught) {
      setError(apiErrorMessage(caught, {}, "We couldn’t save this place. Please try again."));
      setSaving(false);
    }
  }

  return (
    <Dialog title="Add saved place" close={close}>
      <form className="grid gap-4" onSubmit={submit} noValidate>
        <FormField label="Label">
          <TextInput value={label} maxLength={40} onChange={(event) => setLabel(event.target.value)} placeholder="e.g. Hostel" required />
        </FormField>
        <LocationPicker label="Location" value={location} onChange={setLocation} required />
        {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</p>}
        <DialogActions close={close} label={saving ? "Saving…" : "Save place"} disabled={saving} />
      </form>
    </Dialog>
  );
}

function NameForm({ initial, cancel, saved }: { initial: string; cancel: () => void; saved: () => Promise<void> }) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!name.trim()) return setError("Enter your full name.");
    setSaving(true);
    setError("");
    try {
      await authApi.updateProfile(name.trim());
      await saved();
    } catch (caught) {
      setError(apiErrorMessage(caught, {}, "We couldn’t update your name. Please try again."));
      setSaving(false);
    }
  }

  return (
    <form className="grid gap-3" onSubmit={submit} noValidate>
      <FormField label="Full name" error={error || undefined}>
        <TextInput value={name} maxLength={120} autoComplete="name" onChange={(event) => setName(event.target.value)} required />
      </FormField>
      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={cancel}>Cancel</Button>
        <Button type="submit" disabled={saving} aria-busy={saving}>{saving ? "Saving…" : "Save name"}</Button>
      </div>
    </form>
  );
}

function EditAddressDialog({ address, close, saved }: { address: SavedAddressDto; close: () => void; saved: (label: string) => void }) {
  const original = { lat: Number(address.latitude), lng: Number(address.longitude) };
  const [label, setLabel] = useState(address.label);
  const [addressText, setAddressText] = useState(address.addressText);
  const [accessNotes, setAccessNotes] = useState(address.accessNotes ?? "");
  const [location, setLocation] = useState<LocationDetails>({
    address: address.addressText,
    landmark: address.landmark,
    coordinates: Number.isFinite(original.lat) && Number.isFinite(original.lng) ? original : undefined,
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!label.trim()) return setError("Give this place a label, such as Hostel.");
    if (!addressText.trim()) return setError("Add the address or room details.");
    const moved = location.coordinates && (location.coordinates.lat !== original.lat || location.coordinates.lng !== original.lng);
    setSaving(true);
    setError("");
    try {
      await campusApi.updateSavedAddress(address.id, {
        label: label.trim(),
        addressText: addressText.trim(),
        accessNotes: accessNotes.trim(),
        // Coordinates come only from the picker and are sent only when the pin moved.
        ...(moved && location.coordinates ? { latitude: location.coordinates.lat, longitude: location.coordinates.lng } : {}),
      });
      saved(label.trim());
    } catch (caught) {
      setError(apiErrorMessage(caught, {}, "We couldn’t update this place. Please try again."));
      setSaving(false);
    }
  }

  return (
    <Dialog title={`Edit ${address.label}`} close={close}>
      <form className="grid gap-4" onSubmit={submit} noValidate>
        <FormField label="Label">
          <TextInput value={label} maxLength={40} onChange={(event) => setLabel(event.target.value)} required />
        </FormField>
        <FormField label="Address">
          <TextInput value={addressText} maxLength={500} onChange={(event) => setAddressText(event.target.value)} required />
        </FormField>
        <FormField label="Access notes" hint="Gate, floor or anything a runner needs to find you.">
          <TextInput value={accessNotes} maxLength={500} onChange={(event) => setAccessNotes(event.target.value)} />
        </FormField>
        <LocationPicker label="Pin on map" value={location} onChange={setLocation} />
        {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</p>}
        <DialogActions close={close} label={saving ? "Saving…" : "Save changes"} disabled={saving} />
      </form>
    </Dialog>
  );
}

function PhoneChangeDialog({ currentPhone, close, changed }: { currentPhone: string; close: () => void; changed: () => Promise<void> }) {
  const [step, setStep] = useState<"number" | "code">("number");
  const [newPhone, setNewPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    if (busy) return;
    if (!isNigerianMobile(newPhone)) return setError("Enter a Nigerian mobile number, such as 0803 123 4567.");
    if (newPhone.replace(/\D/g, "").slice(-10) === currentPhone.replace(/\D/g, "").slice(-10)) return setError("That is already your phone number.");
    setBusy(true);
    setError("");
    try {
      await authApi.requestPhoneChangeOtp(newPhone.trim());
      setStep("code");
    } catch (caught) {
      setError(apiErrorMessage(caught, { 409: "That phone number is already used by another account.", 429: "Too many attempts. Wait a few minutes and try again." }, "We couldn’t send a code to that number."));
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!/^\d{6}$/.test(code)) return setError("Enter the 6-digit code we sent by SMS.");
    if (!password) return setError("Enter your current password.");
    setBusy(true);
    setError("");
    try {
      await authApi.verifyPhoneChange(newPhone.trim(), code, password);
      await changed();
    } catch (caught) {
      setError(apiErrorMessage(caught, { 400: "That code is wrong or has expired.", 401: "Your password is incorrect.", 409: "That phone number is already used by another account.", 429: "Too many attempts. Wait a few minutes and try again." }));
      setBusy(false);
    }
  }

  return (
    <Dialog title="Change phone number" close={close}>
      {step === "number" ? (
        <form className="grid gap-4" onSubmit={sendCode} noValidate>
          <p className="text-sm text-text-muted">We’ll text a code to the new number to confirm it’s yours.</p>
          <FormField label="New phone number" error={error || undefined}>
            <TextInput type="tel" inputMode="tel" autoComplete="tel" value={newPhone} maxLength={20} onChange={(event) => setNewPhone(event.target.value)} required />
          </FormField>
          <DialogActions close={close} label={busy ? "Sending…" : "Send code"} disabled={busy} />
        </form>
      ) : (
        <form className="grid gap-4" onSubmit={verify} noValidate>
          <p role="status" className="text-sm text-text-muted">We sent a 6-digit code to {newPhone}. It expires in 10 minutes.</p>
          <FormField label="Code">
            <TextInput inputMode="numeric" autoComplete="one-time-code" value={code} maxLength={6} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} required />
          </FormField>
          <FormField label="Current password" hint="Changing your number signs you out on other devices.">
            <TextInput type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          </FormField>
          {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</p>}
          <button type="button" className="justify-self-start text-sm text-action underline" disabled={busy} onClick={() => void sendCode()}>Send a new code</button>
          <DialogActions close={close} label={busy ? "Confirming…" : "Change number"} disabled={busy} />
        </form>
      )}
    </Dialog>
  );
}

function EmailChangeDialog({ close, changed }: { close: () => void; changed: () => Promise<void> }) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    if (busy) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter a valid email address.");
    setBusy(true);
    setError("");
    try {
      await authApi.requestEmailChange(email.trim());
      setStep("code");
    } catch (caught) {
      setError(apiErrorMessage(caught, { 409: "That email is already used by another account.", 429: "Too many attempts. Wait a few minutes and try again." }, "We couldn’t send a code to that email."));
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!/^\d{6}$/.test(code)) return setError("Enter the 6-digit code from the email.");
    setBusy(true);
    setError("");
    try {
      await authApi.verifyEmail(code);
      await changed();
    } catch (caught) {
      setError(apiErrorMessage(caught, { 400: "That code is wrong or has expired.", 409: "That email is already used by another account.", 429: "Too many attempts. Wait a few minutes and try again." }));
      setBusy(false);
    }
  }

  return (
    <Dialog title="Change email" close={close}>
      {step === "email" ? (
        <form className="grid gap-4" onSubmit={sendCode} noValidate>
          <p className="text-sm text-text-muted">We’ll email a code to confirm the new address. Your current email stays until you confirm.</p>
          <FormField label="New email" error={error || undefined}>
            <TextInput type="email" autoComplete="email" value={email} maxLength={255} onChange={(event) => setEmail(event.target.value)} required />
          </FormField>
          <DialogActions close={close} label={busy ? "Sending…" : "Send code"} disabled={busy} />
        </form>
      ) : (
        <form className="grid gap-4" onSubmit={verify} noValidate>
          <p role="status" className="text-sm text-text-muted">We sent a 6-digit code to {email}. It expires in 10 minutes.</p>
          <FormField label="Code" error={error || undefined}>
            <TextInput inputMode="numeric" autoComplete="one-time-code" value={code} maxLength={6} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} required />
          </FormField>
          <button type="button" className="justify-self-start text-sm text-action underline" disabled={busy} onClick={() => void sendCode()}>Send a new code</button>
          <DialogActions close={close} label={busy ? "Confirming…" : "Confirm email"} disabled={busy} />
        </form>
      )}
    </Dialog>
  );
}

function PrivacyDialog({ close, onDeleted }: { close: () => void; onDeleted: () => void }) {
  const [exported, setExported] = useState("");
  const [exportError, setExportError] = useState("");
  const [copied, setCopied] = useState(false);
  const [password, setPassword] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [busy, setBusy] = useState(false);

  async function exportData() {
    setExportError("");
    try {
      setExported(JSON.stringify(await authApi.exportMyData(), null, 2));
    } catch (caught) {
      setExportError(apiErrorMessage(caught, {}, "We couldn’t prepare your data. Please try again."));
    }
  }

  async function deleteAccount(event: FormEvent) {
    event.preventDefault();
    if (busy || !password) return;
    if (!window.confirm("Delete your account? This can’t be undone. Order and payment records are kept as the law requires.")) return;
    setBusy(true);
    setDeleteError("");
    try {
      await authApi.deleteAccount(password);
      onDeleted();
    } catch (caught) {
      setDeleteError(apiErrorMessage(caught, { 401: "That password is incorrect.", 403: "That password is incorrect." }));
      setBusy(false);
    }
  }

  return (
    <Dialog title="Privacy & security" close={close}>
      <section className="grid gap-2">
        <h3 className="text-sm font-medium">Your data</h3>
        <p className="text-sm text-text-muted">Get a copy of the personal data QuickErrand holds about you.</p>
        <Button type="button" variant="secondary" onClick={() => void exportData()}>
          <Download className="size-4" aria-hidden="true" /> Export my data
        </Button>
        {exportError && <p role="alert" className="text-sm text-danger">{exportError}</p>}
        {exported && (
          <>
            <label htmlFor="data-export" className="sr-only">Exported data</label>
            <textarea id="data-export" readOnly value={exported} className="h-40 rounded-xl border border-border bg-surface-subtle p-2 font-mono text-xs" />
            <Button
              type="button"
              variant="secondary"
              onClick={() => void navigator.clipboard.writeText(exported).then(() => setCopied(true), () => setCopied(false))}
            >
              <Copy className="size-4" aria-hidden="true" /> {copied ? "Copied" : "Copy"}
            </Button>
          </>
        )}
      </section>
      <form className="mt-6 grid gap-3 border-t border-border pt-4" onSubmit={deleteAccount}>
        <h3 className="text-sm font-medium text-danger">Delete account</h3>
        <p className="text-sm text-text-muted">
          We remove your personal details and sign you out everywhere. Order and payment records are kept for legal and accounting reasons. See the{" "}
          <Link className="text-action underline" href={routes.privacy}>Privacy Policy</Link>.
        </p>
        <FormField label="Confirm with your password" error={deleteError || undefined}>
          <TextInput type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        </FormField>
        <Button type="submit" className="bg-danger hover:bg-danger" disabled={busy || !password}>{busy ? "Deleting…" : "Delete my account"}</Button>
      </form>
    </Dialog>
  );
}

const VEHICLES: Array<{ value: OnboardRunnerInputDto["vehicleType"]; label: string }> = [
  { value: "WALKER", label: "On foot" },
  { value: "BICYCLE", label: "Bicycle" },
  { value: "MOTORCYCLE", label: "Motorcycle" },
  { value: "CAR", label: "Car" },
];
const ID_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const MAX_ID_BYTES = 5_000_000;

function RunnerApplicationDialog({ close, submitted, campusId }: { close: () => void; submitted: () => void; campusId?: string }) {
  const [vehicleType, setVehicleType] = useState<OnboardRunnerInputDto["vehicleType"]>("WALKER");
  const [idFile, setIdFile] = useState<File | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!campusId) return setError("We couldn’t load your campus. Please try again.");
    if (!idFile) return setError("Add a clear photo of your student ID card.");
    if (!ID_TYPES.includes(idFile.type) || idFile.size > MAX_ID_BYTES) return setError("Use a JPG, PNG, WebP or PDF under 5 MB.");
    if (!confirmed) return setError("Confirm you are 18 or older and accept the runner terms.");
    setBusy(true);
    setError("");
    try {
      // The ID goes straight to private storage; only its key is sent with the application.
      const key = await uploadsApi.upload(idFile, "RUNNER_IDENTITY");
      await runnerApi.onboardRunner({ campusId, vehicleType, studentIdUrl: key });
      submitted();
    } catch (caught) {
      setError(apiErrorMessage(caught, { 409: "You already have a runner application." }, "We couldn’t submit your application. Please try again."));
      setBusy(false);
    }
  }

  return (
    <Dialog title="Apply to be a runner" close={close}>
      <form className="grid gap-4" onSubmit={submit} noValidate>
        <FormField label="How you’ll get around">
          <SelectInput value={vehicleType} onChange={(event) => setVehicleType(event.target.value as OnboardRunnerInputDto["vehicleType"])}>
            {VEHICLES.map((vehicle) => <option key={vehicle.value} value={vehicle.value}>{vehicle.label}</option>)}
          </SelectInput>
        </FormField>
        <FormField label="Student ID card" hint="Stored privately and only seen by the verification team.">
          <input
            type="file"
            accept={ID_TYPES.join(",")}
            className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-surface-brand-soft file:px-3 file:py-2 file:text-action"
            onChange={(event) => setIdFile(event.target.files?.[0] ?? null)}
          />
        </FormField>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-1 size-4 accent-action" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
          <span>
            I am 18 or older and accept the <Link className="text-action underline" href={routes.terms}>runner terms</Link>. I understand I can’t take jobs until approved.
          </span>
        </label>
        {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</p>}
        <DialogActions close={close} label={busy ? "Submitting…" : "Submit application"} disabled={busy} icon={<Bike className="size-4" aria-hidden="true" />} />
      </form>
    </Dialog>
  );
}

function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  // Focus the first field on open and give focus back to the opener on close.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>("input, select, textarea, button:not([aria-label='Close'])")?.focus();
    return () => opener?.focus?.();
  }, []);
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-text/40 sm:place-items-center sm:p-4" onKeyDown={(event) => event.key === "Escape" && close()}>
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby="profile-dialog-title" className="max-h-[90vh] w-full overflow-y-auto rounded-t-card bg-surface p-5 sm:max-w-lg sm:rounded-card">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="profile-dialog-title" className="text-lg font-semibold">{title}</h2>
          <button type="button" className="rounded-lg p-2 hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" onClick={close} aria-label="Close">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function DialogActions({ close, label, disabled, icon }: { close: () => void; label: string; disabled?: boolean; icon?: ReactNode }) {
  return (
    <div className="flex justify-end gap-2">
      <Button type="button" variant="secondary" onClick={close}>Cancel</Button>
      <Button type="submit" disabled={disabled} aria-busy={disabled}>{icon}{label}</Button>
    </div>
  );
}

function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-card border border-border bg-surface" aria-label={title}>
      <h2 className="px-5 pt-4 text-sm font-semibold">{title}</h2>
      <div className="mt-2 divide-y divide-border">{children}</div>
    </section>
  );
}

const rowClass =
  "flex min-h-16 w-full items-center gap-3 px-5 py-3 text-left hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus";

function RowBody({ icon, title, description }: { icon: ReactNode; title: string; description: string }) {
  return (
    <>
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-brand-soft text-action" aria-hidden="true">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="mt-0.5 block text-xs text-text-muted">{description}</span>
      </span>
      <ChevronRight className="size-4 text-text-muted" aria-hidden="true" />
    </>
  );
}

function SettingsRow({ onClick, ...body }: { icon: ReactNode; title: string; description: string; onClick: () => void }) {
  return <button type="button" className={rowClass} onClick={onClick}><RowBody {...body} /></button>;
}

function SettingsLink({ href, ...body }: { icon: ReactNode; title: string; description: string; href: string }) {
  return <Link className={rowClass} href={href}><RowBody {...body} /></Link>;
}
