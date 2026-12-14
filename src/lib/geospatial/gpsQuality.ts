import type { GpsQualityClass } from '../supabase/schema.types';
import {
  calculatePolylineDistanceMeters,
  computeBearingDegrees,
  computeTurnAngleDegrees,
  haversineDistanceMeters,
  isValidLatLng,
  nearestPointOnSegmentMeters,
  type LatLngPoint,
} from './geometry';

export interface GpsQualityThresholds {
  preferredMaxMeters: number;
  cautionMaxMeters: number;
  maxPlausibleSpeedMps: number;
  maxStaleMs: number;
  minMovementMeters: number;
  minTurnBearingDegrees: number;
  signalGapSeconds: number;
}

export const DEFAULT_GPS_THRESHOLDS: GpsQualityThresholds = {
  preferredMaxMeters: 10,
  cautionMaxMeters: 25,
  maxPlausibleSpeedMps: 6.5, // ~23.4 km/h max pedestrian / brisk run ceiling
  maxStaleMs: 30000,
  minMovementMeters: 2.2,
  minTurnBearingDegrees: 22,
  signalGapSeconds: 15,
};

export interface RawGpsReading {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  altitudeMeters: number | null;
  speedMps: number | null;
  headingDegrees: number | null;
  recordedAtIso: string;
}

export interface EvaluatedTrackPoint extends RawGpsReading {
  clientPointId: string;
  sequenceNumber: number;
  qualityClass: GpsQualityClass;
  isExcluded: boolean;
  isGapMarker: boolean;
  flagReason: string | null;
  syncStatus: 'local' | 'pending' | 'synced' | 'rejected';
  distanceFromPreviousMeters: number;
}

export interface PointEvaluationOutcome {
  acceptedForTrack: boolean;
  countsTowardDistance: boolean;
  qualityClass: GpsQualityClass;
  isGapMarker: boolean;
  flagReason: string | null;
  distanceFromPreviousMeters: number;
}

export function classifyGpsAccuracy(
  accuracyMeters: number,
  thresholds: Partial<GpsQualityThresholds> = {},
): GpsQualityClass {
  const cfg = { ...DEFAULT_GPS_THRESHOLDS, ...thresholds };
  if (!Number.isFinite(accuracyMeters) || accuracyMeters < 0) {
    return 'rejected';
  }
  if (accuracyMeters <= cfg.preferredMaxMeters) {
    return 'preferred';
  }
  if (accuracyMeters <= cfg.cautionMaxMeters) {
    return 'caution';
  }
  return 'poor';
}

export function validateGpsReading(
  reading: RawGpsReading,
  referenceNowMs?: number,
  thresholds: Partial<GpsQualityThresholds> = {},
): { valid: boolean; reason: string | null } {
  const cfg = { ...DEFAULT_GPS_THRESHOLDS, ...thresholds };

  if (!isValidLatLng(reading.latitude, reading.longitude)) {
    return { valid: false, reason: 'invalid_coordinates' };
  }
  if (!Number.isFinite(reading.accuracyMeters) || reading.accuracyMeters < 0) {
    return { valid: false, reason: 'invalid_accuracy' };
  }
  const timestampMs = Date.parse(reading.recordedAtIso);
  if (Number.isNaN(timestampMs)) {
    return { valid: false, reason: 'invalid_timestamp' };
  }
  if (
    referenceNowMs !== undefined &&
    referenceNowMs - timestampMs > cfg.maxStaleMs
  ) {
    return { valid: false, reason: 'stale_reading' };
  }
  return { valid: true, reason: null };
}

