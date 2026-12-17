export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: Array<Array<[number, number]>>;
}

export interface PolygonValidationResult {
  valid: boolean;
  normalizedPolygon: GeoJsonPolygon | null;
  errors: string[];
  warnings: string[];
  vertexCount: number;
  approximateAreaSqMeters: number;
  bounds: {
    north: number;
    south: number;
    east: number;
    west: number;
  } | null;
}

export interface EnclosingCircle {
  center: LatLngPoint;
  radiusMeters: number;
}

export const COMMUNITY_BOUNDARY_DISCLAIMER =
  'Operational application service boundary for Toru-Orua community discovery only — not an official administrative or governmental boundary.';

export function isValidCoordinatePair(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6) return false;
  return true;
}

/**
 * Haversine geodesic distance in metres between two WGS84 points.
 */
export function haversineDistanceMeters(a: LatLngPoint, b: LatLngPoint): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function pointsEqual(a: [number, number], b: [number, number], eps = 1e-9): boolean {
  return Math.abs(a[0] - b[0]) <= eps && Math.abs(a[1] - b[1]) <= eps;
}

function orientation(
  p: [number, number],
  q: [number, number],
  r: [number, number],
): number {
  const val = (q[1] - p[1]) * (r[0] - q[0]) - (q[0] - p[0]) * (r[1] - q[1]);
  if (Math.abs(val) < 1e-12) return 0;
  return val > 0 ? 1 : 2;
}

function onSegment(
  p: [number, number],
  q: [number, number],
  r: [number, number],
): boolean {
  return (
    q[0] <= Math.max(p[0], r[0]) + 1e-12 &&
    q[0] >= Math.min(p[0], r[0]) - 1e-12 &&
    q[1] <= Math.max(p[1], r[1]) + 1e-12 &&
    q[1] >= Math.min(p[1], r[1]) - 1e-12
  );
}

function segmentsIntersect(
  a1: [number, number],
  a2: [number, number],
  b1: [number, number],
  b2: [number, number],
): boolean {
  const o1 = orientation(a1, a2, b1);
  const o2 = orientation(a1, a2, b2);
  const o3 = orientation(b1, b2, a1);
  const o4 = orientation(b1, b2, a2);

  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(a1, b1, a2)) return true;
  if (o2 === 0 && onSegment(a1, b2, a2)) return true;
  if (o3 === 0 && onSegment(b1, a1, b2)) return true;
  if (o4 === 0 && onSegment(b1, a2, b2)) return true;
  return false;
}

