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

export type GpsOperationContext =
  | 'entrance_capture'
  | 'walking_track'
  | 'position_display'
  | 'public_match'
  | 'arrival_check';

export type GpsQualityTier = 'good' | 'moderate' | 'uncertain' | 'unusable';

export type GpsAcquisitionPhase =
  | 'idle'
  | 'getting_location'
  | 'improving_accuracy'
  | 'ready'
  | 'moderate'
  | 'uncertain'
  | 'failed';

export interface GpsOperationPolicyConfig {
  entrancePreferredMaxMeters: number;
  entranceCautionMaxMeters: number;
  walkingPreferredMaxMeters: number;
  walkingCautionMaxMeters: number;
  displayMaxAcceptableMeters: number;
  publicMatchMaxAccuracyMeters: number;
  publicMatchToleranceMeters: number;
  arrivalMaxAccuracyMeters: number;
  arrivalRadiusMeters: number;
  staleReadingThresholdMs: number;
  walkingSpeedMps: number;
}

export const DEFAULT_GPS_OPERATION_POLICY: GpsOperationPolicyConfig = {
  entrancePreferredMaxMeters: 10,
  entranceCautionMaxMeters: 25,
  walkingPreferredMaxMeters: 12,
  walkingCautionMaxMeters: 30,
  displayMaxAcceptableMeters: 150,
  publicMatchMaxAccuracyMeters: 50,
  publicMatchToleranceMeters: 35,
  arrivalMaxAccuracyMeters: 25,
  arrivalRadiusMeters: 18,
  staleReadingThresholdMs: 30000,
  walkingSpeedMps: 1.35,
};

export function createGpsPolicyFromSettings(settings?: {
  gps_preferred_max_meters?: number | null;
  gps_caution_max_meters?: number | null;
  network_match_tolerance_meters?: number | null;
  arrival_radius_meters?: number | null;
  walking_speed_mps?: number | null;
} | null): GpsOperationPolicyConfig {
  const pref =
    settings?.gps_preferred_max_meters && settings.gps_preferred_max_meters >= 3
      ? Number(settings.gps_preferred_max_meters)
      : DEFAULT_GPS_OPERATION_POLICY.entrancePreferredMaxMeters;
  const caution =
    settings?.gps_caution_max_meters && settings.gps_caution_max_meters > pref
      ? Number(settings.gps_caution_max_meters)
      : Math.max(pref + 5, DEFAULT_GPS_OPERATION_POLICY.entranceCautionMaxMeters);
  const netTol =
    settings?.network_match_tolerance_meters && settings.network_match_tolerance_meters >= 10
      ? Number(settings.network_match_tolerance_meters)
      : DEFAULT_GPS_OPERATION_POLICY.publicMatchToleranceMeters;
  const arrivalRad =
    settings?.arrival_radius_meters && settings.arrival_radius_meters >= 5
      ? Number(settings.arrival_radius_meters)
      : DEFAULT_GPS_OPERATION_POLICY.arrivalRadiusMeters;
  const walkSpeed =
    settings?.walking_speed_mps && settings.walking_speed_mps >= 0.5
      ? Number(settings.walking_speed_mps)
      : DEFAULT_GPS_OPERATION_POLICY.walkingSpeedMps;

  return {
    ...DEFAULT_GPS_OPERATION_POLICY,
    entrancePreferredMaxMeters: pref,
    entranceCautionMaxMeters: caution,
    walkingPreferredMaxMeters: Math.max(pref, 12),
    walkingCautionMaxMeters: Math.max(caution, 30),
    publicMatchToleranceMeters: netTol,
    arrivalRadiusMeters: arrivalRad,
    walkingSpeedMps: walkSpeed,
  };
}

export function createTrackThresholdsFromPolicy(
  policy: Partial<GpsOperationPolicyConfig> = {},
): GpsQualityThresholds {
  const merged = { ...DEFAULT_GPS_OPERATION_POLICY, ...policy };
  return {
    ...DEFAULT_GPS_THRESHOLDS,
    preferredMaxMeters: merged.walkingPreferredMaxMeters,
    cautionMaxMeters: merged.walkingCautionMaxMeters,
    maxStaleMs: merged.staleReadingThresholdMs,
  };
}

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

export interface OperationGpsAssessment {
  context: GpsOperationContext;
  tier: GpsQualityTier;
  accuracyMeters: number;
  stale: boolean;
  message: string;
  guidance: string;
  allowAutoVerification: boolean;
}

