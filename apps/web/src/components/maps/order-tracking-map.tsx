'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Coordinates, RoutePreviewData } from '../../lib/location/types';
import {
  searchLandmarks,
  buildRoutePreview,
  SAMARU_CAMPUS_BOUNDS,
  KONGO_CAMPUS_BOUNDS,
} from '../../lib/location/abu-landmarks';
import { InteractiveCampusMap } from './interactive-campus-map';
import { useOrderTracking } from '../../hooks/use-order-tracking';
import {
  Bike,
  Phone,
  MessageSquare,
  Navigation,
  Play,
  Pause,
  RotateCcw,
  ShieldCheck,
  CheckCircle2,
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
  service,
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
  const {
    liveCoords,
    isConnected,
    lastUpdated,
    sendRunnerLocation,
    latestStatusUpdate,
  } = useOrderTracking(orderId);

  // Simulated Runner Movement State
  const [isSimulating, setIsSimulating] = useState(false);
  const [simulationProgress, setSimulationProgress] = useState(0.45); // 0 to 1

  // Compute interpolated runner coordinate based on simulation progress
  const simulatedCoordinates: Coordinates = useMemo(() => {
    const poly = routePreview.polyline;
    if (!poly || poly.length < 2) return originLandmark.coordinates;

    const segmentCount = poly.length - 1;
    const progress = Math.min(1, Math.max(0, simulationProgress));
    const scaledIndex = progress * segmentCount;
    const currIndex = Math.min(Math.floor(scaledIndex), segmentCount - 1);
    const segmentT = scaledIndex - currIndex;

    const p1 = poly[currIndex];
    const p2 = poly[currIndex + 1];

    return {
      lat: Number((p1.lat + (p2.lat - p1.lat) * segmentT).toFixed(5)),
      lng: Number((p1.lng + (p2.lng - p1.lng) * segmentT).toFixed(5)),
    };
  }, [routePreview, simulationProgress, originLandmark]);

  // Effective coordinates: prioritizes live GPS streaming, falls back to simulated
  const effectiveRunnerCoordinates = liveCoords || simulatedCoordinates;

  useEffect(() => {
    if (!isSimulating) return;

    const interval = setInterval(() => {
      setSimulationProgress((prev) => {
        if (prev >= 1) {
          setIsSimulating(false);
          return 1;
        }
        const next = Number((prev + 0.05).toFixed(2));
        return next;
      });
    }, 1200);

    return () => clearInterval(interval);
  }, [isSimulating]);

  // Whenever simulation ticks, also broadcast coordinates over socket if running in demo mode
  useEffect(() => {
    if (isSimulating && isConnected && orderId) {
      sendRunnerLocation({
        latitude: simulatedCoordinates.lat,
        longitude: simulatedCoordinates.lng,
      });
    }
  }, [isSimulating, simulatedCoordinates, isConnected, orderId, sendRunnerLocation]);

  const isCompleted = status === 'completed' || latestStatusUpdate?.status === 'DELIVERED';
  const hasRunner = Boolean(runner) || Boolean(liveCoords);

  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden ${className}`}
      data-testid="order-tracking-map"
    >
      <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="p-2 rounded-xl bg-emerald-50 text-emerald-700">
            <Navigation className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Live Delivery Route & Map</h3>
            <p className="text-xs text-slate-500">
              {originLandmark.name} → {destinationLandmark.name}
            </p>
          </div>
        </div>

        {/* Live Status Badge */}
        {isConnected && liveCoords ? (
          <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-medium text-emerald-800 shadow-xs">
            <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
            Live GPS • Streaming
          </span>
        ) : isConnected ? (
          <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-[11px] font-medium text-blue-800 shadow-xs">
            <Radio className="size-3 text-blue-600 animate-pulse" />
            Live Socket Active · Waiting for GPS
          </span>
        ) : (
          <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-800">
            Simulated tracking preview
          </span>
        )}
      </div>

      {/* Interactive Map Canvas */}
      <InteractiveCampusMap
        zone={originLandmark.zone}
        pickupCoords={originLandmark.coordinates}
        dropoffCoords={destinationLandmark.coordinates}
        activeRunnerCoords={hasRunner && !isCompleted ? effectiveRunnerCoordinates : null}
        route={routePreview.polyline}
        routeInfo={routePreview}
        interactiveMode="none"
        heightClass="h-[300px] sm:h-[340px]"
      />

      {/* Runner Info & Simulation Controls */}
      <div className="p-4 bg-slate-50 border-t border-slate-100 space-y-3">
        {hasRunner ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700 font-semibold text-sm shrink-0">
                <Bike className="w-5 h-5" />
              </span>
              <div>
                <div className="flex items-center gap-1.5">
                  <h4 className="text-sm font-semibold text-slate-800">{runner?.name || "Assigned Courier"}</h4>
                  {runner?.verified !== false && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-700 font-medium bg-emerald-50 px-1.5 py-0.5 rounded">
                      <ShieldCheck className="w-3 h-3" /> Verified
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  {runner?.status || (liveCoords ? 'En route to destination' : 'In transit to dropoff')} · ETA ~
                  {Math.max(
                    2,
                    Math.round(routePreview.estimatedMinutes * (1 - (liveCoords ? 0.7 : simulationProgress)))
                  )}{' '}
                  mins
                  {lastUpdated && (
                    <span className="text-[10px] text-slate-400 ml-1.5">
                      · Pinged {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <a
                href={runner?.phone ? `tel:${runner.phone}` : 'tel:08012345678'}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors shadow-xs"
              >
                <Phone className="w-3.5 h-3.5 text-slate-500" />
                <span>Call</span>
              </a>
              <a
                href={`/messages?conversation=${runner?.conversationId || 'conversation-runner'}${orderId ? `&orderId=${orderId}` : ''}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors shadow-xs"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Message</span>
              </a>
            </div>
          </div>
        ) : (
          <div className="p-3 bg-amber-50/60 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            <span>Matching with nearest verified campus runner...</span>
          </div>
        )}

        {/* Simulation Controls for Testing & Development */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/60 text-xs text-slate-600">
          <div className="flex items-center gap-1.5 font-medium text-[11px] text-slate-500">
            <span>Live stream / preview:</span>
            <span className="font-semibold text-slate-700">
              {liveCoords ? 'Active GPS feed' : `${Math.round(simulationProgress * 100)}% route simulated`}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsSimulating(!isSimulating)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 transition-colors"
            >
              {isSimulating ? (
                <>
                  <Pause className="w-3 h-3 text-amber-600" /> Pause demo
                </>
              ) : (
                <>
                  <Play className="w-3 h-3 text-emerald-600" /> Play demo
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsSimulating(false);
                setSimulationProgress(0);
              }}
              title="Reset progress"
              className="p-1 rounded-md text-xs font-medium bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
