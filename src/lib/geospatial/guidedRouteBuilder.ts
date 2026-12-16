import {
  calculatePolylineDistanceMeters,
  haversineDistanceMeters,
  nearestPointOnPolylineMeters,
  type LatLngPoint,
} from './geometry';
import {
  buildProcessedGeometryFromPoints,
  type EvaluatedTrackPoint,
} from './gpsQuality';
import type { CheckpointRow, NavigationNodeRow } from '../services/fieldSurveyService';

export interface ProposedSegmentDraft {
  segmentIndex: number;
  segmentName: string;
  startCheckpoint: CheckpointRow | null;
  endCheckpoint: CheckpointRow | null;
  rawCoords: LatLngPoint[];
  processedCoords: LatLngPoint[];
  distanceMeters: number;
  pointCount: number;
  excludedPointCount: number;
  gapCount: number;
  hasIncompleteRecording: boolean;
  eligibleForPublication: boolean;
  issueMessages: string[];
  suggestedStartNodeId: string | null;
  suggestedEndNodeId: string | null;
  suggestedJunctionNote: string | null;
}

export interface SurveyTrackPreparationSummary {
  segments: ProposedSegmentDraft[];
  overallIssues: string[];
  totalDistanceMeters: number;
  totalGaps: number;
  publishableSegmentCount: number;
  blockedSegmentCount: number;
}

function findPointWindowForCheckpoints(
  points: EvaluatedTrackPoint[],
  startTimeMs: number,
  endTimeMs: number,
): EvaluatedTrackPoint[] {
  return points.filter((pt) => {
    const ts = Date.parse(pt.recordedAtIso);
    if (Number.isNaN(ts)) return false;
    return ts >= startTimeMs - 3000 && ts <= endTimeMs + 3000;
  });
}

function findNearbyExistingNode(
  lat: number,
  lng: number,
  existingNodes: NavigationNodeRow[],
  maxDistanceMeters = 18,
): { node: NavigationNodeRow; distanceMeters: number } | null {
  let best: { node: NavigationNodeRow; distanceMeters: number } | null = null;
  for (const node of existingNodes) {
    const dist = haversineDistanceMeters(
      lat,
      lng,
      Number(node.latitude),
      Number(node.longitude),
    );
    if (dist <= maxDistanceMeters && (!best || dist < best.distanceMeters)) {
      best = { node, distanceMeters: dist };
    }
  }
  return best;
}

/**
 * Splits a recorded walking session into clean sequential checkpoint-to-checkpoint segments
 * strictly derived from recorded GPS points (never fabricating straight lines over missing data).
 */