export function assessGpsReadingForOperation(
  reading: RawGpsReading | null,
  context: GpsOperationContext,
  policyInput: Partial<GpsOperationPolicyConfig> = {},
  referenceNowMs?: number,
): OperationGpsAssessment {
  const policy = { ...DEFAULT_GPS_OPERATION_POLICY, ...policyInput };

  if (!reading) {
    return {
      context,
      tier: 'unusable',
      accuracyMeters: Infinity,
      stale: false,
      message: 'Getting your location...',
      guidance: 'Stand outdoors with a clear view of the sky while GPS initializes.',
      allowAutoVerification: false,
    };
  }

  const base = validateGpsReading(reading, referenceNowMs, {
    maxStaleMs: policy.staleReadingThresholdMs,
  });
  const stale = base.reason === 'stale_reading';
  const rounded = Math.round(reading.accuracyMeters);

  if (!base.valid && !stale) {
    return {
      context,
      tier: 'unusable',
      accuracyMeters: reading.accuracyMeters,
      stale: false,
      message: 'Location reading is invalid.',
      guidance: 'Wait a moment outdoors and try refreshing your location.',
      allowAutoVerification: false,
    };
  }

  if (stale) {
    return {
      context,
      tier: 'uncertain',
      accuracyMeters: reading.accuracyMeters,
      stale: true,
      message: `Location reading is outdated (±${rounded} m). Refreshing position...`,
      guidance: 'Step into an open area or tap Refresh GPS to get a fresh coordinate.',
      allowAutoVerification: false,
    };
  }

  if (context === 'entrance_capture') {
    if (reading.accuracyMeters <= policy.entrancePreferredMaxMeters) {
      return {
        context,
        tier: 'good',
        accuracyMeters: reading.accuracyMeters,
        stale: false,
        message: `GPS ready — estimated accuracy ±${rounded} m`,
        guidance: 'Good reading for marking this building entrance.',
        allowAutoVerification: true,
      };
    }
    if (reading.accuracyMeters <= policy.entranceCautionMaxMeters) {
      return {
        context,
        tier: 'moderate',
        accuracyMeters: reading.accuracyMeters,
        stale: false,
        message: `Moderate GPS — estimated accuracy ±${rounded} m`,
        guidance: 'Acceptable if outdoors; you may wait a few seconds for a tighter fix or save and verify on review.',
        allowAutoVerification: false,
      };
    }
    return {
      context,
      tier: 'uncertain',
      accuracyMeters: reading.accuracyMeters,
      stale: false,
      message: `Location is uncertain (±${rounded} m). Stand outdoors or retry before verifying.`,
      guidance: 'You can Retry Capture, Use Previously Verified Position, or Save Approximate Draft (Needs Review).',
      allowAutoVerification: false,
    };
  }

  if (context === 'walking_track') {
    if (reading.accuracyMeters <= policy.walkingPreferredMaxMeters) {
      return {
        context,
        tier: 'good',
        accuracyMeters: reading.accuracyMeters,
        stale: false,
        message: `GPS ready — estimated accuracy ±${rounded} m`,
        guidance: 'Tracking walkway geometry smoothly.',
        allowAutoVerification: true,
      };
    }
    if (reading.accuracyMeters <= policy.walkingCautionMaxMeters) {
      return {
        context,
        tier: 'moderate',
        accuracyMeters: reading.accuracyMeters,
        stale: false,
        message: `Moderate GPS (±${rounded} m) — recording continues`,
        guidance: 'Keep walking in the open; points remain visible for review.',
        allowAutoVerification: true,
      };
    }
    return {
      context,
      tier: 'uncertain',
      accuracyMeters: reading.accuracyMeters,
      stale: false,
      message: `Uncertain walking reading (±${rounded} m) — flagged for review`,
      guidance: 'Recording keeps running safely; review uncertain sections before publishing.',
      allowAutoVerification: false,
    };
  }

  if (context === 'position_display') {
    if (reading.accuracyMeters <= policy.displayMaxAcceptableMeters) {
      return {
        context,
        tier: reading.accuracyMeters <= 20 ? 'good' : 'moderate',
        accuracyMeters: reading.accuracyMeters,
        stale: false,
        message: `Approximate area shown (±${rounded} m)`,
        guidance:
          reading.accuracyMeters > 30
            ? 'Position circle reflects approximate GPS area; move outdoors to tighten.'
            : 'Map pin shows your current position.',
        allowAutoVerification: reading.accuracyMeters <= 25,
      };
    }
    return {
      context,
      tier: 'unusable',
      accuracyMeters: reading.accuracyMeters,
      stale: false,
      message: `Signal too wide (±${rounded} m) to pinpoint position`,
      guidance: 'Move outdoors with Precise Location enabled and retry.',
      allowAutoVerification: false,
    };
  }

  if (context === 'public_match') {
    if (reading.accuracyMeters <= policy.publicMatchMaxAccuracyMeters) {
      return {
        context,
        tier: reading.accuracyMeters <= 18 ? 'good' : 'moderate',
        accuracyMeters: reading.accuracyMeters,
        stale: false,
        message: `GPS ready (±${rounded} m) for campus path matching.`,
        guidance: 'Matching to nearest verified path within configured tolerance.',
        allowAutoVerification: true,
      };
    }
    return {
      context,
      tier: 'uncertain',
      accuracyMeters: reading.accuracyMeters,
      stale: false,
      message: `GPS accuracy (±${rounded} m) is too wide to snap reliably to a walkway.`,
      guidance: 'Choose Main Gate or Another Place as your starting point instead.',
      allowAutoVerification: false,
    };
  }

  // arrival_check
  if (reading.accuracyMeters <= policy.arrivalMaxAccuracyMeters) {
    return {
      context,
      tier: 'good',
      accuracyMeters: reading.accuracyMeters,
      stale: false,
      message: `Arrival check active (±${rounded} m).`,
      guidance: 'Arrival triggers automatically when within entrance radius.',
      allowAutoVerification: true,
    };
  }
  return {
    context,
    tier: 'uncertain',
    accuracyMeters: reading.accuracyMeters,
    stale: false,
    message: `GPS signal uncertain (±${rounded} m) — automatic arrival paused.`,
    guidance: 'Use Confirm Arrival manually once you see the building entrance.',
    allowAutoVerification: false,
  };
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
  rejectedOutlierCount: number;
  canPublishDirectly: boolean;
  recommendedAction: 'capture_recommended' | 'retry_recommended' | 'draft_approximate_only';
  statusMessage: string;
  capturedAtIso: string;
}

