"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError } from "@/lib/api/api-client";
import { runnerApi, type RunnerAssignmentDto, type RunnerProfileDto } from "@/lib/api/runner.api";
import { emitRunnerLocation, subscribeToRunnerAlerts, type IncomingRunnerOfferAlert } from "@/lib/api/tracking-socket";
import { usePolling } from "./use-polling";
import { isActiveAssignment, toOfferView, type RunnerOfferView } from "./runner-offers";

export function runnerErrorText(err: unknown, fallback: string): string {
  return err instanceof ApiError && err.message ? err.message : fallback;
}

/** Real device position only; rejects if unsupported or denied (no campus-centre fallback). */
export function getDevicePosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return reject(new Error("Location is not supported on this device."));
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
  });
}

type ProfileState = { status: "loading" } | { status: "none" } | { status: "error" } | { status: "ok"; profile: RunnerProfileDto };

interface RunnerContextValue {
  profileState: ProfileState;
  online: boolean;
  toggling: boolean;
  offers: RunnerOfferView[];
  assignments: RunnerAssignmentDto[];
  incomingOffer: IncomingRunnerOfferAlert | null;
  /** True while the runner's location is being shared (online or on an active job). */
  sharing: boolean;
  /** No GPS fix for LOCATION_STALE_MS while sharing. */
  locationStale: boolean;
  error: string | null;
  setError: (e: string | null) => void;
  goOnline: () => Promise<void>;
  goOffline: () => Promise<void>;
  claim: (offerId: string) => Promise<void>;
  decline: (offerId: string) => Promise<void>;
  dismissIncoming: () => void;
  refresh: () => Promise<void>;
}

const RunnerContext = createContext<RunnerContextValue | null>(null);

const LOCATION_INTERVAL_MS = 30000;
export const LOCATION_STALE_MS = 60000;