export function prepareProposedSegmentsFromSession(params: {
  surveyName: string;
  points: EvaluatedTrackPoint[];
  checkpoints: CheckpointRow[];
  existingNodes?: NavigationNodeRow[];
}): SurveyTrackPreparationSummary {
  const { surveyName, points, checkpoints, existingNodes = [] } = params;
  const overallIssues: string[] = [];

  if (points.length < 2) {
    overallIssues.push(
      'This mapping session does not have enough GPS walking points yet to build a verified path.',
    );
    return {
      segments: [],
      overallIssues,
      totalDistanceMeters: 0,
      totalGaps: points.filter((p) => p.isGapMarker).length,
      publishableSegmentCount: 0,
      blockedSegmentCount: 0,
    };
  }

  const orderedPoints = [...points].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  const orderedCheckpoints = [...checkpoints].sort(
    (a, b) => Date.parse(a.captured_at) - Date.parse(b.captured_at),
  );

  // If fewer than 2 checkpoints were explicitly marked, prepare a single segment over the whole track
  if (orderedCheckpoints.length < 2) {
    const processed = buildProcessedGeometryFromPoints(orderedPoints, 1.5);
    const gapCount = orderedPoints.filter((p) => p.isGapMarker).length;
    const issues: string[] = [];
    if (processed.processedCoords.length < 2) {
      issues.push('This walk has too few clear GPS points to save a path.');
    }
    if (gapCount > 0) {
      issues.push('This section of your walk has an incomplete GPS recording.');
    }
    if (orderedCheckpoints.length === 0) {
      issues.push('Add or verify the starting and ending places before publishing.');
    }

    const singleStart = orderedCheckpoints[0] ?? null;
    const nearbyStart =
      processed.processedCoords[0] && existingNodes.length > 0
        ? findNearbyExistingNode(
            processed.processedCoords[0].latitude,
            processed.processedCoords[0].longitude,
            existingNodes,
          )
        : null;
    const nearbyEnd =
      processed.processedCoords[processed.processedCoords.length - 1] &&
      existingNodes.length > 0
        ? findNearbyExistingNode(
            processed.processedCoords[processed.processedCoords.length - 1].latitude,
            processed.processedCoords[processed.processedCoords.length - 1].longitude,
            existingNodes,
          )
        : null;

    const junctionHints: string[] = [];
    if (nearbyStart) {
      junctionHints.push(
        `Near existing path point "${nearbyStart.node.name}" (${Math.round(nearbyStart.distanceMeters)} m away)`,
      );
    }
    if (nearbyEnd && nearbyEnd.node.id !== nearbyStart?.node.id) {
      junctionHints.push(
        `Near existing path point "${nearbyEnd.node.name}" (${Math.round(nearbyEnd.distanceMeters)} m away)`,
      );
    }

    const hasIncompleteRecording = gapCount > 0 || processed.processedCoords.length < 2;
    const eligibleForPublication = !hasIncompleteRecording && orderedCheckpoints.length >= 1;

    const draft: ProposedSegmentDraft = {
      segmentIndex: 0,
      segmentName: surveyName || 'Walked Campus Path',
      startCheckpoint: singleStart,
      endCheckpoint: null,
      rawCoords: processed.rawCoords,
      processedCoords: processed.processedCoords,
      distanceMeters: processed.distanceMeters,
      pointCount: orderedPoints.length,
      excludedPointCount: processed.excludedCount,
      gapCount,
      hasIncompleteRecording,
      eligibleForPublication,
      issueMessages: issues,
      suggestedStartNodeId: nearbyStart?.node.id ?? null,
      suggestedEndNodeId: nearbyEnd?.node.id ?? null,
      suggestedJunctionNote: junctionHints.length > 0 ? junctionHints.join(' · ') : null,
    };

    if (issues.length > 0) {
      overallIssues.push(...issues);
    }

    return {
      segments: [draft],
      overallIssues,
      totalDistanceMeters: draft.distanceMeters,
      totalGaps: gapCount,
      publishableSegmentCount: eligibleForPublication ? 1 : 0,
      blockedSegmentCount: eligibleForPublication ? 0 : 1,
    };
  }

  // Multi-stop path preparation: slice track points between consecutive checkpoints
  const drafts: ProposedSegmentDraft[] = [];
  let totalDistanceMeters = 0;
  let totalGaps = 0;

  for (let i = 0; i < orderedCheckpoints.length - 1; i++) {
    const startCp = orderedCheckpoints[i];
    const endCp = orderedCheckpoints[i + 1];
    const startMs = Date.parse(startCp.captured_at);
    const endMs = Date.parse(endCp.captured_at);

    const windowPoints = findPointWindowForCheckpoints(orderedPoints, startMs, endMs);
    const processed = buildProcessedGeometryFromPoints(windowPoints, 1.5);
    const gapCount = windowPoints.filter((p) => p.isGapMarker).length;

    const issues: string[] = [];
    if (windowPoints.length < 2 || processed.processedCoords.length < 2) {
      issues.push('This section of your walk has an incomplete GPS recording.');
    } else if (gapCount > 0) {
      issues.push(
        'A GPS signal gap occurred in this section. Record this missing section cleanly before publishing it.',
      );
    } else {
      // Check if endpoints are far from the captured checkpoints (> 40m suggests missing start/end GPS)
      const firstPt = processed.processedCoords[0];
      const lastPt = processed.processedCoords[processed.processedCoords.length - 1];
      const startOffset = haversineDistanceMeters(
        Number(startCp.latitude),
        Number(startCp.longitude),
        firstPt.latitude,
        firstPt.longitude,
      );
      const endOffset = haversineDistanceMeters(
        Number(endCp.latitude),
        Number(endCp.longitude),
        lastPt.latitude,
        lastPt.longitude,
      );
      if (startOffset > 40 || endOffset > 40) {
        issues.push(
          'Recorded GPS points stop slightly short of one of your places. Check the connection before publishing.',
        );
      }
    }

    const nearbyStart = findNearbyExistingNode(
      Number(startCp.latitude),
      Number(startCp.longitude),
      existingNodes,
    );
    const nearbyEnd = findNearbyExistingNode(
      Number(endCp.latitude),
      Number(endCp.longitude),
      existingNodes,
    );

    const junctionHints: string[] = [];
    if (nearbyStart) {
      junctionHints.push(
        `"${startCp.label}" can connect to "${nearbyStart.node.name}"`,
      );
    }
    if (nearbyEnd) {
      junctionHints.push(
        `"${endCp.label}" can connect to "${nearbyEnd.node.name}"`,
      );
    }

    const segmentDist =
      processed.processedCoords.length >= 2
        ? calculatePolylineDistanceMeters(processed.processedCoords)
        : 0;

    totalDistanceMeters += segmentDist;
    totalGaps += gapCount;

    if (issues.length > 0) {
      overallIssues.push(`${startCp.label} to ${endCp.label}: ${issues[0]}`);
    }

    const hasIncompleteRecording =
      windowPoints.length < 2 || processed.processedCoords.length < 2 || gapCount > 0;
    const eligibleForPublication = !hasIncompleteRecording;

    drafts.push({
      segmentIndex: i,
      segmentName: `${startCp.label} to ${endCp.label}`,
      startCheckpoint: startCp,
      endCheckpoint: endCp,
      rawCoords: processed.rawCoords,
      processedCoords: processed.processedCoords,
      distanceMeters: Number(segmentDist.toFixed(2)),
      pointCount: windowPoints.length,
      excludedPointCount: processed.excludedCount,
      gapCount,
      hasIncompleteRecording,
      eligibleForPublication,
      issueMessages: issues,
      suggestedStartNodeId: nearbyStart?.node.id ?? null,
      suggestedEndNodeId: nearbyEnd?.node.id ?? null,
      suggestedJunctionNote: junctionHints.length > 0 ? junctionHints.join(' · ') : null,
    });
  }

  const publishableSegmentCount = drafts.filter((d) => d.eligibleForPublication).length;

  return {
    segments: drafts,
    overallIssues,
    totalDistanceMeters: Number(totalDistanceMeters.toFixed(2)),
    totalGaps,
    publishableSegmentCount,
    blockedSegmentCount: drafts.length - publishableSegmentCount,
  };
}

