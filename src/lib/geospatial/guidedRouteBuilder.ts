import {
  calculatePolylineDistanceMeters,
  haversineDistanceMeters,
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
      hasIncompleteRecording: gapCount > 0 || processed.processedCoords.length < 2,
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
        'A GPS signal pause occurred in this section. Review the path line carefully before publishing.',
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
      hasIncompleteRecording:
        windowPoints.length < 2 || processed.processedCoords.length < 2 || gapCount > 0,
      issueMessages: issues,
      suggestedStartNodeId: nearbyStart?.node.id ?? null,
      suggestedEndNodeId: nearbyEnd?.node.id ?? null,
      suggestedJunctionNote: junctionHints.length > 0 ? junctionHints.join(' · ') : null,
    });
  }

  return {
    segments: drafts,
    overallIssues,
    totalDistanceMeters: Number(totalDistanceMeters.toFixed(2)),
    totalGaps,
  };
}
