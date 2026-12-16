import { describe, expect, it } from 'vitest';
import {
  calculatePolylineDistanceMeters,
  haversineDistanceMeters,
  lineStringGeoJsonFromCoords,
  parseLineStringGeoJson,
} from '../lib/geospatial/geometry';
import {
  aggregateStationarySamples,
  assessGpsReadingForOperation,
  buildProcessedGeometryFromPoints,
  classifyGpsAccuracy,
  createGpsPolicyFromSettings,
  evaluateTrackPoint,
  simplifyTrackPreservingTurns,
  validateGpsReading,
  type EvaluatedTrackPoint,
  type RawGpsReading,
} from '../lib/geospatial/gpsQuality';
import { splitPolylineAtJunction } from '../lib/geospatial/guidedRouteBuilder';
import {
  clearSurveyRecoverySnapshot,
  getRecoveryStorageKey,
  loadSurveyRecoverySnapshot,
  saveSurveyRecoverySnapshot,
} from '../lib/geospatial/surveyRecoveryBuffer';
import { degreesToCardinalDirection } from '../lib/geospatial/compass';

function makeReading(overrides: Partial<RawGpsReading> = {}): RawGpsReading {
  return {
    latitude: 5.1005,
    longitude: 6.0652,
    accuracyMeters: 6,
    altitudeMeters: 12,
    speedMps: 1.3,
    headingDegrees: 90,
    recordedAtIso: '2026-06-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('Geodesic Geometry & Compass Utilities', () => {
  it('computes realistic geodesic haversine distances in metres', () => {
    const d = haversineDistanceMeters(5.1, 6.065, 5.1009, 6.065);
    expect(d).toBeGreaterThan(95);
    expect(d).toBeLessThan(105);
  });

  it('enforces GeoJSON [longitude, latitude] coordinate ordering', () => {
    const geo = lineStringGeoJsonFromCoords([
      { latitude: 5.1001, longitude: 6.0651 },
      { latitude: 5.1008, longitude: 6.0659 },
    ]);
    expect(geo.type).toBe('LineString');
    expect(geo.coordinates[0]).toEqual([6.0651, 5.1001]);

    const parsed = parseLineStringGeoJson(geo);
    expect(parsed).toEqual([
      { latitude: 5.1001, longitude: 6.0651 },
      { latitude: 5.1008, longitude: 6.0659 },
    ]);
  });

  it('converts azimuth degrees cleanly into 8 cardinal sectors', () => {
    expect(degreesToCardinalDirection(0).shortLabel).toBe('N');
    expect(degreesToCardinalDirection(359).shortLabel).toBe('N');
    expect(degreesToCardinalDirection(92).shortLabel).toBe('E');
    expect(degreesToCardinalDirection(224).shortLabel).toBe('SW');
  });
});

