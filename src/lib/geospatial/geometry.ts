const EARTH_RADIUS_METERS = 6371008.8;

export interface LatLngPoint {
  latitude: number;
  longitude: number;
}

export interface GeoJsonLineString {
  type: 'LineString';
  coordinates: Array<[number, number]>;
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function toDegrees(radians: number): number {
  return (radians * 180) / Math.PI;
}

export function isValidLatLng(latitude: number, longitude: number): boolean {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return false;
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return false;
  }
  if (latitude === 0 && longitude === 0) {
    return false;
  }
  return true;
}

/**
 * Computes geodesic distance in metres between two WGS84 points using the Haversine formula.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  if (lat1 === lat2 && lng1 === lng2) {
    return 0;
  }
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const rLat1 = toRadians(lat1);
  const rLat2 = toRadians(lat2);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);

  const a =
    sinDLat * sinDLat +
    Math.cos(rLat1) * Math.cos(rLat2) * sinDLng * sinDLng;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));

  return EARTH_RADIUS_METERS * c;
}

/**
 * Computes initial compass bearing in degrees [0, 360) clockwise from true North.
 */
export function computeBearingDegrees(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const rLat1 = toRadians(lat1);
  const rLat2 = toRadians(lat2);
  const dLng = toRadians(lng2 - lng1);

  const y = Math.sin(dLng) * Math.cos(rLat2);
  const x =
    Math.cos(rLat1) * Math.sin(rLat2) -
    Math.sin(rLat1) * Math.cos(rLat2) * Math.cos(dLng);

  const deg = (toDegrees(Math.atan2(y, x)) + 360) % 360;
  return Number(deg.toFixed(2));
}

/**
 * Signed turn angle in degrees [-180, 180]. Positive = right turn, negative = left turn.
 */
export function computeTurnAngleDegrees(
  incomingBearing: number,
  outgoingBearing: number,
): number {
  let diff = ((outgoingBearing - incomingBearing + 540) % 360) - 180;
  if (diff === -180) diff = 180;
  return Number(diff.toFixed(2));
}

export function calculatePolylineDistanceMeters(coords: LatLngPoint[]): number {
  if (coords.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    total += haversineDistanceMeters(
      coords[i - 1].latitude,
      coords[i - 1].longitude,
      coords[i].latitude,
      coords[i].longitude,
    );
  }
  return Number(total.toFixed(2));
}

/**
 * Projects a WGS84 point onto a nearby local tangent plane around `segA` to find the
 * closest point on segment [segA, segB] and perpendicular distance in metres.
 */
export function nearestPointOnSegmentMeters(
  point: LatLngPoint,
  segA: LatLngPoint,
  segB: LatLngPoint,
): {
  distanceMeters: number;
  projected: LatLngPoint;
  t: number;
} {
  const cosLat = Math.cos(toRadians(segA.latitude));
  const metersPerDegLat = 111132.954;
  const metersPerDegLng = 111319.491 * Math.max(0.01, cosLat);

  const ax = 0;
  const ay = 0;
  const bx = (segB.longitude - segA.longitude) * metersPerDegLng;
  const by = (segB.latitude - segA.latitude) * metersPerDegLat;
  const px = (point.longitude - segA.longitude) * metersPerDegLng;
  const py = (point.latitude - segA.latitude) * metersPerDegLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  let t = 0;
  if (lenSq > 0) {
    t = Math.max(0, Math.min(1, (px * dx + py * dy) / lenSq));
  }

  const projLng = segA.longitude + (segB.longitude - segA.longitude) * t;
  const projLat = segA.latitude + (segB.latitude - segA.latitude) * t;

  return {
    distanceMeters: haversineDistanceMeters(point.latitude, point.longitude, projLat, projLng),
    projected: { latitude: projLat, longitude: projLng },
    t,
  };
}

export function nearestPointOnPolylineMeters(
  point: LatLngPoint,
  polyline: LatLngPoint[],
): {
  distanceMeters: number;
  projected: LatLngPoint | null;
  segmentIndex: number;
} {
  if (polyline.length === 0) {
    return { distanceMeters: Infinity, projected: null, segmentIndex: -1 };
  }
  if (polyline.length === 1) {
    return {
      distanceMeters: haversineDistanceMeters(
        point.latitude,
        point.longitude,
        polyline[0].latitude,
        polyline[0].longitude,
      ),
      projected: polyline[0],
      segmentIndex: 0,
    };
  }

  let bestDistance = Infinity;
  let bestProjected: LatLngPoint | null = null;
  let bestIndex = -1;

  for (let i = 0; i < polyline.length - 1; i++) {
    const res = nearestPointOnSegmentMeters(point, polyline[i], polyline[i + 1]);
    if (res.distanceMeters < bestDistance) {
      bestDistance = res.distanceMeters;
      bestProjected = res.projected;
      bestIndex = i;
    }
  }

  return {
    distanceMeters: Number(bestDistance.toFixed(2)),
    projected: bestProjected,
    segmentIndex: bestIndex,
  };
}

/**
 * Builds GeoJSON LineString enforcing [longitude, latitude] coordinate ordering.
 */
export function lineStringGeoJsonFromCoords(coords: LatLngPoint[]): GeoJsonLineString {
  return {
    type: 'LineString',
    coordinates: coords.map((pt) => [
      Number(pt.longitude.toFixed(7)),
      Number(pt.latitude.toFixed(7)),
    ]),
  };
}

export function parseLineStringGeoJson(geojson: unknown): LatLngPoint[] {
  if (!geojson || typeof geojson !== 'object') {
    return [];
  }
  const obj = geojson as { type?: unknown; coordinates?: unknown };
  if (obj.type !== 'LineString' || !Array.isArray(obj.coordinates)) {
    return [];
  }

  const parsed: LatLngPoint[] = [];
  for (const item of obj.coordinates) {
    if (!Array.isArray(item) || item.length < 2) {
      return [];
    }
    const lng = Number(item[0]);
    const lat = Number(item[1]);
    if (!isValidLatLng(lat, lng)) {
      return [];
    }
    parsed.push({ latitude: lat, longitude: lng });
  }
  return parsed;
}
