"use client";

import { useEffect, useState } from "react";
import { Bike, Clock, MapPin, ArrowRight, ShieldCheck, X } from "lucide-react";
import { formatNaira } from "@/lib/buyer/format";
import { playDispatchAlertChime } from "@/lib/notifications/alert-sound";
import type { IncomingRunnerOfferAlert } from "@/lib/api/tracking-socket";

interface IncomingOfferModalProps {
  offer: IncomingRunnerOfferAlert | null;
  onAccept: (offer: IncomingRunnerOfferAlert) => Promise<void> | void;
  onDecline: (offerId: string) => void;
  onTimeout?: (offerId: string) => void;
}

const DEFAULT_TIMEOUT_SECONDS = 45;

export function IncomingOfferModal({
  offer,
  onAccept,
  onDecline,
  onTimeout,
}: IncomingOfferModalProps) {
  const [secondsRemaining, setSecondsRemaining] = useState(DEFAULT_TIMEOUT_SECONDS);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!offer) {
      setSecondsRemaining(DEFAULT_TIMEOUT_SECONDS);
      setIsSubmitting(false);
      return;
    }

    // Play alert sound and trigger vibration upon new offer arrival
    playDispatchAlertChime();

    // Calculate initial remaining seconds based on expiresAt if provided
    let initialSecs = DEFAULT_TIMEOUT_SECONDS;
    if (offer.expiresAt) {
      const diff = Math.max(0, Math.floor((new Date(offer.expiresAt).getTime() - Date.now()) / 1000));
      if (diff > 0 && diff <= 120) {
        initialSecs = diff;
      }
    }
    setSecondsRemaining(initialSecs);

    const interval = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          onTimeout?.(offer.offerId);
          onDecline(offer.offerId);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [offer?.offerId]);

  if (!offer) return null;

  const handleAcceptClick = async () => {
    setIsSubmitting(true);
    try {
      await onAccept(offer);
    } finally {
      setIsSubmitting(false);
    }
  };

  const progressPercent = Math.max(0, Math.min(100, (secondsRemaining / DEFAULT_TIMEOUT_SECONDS) * 100));
  const isUrgent = secondsRemaining <= 15;
  const isGasSpecialist =
    offer.serviceType?.toUpperCase().includes("GAS") ||
    offer.serviceType === "COOKING_GAS";

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="incoming-offer-title"
      aria-describedby="incoming-offer-desc"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-200"
    >
      <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl transition-all">
        {/* Countdown Progress Bar */}
        <div className="h-2 w-full bg-border/40">
          <div
            className={`h-full transition-all duration-1000 ease-linear ${
              isUrgent ? "bg-danger animate-pulse" : "bg-action"
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Header */}
        <div className="p-5 pb-3 sm:p-6 sm:pb-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="flex size-9 items-center justify-center rounded-full bg-action/10 text-action">
                <Bike className="size-5" />
              </span>
              <div>
                <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold bg-action/10 text-action">
                  {isGasSpecialist ? "Specialist Gas Offer" : "New Errand Dispatch"}
                </span>
                <p id="incoming-offer-title" className="text-sm font-medium text-text-muted mt-0.5">
                  Order #{offer.orderNumber || offer.jobId.slice(0, 8)}
                </p>
              </div>
            </div>

            {/* Timer Badge */}
            <div
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold border ${
                isUrgent
                  ? "border-danger/30 bg-danger/10 text-danger"
                  : "border-border bg-surface-muted text-text"
              }`}
            >
              <Clock className="size-4" />
              <span>{secondsRemaining}s</span>
            </div>
          </div>

          {/* Earnings Display */}
          <div className="mt-4 rounded-xl border border-action/20 bg-action/5 p-4 text-center">
            <p className="text-xs font-medium uppercase tracking-wider text-action">
              Estimated Net Runner Payout
            </p>
            <p className="mt-1 text-3xl font-extrabold tracking-tight text-action">
              {formatNaira(offer.estimatedEarningsKobo)}
            </p>
            <p className="mt-1 text-[11px] text-text-muted">
              Includes delivery fee + tips · Credited immediately upon PIN verification
            </p>
          </div>

          {/* Corridor Details */}
          <div id="incoming-offer-desc" className="mt-4 space-y-3 rounded-xl border border-border bg-surface-muted p-3.5 text-sm">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <MapPin className="size-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-text-muted uppercase">Pickup Corridor</p>
                <p className="font-medium text-text truncate">{offer.pickupAddress || "Campus Vendor Outlet"}</p>
              </div>
            </div>

            <div className="ml-2.5 border-l-2 border-dashed border-border pl-5 py-0.5">
              <ArrowRight className="size-3 text-text-muted rotate-90" />
            </div>

            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-success/10 text-success">
                <MapPin className="size-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-text-muted uppercase">Dropoff Destination</p>
                <p className="font-medium text-text truncate">{offer.dropoffAddress || "Student Residence"}</p>
              </div>
            </div>
          </div>

          {isGasSpecialist && (
            <div className="mt-3 flex items-center gap-2 rounded-lg bg-warning/10 p-2.5 text-xs text-warning border border-warning/20">
              <ShieldCheck className="size-4 shrink-0" />
              <span>Certified Gas Handling required: Ensure cylinder leak test before handover.</span>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-3 border-t border-border bg-surface-muted/50 p-4 sm:p-5">
          <button
            type="button"
            onClick={() => onDecline(offer.offerId)}
            disabled={isSubmitting}
            className="flex-1 rounded-xl border border-border bg-surface py-3 text-sm font-semibold text-text hover:bg-surface-muted transition-colors disabled:opacity-50"
          >
            Decline
          </button>
          <button
            type="button"
            onClick={handleAcceptClick}
            disabled={isSubmitting}
            className="flex-2 rounded-xl bg-action py-3 text-sm font-semibold text-on-action shadow-md hover:bg-action-hover transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {isSubmitting ? (
              <span>Accepting...</span>
            ) : (
              <>
                <Bike className="size-4" />
                <span>Accept Job ({secondsRemaining}s)</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
