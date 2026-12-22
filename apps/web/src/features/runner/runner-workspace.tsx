"use client";

import { Bike, ClipboardList, MessageCircle, ShieldCheck, WalletCards } from "lucide-react";
import { useState } from "react";
import { WorkspaceShell, type WorkspaceNavItem } from "@/components/layout/workspace-shell";
import { Button, ButtonLink } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { useWakeLock } from "@/hooks/use-wake-lock";
import { routes } from "@/lib/routes";
import { IncomingOfferModal } from "./components/incoming-offer-modal";
import { RunnerProvider, runnerErrorText, useRunner } from "./runner-context";
import { RunnerActiveJobs, RunnerOffersList } from "./runner-jobs";
import { RunnerMessages } from "./runner-messages";
import { RunnerProfile } from "./runner-profile";
import { RunnerWallet } from "./runner-wallet";

type RunnerView = "dashboard" | "jobs" | "wallet" | "messages" | "profile";

const nav: WorkspaceNavItem[] = [
  { label: "Dashboard", href: routes.runner.dashboard, icon: Bike },
  { label: "Jobs", href: routes.runner.jobs, icon: ClipboardList },
  { label: "Wallet", href: routes.runner.wallet, icon: WalletCards },
  { label: "Messages", href: routes.runner.messages, icon: MessageCircle },
  { label: "Profile", href: routes.runner.profile, icon: ShieldCheck },
];

export function RunnerWorkspace({ view }: { view: RunnerView }) {
  return (
    <RunnerProvider>
      <RunnerWorkspaceContent view={view} />
    </RunnerProvider>
  );
}

const STATUS_COPY: Record<string, string> = {
  PENDING_REVIEW: "Your runner application is awaiting verification. Jobs and earnings unlock after approval.",
  REJECTED: "Your runner application was not approved. Contact support for details.",
  SUSPENDED: "Your runner access is suspended. Contact support for details.",
};

function RunnerWorkspaceContent({ view }: { view: RunnerView }) {
  const { profileState } = useRunner();
  const title = nav.find((n) => n.href === routes.runner[view])?.label ?? "Runner";

  let body: React.ReactNode;
  if (profileState.status === "loading") body = <p role="status" className="text-sm text-text-muted">Loading your runner profile…</p>;
  else if (profileState.status === "error") body = <p role="alert" className="text-sm text-danger">We couldn’t load your runner profile. Check your connection and refresh.</p>;
  else if (profileState.status === "none")
    body = (
      <Gate title="You are not a runner yet" copy="Apply from your profile to deliver errands on campus.">
        <ButtonLink href={routes.profile} variant="secondary" className="mt-5">Go to profile</ButtonLink>
      </Gate>
    );
  else if (profileState.profile.status !== "APPROVED")
    body = (
      <Gate title="Runner access is not active" copy={STATUS_COPY[profileState.profile.status] ?? `Status: ${profileState.profile.status}`}>
        <ButtonLink href={routes.profile} variant="secondary" className="mt-5">Back to profile</ButtonLink>
      </Gate>
    );
  else body = <ApprovedRunner view={view} />;

  return (
    <WorkspaceShell label="Runner workspace" nav={nav} navPosition="top">
      <header className="mb-5">
        <p className="text-xs font-semibold tracking-[.08em] text-action uppercase">Runner workspace</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-[-.015em] sm:text-3xl">{title}</h1>
      </header>
      {body}
    </WorkspaceShell>
  );
}

function Gate({ title, copy, children }: { title: string; copy: string; children?: React.ReactNode }) {
  return (
    <section className="mx-auto max-w-xl rounded-card border border-border bg-surface p-5 text-center sm:p-7">
      <ShieldCheck className="mx-auto size-8 text-action" aria-hidden="true" />
      <h2 className="mt-3 text-xl font-semibold">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-text-muted">{copy}</p>
      {children}
    </section>
  );
}

function ApprovedRunner({ view }: { view: RunnerView }) {
  const { profileState, incomingOffer, claim, decline, dismissIncoming, error, setError } = useRunner();
  if (profileState.status !== "ok") return null;
  return (
    <div className="space-y-5">
      <IncomingOfferModal
        key={incomingOffer?.offerId ?? "none"}
        offer={incomingOffer}
        onAccept={async (o) => {
          try {
            await claim(o.offerId);
          } catch (err) {
            dismissIncoming();
            setError(runnerErrorText(err, "Could not accept. The offer may have expired or been taken."));
          }
        }}
        onDecline={(id) => {
          decline(id).catch((err) => setError(runnerErrorText(err, "Could not decline the offer.")));
        }}
        onTimeout={dismissIncoming}
      />
      <DeliveringBanner />
      {(view === "dashboard" || view === "jobs") && <OnlineToggle />}
      {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</p>}
      {view === "dashboard" && <RunnerActiveJobs />}
      {view === "jobs" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <RunnerOffersList />
          <RunnerActiveJobs />
        </div>
      )}
      {view === "wallet" && <RunnerWallet />}
      {view === "messages" && <RunnerMessages />}
      {view === "profile" && <RunnerProfile profile={profileState.profile} />}
    </div>
  );
}

/** Web-only launch (E7 option b): location is foreground-only, so say so and keep the screen awake. */
function DeliveringBanner() {
  const { sharing, locationStale } = useRunner();
  const { supported, active } = useWakeLock(sharing);
  if (!sharing) return null;
  return (
    <div className="space-y-2">
      <p role="note" className="rounded-xl border border-warning bg-warning-soft p-3 text-sm text-warning">
        Keep this screen open while delivering — location stops if the screen locks or you leave the app.
        {supported && active && <span className="block text-xs">Screen kept awake while you’re online.</span>}
      </p>
      {locationStale && (
        <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">
          We haven’t had your location for over a minute. Check that location is on and keep QuickErrand open, or buyers can’t see where you are.
        </p>
      )}
    </div>
  );
}

function OnlineToggle() {
  const { online, toggling, goOnline, goOffline } = useRunner();
  const [consentOpen, setConsentOpen] = useState(false);
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface p-4">
      <div className="flex items-center gap-3">
        <StatusPill tone={online ? "success" : "neutral"}>{online ? "Online" : "Offline"}</StatusPill>
        <p className="text-sm text-text-muted">{online ? "You can receive job offers." : "Go online to receive job offers."}</p>
      </div>
      <Button
        role="switch"
        aria-checked={online}
        disabled={toggling}
        onClick={() => (online ? void goOffline() : setConsentOpen(true))}
      >
        {toggling ? "Please wait…" : online ? "Go offline" : "Go online"}
      </Button>
      {consentOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="location-consent-title">
          <div className="w-full max-w-md rounded-card border border-border bg-surface p-5 shadow-card">
            <h2 id="location-consent-title" className="text-base font-medium">Share your location?</h2>
            <p className="mt-2 text-sm text-text-muted">
              QuickErrand uses your location to match nearby jobs and to show buyers where their delivery is. It is shared only while you are online or on a job, and stops when you go offline.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setConsentOpen(false)}>Not now</Button>
              <Button
                onClick={() => {
                  setConsentOpen(false);
                  void goOnline();
                }}
              >
                Share location and go online
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