export function evaluateTrackPoint(
  candidate: RawGpsReading,
  previousPoint: EvaluatedTrackPoint | null,
  previousHeadingDegrees: number | null,
  referenceNowMs?: number,
  thresholds: Partial<GpsQualityThresholds> = {},
): PointEvaluationOutcome {
  const cfg = { ...DEFAULT_GPS_THRESHOLDS, ...thresholds };
  const baseCheck = validateGpsReading(candidate, referenceNowMs, cfg);

  if (!baseCheck.valid) {
    return {
      acceptedForTrack: false,
      countsTowardDistance: false,
      qualityClass: 'rejected',
      isGapMarker: false,
      flagReason: baseCheck.reason,
      distanceFromPreviousMeters: 0,
    };
  }

  const accuracyClass = classifyGpsAccuracy(candidate.accuracyMeters, cfg);

  if (!previousPoint) {
    return {
      acceptedForTrack: true,
      countsTowardDistance: false,
      qualityClass: accuracyClass,
      isGapMarker: false,
      flagReason: accuracyClass === 'poor' ? 'poor_accuracy' : null,
      distanceFromPreviousMeters: 0,
    };
  }

  const prevMs = Date.parse(previousPoint.recordedAtIso);
  const currMs = Date.parse(candidate.recordedAtIso);
  const deltaSeconds = Math.max(0.1, (currMs - prevMs) / 1000);
  const distanceMeters = haversineDistanceMeters(
    previousPoint.latitude,
    previousPoint.longitude,
    candidate.latitude,
    candidate.longitude,
  );

  // Exact duplicate timestamp and coordinates
  if (distanceMeters < 0.05 && currMs <= prevMs) {
    return {
      acceptedForTrack: false,
      countsTowardDistance: false,
      qualityClass: 'rejected',
      isGapMarker: false,
      flagReason: 'duplicate_reading',
      distanceFromPreviousMeters: 0,
    };
  }

  // Implausible GPS jump speed check
  const impliedSpeedMps = distanceMeters / deltaSeconds;
  if (distanceMeters > 15 && impliedSpeedMps > cfg.maxPlausibleSpeedMps) {
    return {
      acceptedForTrack: true, // Keep raw record flagged for transparency/review
      countsTowardDistance: false,
      qualityClass: 'rejected',
      isGapMarker: false,
      flagReason: `implausible_jump_${impliedSpeedMps.toFixed(1)}mps`,
      distanceFromPreviousMeters: 0,
    };
  }

  // Gap detection from backgrounding, screen lock, or signal loss
  const isGapMarker = deltaSeconds > cfg.signalGapSeconds && distanceMeters > 12;

  // Meaningful turn detection so turns are preserved even at low distance
  let isMeaningfulTurn = false;
  if (previousHeadingDegrees !== null && distanceMeters >= 1.2) {
    const stepBearing = computeBearingDegrees(
      previousPoint.latitude,
      previousPoint.longitude,
      candidate.latitude,
      candidate.longitude,
    );
    const turnAngle = Math.abs(computeTurnAngleDegrees(previousHeadingDegrees, stepBearing));
    isMeaningfulTurn = turnAngle >= cfg.minTurnBearingDegrees;
  }

  // Avoid stationary GPS drift inflating recorded walking distance
  const effectiveMovementFloor = Math.max(
    cfg.minMovementMeters,
    Math.min(5, candidate.accuracyMeters * 0.25),
  );
  const isStationaryDrift =
    distanceMeters < effectiveMovementFloor && !isMeaningfulTurn && !isGapMarker;

  if (isStationaryDrift) {
    return {
      acceptedForTrack: false,
      countsTowardDistance: false,
      qualityClass: accuracyClass,
      isGapMarker: false,
      flagReason: 'stationary_drift',
      distanceFromPreviousMeters: 0,
    };
  }

  const countsTowardDistance =
    accuracyClass !== 'poor' || distanceMeters > candidate.accuracyMeters;

  return {
    acceptedForTrack: true,
    countsTowardDistance: !isGapMarker && countsTowardDistance,
    qualityClass: accuracyClass,
    isGapMarker,
    flagReason: isGapMarker
      ? 'signal_gap_detected'
      : accuracyClass === 'poor'
        ? 'poor_accuracy'
        : null,
    distanceFromPreviousMeters: Number(distanceMeters.toFixed(2)),
  };
}

export interface StationarySampleSummary {
  representativeLatitude: number;
  representativeLongitude: number;
  representativeAccuracyMeters: number;
  qualityClass: GpsQualityClass;
  spreadMeters: number;
  sampleCount: number;
  usedSampleCount: number;
  capturedAtIso: string;
}

