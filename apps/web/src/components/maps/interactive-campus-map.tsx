'use client';

import React, { useState, useMemo, useRef, useCallback } from 'react';
import {
  Coordinates,
  CampusZone,
  CampusLandmark,
  RoutePreviewData,
} from '../../lib/location/types';
import {
  ABU_LANDMARKS,
  SAMARU_CAMPUS_BOUNDS,
  KONGO_CAMPUS_BOUNDS,
  getNearestLandmark,
  formatDistance,
} from '../../lib/location/abu-landmarks';
import {
  Navigation,
  Compass,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export interface InteractiveCampusMapProps {
  zone?: CampusZone;
  pickupCoords?: Coordinates | null;
  dropoffCoords?: Coordinates | null;
  activeRunnerCoords?: Coordinates | null;
  nearbyRunners?: Coordinates[];
  route?: Coordinates[] | null;
  routeInfo?: RoutePreviewData | null;
  interactiveMode?: 'none' | 'pickup' | 'dropoff' | 'point';
  selectedLandmarkId?: string;
  onSelectCoordinates?: (coords: Coordinates, nearestLandmark: CampusLandmark) => void;
  className?: string;
  heightClass?: string;
  showControls?: boolean;
  showLegend?: boolean;
  showLandmarkLabels?: boolean;
}

const SVG_WIDTH = 1000;
const SVG_HEIGHT = 700;

export function InteractiveCampusMap({
  zone: initialZone = 'Samaru',
  pickupCoords,
  dropoffCoords,
  activeRunnerCoords,
  nearbyRunners = [],
  route,
  routeInfo,
  interactiveMode = 'point',
  selectedLandmarkId,
  onSelectCoordinates,
  className = '',
  heightClass = 'h-[360px] md:h-[420px]',
  showControls = true,
  showLegend = true,
  showLandmarkLabels = true,
}: InteractiveCampusMapProps) {
  const [currentZone, setCurrentZone] = useState<CampusZone>(
    initialZone === 'Off-Campus' ? 'Samaru' : initialZone
  );
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [hoveredLandmark, setHoveredLandmark] = useState<CampusLandmark | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);

  const bounds = currentZone === 'Kongo' ? KONGO_CAMPUS_BOUNDS : SAMARU_CAMPUS_BOUNDS;

  // Project geographic coordinates to SVG coordinates
  const project = useCallback(
    (coords: Coordinates): { x: number; y: number } => {
      const x = ((coords.lng - bounds.minLng) / (bounds.maxLng - bounds.minLng)) * SVG_WIDTH;
      const y = ((bounds.maxLat - coords.lat) / (bounds.maxLat - bounds.minLat)) * SVG_HEIGHT;
      return { x, y };
    },
    [bounds]
  );

  // Unproject SVG coordinates back to geographic coordinates
  const unproject = useCallback(
    (x: number, y: number): Coordinates => {
      const lng = bounds.minLng + (x / SVG_WIDTH) * (bounds.maxLng - bounds.minLng);
      const lat = bounds.maxLat - (y / SVG_HEIGHT) * (bounds.maxLat - bounds.minLat);
      return {
        lat: Number(lat.toFixed(5)),
        lng: Number(lng.toFixed(5)),
      };
    },
    [bounds]
  );

  const landmarks = useMemo(() => {
    return ABU_LANDMARKS.filter((lm) => lm.zone === currentZone);
  }, [currentZone]);

  const handleMapClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (interactiveMode === 'none' || !onSelectCoordinates || !svgRef.current) return;

    const rect = svgRef.current.getBoundingClientRect();
    const width = rect.width > 0 ? rect.width : SVG_WIDTH;
    const height = rect.height > 0 ? rect.height : SVG_HEIGHT;
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    // Adjust for SVG aspect ratio and zoom/pan
    const svgPointX = (clickX / width) * SVG_WIDTH;
    const svgPointY = (clickY / height) * SVG_HEIGHT;

    // Apply zoom and pan inverse
    const adjustedX = (svgPointX - panOffset.x - SVG_WIDTH / 2) / zoomLevel + SVG_WIDTH / 2;
    const adjustedY = (svgPointY - panOffset.y - SVG_HEIGHT / 2) / zoomLevel + SVG_HEIGHT / 2;

    const coords = unproject(adjustedX, adjustedY);
    const nearest = getNearestLandmark(coords);
    onSelectCoordinates(coords, nearest);
  };

  const handleLandmarkClick = (lm: CampusLandmark, e: React.MouseEvent) => {
    e.stopPropagation();
    if (onSelectCoordinates && interactiveMode !== 'none') {
      onSelectCoordinates(lm.coordinates, lm);
    }
  };

  const pickupPoint = pickupCoords ? project(pickupCoords) : null;
  const dropoffPoint = dropoffCoords ? project(dropoffCoords) : null;
  const runnerPoint = activeRunnerCoords ? project(activeRunnerCoords) : null;

  const routePolylinePoints = useMemo(() => {
    if (!route || route.length < 2) return null;
    return route
      .map((c) => {
        const pt = project(c);
        return `${pt.x},${pt.y}`;
      })
      .join(' ');
  }, [route, project]);

  return (
    <div
      className={`relative w-full rounded-2xl overflow-hidden border border-emerald-900/10 bg-slate-900 shadow-sm ${heightClass} ${className}`}
      data-testid="interactive-campus-map"
    >
      {/* Zone Switcher and Status Bar */}
      <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg bg-slate-900/85 backdrop-blur-md p-1 border border-white/10 shadow-lg text-xs font-medium text-slate-300">
          <button
            type="button"
            onClick={() => {
              setCurrentZone('Samaru');
              setZoomLevel(1);
              setPanOffset({ x: 0, y: 0 });
            }}
            className={`px-3 py-1.5 rounded-md transition-all ${
              currentZone === 'Samaru'
                ? 'bg-emerald-600 text-white font-semibold shadow-sm'
                : 'hover:text-white'
            }`}
          >
            Samaru Campus
          </button>
          <button
            type="button"
            onClick={() => {
              setCurrentZone('Kongo');
              setZoomLevel(1);
              setPanOffset({ x: 0, y: 0 });
            }}
            className={`px-3 py-1.5 rounded-md transition-all ${
              currentZone === 'Kongo'
                ? 'bg-emerald-600 text-white font-semibold shadow-sm'
                : 'hover:text-white'
            }`}
          >
            Kongo Campus
          </button>
        </div>

        {interactiveMode !== 'none' && (
          <div className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900/80 backdrop-blur-md border border-emerald-500/30 text-xs font-medium text-emerald-300">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>
              Tap map to place {interactiveMode === 'pickup' ? 'pickup' : interactiveMode === 'dropoff' ? 'dropoff' : 'location'} pin
            </span>
          </div>
        )}
      </div>

      {/* Map Control Buttons */}
      {showControls && (
        <div className="absolute top-3 right-3 z-20 flex flex-col gap-1.5">
          <button
            type="button"
            title="Zoom In"
            onClick={() => setZoomLevel((z) => Math.min(2.2, z + 0.25))}
            className="w-8 h-8 rounded-lg bg-slate-900/90 hover:bg-slate-800 text-slate-200 border border-white/10 flex items-center justify-center shadow-md transition-colors"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Zoom Out"
            onClick={() => setZoomLevel((z) => Math.max(0.8, z - 0.25))}
            className="w-8 h-8 rounded-lg bg-slate-900/90 hover:bg-slate-800 text-slate-200 border border-white/10 flex items-center justify-center shadow-md transition-colors"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Recenter"
            onClick={() => {
              setZoomLevel(1);
              setPanOffset({ x: 0, y: 0 });
            }}
            className="w-8 h-8 rounded-lg bg-slate-900/90 hover:bg-slate-800 text-slate-200 border border-white/10 flex items-center justify-center shadow-md transition-colors"
          >
            <Compass className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Hovered Landmark Floating Tooltip */}
      {hoveredLandmark && (
        <div className="absolute bottom-12 left-4 z-20 pointer-events-none px-3 py-1.5 rounded-lg bg-slate-900/95 border border-emerald-500/40 text-xs text-white shadow-xl backdrop-blur-md">
          <p className="font-semibold text-emerald-400">{hoveredLandmark.name}</p>
          <p className="text-[11px] text-slate-400">{hoveredLandmark.area} • {hoveredLandmark.zone} Campus</p>
        </div>
      )}

      {/* Route Info Badge if present */}
      {routeInfo && (
        <div className="absolute top-16 left-3 z-20 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-950/90 border border-emerald-500/40 text-xs text-emerald-200 shadow-lg backdrop-blur-md">
          <Navigation className="w-3.5 h-3.5 text-emerald-400" />
          <span>
            Est. Distance: <strong className="text-white">{formatDistance(routeInfo.distanceMeters)}</strong> (~{routeInfo.estimatedMinutes} mins)
          </span>
        </div>
      )}

      {/* Interactive SVG Campus Map */}
      <svg
        ref={svgRef}
        data-testid="campus-map-svg"
        viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
        onClick={handleMapClick}
        className={`w-full h-full select-none ${
          interactiveMode !== 'none' ? 'cursor-crosshair' : 'cursor-grab'
        }`}
      >
        <defs>
          {/* Subtle Grid Pattern */}
          <pattern id="campus-grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255, 255, 255, 0.04)" strokeWidth="1" />
          </pattern>

          {/* Gradients */}
          <linearGradient id="routeGradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#06b6d4" />
          </linearGradient>

          <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* Transformed Group for Zoom and Pan */}
        <g
          transform={`translate(${panOffset.x + (SVG_WIDTH * (1 - zoomLevel)) / 2}, ${
            panOffset.y + (SVG_HEIGHT * (1 - zoomLevel)) / 2
          }) scale(${zoomLevel})`}
        >
          {/* Base Background */}
          <rect width={SVG_WIDTH} height={SVG_HEIGHT} fill="#0b1320" />
          <rect width={SVG_WIDTH} height={SVG_HEIGHT} fill="url(#campus-grid)" />

          {/* Campus Boundaries & Green Belts */}
          {currentZone === 'Samaru' ? (
            <>
              {/* Samaru Campus Outline */}
              <polygon
                points="120,620 280,650 500,640 850,580 920,400 890,140 680,80 420,90 180,180 100,420"
                fill="#0f231e"
                stroke="#10b981"
                strokeWidth="1.5"
                strokeOpacity="0.3"
              />
              {/* Agricultural & Dam Green Area */}
              <path
                d="M 120,620 Q 220,500 200,320 Q 140,240 100,420 Z"
                fill="#06382c"
                fillOpacity="0.4"
              />
              {/* Roads / Main Thoroughfares */}
              {/* Sokoto Road Axis (South to North-East) */}
              <path
                d="M 420,680 L 440,580 L 490,440 L 510,320 L 520,160 L 525,60"
                fill="none"
                stroke="#334155"
                strokeWidth="9"
                strokeLinecap="round"
              />
              <path
                d="M 420,680 L 440,580 L 490,440 L 510,320 L 520,160 L 525,60"
                fill="none"
                stroke="#475569"
                strokeWidth="2"
                strokeDasharray="8 6"
              />
              {/* Faculty Avenue Ring Road */}
              <path
                d="M 280,480 Q 360,420 500,430 T 780,420 Q 750,260 520,240 T 320,320 Z"
                fill="none"
                stroke="#334155"
                strokeWidth="6"
                strokeLinejoin="round"
              />
              {/* Hostel Access Lane */}
              <path
                d="M 320,520 L 330,350 L 380,220"
                fill="none"
                stroke="#1e293b"
                strokeWidth="5"
              />
            </>
          ) : (
            <>
              {/* Kongo Campus Outline */}
              <polygon
                points="200,600 550,620 820,520 850,220 600,100 220,180"
                fill="#0f231e"
                stroke="#10b981"
                strokeWidth="1.5"
                strokeOpacity="0.3"
              />
              {/* Kongo Main Road */}
              <path
                d="M 380,650 L 460,450 L 560,250 L 620,100"
                fill="none"
                stroke="#334155"
                strokeWidth="8"
                strokeLinecap="round"
              />
              <path
                d="M 380,650 L 460,450 L 560,250 L 620,100"
                fill="none"
                stroke="#475569"
                strokeWidth="2"
                strokeDasharray="8 6"
              />
            </>
          )}

          {/* Route Preview Polyline */}
          {routePolylinePoints && (
            <>
              <polyline
                points={routePolylinePoints}
                fill="none"
                stroke="url(#routeGradient)"
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
                filter="url(#glow)"
              />
              <polyline
                points={routePolylinePoints}
                fill="none"
                stroke="#ffffff"
                strokeWidth="2"
                strokeDasharray="8 6"
                strokeLinecap="round"
              />
            </>
          )}

          {/* Approximate Nearby Runners (Privacy-preserving aggregate indicators) */}
          {nearbyRunners.map((runnerCoord, idx) => {
            const pt = project(runnerCoord);
            return (
              <g key={`nearby-runner-${idx}`} transform={`translate(${pt.x}, ${pt.y})`}>
                <circle r="14" fill="#10b981" fillOpacity="0.15" />
                <circle r="7" fill="#10b981" fillOpacity="0.4" />
                <circle r="3.5" fill="#34d399" />
              </g>
            );
          })}

          {/* Registered Campus Landmarks */}
          {landmarks.map((lm) => {
            const pt = project(lm.coordinates);
            const isSelected = selectedLandmarkId === lm.id;
            const isHovered = hoveredLandmark?.id === lm.id;

            let badgeColor = '#64748b'; // Slate for gates/misc
            if (lm.area === 'Hostels') badgeColor = '#a855f7'; // Purple
            else if (lm.area === 'Faculties') badgeColor = '#3b82f6'; // Blue
            else if (lm.area === 'Commercial') badgeColor = '#f59e0b'; // Amber
            else if (lm.area === 'Admin & Services') badgeColor = '#06b6d4'; // Cyan
            else if (lm.area === 'Health & Sports') badgeColor = '#ec4899'; // Pink

            return (
              <g
                key={lm.id}
                transform={`translate(${pt.x}, ${pt.y})`}
                className="cursor-pointer transition-transform"
                onClick={(e) => handleLandmarkClick(lm, e)}
                onMouseEnter={() => setHoveredLandmark(lm)}
                onMouseLeave={() => setHoveredLandmark(null)}
              >
                {/* Highlight ring if selected or hovered */}
                {(isSelected || isHovered) && (
                  <circle
                    r="16"
                    fill="none"
                    stroke={badgeColor}
                    strokeWidth="2"
                    strokeDasharray="4 2"
                    className="animate-spin"
                    style={{ transformOrigin: 'center' }}
                  />
                )}

                {/* Base Landmark Dot */}
                <circle r="6" fill={badgeColor} stroke="#0f172a" strokeWidth="1.5" />
                <circle r="2" fill="#ffffff" />

                {/* Landmark Label */}
                {showLandmarkLabels && (lm.popular || isHovered || isSelected) && (
                  <g transform="translate(0, -12)">
                    <rect
                      x="-50"
                      y="-16"
                      width="100"
                      height="16"
                      rx="4"
                      fill="#0f172a"
                      fillOpacity="0.85"
                      stroke="rgba(255,255,255,0.15)"
                      strokeWidth="0.5"
                    />
                    <text
                      textAnchor="middle"
                      y="-5"
                      fill="#e2e8f0"
                      fontSize="9"
                      fontWeight="500"
                    >
                      {lm.name.length > 18 ? lm.name.slice(0, 16) + '…' : lm.name}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Active Assigned Runner Marker (Authorized Order Tracking) */}
          {runnerPoint && (
            <g transform={`translate(${runnerPoint.x}, ${runnerPoint.y})`}>
              <circle r="18" fill="#f59e0b" fillOpacity="0.25" className="animate-ping" />
              <circle r="10" fill="#f59e0b" stroke="#ffffff" strokeWidth="2" />
              <circle r="4" fill="#ffffff" />
            </g>
          )}

          {/* Pickup Marker (Green Pin) */}
          {pickupPoint && (
            <g transform={`translate(${pickupPoint.x}, ${pickupPoint.y})`}>
              <circle r="16" fill="#10b981" fillOpacity="0.25" className="animate-pulse" />
              <path
                d="M 0,0 L -8,-22 A 8,8 0 1,1 8,-22 Z"
                fill="#10b981"
                stroke="#ffffff"
                strokeWidth="1.5"
              />
              <circle cx="0" cy="-22" r="3.5" fill="#ffffff" />
              <text
                textAnchor="middle"
                y="-32"
                fill="#10b981"
                fontSize="11"
                fontWeight="700"
                filter="url(#glow)"
              >
                PICKUP
              </text>
            </g>
          )}

          {/* Dropoff Marker (Blue Pin) */}
          {dropoffPoint && (
            <g transform={`translate(${dropoffPoint.x}, ${dropoffPoint.y})`}>
              <circle r="16" fill="#3b82f6" fillOpacity="0.25" className="animate-pulse" />
              <path
                d="M 0,0 L -8,-22 A 8,8 0 1,1 8,-22 Z"
                fill="#3b82f6"
                stroke="#ffffff"
                strokeWidth="1.5"
              />
              <circle cx="0" cy="-22" r="3.5" fill="#ffffff" />
              <text
                textAnchor="middle"
                y="-32"
                fill="#60a5fa"
                fontSize="11"
                fontWeight="700"
                filter="url(#glow)"
              >
                DROPOFF
              </text>
            </g>
          )}
        </g>
      </svg>

      {/* Map Legend */}
      {showLegend && (
        <div className="absolute bottom-2 right-2 z-20 flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-md bg-slate-900/85 backdrop-blur-md border border-white/10 text-[10px] text-slate-300">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-purple-400 inline-block" /> Hostels
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-blue-400 inline-block" /> Faculties
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" /> Commercial
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" /> Gates
          </span>
        </div>
      )}
    </div>
  );
}
