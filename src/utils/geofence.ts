export const DEFAULT_STORE_LATITUDE = -6.0246;
export const DEFAULT_STORE_LONGITUDE = 106.0699;
export const MIN_CHECKIN_RADIUS_METERS = 1000;
export const MAX_CHECKIN_RADIUS_METERS = 5000;
export const DEFAULT_CHECKIN_RADIUS_METERS = 1000;

export interface GeofenceEvaluation {
  validCoordinates: boolean;
  withinRadius: boolean;
  distanceMeters: number;
  radiusMeters: number;
  targetLatitude: number;
  targetLongitude: number;
}

const EARTH_RADIUS_METERS = 6371000;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function isValidCoordinatePair(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Checks whether coordinates fall within reasonable Indonesia geographic bounds.
 * Guards against Google Sheets Indonesian-locale USER_ENTERED corruption
 * (e.g. "-6.0156" -> "-60.156" or "106.0531" -> "1.060.531").
 */
export function isReasonableIndonesiaCoordinate(lat: number, lng: number): boolean {
  return (
    isValidCoordinatePair(lat, lng) &&
    lat >= -12 &&
    lat <= 7 &&
    lng >= 94 &&
    lng <= 142
  );
}

/**
 * Parses a potentially locale-formatted coordinate string from Google Sheets.
 * Falls back safely to NaN when ambiguous/corrupted (e.g. "1.060.531").
 */
export function parseRawCoordinate(raw: string | number | undefined | null): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  const trimmed = String(raw ?? '').trim().replace(',', '.');
  if (!trimmed) return NaN;
  // Reject multiple dots (e.g. "1.060.531" caused by Indonesian thousands formatting)
  if ((trimmed.match(/\./g) ?? []).length > 1) return NaN;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : NaN;
}

/**
 * Sanitizes stored mall coordinates, falling back to Cilegon Center Mall defaults
 * whenever values are missing, NaN, or corrupted by spreadsheet locale formatting.
 */
export function sanitizeStoreCoordinates(
  lat: number | string | undefined | null,
  lng: number | string | undefined | null,
): { latitude: number; longitude: number } {
  const parsedLat = parseRawCoordinate(lat);
  const parsedLng = parseRawCoordinate(lng);
  if (isReasonableIndonesiaCoordinate(parsedLat, parsedLng)) {
    return { latitude: parsedLat, longitude: parsedLng };
  }
  return {
    latitude: DEFAULT_STORE_LATITUDE,
    longitude: DEFAULT_STORE_LONGITUDE,
  };
}

/**
 * Calculates great-circle distance between two GPS coordinates in meters (Haversine formula).
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

export function sanitizeRadiusMeters(radius: number | undefined | null): number {
  if (typeof radius !== 'number' || !Number.isFinite(radius) || radius <= 0) {
    return DEFAULT_CHECKIN_RADIUS_METERS;
  }
  // Guard against Indonesian-locale corruption such as "2000000000000"
  if (radius > 50000) {
    return DEFAULT_CHECKIN_RADIUS_METERS;
  }
  return Math.max(MIN_CHECKIN_RADIUS_METERS, Math.min(MAX_CHECKIN_RADIUS_METERS, Math.round(radius)));
}

/**
 * Evaluates whether a user's GPS coordinate falls within the allowed check-in radius
 * around Informa Cilegon Center Mall (or Admin-configured store coordinate).
 */
export function evaluateStoreGeofence(
  userLat: number,
  userLng: number,
  targetLat: number = DEFAULT_STORE_LATITUDE,
  targetLng: number = DEFAULT_STORE_LONGITUDE,
  radiusMeters: number = DEFAULT_CHECKIN_RADIUS_METERS,
): GeofenceEvaluation {
  const safeTarget = sanitizeStoreCoordinates(targetLat, targetLng);
  const safeRadius = sanitizeRadiusMeters(radiusMeters);

  if (!isValidCoordinatePair(userLat, userLng)) {
    return {
      validCoordinates: false,
      withinRadius: false,
      distanceMeters: Infinity,
      radiusMeters: safeRadius,
      targetLatitude: safeTarget.latitude,
      targetLongitude: safeTarget.longitude,
    };
  }

  const dist = Math.round(
    haversineDistanceMeters(userLat, userLng, safeTarget.latitude, safeTarget.longitude),
  );

  return {
    validCoordinates: true,
    withinRadius: dist <= safeRadius,
    distanceMeters: dist,
    radiusMeters: safeRadius,
    targetLatitude: safeTarget.latitude,
    targetLongitude: safeTarget.longitude,
  };
}
