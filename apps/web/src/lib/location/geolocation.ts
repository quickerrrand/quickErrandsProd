import { Coordinates, CampusZone, GeolocationState } from './types';
import { SAMARU_CAMPUS_BOUNDS, KONGO_CAMPUS_BOUNDS, detectCampusZone, getNearestLandmark } from './abu-landmarks';

export interface GeolocationResult {
  coordinates: Coordinates;
  zone: CampusZone;
  nearestLandmarkName?: string;
  isSimulatedFallback: boolean;
  accuracyMeters?: number;
}

export interface GeolocationError {
  code: 'PERMISSION_DENIED' | 'POSITION_UNAVAILABLE' | 'TIMEOUT' | 'NOT_SUPPORTED';
  message: string;
}

/**
 * Request user's current GPS position using browser Geolocation API.
 * If user denies, or device is off campus / unavailable, provides structured error or campus center fallback.
 */
export async function requestCurrentLocation(options?: {
  enableHighAccuracy?: boolean;
  timeoutMs?: number;
  fallbackZone?: CampusZone;
}): Promise<GeolocationResult> {
  const { enableHighAccuracy = true, timeoutMs = 8000, fallbackZone = 'Samaru' } = options || {};

  if (typeof window === 'undefined' || !navigator.geolocation) {
    const fallbackCoords = fallbackZone === 'Kongo' ? KONGO_CAMPUS_BOUNDS.center : SAMARU_CAMPUS_BOUNDS.center;
    const nearest = getNearestLandmark(fallbackCoords);
    return {
      coordinates: fallbackCoords,
      zone: fallbackZone,
      nearestLandmarkName: nearest.name,
      isSimulatedFallback: true,
    };
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const rawCoords: Coordinates = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };
        const zone = detectCampusZone(rawCoords);
        const nearest = getNearestLandmark(rawCoords);

        resolve({
          coordinates: rawCoords,
          zone,
          nearestLandmarkName: nearest.name,
          isSimulatedFallback: false,
          accuracyMeters: Math.round(position.coords.accuracy),
        });
      },
      () => {
        const fallbackCoords = fallbackZone === 'Kongo' ? KONGO_CAMPUS_BOUNDS.center : SAMARU_CAMPUS_BOUNDS.center;
        const nearest = getNearestLandmark(fallbackCoords);

        // Any geolocation error resolves with campus-centre coordinates marked as a simulated fallback.
        resolve({
          coordinates: fallbackCoords,
          zone: fallbackZone,
          nearestLandmarkName: nearest.name,
          isSimulatedFallback: true,
        });
      },
      {
        enableHighAccuracy,
        timeout: timeoutMs,
        maximumAge: 30000,
      }
    );
  });
}

/**
 * Check permission query status if supported by navigator.permissions.
 */
export async function checkGeolocationPermission(): Promise<GeolocationState> {
  if (typeof window === 'undefined' || !navigator.permissions) {
    return 'prompt';
  }

  try {
    const status = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
    return status.state as GeolocationState;
  } catch {
    return 'prompt';
  }
}