export function RunnerProvider({ children }: { children: ReactNode }) {
  const [profileState, setProfileState] = useState<ProfileState>({ status: "loading" });
  const [online, setOnline] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [offers, setOffers] = useState<RunnerOfferView[]>([]);
  const [assignments, setAssignments] = useState<RunnerAssignmentDto[]>([]);
  const [incomingOffer, setIncomingOffer] = useState<IncomingRunnerOfferAlert | null>(null);
  const [error, setError] = useState<string | null>(null);
  const onlineRef = useRef(online);
  useEffect(() => {
    onlineRef.current = online;
  }, [online]);

  useEffect(() => {
    let cancelled = false;
    runnerApi
      .getMyProfile()
      .then((p) => {
        if (cancelled) return;
        setProfileState({ status: "ok", profile: p });
        setOnline(p.status === "APPROVED" && Boolean(p.presence?.isOnline));
      })
      .catch((err) => !cancelled && setProfileState(err instanceof ApiError && err.status === 404 ? { status: "none" } : { status: "error" }));
    return () => {
      cancelled = true;
    };
  }, []);

  const approved = profileState.status === "ok" && profileState.profile.status === "APPROVED";

  const refresh = useCallback(async () => {
    const [offerList, active] = await Promise.all([
      onlineRef.current ? runnerApi.getMyOffers() : Promise.resolve([]),
      runnerApi.getMyActiveAssignments(),
    ]);
    setOffers(offerList.map(toOfferView).filter((o): o is RunnerOfferView => o !== null));
    setAssignments(active.filter(isActiveAssignment));
  }, []);

  usePolling(refresh, { enabled: approved, baseMs: online ? 5000 : 30000 });

  useEffect(() => {
    if (!online || profileState.status !== "ok") return;
    return subscribeToRunnerAlerts(profileState.profile.id, (alert) => {
      // Ignore alerts without server pay or pickup; never fill in defaults.
      if (Number.isInteger(alert.estimatedEarningsKobo) && alert.estimatedEarningsKobo > 0 && alert.pickupAddress) setIncomingOffer(alert);
      void refresh().catch(() => undefined);
    });
  }, [online, profileState, refresh]);

  // Location: presence only while online; per-order tracking only while on an active job.
  const sharing = online || assignments.length > 0;
  const [locationStale, setLocationStale] = useState(false);
  const lastFixRef = useRef(0);
  const assignmentsRef = useRef(assignments);
  useEffect(() => {
    assignmentsRef.current = assignments;
  }, [assignments]);
  useEffect(() => {
    if (!sharing || typeof navigator === "undefined" || !navigator.geolocation) return;
    let last = 0;
    lastFixRef.current = Date.now();
    const staleTimer = setInterval(() => setLocationStale(Date.now() - lastFixRef.current > LOCATION_STALE_MS), 5000);
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        lastFixRef.current = now;
        setLocationStale(false);
        if (now - last < LOCATION_INTERVAL_MS) return;
        last = now;
        const { latitude, longitude, heading, speed } = pos.coords;
        if (onlineRef.current) void runnerApi.updateLocation({ latitude, longitude, heading: heading ?? undefined, speed: speed ?? undefined }).catch(() => undefined);
        for (const a of assignmentsRef.current) emitRunnerLocation(a.job.orderId, { latitude, longitude, heading: heading ?? undefined, speedMps: speed ?? undefined });
      },
      () => setError("Location is unavailable. Turn location back on to keep receiving jobs."),
      { enableHighAccuracy: true, maximumAge: 10000 },
    );
    return () => {
      navigator.geolocation.clearWatch(watchId);
      clearInterval(staleTimer);
      setLocationStale(false);
    };
  }, [sharing]);

  const goOnline = useCallback(async () => {
    if (toggling) return;
    setToggling(true);
    setError(null);
    try {
      let pos: GeolocationPosition;
      try {
        pos = await getDevicePosition();
      } catch {
        setError("Location permission is required to go online. Allow location for QuickErrand and try again.");
        return;
      }
      await runnerApi.toggleShiftStatus(true);
      await runnerApi.updateLocation({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      setOnline(true);
      onlineRef.current = true;
      await refresh().catch(() => undefined);
    } catch (err) {
      setOnline(false);
      setError(runnerErrorText(err, "You are still offline. The server did not confirm the change."));
    } finally {
      setToggling(false);
    }
  }, [toggling, refresh]);

  const goOffline = useCallback(async () => {
    if (toggling) return;
    setToggling(true);
    setError(null);
    try {
      await runnerApi.toggleShiftStatus(false);
      setOnline(false);
      onlineRef.current = false;
      setOffers([]);
    } catch (err) {
      setError(runnerErrorText(err, "You are still online. The server did not confirm the change."));
    } finally {
      setToggling(false);
    }
  }, [toggling]);

  const claim = useCallback(async (offerId: string) => {
    const res = await runnerApi.claimOffer(offerId);
    setIncomingOffer(null);
    setOffers((prev) => prev.filter((o) => o.id !== offerId));
    setAssignments((prev) => [...prev.filter((a) => a.id !== res.assignment.id), { ...res.assignment, job: res.job }]);
    await refresh().catch(() => undefined);
  }, [refresh]);

  const decline = useCallback(async (offerId: string) => {
    await runnerApi.declineOffer(offerId);
    setIncomingOffer((cur) => (cur?.offerId === offerId ? null : cur));
    setOffers((prev) => prev.filter((o) => o.id !== offerId));
  }, []);

  const value = useMemo<RunnerContextValue>(
    () => ({ profileState, online, toggling, offers, assignments, incomingOffer, sharing, locationStale, error, setError, goOnline, goOffline, claim, decline, dismissIncoming: () => setIncomingOffer(null), refresh }),
    [profileState, online, toggling, offers, assignments, incomingOffer, sharing, locationStale, error, goOnline, goOffline, claim, decline, refresh],
  );
  return <RunnerContext.Provider value={value}>{children}</RunnerContext.Provider>;
}

export function useRunner() {
  const v = useContext(RunnerContext);
  if (!v) throw new Error("useRunner must be used within RunnerProvider");
  return v;
}
