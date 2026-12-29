import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_CHECKIN_RADIUS_METERS,
  DEFAULT_STORE_LATITUDE,
  DEFAULT_STORE_LONGITUDE,
  evaluateStoreGeofence,
  haversineDistanceMeters,
  sanitizeRadiusMeters,
  sanitizeStoreCoordinates,
} from './geofence';

test('exact Cilegon Center Mall coordinate is 0m and within radius', () => {
  const res = evaluateStoreGeofence(
    DEFAULT_STORE_LATITUDE,
    DEFAULT_STORE_LONGITUDE,
    DEFAULT_STORE_LATITUDE,
    DEFAULT_STORE_LONGITUDE,
    DEFAULT_CHECKIN_RADIUS_METERS,
  );
  assert.equal(res.validCoordinates, true);
  assert.equal(res.withinRadius, true);
  assert.equal(res.distanceMeters, 0);
});

test('coordinate ~100m away inside mall parking is accepted', () => {
  // ~0.0009 deg latitude ~= 100 meters
  const res = evaluateStoreGeofence(
    DEFAULT_STORE_LATITUDE + 0.0009,
    DEFAULT_STORE_LONGITUDE,
    DEFAULT_STORE_LATITUDE,
    DEFAULT_STORE_LONGITUDE,
    200,
  );
  assert.equal(res.validCoordinates, true);
  assert.equal(res.withinRadius, true);
  assert.ok(res.distanceMeters > 85 && res.distanceMeters < 115);
});

test('coordinate 500m away outside mall is rejected when radius is 200m', () => {
  const res = evaluateStoreGeofence(
    DEFAULT_STORE_LATITUDE + 0.0045,
    DEFAULT_STORE_LONGITUDE,
    DEFAULT_STORE_LATITUDE,
    DEFAULT_STORE_LONGITUDE,
    200,
  );
  assert.equal(res.validCoordinates, true);
  assert.equal(res.withinRadius, false);
  assert.ok(res.distanceMeters > 450 && res.distanceMeters < 550);
});

test('invalid coordinates are safely rejected', () => {
  const res = evaluateStoreGeofence(Number.NaN, 106.0699);
  assert.equal(res.validCoordinates, false);
  assert.equal(res.withinRadius, false);
});

test('corrupted Indonesian-locale coordinates and radius recover to Cilegon Center Mall defaults', () => {
  const coords = sanitizeStoreCoordinates('-60.156', '1.060.531');
  assert.equal(coords.latitude, DEFAULT_STORE_LATITUDE);
  assert.equal(coords.longitude, DEFAULT_STORE_LONGITUDE);
  assert.equal(sanitizeRadiusMeters(2000000000000), DEFAULT_CHECKIN_RADIUS_METERS);

  const valid = sanitizeStoreCoordinates('-6.0246', '106.0699');
  assert.equal(valid.latitude, -6.0246);
  assert.equal(valid.longitude, 106.0699);
});

test('haversineDistanceMeters matches known Jakarta-Cilegon range', () => {
  const distKm = haversineDistanceMeters(-6.0246, 106.0699, -6.2088, 106.8456) / 1000;
  assert.ok(distKm > 85 && distKm < 92);
});