/**
 * Aggregates multiple stationary readings using inverse-variance (1 / accuracy^2) weighting,
 * preserves uncertainty metrics, and exposes spread across samples.
 */
export function aggregateStationarySamples(
  samples: RawGpsReading[],
  thresholds: Partial<GpsQualityThresholds> = {},
): StationarySampleSummary | null {
  const valid = samples.filter((s) => validateGpsReading(s, undefined, thresholds).valid);
  if (valid.length === 0) {
    return null;
  }

  const nonPoor = valid.filter((s) => classifyGpsAccuracy(s.accuracyMeters, thresholds) !== 'poor');
  const workingSet = nonPoor.length > 0 ? nonPoor : valid;

  let weightSum = 0;
  let latWeighted = 0;
  let lngWeighted = 0;
  let bestAccuracy = Infinity;

  for (const s of workingSet) {
    const safeAcc = Math.max(s.accuracyMeters, 1);
    const weight = 1 / (safeAcc * safeAcc);
    weightSum += weight;
    latWeighted += s.latitude * weight;
    lngWeighted += s.longitude * weight;
    if (s.accuracyMeters < bestAccuracy) {
      bestAccuracy = s.accuracyMeters;
    }
  }

  const repLat = Number((latWeighted / weightSum).toFixed(7));
  const repLng = Number((lngWeighted / weightSum).toFixed(7));

  let maxSpread = 0;
  for (const s of workingSet) {
    const d = haversineDistanceMeters(repLat, repLng, s.latitude, s.longitude);
    if (d > maxSpread) maxSpread = d;
  }

  const combinedUncertainty = Number(Math.max(bestAccuracy, maxSpread).toFixed(2));

  return {
    representativeLatitude: repLat,
    representativeLongitude: repLng,
    representativeAccuracyMeters: combinedUncertainty,
    qualityClass: classifyGpsAccuracy(combinedUncertainty, thresholds),
    spreadMeters: Number(maxSpread.toFixed(2)),
    sampleCount: valid.length,
    usedSampleCount: workingSet.length,
    capturedAtIso: workingSet[workingSet.length - 1].recordedAtIso,
  };
}

/**
 * Conservative Ramer-Douglas-Peucker simplification (default 1.5m tolerance) that preserves
 * genuine turns and corners without cutting through buildings.
 */
export function simplifyTrackPreservingTurns(
  points: LatLngPoint[],
  toleranceMeters = 1.5,
): LatLngPoint[] {
  if (points.length <= 2) {
    return points;
  }

  const first = points[0];
  const last = points[points.length - 1];
  let maxDist = -1;
  let splitIndex = -1;

  for (let i = 1; i < points.length - 1; i++) {
    const res = nearestPointOnSegmentMeters(points[i], first, last);
    if (res.distanceMeters > maxDist) {
      maxDist = res.distanceMeters;
      splitIndex = i;
    }
  }

  if (maxDist > toleranceMeters && splitIndex > 0) {
    const left = simplifyTrackPreservingTurns(points.slice(0, splitIndex + 1), toleranceMeters);
    const right = simplifyTrackPreservingTurns(points.slice(splitIndex), toleranceMeters);
    return [...left.slice(0, -1), ...right];
  }

  return [first, last];
}

export function buildProcessedGeometryFromPoints(
  points: EvaluatedTrackPoint[],
  toleranceMeters = 1.5,
): {
  rawCoords: LatLngPoint[];
  processedCoords: LatLngPoint[];
  distanceMeters: number;
  excludedCount: number;
} {
  const rawCoords = points.map((p) => ({ latitude: p.latitude, longitude: p.longitude }));
  const eligible = points.filter(
    (p) => !p.isExcluded && p.qualityClass !== 'rejected',
  );
  const eligibleCoords = eligible.map((p) => ({
    latitude: p.latitude,
    longitude: p.longitude,
  }));

  const processedCoords =
    eligibleCoords.length >= 2
      ? simplifyTrackPreservingTurns(eligibleCoords, toleranceMeters)
      : eligibleCoords;

  return {
    rawCoords,
    processedCoords,
    distanceMeters: calculatePolylineDistanceMeters(processedCoords),
    excludedCount: points.length - eligible.length,
  };
}
