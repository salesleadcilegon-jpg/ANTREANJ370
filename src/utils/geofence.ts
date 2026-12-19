export const DEFAULT_STORE_LATITUDE = -6.0246;
export const DEFAULT_STORE_LONGITUDE = 106.0699;
export const DEFAULT_CHECKIN_RADIUS_METERS = 200;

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
  if (typeof radius !== 'number' || !Number.isFinite(radius)) {
    return DEFAULT_CHECKIN_RADIUS_METERS;
  }
  return Math.max(50, Math.min(2000, Math.round(radius)));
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
  const safeTargetLat = isValidCoordinatePair(targetLat, targetLng)
    ? targetLat
    : DEFAULT_STORE_LATITUDE;
  const safeTargetLng = isValidCoordinatePair(targetLat, targetLng)
    ? targetLng
    : DEFAULT_STORE_LONGITUDE;
  const safeRadius = sanitizeRadiusMeters(radiusMeters);

  if (!isValidCoordinatePair(userLat, userLng)) {
    return {
      validCoordinates: false,
      withinRadius: false,
      distanceMeters: Infinity,
      radiusMeters: safeRadius,
      targetLatitude: safeTargetLat,
      targetLongitude: safeTargetLng,
    };
  }

  const dist = Math.round(
    haversineDistanceMeters(userLat, userLng, safeTargetLat, safeTargetLng),
  );

  return {
    validCoordinates: true,
    withinRadius: dist <= safeRadius,
    distanceMeters: dist,
    radiusMeters: safeRadius,
    targetLatitude: safeTargetLat,
    targetLongitude: safeTargetLng,
  };
}