function hasSelfIntersection(closedRing: Array<[number, number]>): boolean {
  const edgeCount = closedRing.length - 1;
  if (edgeCount < 3) return true;

  for (let i = 0; i < edgeCount; i++) {
    const a1 = closedRing[i];
    const a2 = closedRing[i + 1];
    if (pointsEqual(a1, a2)) {
      return true;
    }

    for (let j = i + 1; j < edgeCount; j++) {
      const b1 = closedRing[j];
      const b2 = closedRing[j + 1];

      // Adjacent edges naturally share one endpoint
      const isAdjacent =
        j === i + 1 || (i === 0 && j === edgeCount - 1);

      if (isAdjacent) {
        // Check backtracking / collinear overlap between adjacent edges
        if (i === 0 && j === edgeCount - 1) {
          if (pointsEqual(a2, b1) && edgeCount > 2) return true;
        } else {
          if (pointsEqual(a1, b2)) return true;
          // Collinear foldback: third vertex falls onto the previous segment
          const o = orientation(a1, a2, b2);
          if (o === 0 && onSegment(a1, b2, a2)) return true;
        }
        continue;
      }

      if (segmentsIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Computes approximate geodesic polygon area in square metres using spherical excess approximation.
 */
export function computeApproximateAreaSqMeters(
  closedRing: Array<[number, number]>,
): number {
  if (closedRing.length < 4) return 0;
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  let area = 0;
  for (let i = 0; i < closedRing.length - 1; i++) {
    const [lng1, lat1] = closedRing[i];
    const [lng2, lat2] = closedRing[i + 1];
    area +=
      toRad(lng2 - lng1) * (2 + Math.sin(toRad(lat1)) + Math.sin(toRad(lat2)));
  }
  return Math.abs((area * R * R) / 2);
}

/**
 * Unwraps Feature<Polygon> or raw Polygon GeoJSON into an outer/inner GeoJsonPolygon structure.
 */
export function extractRawPolygonObject(
  input: unknown,
): { type: string; coordinates: unknown } | null {
  if (!input || typeof input !== 'object') return null;
  const candidate = input as Record<string, unknown>;
  if (candidate.type === 'Feature' && candidate.geometry) {
    return extractRawPolygonObject(candidate.geometry);
  }
  if (candidate.type === 'FeatureCollection' && Array.isArray(candidate.features)) {
    if (candidate.features.length !== 1) return null;
    return extractRawPolygonObject(candidate.features[0]);
  }
  if (typeof candidate.type === 'string' && 'coordinates' in candidate) {
    return { type: candidate.type, coordinates: candidate.coordinates };
  }
  return null;
}

/**
 * Builds a closed GeoJSON Polygon from map-drawn lat/lng vertices.
 */
export function buildPolygonGeoJsonFromLatLngs(
  vertices: LatLngPoint[],
): GeoJsonPolygon {
  const ring: Array<[number, number]> = vertices.map((v) => [
    Number(v.lng.toFixed(7)),
    Number(v.lat.toFixed(7)),
  ]);
  if (ring.length >= 1 && !pointsEqual(ring[0], ring[ring.length - 1])) {
    ring.push([...ring[0]]);
  }
  return {
    type: 'Polygon',
    coordinates: [ring],
  };
}

/**
 * Extracts outer-ring LatLngPoint[] (without duplicate closing vertex) for map vertex editing.
 */
export function extractEditableVertices(geoJson: unknown): LatLngPoint[] {
  const parsed = validateBoundaryPolygonGeoJson(geoJson);
  const outer = parsed.normalizedPolygon?.coordinates[0] ?? [];
  if (outer.length === 0) return [];
  const last = outer[outer.length - 1];
  const sliceEnd =
    outer.length > 1 && pointsEqual(outer[0], last) ? outer.length - 1 : outer.length;
  return outer.slice(0, sliceEnd).map(([lng, lat]) => ({ lat, lng }));
}

/**
 * Strictly validates a GeoJSON Polygon boundary:
 * - Only single Polygon / Feature<Polygon> accepted
 * - Finite WGS84 coordinates, rejecting Null Island [0, 0]
 * - Closed ring with >= 4 vertices (>= 3 distinct vertices)
 * - No self-intersections
 * - Non-degenerate area >= 100 sq metres
 */
export function validateBoundaryPolygonGeoJson(
  input: unknown,
): PolygonValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const polyObj = extractRawPolygonObject(input);
  if (!polyObj || polyObj.type !== 'Polygon' || !Array.isArray(polyObj.coordinates)) {
    return {
      valid: false,
      normalizedPolygon: null,
      errors: [
        'Boundary must be a GeoJSON Polygon (or single-Polygon Feature) with a valid coordinates array.',
      ],
      warnings,
      vertexCount: 0,
      approximateAreaSqMeters: 0,
      bounds: null,
    };
  }

  if (polyObj.coordinates.length === 0) {
    return {
      valid: false,
      normalizedPolygon: null,
      errors: ['Polygon must contain at least one outer coordinate ring.'],
      warnings,
      vertexCount: 0,
      approximateAreaSqMeters: 0,
      bounds: null,
    };
  }

  const normalizedRings: Array<Array<[number, number]>> = [];

  for (let ringIndex = 0; ringIndex < polyObj.coordinates.length; ringIndex++) {
    const rawRing = polyObj.coordinates[ringIndex];
    if (!Array.isArray(rawRing) || rawRing.length < 4) {
      errors.push(
        `Ring ${ringIndex + 1} must contain at least 4 coordinate pairs (at least 3 vertices plus a closing point).`,
      );
      continue;
    }

    const parsedRing: Array<[number, number]> = [];
    for (let ptIdx = 0; ptIdx < rawRing.length; ptIdx++) {
      const pair = rawRing[ptIdx];
      if (!Array.isArray(pair) || pair.length < 2) {
        errors.push(`Ring ${ringIndex + 1}, point ${ptIdx + 1} is not a [lng, lat] pair.`);
        continue;
      }
      const lng = Number(pair[0]);
      const lat = Number(pair[1]);
      if (!isValidCoordinatePair(lat, lng)) {
        errors.push(
          `Ring ${ringIndex + 1}, point ${ptIdx + 1} has out-of-range or invalid WGS84 coordinates.`,
        );
        continue;
      }
      parsedRing.push([lng, lat]);
    }

    if (parsedRing.length < 4) {
      continue;
    }

    if (!pointsEqual(parsedRing[0], parsedRing[parsedRing.length - 1])) {
      errors.push(
        `Ring ${ringIndex + 1} is not closed. The first and last coordinate pair must match.`,
      );
      continue;
    }

    // Count distinct non-closing vertices
    const uniqueCount = parsedRing.slice(0, -1).reduce((acc, pt, idx, arr) => {
      const dup = arr.slice(0, idx).some((prev) => pointsEqual(prev, pt));
      return dup ? acc : acc + 1;
    }, 0);

    if (uniqueCount < 3) {
      errors.push(`Ring ${ringIndex + 1} must have at least 3 distinct vertices.`);
      continue;
    }

    if (hasSelfIntersection(parsedRing)) {
      errors.push(
        `Ring ${ringIndex + 1} contains self-intersecting or overlapping edges.`,
      );
      continue;
    }

    normalizedRings.push(parsedRing);
  }

  if (errors.length > 0 || normalizedRings.length === 0) {
    return {
      valid: false,
      normalizedPolygon: null,
      errors,
      warnings,
      vertexCount: 0,
      approximateAreaSqMeters: 0,
      bounds: null,
    };
  }

  const outerRing = normalizedRings[0];
  const areaSqMeters = computeApproximateAreaSqMeters(outerRing);
  if (areaSqMeters < 100) {
    return {
      valid: false,
      normalizedPolygon: null,
      errors: [
        'Polygon area is too small or collinear (must enclose at least 100 square metres).',
      ],
      warnings,
      vertexCount: outerRing.length - 1,
      approximateAreaSqMeters: areaSqMeters,
      bounds: null,
    };
  }

  const normalizedPolygon: GeoJsonPolygon = {
    type: 'Polygon',
    coordinates: normalizedRings,
  };
  const bounds = computePolygonBounds(normalizedPolygon);

  if (bounds) {
    const latSpan = bounds.north - bounds.south;
    const lngSpan = bounds.east - bounds.west;
    if (latSpan > 1.5 || lngSpan > 1.5) {
      errors.push(
        'Coverage boundary is unexpectedly large (over 1.5 degrees wide). Restrict coverage to the UAT Campus / Toru-Orua operational zone.',
      );
      return {
        valid: false,
        normalizedPolygon: null,
        errors,
        warnings,
        vertexCount: outerRing.length - 1,
        approximateAreaSqMeters: areaSqMeters,
        bounds,
      };
    }
    if (latSpan > 0.25 || lngSpan > 0.25) {
      warnings.push(
        'Boundary spans more than 25 km; double-check that it reflects Toru-Orua community rather than the wider region.',
      );
    }
  }

  return {
    valid: true,
    normalizedPolygon,
    errors,
    warnings,
    vertexCount: outerRing.length - 1,
    approximateAreaSqMeters: Math.round(areaSqMeters),
    bounds,
  };
}

export function computePolygonBounds(polygon: GeoJsonPolygon): {
  north: number;
  south: number;
  east: number;
  west: number;
} | null {
  const ring = polygon.coordinates[0];
  if (!ring || ring.length === 0) return null;

  let north = -Infinity;
  let south = Infinity;
  let east = -Infinity;
  let west = Infinity;

  for (const [lng, lat] of ring) {
    if (lat > north) north = lat;
    if (lat < south) south = lat;
    if (lng > east) east = lng;
    if (lng < west) west = lng;
  }

  if (
    !Number.isFinite(north) ||
    !Number.isFinite(south) ||
    !Number.isFinite(east) ||
    !Number.isFinite(west)
  ) {
    return null;
  }

  return { north, south, east, west };
}

export function computeEnclosingCircle(
  polygon: GeoJsonPolygon,
): EnclosingCircle | null {
  const bounds = computePolygonBounds(polygon);
  const ring = polygon.coordinates[0];
  if (!bounds || !ring || ring.length < 4) return null;

  const center: LatLngPoint = {
    lat: (bounds.north + bounds.south) / 2,
    lng: (bounds.east + bounds.west) / 2,
  };

  let maxDistance = 0;
  for (const [lng, lat] of ring) {
    const dist = haversineDistanceMeters(center, { lat, lng });
    if (dist > maxDistance) {
      maxDistance = dist;
    }
  }

  const radiusMeters = Math.min(50000, Math.max(50, Math.ceil(maxDistance * 1.02)));
  return { center, radiusMeters };
}

function pointOnSegment2D(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): boolean {
  const cross = Math.abs((py - y1) * (x2 - x1) - (px - x1) * (y2 - y1));
  if (cross > 1e-10) return false;
  return (
    px >= Math.min(x1, x2) - 1e-9 &&
    px <= Math.max(x1, x2) + 1e-9 &&
    py >= Math.min(y1, y2) - 1e-9 &&
    py <= Math.max(y1, y2) + 1e-9
  );
}

function isPointInRing(lng: number, lat: number, ring: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];

    if (pointOnSegment2D(lng, lat, xi, yi, xj, yj)) {
      return true;
    }

    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Strictly checks whether a WGS84 point falls inside (or on the border of) a GeoJSON Polygon.
 * Supports inner exclusion rings (holes). Never trusts viewport or address strings.
 */
export function isPointInsidePolygon(
  lat: number,
  lng: number,
  geoJson: unknown,
): boolean {
  if (!isValidCoordinatePair(lat, lng)) return false;

  const validated = validateBoundaryPolygonGeoJson(geoJson);
  if (!validated.valid || !validated.normalizedPolygon || !validated.bounds) {
    return false;
  }

  const { bounds, normalizedPolygon } = validated;
  if (
    lat < bounds.south - 1e-9 ||
    lat > bounds.north + 1e-9 ||
    lng < bounds.west - 1e-9 ||
    lng > bounds.east + 1e-9
  ) {
    return false;
  }

  const [outerRing, ...holes] = normalizedPolygon.coordinates;
  if (!isPointInRing(lng, lat, outerRing)) {
    return false;
  }

  for (const hole of holes) {
    if (isPointInRing(lng, lat, hole)) {
      return false;
    }
  }

  return true;
}

export interface BoundaryCoverageRecordLike {
  area_scope?: string | null;
  status?: string | null;
  is_discovery_enabled?: boolean | null;
  boundary_geojson?: unknown;
}

/**
 * Public community discovery is permitted ONLY when an approved, verified, published
 * community boundary exists with valid geometry and discovery enabled.
 */
export function isCommunityDiscoveryOperational(
  boundary: BoundaryCoverageRecordLike | null | undefined,
  globalSettingEnabled = true,
): boolean {
  if (!globalSettingEnabled || !boundary) return false;
  if (boundary.area_scope !== 'community') return false;
  if (boundary.status !== 'published') return false;
  if (!boundary.is_discovery_enabled) return false;
  return validateBoundaryPolygonGeoJson(boundary.boundary_geojson).valid;
}

export interface PolylineBoundaryValidationResult {
  valid: boolean;
  outsidePointCount: number;
  crossingSegmentIndex: number | null;
  reason: string | null;
}

function segmentCrossesRingInterior(
  a: [number, number],
  b: [number, number],
  ring: Array<[number, number]>,
  mustBeInsideRing: boolean,
): boolean {
  for (let i = 0; i < ring.length - 1; i++) {
    const r1 = ring[i];
    const r2 = ring[i + 1];
    const o1 = orientation(a, b, r1);
    const o2 = orientation(a, b, r2);
    const o3 = orientation(r1, r2, a);
    const o4 = orientation(r1, r2, b);

    // Proper strict crossing between segment interiors
    if (
      ((o1 === 1 && o2 === 2) || (o1 === 2 && o2 === 1)) &&
      ((o3 === 1 && o4 === 2) || (o3 === 2 && o4 === 1))
    ) {
      return true;
    }
  }

  // Sample subdivisions along the segment to catch tangency/corner exits on concave rings or holes
  for (const t of [0.25, 0.5, 0.75]) {
    const lng = a[0] + (b[0] - a[0]) * t;
    const lat = a[1] + (b[1] - a[1]) * t;
    const inRing = isPointInRing(lng, lat, ring);
    if (mustBeInsideRing && !inRing) {
      return true;
    }
    if (!mustBeInsideRing && inRing) {
      return true;
    }
  }

  return false;
}

/**
 * Validates that an entire route polyline (every vertex and every consecutive segment)
 * stays strictly within the approved GeoJSON Polygon outer ring and outside any holes.
 * Never clips or alters external route polylines.
 */
export function validatePolylineInsidePolygon(
  points: Array<{ lat?: number; lng?: number; latitude?: number; longitude?: number }>,
  geoJson: unknown,
): PolylineBoundaryValidationResult {
  const validated = validateBoundaryPolygonGeoJson(geoJson);
  if (!validated.valid || !validated.normalizedPolygon) {
    return {
      valid: false,
      outsidePointCount: points.length,
      crossingSegmentIndex: null,
      reason: 'Approved Toru-Orua boundary polygon is missing or invalid.',
    };
  }

  if (!Array.isArray(points) || points.length < 2) {
    return {
      valid: false,
      outsidePointCount: points?.length ?? 0,
      crossingSegmentIndex: null,
      reason: 'Route path does not contain enough geometry points for boundary validation.',
    };
  }

  const normalizedPts: Array<[number, number]> = [];
  let outsidePointCount = 0;

  for (const pt of points) {
    const lat = typeof pt.lat === 'number' ? pt.lat : pt.latitude;
    const lng = typeof pt.lng === 'number' ? pt.lng : pt.longitude;
    if (
      typeof lat !== 'number' ||
      typeof lng !== 'number' ||
      !isValidCoordinatePair(lat, lng)
    ) {
      return {
        valid: false,
        outsidePointCount: points.length,
        crossingSegmentIndex: null,
        reason: 'Route geometry contains invalid WGS84 coordinates.',
      };
    }

    if (!isPointInsidePolygon(lat, lng, validated.normalizedPolygon)) {
      outsidePointCount += 1;
    }
    normalizedPts.push([lng, lat]);
  }

  if (outsidePointCount > 0) {
    return {
      valid: false,
      outsidePointCount,
      crossingSegmentIndex: null,
      reason:
        'Calculated walking route passes outside the approved Toru-Orua community coverage boundary.',
    };
  }

  const [outerRing, ...holes] = validated.normalizedPolygon.coordinates;
  for (let i = 0; i < normalizedPts.length - 1; i++) {
    const a = normalizedPts[i];
    const b = normalizedPts[i + 1];
    if (pointsEqual(a, b, 1e-9)) continue;

    if (segmentCrossesRingInterior(a, b, outerRing, true)) {
      return {
        valid: false,
        outsidePointCount: 0,
        crossingSegmentIndex: i,
        reason:
          'Calculated walking route segment crosses outside the approved Toru-Orua community boundary.',
      };
    }

    for (const hole of holes) {
      if (segmentCrossesRingInterior(a, b, hole, false)) {
        return {
          valid: false,
          outsidePointCount: 0,
          crossingSegmentIndex: i,
          reason:
            'Calculated walking route segment enters an excluded zone inside the coverage boundary.',
        };
      }
    }
  }

  return {
    valid: true,
    outsidePointCount: 0,
    crossingSegmentIndex: null,
    reason: null,
  };
}