/**
 * Aggregates multiple stationary readings using inverse-variance (1 / accuracy^2) weighting,
 * filters stale readings & extreme jumps when better samples exist, and reports spread + true uncertainty.
 * Note: Weighted aggregation reduces random noise ONLY and does NOT claim accuracy better than
 * max(bestReportedAccuracy, measuredSampleSpread).
 */
export function aggregateStationarySamples(
  samples: RawGpsReading[],
  thresholds: Partial<GpsQualityThresholds> = {},
  referenceNowMs?: number,
): StationarySampleSummary | null {
  const cfg = { ...DEFAULT_GPS_THRESHOLDS, ...thresholds };
  const valid = samples.filter((s) => validateGpsReading(s, referenceNowMs, cfg).valid);
  if (valid.length === 0) {
    return null;
  }

  const nonPoor = valid.filter((s) => classifyGpsAccuracy(s.accuracyMeters, cfg) !== 'poor');
  const pool = nonPoor.length > 0 ? nonPoor : valid;

  // Reject single extreme jump outliers relative to the pool median if >= 3 samples exist
  let workingSet = pool;
  let rejectedOutlierCount = 0;
  if (pool.length >= 3) {
    const sortedLat = [...pool].sort((a, b) => a.latitude - b.latitude);
    const sortedLng = [...pool].sort((a, b) => a.longitude - b.longitude);
    const medLat = sortedLat[Math.floor(sortedLat.length / 2)].latitude;
    const medLng = sortedLng[Math.floor(sortedLng.length / 2)].longitude;
    const tight = pool.filter((s) => {
      const dist = haversineDistanceMeters(medLat, medLng, s.latitude, s.longitude);
      return dist <= Math.max(35, s.accuracyMeters * 2);
    });
    if (tight.length >= 2) {
      rejectedOutlierCount = pool.length - tight.length;
      workingSet = tight;
    }
  }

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
  const qualityClass = classifyGpsAccuracy(combinedUncertainty, cfg);
  const canPublishDirectly =
    qualityClass === 'preferred' || (qualityClass === 'caution' && maxSpread <= 15);
  const recommendedAction: StationarySampleSummary['recommendedAction'] =
    qualityClass === 'preferred'
      ? 'capture_recommended'
      : qualityClass === 'caution'
        ? 'retry_recommended'
        : 'draft_approximate_only';

  const statusMessage =
    qualityClass === 'preferred'
      ? `Good entrance fix (±${Math.round(combinedUncertainty)} m from ${workingSet.length} reading${workingSet.length > 1 ? 's' : ''})`
      : qualityClass === 'caution'
        ? `Moderate accuracy (±${Math.round(combinedUncertainty)} m, spread ${Math.round(maxSpread)} m). Retry outdoors or save for review.`
        : `Uncertain reading (±${Math.round(combinedUncertainty)} m). Retry outdoors, use an existing verified position, or save as approximate draft.`;

  return {
    representativeLatitude: repLat,
    representativeLongitude: repLng,
    representativeAccuracyMeters: combinedUncertainty,
    qualityClass,
    spreadMeters: Number(maxSpread.toFixed(2)),
    sampleCount: valid.length,
    usedSampleCount: workingSet.length,
    rejectedOutlierCount,
    canPublishDirectly,
    recommendedAction,
    statusMessage,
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
