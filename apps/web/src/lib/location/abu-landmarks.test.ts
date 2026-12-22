import { describe, it, expect } from 'vitest';
import {
  searchLandmarks,
  getLandmarkById,
  calculateDistanceMeters,
  formatDistance,
  estimateDeliveryMinutes,
  detectCampusZone,
  getNearestLandmark,
  buildRoutePreview,
  SAMARU_CAMPUS_BOUNDS,
  KONGO_CAMPUS_BOUNDS,
} from './abu-landmarks';

describe('ABU Landmarks & Location Utilities', () => {
  it('searches landmarks by name, area and aliases', () => {
    const suleimanResults = searchLandmarks('suleiman');
    expect(suleimanResults.length).toBeGreaterThan(0);
    expect(suleimanResults[0].id).toBe('suleiman-hall');

    const libraryResults = searchLandmarks('kil');
    expect(libraryResults.length).toBeGreaterThan(0);
    expect(libraryResults[0].id).toBe('kashim-ibrahim-library');

    const kongoResults = searchLandmarks('law', 'Kongo');
    expect(kongoResults.some((lm) => lm.id === 'kongo-faculty-law')).toBe(true);
  });

  it('retrieves landmarks by ID', () => {
    const lm = getLandmarkById('danfodio-hall');
    expect(lm).toBeDefined();
    expect(lm?.name).toBe('Danfodio Hall');
    expect(lm?.zone).toBe('Samaru');
  });

  it('calculates geographic distance with Haversine formula accurately', () => {
    // Distance between Suleiman Hall and Kashim Ibrahim Library (~850m - 950m)
    const suleiman = getLandmarkById('suleiman-hall')!.coordinates;
    const kil = getLandmarkById('kashim-ibrahim-library')!.coordinates;

    const distance = calculateDistanceMeters(suleiman, kil);
    expect(distance).toBeGreaterThan(600);
    expect(distance).toBeLessThan(1200);

    expect(formatDistance(450)).toBe('450 m');
    expect(formatDistance(1600)).toBe('1.6 km');
  });

  it('estimates delivery minutes realistically', () => {
    expect(estimateDeliveryMinutes(500)).toBe(5);
    expect(estimateDeliveryMinutes(2000)).toBe(11);
  });

  it('detects campus zones correctly', () => {
    expect(detectCampusZone(SAMARU_CAMPUS_BOUNDS.center)).toBe('Samaru');
    expect(detectCampusZone(KONGO_CAMPUS_BOUNDS.center)).toBe('Kongo');
    expect(detectCampusZone({ lat: 10.5, lng: 7.4 })).toBe('Off-Campus');
  });

  it('finds nearest landmark', () => {
    const coordsNearMainGate = { lat: 11.1422, lng: 7.6482 };
    const nearest = getNearestLandmark(coordsNearMainGate);
    expect(nearest.id).toBe('samaru-main-gate');
  });

  it('generates multi-point route polylines and route preview', () => {
    const origin = getLandmarkById('samaru-main-gate')!.coordinates;
    const dest = getLandmarkById('suleiman-hall')!.coordinates;

    const preview = buildRoutePreview(origin, dest, 'Samaru Main Gate', 'Suleiman Hall');
    expect(preview.polyline.length).toBe(4);
    expect(preview.distanceMeters).toBeGreaterThan(0);
    expect(preview.estimatedMinutes).toBeGreaterThanOrEqual(5);
  });
});
