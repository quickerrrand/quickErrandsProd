'use client';

import { useState, useEffect, useMemo } from 'react';
import { Coordinates, RoutePreviewData } from '../../lib/location/types';
import {
  searchLandmarks,
  buildRoutePreview,
} from '../../lib/location/abu-landmarks';
import { InteractiveCampusMap } from './interactive-campus-map';
import { useOrderTracking } from '../../hooks/use-order-tracking';
import { isDemoMode } from '../../lib/demo-mode';
import {
  Bike,
  Phone,
  MessageSquare,
  Navigation,
  Play,
  Pause,
  RotateCcw,
  ShieldCheck,
  Radio,
} from 'lucide-react';

export interface OrderTrackingMapProps {
  orderId: string;
  service: string;
  status: string;
  deliveryAddress?: string;
  vendorName?: string;
  runner?: {
    name: string;
    verified?: boolean;
    phone?: string;
    eta?: string;
    status?: string;
    conversationId?: string;
  } | null;
  className?: string;
}

export function OrderTrackingMap({
  orderId,
  status,
  deliveryAddress,
  vendorName,
  runner,
  className = '',
}: OrderTrackingMapProps) {
  // Resolve origin and destination coordinates
  const originLandmark = useMemo(() => {
    if (vendorName) {
      const match = searchLandmarks(vendorName)[0];
      if (match) return match;
    }
    // Default pickup landmark: Samaru Market / Sub Annex or Main Gate
    return searchLandmarks('samaru market')[0] || searchLandmarks('main gate')[0];
  }, [vendorName]);

  const destinationLandmark = useMemo(() => {
    if (deliveryAddress) {
      const match = searchLandmarks(deliveryAddress)[0];
      if (match) return match;
    }
    // Default dropoff landmark: Suleiman Hall
    return searchLandmarks('suleiman hall')[0];
  }, [deliveryAddress]);

  const routePreview: RoutePreviewData = useMemo(() => {
    return buildRoutePreview(
      originLandmark.coordinates,
      destinationLandmark.coordinates,
      originLandmark.name,
      destinationLandmark.name
    );
  }, [originLandmark, destinationLandmark]);

  // Live WebSocket Order Tracking
  const { liveCoords, isConnected, lastUpdated, latestStatusUpdate } = useOrderTracking(orderId);
  const now = useNow(5000);
  const ageSeconds = lastUpdated ? Math.max(0, Math.round((now - lastUpdated.getTime()) / 1000)) : null;
  const stale = ageSeconds !== null && ageSeconds * 1000 > STALE_LOCATION_MS;

  // Demo builds only: a simulated runner along the preview route. Live builds never show invented positions.
  const [simulationProgress, setSimulationProgress] = useState(0.45);
  const [isSimulating, setIsSimulating] = useState(false);
  const simulatedCoordinates: Coordinates = useMemo(() => {
    const poly = routePreview.polyline;
    if (!poly || poly.length < 2) return originLandmark.coordinates;
    const segmentCount = poly.length - 1;
    const scaledIndex = Math.min(1, Math.max(0, simulationProgress)) * segmentCount;
    const currIndex = Math.min(Math.floor(scaledIndex), segmentCount - 1);
    const t = scaledIndex - currIndex;
    const p1 = poly[currIndex];
    const p2 = poly[currIndex + 1];
    return { lat: p1.lat + (p2.lat - p1.lat) * t, lng: p1.lng + (p2.lng - p1.lng) * t };
  }, [routePreview, simulationProgress, originLandmark]);
  useEffect(() => {
    if (!isDemoMode || !isSimulating) return;
    const interval = setInterval(() => setSimulationProgress((prev) => Math.min(1, prev + 0.05)), 1200);
    return () => clearInterval(interval);
  }, [isSimulating]);

  const runnerCoordinates = liveCoords ?? (isDemoMode ? simulatedCoordinates : null);
  const isCompleted = status === 'completed' || latestStatusUpdate?.status === 'DELIVERED';
  const hasRunner = Boolean(runner) || Boolean(liveCoords);

  return (
    <section
      className={`overflow-hidden rounded-2xl border border-border bg-surface shadow-card ${className}`}
      data-testid="order-tracking-map"
      aria-labelledby={`tracking-title-${orderId}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4">
        <div className="flex items-center gap-2">
          <span className="rounded-xl bg-success-soft p-2 text-success">
            <Navigation className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h3 id={`tracking-title-${orderId}`} className="text-sm font-semibold">Delivery route</h3>
            <p className="text-xs text-text-muted">
              {originLandmark.name} → {destinationLandmark.name} (approximate)
            </p>
          </div>
        </div>

        <span role="status" className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
          liveCoords && !stale ? 'bg-success-soft text-success' : isConnected ? 'bg-info-soft text-info' : 'bg-warning-soft text-warning'
        }`}>
          {liveCoords && !stale ? (
            <><span className="size-2 rounded-full bg-success" aria-hidden="true" /> Live location</>
          ) : liveCoords && stale ? (
            <>Location may be out of date</>
          ) : isConnected ? (
            <><Radio className="size-3" aria-hidden="true" /> Waiting for runner location</>
          ) : isDemoMode ? (
            <>Simulated tracking preview</>
          ) : (
            <>Reconnecting…</>
          )}
        </span>
      </div>

      <InteractiveCampusMap
        zone={originLandmark.zone}
        pickupCoords={originLandmark.coordinates}
        dropoffCoords={destinationLandmark.coordinates}
        activeRunnerCoords={hasRunner && !isCompleted ? runnerCoordinates : null}
        route={routePreview.polyline}
        routeInfo={routePreview}
        interactiveMode="none"
        heightClass="h-[300px] sm:h-[340px]"
      />

      <div className="space-y-3 border-t border-border bg-surface-subtle p-4">
        {hasRunner ? (
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface p-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-success-soft text-success">
                <Bike className="size-5" aria-hidden="true" />
              </span>
              <div>
                <div className="flex items-center gap-1.5">
                  <h4 className="text-sm font-semibold">{runner?.name || 'Your runner'}</h4>
                  {runner?.verified && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-success-soft px-1.5 py-0.5 text-[10px] font-medium text-success">
                      <ShieldCheck className="size-3" aria-hidden="true" /> Verified
                    </span>
                  )}
                </div>
                <p className="text-xs text-text-muted">
                  {runner?.status || 'On the way'}
                  {runner?.eta ? ` · ETA ${runner.eta}` : ''}
                </p>
                <p className={`text-xs ${stale ? 'text-warning' : 'text-text-muted'}`}>
                  {ageSeconds === null
                    ? 'No live location yet.'
                    : `Runner location last updated ${formatAge(ageSeconds)} ago${stale ? ' — they may have lost signal or closed the app.' : '.'}`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {runner?.phone && (
                <a
                  href={`tel:${runner.phone}`}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-medium hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <Phone className="size-3.5 text-text-muted" aria-hidden="true" />
                  <span>Call runner</span>
                </a>
              )}
              <a
                href={`/messages?orderId=${encodeURIComponent(orderId)}`}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-action px-3 text-xs font-medium text-on-action hover:bg-action-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <MessageSquare className="size-3.5" aria-hidden="true" />
                <span>Message runner</span>
              </a>
            </div>
          </div>
        ) : (
          <p className="flex items-center gap-2 rounded-xl border border-warning bg-warning-soft p-3 text-xs text-warning">
            <span className="size-2 rounded-full bg-warning" aria-hidden="true" />
            <span>Matching with nearest verified campus runner...</span>
          </p>
        )}

        {isDemoMode && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-1 text-xs text-text-muted">
            <span>Demo: {Math.round(simulationProgress * 100)}% of route simulated</span>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => setIsSimulating(!isSimulating)} className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1 font-medium">
                {isSimulating ? <><Pause className="size-3" aria-hidden="true" /> Pause demo</> : <><Play className="size-3" aria-hidden="true" /> Play demo</>}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsSimulating(false);
                  setSimulationProgress(0);
                }}
                aria-label="Reset demo"
                className="rounded-md border border-border bg-surface p-1"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

const STALE_LOCATION_MS = 60_000;

function formatAge(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h`;
}

/** Re-renders every `intervalMs` so relative times stay current. */
function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