export interface SplitPolylineResult {
  canSplit: boolean;
  reason?: string;
  firstHalfCoords: LatLngPoint[];
  secondHalfCoords: LatLngPoint[];
  firstDistanceMeters: number;
  secondDistanceMeters: number;
  distanceToPolylineMeters: number;
}

/**
 * Splits an existing walkway polyline cleanly at a confirmed junction coordinate without fabricating new paths.
 */
export function splitPolylineAtJunction(
  coords: LatLngPoint[],
  junctionCoord: LatLngPoint,
  maxDistanceMeters = 25,
): SplitPolylineResult {
  if (coords.length < 2) {
    return {
      canSplit: false,
      reason: 'Walkway segment does not have enough points to split.',
      firstHalfCoords: [],
      secondHalfCoords: [],
      firstDistanceMeters: 0,
      secondDistanceMeters: 0,
      distanceToPolylineMeters: Infinity,
    };
  }

  const snap = nearestPointOnPolylineMeters(junctionCoord, coords);
  if (snap.segmentIndex < 0 || !snap.projected || snap.distanceMeters > maxDistanceMeters) {
    return {
      canSplit: false,
      reason: `Junction is ${Math.round(snap.distanceMeters)} m away from this walkway (must be within ${maxDistanceMeters} m).`,
      firstHalfCoords: [],
      secondHalfCoords: [],
      firstDistanceMeters: 0,
      secondDistanceMeters: 0,
      distanceToPolylineMeters: snap.distanceMeters,
    };
  }

  const beforeVertices = coords.slice(0, snap.segmentIndex + 1);
  const afterVertices = coords.slice(snap.segmentIndex + 1);

  const firstHalfCoords: LatLngPoint[] = [...beforeVertices, junctionCoord];
  const secondHalfCoords: LatLngPoint[] = [junctionCoord, ...afterVertices];

  if (firstHalfCoords.length < 2 || secondHalfCoords.length < 2) {
    return {
      canSplit: false,
      reason: 'Junction matches an existing endpoint; connect directly to that node instead of splitting.',
      firstHalfCoords: [],
      secondHalfCoords: [],
      firstDistanceMeters: 0,
      secondDistanceMeters: 0,
      distanceToPolylineMeters: snap.distanceMeters,
    };
  }

  const firstDistanceMeters = Math.max(
    1,
    Number(calculatePolylineDistanceMeters(firstHalfCoords).toFixed(2)),
  );
  const secondDistanceMeters = Math.max(
    1,
    Number(calculatePolylineDistanceMeters(secondHalfCoords).toFixed(2)),
  );

  return {
    canSplit: true,
    firstHalfCoords,
    secondHalfCoords,
    firstDistanceMeters,
    secondDistanceMeters,
    distanceToPolylineMeters: Number(snap.distanceMeters.toFixed(2)),
  };
}
