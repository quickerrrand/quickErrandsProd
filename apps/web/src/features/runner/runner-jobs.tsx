"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { runnerApi, type RunnerAssignmentDto } from "@/lib/api/runner.api";
import { formatDistance } from "@/lib/location/abu-landmarks";
import { formatNaira } from "@/lib/buyer/format";
import { runnerErrorText, useRunner } from "./runner-context";
import { jobStage } from "./runner-offers";
import { RunnerOrderChat } from "./runner-order-chat";

export function RunnerOffersList() {
  const { online, offers, claim, decline } = useRunner();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(id: string, fn: () => Promise<void>, fallback: string) {
    if (busy) return;
    setBusy(id);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(runnerErrorText(err, fallback));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="space-y-3" aria-labelledby="offers-heading">
      <h2 id="offers-heading" className="text-lg font-semibold">Job offers</h2>
      {error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-xs text-danger">{error}</p>}
      {!online ? (
        <p className="rounded-card border border-border bg-surface p-6 text-center text-sm text-text-muted">Go online to receive job offers.</p>
      ) : offers.length === 0 ? (
        <p className="rounded-card border border-border bg-surface p-6 text-center text-sm text-text-muted">No offers right now. New offers appear automatically.</p>
      ) : (
        offers.map((o) => (
          <article key={o.id} className="space-y-3 rounded-card border border-border bg-surface p-4 shadow-card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-action uppercase">{o.serviceType.replaceAll("_", " ")}</p>
                <h3 className="mt-1 font-semibold">Order #{o.orderNumber}</h3>
                <p className="text-xs text-text-muted">Pickup: {o.pickup}{o.distanceMeters !== undefined ? ` · ${formatDistance(o.distanceMeters)}` : ""}</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-text-muted">Your pay</p>
                <p className="text-base font-semibold">{formatNaira(o.payKobo)}</p>
              </div>
            </div>
            <p className="text-xs text-text-muted">Drop-off details appear after you accept.</p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" className="min-h-11 px-3 text-xs" disabled={busy !== null} onClick={() => act(o.id, () => decline(o.id), "Could not decline the offer.")}>Decline</Button>
              <Button className="min-h-11 px-4 text-xs" disabled={busy !== null} onClick={() => act(o.id, () => claim(o.id), "Could not accept. The offer may have expired or been taken.")}>{busy === o.id ? "Working…" : "Accept job"}</Button>
            </div>
          </article>
        ))
      )}
    </section>
  );
}

export function RunnerActiveJobs() {
  const { assignments } = useRunner();
  return (
    <section className="space-y-3" aria-labelledby="active-heading">
      <h2 id="active-heading" className="text-lg font-semibold">Active jobs ({assignments.length})</h2>
      {assignments.length === 0 && <p className="rounded-card border border-border bg-surface p-6 text-center text-sm text-text-muted">No active jobs.</p>}
      {assignments.map((a) => <ActiveJob key={a.id} assignment={a} />)}
    </section>
  );
}

function ActiveJob({ assignment }: { assignment: RunnerAssignmentDto }) {
  const { refresh } = useRunner();
  const [pin, setPin] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chat, setChat] = useState(false);
  const order = assignment.job.order;
  const stage = jobStage(assignment.job.status);

  async function verify() {
    if (pending) return;
    if (!/^\d{4,6}$/.test(pin)) return setError("Enter the 4–6 digit PIN.");
    setPending(true);
    setError(null);
    try {
      if (stage === "pickup") await runnerApi.verifyPickupPin(assignment.jobId, pin);
      else await runnerApi.verifyDeliveryPin(assignment.jobId, pin);
      setPin("");
      await refresh().catch(() => undefined);
    } catch (err) {
      setError(runnerErrorText(err, "PIN not accepted. Check the code and try again."));
    } finally {
      setPending(false);
    }
  }

  return (
    <article className="space-y-3 rounded-card border border-border bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">Order #{order?.orderNumber || assignment.job.orderId.slice(0, 8)}</h3>
          <p className="text-xs text-text-muted">Pickup: {order?.vendor?.name || order?.pickupAddressText || "—"}</p>
          <p className="text-xs text-text-muted">Drop-off: {order?.dropoffAddressText || "—"}</p>
          <p className="text-xs text-text-muted">Recipient: {order?.buyer?.fullName || "—"}</p>
        </div>
        <StatusPill tone="info">{stage === "pickup" ? "Head to pickup" : stage === "delivery" ? "Deliver to buyer" : assignment.job.status}</StatusPill>
      </div>
      {stage === "pickup" && assignment.pickupPin ? (
        <p className="flex flex-wrap items-center gap-2 text-xs font-medium">
          Show this pickup PIN to the vendor
          <span data-testid="runner-pickup-pin" className="rounded-lg border border-border px-3 py-1.5 font-mono text-base font-bold tracking-widest">{assignment.pickupPin}</span>
        </p>
      ) : (stage === "pickup" || stage === "delivery") && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-xs font-medium">
            {stage === "pickup" ? "Pickup PIN from the vendor" : "Delivery PIN from the buyer"}
            <input
              inputMode="numeric"
              autoComplete="off"
              value={pin}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `pin-error-${assignment.id}` : undefined}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
              onKeyDown={(e) => e.key === "Enter" && void verify()}
              className="h-11 w-32 rounded-lg border border-border px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus aria-[invalid=true]:border-danger"
            />
          </label>
          <Button className="min-h-11 px-4 text-xs" disabled={pending} aria-busy={pending} onClick={verify}>{pending ? "Verifying…" : stage === "pickup" ? "Confirm pickup" : "Confirm delivery"}</Button>
          <Button variant="ghost" className="min-h-11 px-3 text-xs" onClick={() => setChat(true)}>Message buyer</Button>
        </div>
      )}
      {error && <p id={`pin-error-${assignment.id}`} role="alert" className="text-xs text-danger">{error}</p>}
      {chat && <RunnerOrderChat orderId={assignment.job.orderId} orderNumber={order?.orderNumber || assignment.job.orderId.slice(0, 8)} onClose={() => setChat(false)} />}
    </article>
  );
}