describe('GPS Quality Control, Drift Filtering, & Stationary Averaging', () => {
  it('classifies preferred (<=10m), caution (10-25m), poor (>25m), and negative accuracy', () => {
    expect(classifyGpsAccuracy(4)).toBe('preferred');
    expect(classifyGpsAccuracy(10)).toBe('preferred');
    expect(classifyGpsAccuracy(18)).toBe('caution');
    expect(classifyGpsAccuracy(32)).toBe('poor');
    expect(classifyGpsAccuracy(-2)).toBe('rejected');
  });

  it('rejects null island (0,0), out-of-range coordinates, and stale readings', () => {
    expect(validateGpsReading(makeReading({ latitude: 0, longitude: 0 })).valid).toBe(false);
    expect(validateGpsReading(makeReading({ latitude: 95 })).valid).toBe(false);
    const nowMs = Date.parse('2026-06-01T10:05:00.000Z');
    const stale = validateGpsReading(makeReading(), nowMs);
    expect(stale.valid).toBe(false);
    expect(stale.reason).toBe('stale_reading');
  });

  it('filters duplicate readings, stationary drift, implausible jumps, and flags signal gaps', () => {
    const first: EvaluatedTrackPoint = {
      ...makeReading(),
      clientPointId: 'p1',
      sequenceNumber: 1,
      qualityClass: 'preferred',
      isExcluded: false,
      isGapMarker: false,
      flagReason: null,
      syncStatus: 'synced',
      distanceFromPreviousMeters: 0,
    };

    // Duplicate timestamp & position
    const dup = evaluateTrackPoint(makeReading(), first, 90);
    expect(dup.acceptedForTrack).toBe(false);
    expect(dup.flagReason).toBe('duplicate_reading');

    // Stationary drift (< 2.2m move)
    const drift = evaluateTrackPoint(
      makeReading({
        latitude: 5.100505,
        recordedAtIso: '2026-06-01T10:00:04.000Z',
      }),
      first,
      90,
    );
    expect(drift.acceptedForTrack).toBe(false);
    expect(drift.flagReason).toBe('stationary_drift');

    // Implausible jump (> 6.5 m/s over > 15m in 1s)
    const jump = evaluateTrackPoint(
      makeReading({
        latitude: 5.1015,
        recordedAtIso: '2026-06-01T10:00:01.000Z',
      }),
      first,
      90,
    );
    expect(jump.qualityClass).toBe('rejected');
    expect(jump.countsTowardDistance).toBe(false);

    // Signal gap (> 15s and > 12m at walking pace)
    const gap = evaluateTrackPoint(
      makeReading({
        latitude: 5.10085,
        recordedAtIso: '2026-06-01T10:00:40.000Z',
      }),
      first,
      90,
    );
    expect(gap.acceptedForTrack).toBe(true);
    expect(gap.isGapMarker).toBe(true);
    expect(gap.countsTowardDistance).toBe(false);
  });

  it('aggregates stationary multi-samples using inverse-variance weights and computes spread', () => {
    const summary = aggregateStationarySamples([
      makeReading({ latitude: 5.1, longitude: 6.065, accuracyMeters: 4 }),
      makeReading({ latitude: 5.10004, longitude: 6.06504, accuracyMeters: 12 }),
      makeReading({ latitude: 5.1008, longitude: 6.0658, accuracyMeters: 60 }), // poor reading ignored when non-poor exist
    ]);
    expect(summary).not.toBeNull();
    expect(summary!.sampleCount).toBe(3);
    expect(summary!.usedSampleCount).toBe(2);
    // Weighted closer to 4m reading than 12m reading
    expect(summary!.representativeLatitude).toBeLessThan(5.10002);
    expect(summary!.spreadMeters).toBeGreaterThan(0);
  });

  it('preserves sharp turns during conservative polyline simplification and builds processed tracks', () => {
    const lShape = [
      { latitude: 5.1, longitude: 6.065 },
      { latitude: 5.1001, longitude: 6.065 }, // collinear midpoint
      { latitude: 5.1002, longitude: 6.065 }, // 90-degree corner (~22m north)
      { latitude: 5.1002, longitude: 6.0652 }, // east leg (~22m east)
    ];
    const simplified = simplifyTrackPreservingTurns(lShape, 1.5);
    expect(simplified.length).toBe(3);
    expect(calculatePolylineDistanceMeters(simplified)).toBeGreaterThan(40);

    const pts: EvaluatedTrackPoint[] = lShape.map((c, i) => ({
      ...makeReading({ latitude: c.latitude, longitude: c.longitude }),
      clientPointId: `id-${i}`,
      sequenceNumber: i + 1,
      qualityClass: i === 1 ? 'rejected' : 'preferred',
      isExcluded: i === 1,
      isGapMarker: false,
      flagReason: null,
      syncStatus: 'synced',
      distanceFromPreviousMeters: 0,
    }));

    const processed = buildProcessedGeometryFromPoints(pts, 1.5);
    expect(processed.rawCoords).toHaveLength(4);
    expect(processed.excludedCount).toBe(1);
    expect(processed.processedCoords).toHaveLength(3);
  });

  it('evaluates GPS readings cleanly per operation context using database-backed policies', () => {
    const policy = createGpsPolicyFromSettings({
      gps_preferred_max_meters: 10,
      gps_caution_max_meters: 25,
      network_match_tolerance_meters: 40,
      arrival_radius_meters: 20,
      walking_speed_mps: 1.4,
    });

    const moderateReading = makeReading({ accuracyMeters: 18 });
    const entranceCheck = assessGpsReadingForOperation(
      moderateReading,
      'entrance_capture',
      policy,
    );
    expect(entranceCheck.tier).toBe('moderate');
    expect(entranceCheck.allowAutoVerification).toBe(false);

    const walkingCheck = assessGpsReadingForOperation(
      moderateReading,
      'walking_track',
      policy,
    );
    expect(walkingCheck.tier).toBe('moderate');
    expect(walkingCheck.allowAutoVerification).toBe(true);

    const wideDisplay = assessGpsReadingForOperation(
      makeReading({ accuracyMeters: 65 }),
      'position_display',
      policy,
    );
    expect(wideDisplay.tier).toBe('moderate');

    const wideMatch = assessGpsReadingForOperation(
      makeReading({ accuracyMeters: 65 }),
      'public_match',
      policy,
    );
    expect(wideMatch.tier).toBe('uncertain');
    expect(wideMatch.allowAutoVerification).toBe(false);

    const wideArrival = assessGpsReadingForOperation(
      makeReading({ accuracyMeters: 35 }),
      'arrival_check',
      policy,
    );
    expect(wideArrival.tier).toBe('uncertain');
    expect(wideArrival.allowAutoVerification).toBe(false);
  });

  it('rejects single extreme jump outliers relative to median in stationary multi-sampling and blocks direct publish when wide', () => {
    const tightCluster = aggregateStationarySamples([
      makeReading({ latitude: 5.1005, longitude: 6.0652, accuracyMeters: 6 }),
      makeReading({ latitude: 5.10052, longitude: 6.06521, accuracyMeters: 8 }),
      makeReading({ latitude: 5.1025, longitude: 6.0672, accuracyMeters: 10 }), // ~310m jump outlier
    ]);
    expect(tightCluster).not.toBeNull();
    expect(tightCluster!.rejectedOutlierCount).toBe(1);
    expect(tightCluster!.usedSampleCount).toBe(2);
    expect(tightCluster!.canPublishDirectly).toBe(true);

    const wideCluster = aggregateStationarySamples([
      makeReading({ latitude: 5.1005, longitude: 6.0652, accuracyMeters: 45 }),
      makeReading({ latitude: 5.10052, longitude: 6.06522, accuracyMeters: 52 }),
    ]);
    expect(wideCluster).not.toBeNull();
    expect(wideCluster!.qualityClass).toBe('poor');
    expect(wideCluster!.canPublishDirectly).toBe(false);
    expect(wideCluster!.recommendedAction).toBe('draft_approximate_only');
  });

  it('splits existing walkway polylines accurately at confirmed junctions and rejects distant/endpoint splits', () => {
    const line = [
      { latitude: 5.1, longitude: 6.065 },
      { latitude: 5.1005, longitude: 6.065 },
      { latitude: 5.101, longitude: 6.065 },
    ];

    const splitOk = splitPolylineAtJunction(
      line,
      { latitude: 5.1004, longitude: 6.06503 },
      25,
    );
    expect(splitOk.canSplit).toBe(true);
    expect(splitOk.firstHalfCoords.length).toBeGreaterThanOrEqual(2);
    expect(splitOk.secondHalfCoords.length).toBeGreaterThanOrEqual(2);
    expect(splitOk.distanceToPolylineMeters).toBeLessThan(10);

    const tooFar = splitPolylineAtJunction(
      line,
      { latitude: 5.102, longitude: 6.068 },
      25,
    );
    expect(tooFar.canSplit).toBe(false);
    expect(tooFar.reason).toContain('away from this walkway');
  });

  it('isolates local survey recovery snapshots per administrator ID', () => {
    clearSurveyRecoverySnapshot('admin-a');
    clearSurveyRecoverySnapshot('admin-b');
    expect(getRecoveryStorageKey('admin-a')).not.toBe(getRecoveryStorageKey('admin-b'));

    saveSurveyRecoverySnapshot({
      sessionId: 'sess-a',
      campusId: 'camp-1',
      surveyName: 'Admin A Walk',
      administratorId: 'admin-a',
      sessionStatus: 'recording',
      startedAtIso: '2026-07-01T09:00:00.000Z',
      nextSequenceNumber: 2,
      recordedDistanceMeters: 30,
      points: [],
      pendingCheckpoints: [],
      lastUpdatedIso: '2026-07-01T09:01:00.000Z',
      interruptionNote: null,
      lastConfirmedPosition: {
        latitude: 5.1,
        longitude: 6.065,
        label: 'Main Gate',
        recordedAtIso: '2026-07-01T09:00:00.000Z',
      },
    });

    expect(loadSurveyRecoverySnapshot('admin-a')?.sessionId).toBe('sess-a');
    expect(loadSurveyRecoverySnapshot('admin-b')).toBeNull();
    clearSurveyRecoverySnapshot('admin-a');
  });
});
