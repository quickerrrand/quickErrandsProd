"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { authApi } from "@/lib/api/auth.api";
import { apiErrorMessage } from "@/lib/api/error-message";
import { uploadsApi } from "@/lib/api/uploads.api";
import type { RunnerProfileDto } from "@/lib/api/runner.api";
import { formatLagosDate } from "@/lib/buyer/format";
import { routes } from "@/lib/routes";

const SERVICE_LABELS: Record<string, string> = {
  FOOD_AND_DRINKS: "Food & Drinks",
  GROCERIES: "Groceries & Shops",
  SEND_PACKAGE: "Send Package",
  CUSTOM_ERRAND: "Custom Errand",
  COOKING_GAS: "Cooking Gas Refill",
};

/** Gas is eligible only with server approval that has not expired. */
export function isGasEligibleNow(p: Pick<RunnerProfileDto, "isGasEligible" | "gasEligibilityExpiresAt">, now = new Date()): boolean {
  return Boolean(p.isGasEligible && p.gasEligibilityExpiresAt && new Date(p.gasEligibilityExpiresAt) > now);
}

const AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_AVATAR_BYTES = 2_000_000;

/** Presign AVATAR → PUT to storage → PATCH /auth/me/avatar with the key. Buyers see this photo on assigned orders. */
function AvatarEditor({ name }: { name: string }) {
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "danger" | "success"; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    authApi.getMe().then((me) => !cancelled && setAvatarUrl(me.avatarUrl ?? null), () => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!AVATAR_TYPES.includes(file.type) || file.size > MAX_AVATAR_BYTES) {
      setMessage({ tone: "danger", text: "Use a JPG, PNG or WebP photo under 2 MB." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const key = await uploadsApi.upload(file, "AVATAR");
      const result = await authApi.setAvatar(key);
      setAvatarUrl(result.avatarUrl);
      setMessage({ tone: "success", text: "Photo updated. Buyers see it when you deliver their order." });
    } catch (caught) {
      setMessage({ tone: "danger", text: apiErrorMessage(caught, {}, "We couldn’t update your photo. Please try again.") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 flex items-center gap-3">
      <Avatar name={name} src={avatarUrl} size={56} />
      <div>
        <input ref={input} id="runner-avatar" type="file" accept={AVATAR_TYPES.join(",")} className="sr-only" onChange={(event) => void choose(event)} />
        <Button variant="secondary" className="min-h-9 px-3 text-xs" disabled={busy} aria-busy={busy} onClick={() => input.current?.click()}>
          {busy ? "Uploading…" : avatarUrl ? "Change photo" : "Add photo"}
        </Button>
        <p className="mt-1 text-xs text-text-muted">A clear face photo helps buyers recognise you.</p>
        {message && <p role={message.tone === "danger" ? "alert" : "status"} className={`mt-1 text-xs ${message.tone === "danger" ? "text-danger" : "text-success"}`}>{message.text}</p>}
      </div>
    </div>
  );
}

export function RunnerProfile({ profile }: { profile: RunnerProfileDto }) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const services = (profile.eligibleServices ?? []).filter((s) => s !== "COOKING_GAS");
  const gasNow = isGasEligibleNow(profile);
  const row = (label: string, value?: string | null) => (
    <div className="flex justify-between gap-3 py-2 text-sm"><dt className="text-text-muted">{label}</dt><dd className="text-right">{value || "—"}</dd></div>
  );

  async function signOut() {
    setSigningOut(true);
    await authApi.logout();
    router.push(routes.login);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-card border border-border bg-surface p-4">
        <h2 className="font-medium">Your details</h2>
        <AvatarEditor name={profile.account?.fullName ?? "Runner"} />
        <dl className="mt-2 divide-y divide-border">
          {row("Name", profile.account?.fullName)}
          {row("Email", profile.account?.email)}
          {row("Phone", profile.account?.phone)}
          {row("Transport", profile.vehicleType)}
          {row("Application status", profile.status.replaceAll("_", " "))}
        </dl>
        <p className="mt-2 text-xs text-text-muted">Change your phone number or email from your buyer profile. For other details, contact support.</p>
      </section>
      <section className="rounded-card border border-border bg-surface p-4">
        <h2 className="font-medium">Service eligibility</h2>
        <p className="mt-1 text-xs text-text-muted">Set by QuickErrand operations. You only receive offers for services you are approved for.</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {services.length ? services.map((s) => <li key={s}><StatusPill tone="success">{SERVICE_LABELS[s] ?? s}</StatusPill></li>) : <li className="text-sm text-text-muted">No services approved yet.</li>}
        </ul>
        <div className="mt-4 rounded-xl border border-border p-3">
          <p className="text-sm font-medium">Cooking Gas Refill</p>
          {gasNow ? (
            <p className="mt-1 text-xs text-success">Approved until {formatLagosDate(profile.gasEligibilityExpiresAt!)}.</p>
          ) : (
            <p className="mt-1 text-xs text-text-muted">
              Not approved. Interest in gas jobs is not a qualification: approval requires safety evidence reviewed by operations, and it expires.
            </p>
          )}
        </div>
      </section>
      <section className="rounded-card border border-border bg-surface p-4 lg:col-span-2">
        <h2 className="font-medium">Account</h2>
        <p className="mt-1 text-sm text-text-muted">Sign out of QuickErrand on this device.</p>
        <Button variant="secondary" className="mt-3" disabled={signingOut} onClick={signOut}>{signingOut ? "Signing out…" : "Sign out"}</Button>
      </section>
    </div>
  );
}
