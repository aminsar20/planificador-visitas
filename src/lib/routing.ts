import { GeoPoint } from '@/domain/types';
import { PRECOMPUTED_MATRIX } from '@/domain/seed';

export interface LegEstimate {
  distanceKm: number;
  durationMin: number;
  isEstimated: boolean;
}

function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function getRoadLeg(from: GeoPoint, to: GeoPoint): LegEstimate {
  if (from.lat === to.lat && from.lng === to.lng) {
    return { distanceKm: 0, durationMin: 0, isEstimated: false };
  }

  const forwardKey = `${from.label}->${to.label}`;
  const reverseKey = `${to.label}->${from.label}`;

  if (PRECOMPUTED_MATRIX[forwardKey]) {
    return { ...PRECOMPUTED_MATRIX[forwardKey], isEstimated: false };
  }
  if (PRECOMPUTED_MATRIX[reverseKey]) {
    return { ...PRECOMPUTED_MATRIX[reverseKey], isEstimated: false };
  }

  // Fallback cuando falta el trayecto en la matriz vial:
  // Factor de tortuosidad urbana 1.35x y velocidad promedio 30 km/h
  const straightKm = haversineKm(from, to);
  const distanceKm = Number((straightKm * 1.35).toFixed(2));
  const durationMin = Math.max(5, Math.ceil((distanceKm / 30) * 60));

  return { distanceKm, durationMin, isEstimated: true };
}