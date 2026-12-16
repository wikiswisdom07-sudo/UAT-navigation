import {
  calculatePolylineDistanceMeters,
  computeBearingDegrees,
  computeTurnAngleDegrees,
  haversineDistanceMeters,
  nearestPointOnPolylineMeters,
  parseLineStringGeoJson,
  type LatLngPoint,
} from '../geospatial/geometry';
import type {
  EdgeDirectionality,
  PathSurfaceType,
  PublicationStatus,
  VerificationStatus,
} from '../supabase/schema.types';

export interface GraphNode {
  id: string;
  campusId: string;
  locationId: string | null;
  entranceId: string | null;
  nodeType: string;
  name: string;
  latitude: number;
  longitude: number;
  isStepFree: boolean;
  verificationStatus: VerificationStatus;
  publicationStatus: PublicationStatus;
}

export interface GraphEdge {
  id: string;
  campusId: string;
  fromNodeId: string;
  toNodeId: string;
  edgeName: string | null;
  pathCoords: LatLngPoint[];
  distanceMeters: number;
  estimatedCostSeconds: number;
  directionality: EdgeDirectionality;
  isPedestrianAccessible: boolean;
  isStepFree: boolean;
  isCovered: boolean;
  surfaceType: PathSurfaceType;
  isClosed: boolean;
  verificationStatus: VerificationStatus;
  publicationStatus: PublicationStatus;
}

export interface RouteOptions {
  stepFreeOnly?: boolean;
  preferCovered?: boolean;
  walkingSpeedMps?: number;
  activeClosedEdgeIds?: Set<string>;
}

export interface RouteEdgeStep {
  edgeId: string;
  edgeName: string | null;
  fromNodeId: string;
  toNodeId: string;
  reversed: boolean;
  distanceMeters: number;
  surfaceType: PathSurfaceType;
  isStepFree: boolean;
  coords: LatLngPoint[];
}

export interface TurnInstruction {
  stepNumber: number;
  maneuver: 'depart' | 'straight' | 'slight_left' | 'left' | 'slight_right' | 'right' | 'arrive';
  text: string;
  distanceMeters: number;
  coordinate: LatLngPoint;
}

export interface CalculatedRouteResult {
  found: boolean;
  reason?: string;
  startNodeId: string | null;
  endNodeId: string | null;
  nodePath: string[];
  edgeSteps: RouteEdgeStep[];
  polyline: LatLngPoint[];
  totalDistanceMeters: number;
  estimatedWalkingSeconds: number;
  instructions: TurnInstruction[];
}

export interface NetworkMatchResult {
  matched: boolean;
  nearestNode: GraphNode | null;
  nearestEdgeId: string | null;
  distanceToNetworkMeters: number;
  snappedPoint: LatLngPoint | null;
  reason: string;
}

export function isEdgeEligibleForPublicRouting(
  edge: GraphEdge,
  nodeMap: Map<string, GraphNode>,
  options: RouteOptions = {},
): boolean {
  if (edge.publicationStatus !== 'published' || edge.verificationStatus !== 'verified') {
    return false;
  }
  if (!edge.isPedestrianAccessible || edge.isClosed) {
    return false;
  }
  if (options.activeClosedEdgeIds?.has(edge.id)) {
    return false;
  }
  if (!Number.isFinite(edge.distanceMeters) || edge.distanceMeters <= 0) {
    return false;
  }
  if (options.stepFreeOnly && !edge.isStepFree) {
    return false;
  }

  const fromNode = nodeMap.get(edge.fromNodeId);
  const toNode = nodeMap.get(edge.toNodeId);
  if (!fromNode || !toNode) {
    return false;
  }
  if (
    fromNode.publicationStatus !== 'published' ||
    fromNode.verificationStatus !== 'verified' ||
    toNode.publicationStatus !== 'published' ||
    toNode.verificationStatus !== 'verified'
  ) {
    return false;
  }
  if (options.stepFreeOnly && (!fromNode.isStepFree || !toNode.isStepFree)) {
    return false;
  }
  return true;
}

function getEdgeTraversalWeight(edge: GraphEdge, options: RouteOptions): number {
  let cost = edge.distanceMeters;
  if (options.preferCovered && !edge.isCovered) {
    cost *= 1.15;
  }
  return cost;
}

export function buildOrientedEdgeCoords(
  edge: GraphEdge,
  fromNode: GraphNode,
  toNode: GraphNode,
  reversed: boolean,
): LatLngPoint[] {
  const baseCoords =
    edge.pathCoords.length >= 2
      ? edge.pathCoords
      : [
          { latitude: fromNode.latitude, longitude: fromNode.longitude },
          { latitude: toNode.latitude, longitude: toNode.longitude },
        ];
  return reversed ? [...baseCoords].reverse() : [...baseCoords];
}

export function generateTurnByTurnInstructions(
  edgeSteps: RouteEdgeStep[],
  nodeMap: Map<string, GraphNode>,
  destinationLabel: string,
): TurnInstruction[] {
  if (edgeSteps.length === 0) {
    return [];
  }

  const instructions: TurnInstruction[] = [];
  const startNode = nodeMap.get(edgeSteps[0].fromNodeId);
  const firstStep = edgeSteps[0];
  const firstEndNode = nodeMap.get(firstStep.toNodeId);

  const startCoord = firstStep.coords[0];
  instructions.push({
    stepNumber: 1,
    maneuver: 'depart',
    text: startNode
      ? `Start from ${startNode.name} towards ${firstStep.edgeName ?? firstEndNode?.name ?? 'the pedestrian path'}.`
      : `Follow ${firstStep.edgeName ?? 'the verified pedestrian path'}.`,
    distanceMeters: Math.round(firstStep.distanceMeters),
    coordinate: startCoord,
  });

  for (let i = 1; i < edgeSteps.length; i++) {
    const prev = edgeSteps[i - 1];
    const curr = edgeSteps[i];
    const junctionNode = nodeMap.get(curr.fromNodeId);

    const prevLen = prev.coords.length;
    const prevTailStart = prev.coords[Math.max(0, prevLen - 2)];
    const prevTailEnd = prev.coords[prevLen - 1];
    const currHeadStart = curr.coords[0];
    const currHeadEnd = curr.coords[Math.min(1, curr.coords.length - 1)];

    const bearingIn = computeBearingDegrees(
      prevTailStart.latitude,
      prevTailStart.longitude,
      prevTailEnd.latitude,
      prevTailEnd.longitude,
    );
    const bearingOut = computeBearingDegrees(
      currHeadStart.latitude,
      currHeadStart.longitude,
      currHeadEnd.latitude,
      currHeadEnd.longitude,
    );

    const turnAngle = computeTurnAngleDegrees(bearingIn, bearingOut);
    const absAngle = Math.abs(turnAngle);

    const sameNamedStraight =
      absAngle <= 22 &&
      Boolean(prev.edgeName) &&
      Boolean(curr.edgeName) &&
      prev.edgeName!.trim().toLowerCase() === curr.edgeName!.trim().toLowerCase() &&
      (!junctionNode || junctionNode.nodeType === 'crossing');

    const trivialMicroContinuation =
      absAngle <= 22 &&
      curr.distanceMeters < 4 &&
      (!junctionNode || junctionNode.nodeType === 'crossing');

    if ((sameNamedStraight || trivialMicroContinuation) && instructions.length > 0) {
      const lastInstr = instructions[instructions.length - 1];
      lastInstr.distanceMeters += Math.round(curr.distanceMeters);
      continue;
    }

    let maneuver: TurnInstruction['maneuver'] = 'straight';
    let verb = 'Continue straight';
    if (absAngle >= 45 && absAngle <= 140) {
      maneuver = turnAngle > 0 ? 'right' : 'left';
      verb = turnAngle > 0 ? 'Turn right' : 'Turn left';
    } else if (absAngle > 22 && absAngle < 45) {
      maneuver = turnAngle > 0 ? 'slight_right' : 'slight_left';
      verb = turnAngle > 0 ? 'Bear right' : 'Bear left';
    } else if (absAngle > 140) {
      maneuver = turnAngle > 0 ? 'right' : 'left';
      verb = turnAngle > 0 ? 'Turn sharply right' : 'Turn sharply left';
    }

    const junctionHint =
      junctionNode && junctionNode.nodeType !== 'crossing'
        ? ` at ${junctionNode.name}`
        : '';
    const pathHint = curr.edgeName ? ` onto ${curr.edgeName}` : '';

    instructions.push({
      stepNumber: instructions.length + 1,
      maneuver,
      text: `${verb}${junctionHint}${pathHint}.`,
      distanceMeters: Math.round(curr.distanceMeters),
      coordinate: currHeadStart,
    });
  }

  const lastStep = edgeSteps[edgeSteps.length - 1];
  const endCoord = lastStep.coords[lastStep.coords.length - 1];
  instructions.push({
    stepNumber: instructions.length + 1,
    maneuver: 'arrive',
    text: `Arrive at ${destinationLabel}.`,
    distanceMeters: 0,
    coordinate: endCoord,
  });

  return instructions;
}

/**
 * Deterministic Dijkstra shortest-path solver over verified, published campus pedestrian edges.
 */
export function findShortestWalkingRoute(
  nodes: GraphNode[],
  edges: GraphEdge[],
  startNodeId: string,
  endNodeId: string,
  options: RouteOptions = {},
): CalculatedRouteResult {
  const walkingSpeedMps =
    options.walkingSpeedMps && options.walkingSpeedMps > 0 ? options.walkingSpeedMps : 1.35;

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const startNode = nodeMap.get(startNodeId);
  const endNode = nodeMap.get(endNodeId);

  if (!startNode || !endNode) {
    return {
      found: false,
      reason: 'No verified walking route is currently available between these locations.',
      startNodeId: null,
      endNodeId: null,
      nodePath: [],
      edgeSteps: [],
      polyline: [],
      totalDistanceMeters: 0,
      estimatedWalkingSeconds: 0,
      instructions: [],
    };
  }

  if (
    startNode.publicationStatus !== 'published' ||
    startNode.verificationStatus !== 'verified' ||
    endNode.publicationStatus !== 'published' ||
    endNode.verificationStatus !== 'verified'
  ) {
    return {
      found: false,
      reason: 'No verified walking route is currently available between these locations.',
      startNodeId,
      endNodeId,
      nodePath: [],
      edgeSteps: [],
      polyline: [],
      totalDistanceMeters: 0,
      estimatedWalkingSeconds: 0,
      instructions: [],
    };
  }

  if (startNodeId === endNodeId) {
    return {
      found: true,
      startNodeId,
      endNodeId,
      nodePath: [startNodeId],
      edgeSteps: [],
      polyline: [{ latitude: startNode.latitude, longitude: startNode.longitude }],
      totalDistanceMeters: 0,
      estimatedWalkingSeconds: 0,
      instructions: [
        {
          stepNumber: 1,
          maneuver: 'arrive',
          text: `You are already at ${endNode.name}.`,
          distanceMeters: 0,
          coordinate: { latitude: endNode.latitude, longitude: endNode.longitude },
        },
      ],
    };
  }

  interface AdjEntry {
    to: string;
    edge: GraphEdge;
    reversed: boolean;
    weight: number;
  }

  const adjacency = new Map<string, AdjEntry[]>();
  for (const node of nodes) {
    adjacency.set(node.id, []);
  }

  for (const edge of edges) {
    if (!isEdgeEligibleForPublicRouting(edge, nodeMap, options)) {
      continue;
    }
    const weight = getEdgeTraversalWeight(edge, options);
    adjacency.get(edge.fromNodeId)?.push({
      to: edge.toNodeId,
      edge,
      reversed: false,
      weight,
    });
    if (edge.directionality === 'bidirectional') {
      adjacency.get(edge.toNodeId)?.push({
        to: edge.fromNodeId,
        edge,
        reversed: true,
        weight,
      });
    }
  }

  const distances = new Map<string, number>();
  const previous = new Map<string, { nodeId: string; entry: AdjEntry }>();
  const visited = new Set<string>();

  for (const node of nodes) {
    distances.set(node.id, Infinity);
  }
  distances.set(startNodeId, 0);

  // Deterministic priority queue scan (ideal for campus graphs of hundreds/thousands of nodes)
  while (visited.size < nodes.length) {
    let currentId: string | null = null;
    let smallestDist = Infinity;

    for (const [nodeId, dist] of distances.entries()) {
      if (!visited.has(nodeId) && dist < smallestDist) {
        smallestDist = dist;
        currentId = nodeId;
      }
    }

    if (currentId === null || smallestDist === Infinity) {
      break;
    }

    if (currentId === endNodeId) {
      break;
    }

    visited.add(currentId);

    const neighbors = adjacency.get(currentId) ?? [];
    for (const entry of neighbors) {
      if (visited.has(entry.to)) continue;
      const alt = smallestDist + entry.weight;
      if (alt < (distances.get(entry.to) ?? Infinity)) {
        distances.set(entry.to, alt);
        previous.set(entry.to, { nodeId: currentId, entry });
      }
    }
  }

  if (!previous.has(endNodeId)) {
    return {
      found: false,
      reason: 'No verified walking route is currently available between these locations.',
      startNodeId,
      endNodeId,
      nodePath: [],
      edgeSteps: [],
      polyline: [],
      totalDistanceMeters: 0,
      estimatedWalkingSeconds: 0,
      instructions: [],
    };
  }

  const edgeSteps: RouteEdgeStep[] = [];
  const nodePath: string[] = [endNodeId];
  let cursor = endNodeId;

  while (cursor !== startNodeId) {
    const step = previous.get(cursor);
    if (!step) break;

    const fromNode = nodeMap.get(step.nodeId)!;
    const toNode = nodeMap.get(cursor)!;
    const coords = buildOrientedEdgeCoords(step.entry.edge, fromNode, toNode, step.entry.reversed);

    edgeSteps.unshift({
      edgeId: step.entry.edge.id,
      edgeName: step.entry.edge.edgeName,
      fromNodeId: step.nodeId,
      toNodeId: cursor,
      reversed: step.entry.reversed,
      distanceMeters: step.entry.edge.distanceMeters,
      surfaceType: step.entry.edge.surfaceType,
      isStepFree: step.entry.edge.isStepFree,
      coords,
    });
    nodePath.unshift(step.nodeId);
    cursor = step.nodeId;
  }

  const polyline: LatLngPoint[] = [];
  for (const step of edgeSteps) {
    for (let i = 0; i < step.coords.length; i++) {
      if (polyline.length === 0 || i > 0) {
        polyline.push(step.coords[i]);
      }
    }
  }

  const totalDistanceMeters = Number(
    edgeSteps.reduce((acc, s) => acc + s.distanceMeters, 0).toFixed(2),
  );
  const estimatedWalkingSeconds = Math.ceil(totalDistanceMeters / walkingSpeedMps);
  const instructions = generateTurnByTurnInstructions(edgeSteps, nodeMap, endNode.name);

  return {
    found: true,
    startNodeId,
    endNodeId,
    nodePath,
    edgeSteps,
    polyline,
    totalDistanceMeters,
    estimatedWalkingSeconds,
    instructions,
  };
}

/**
 * Evaluates multiple verified entrance/location nodes for a destination and returns the shortest valid path.
 */
export function findBestRouteBetweenNodes(
  nodes: GraphNode[],
  edges: GraphEdge[],
  candidateStartNodeIds: string[],
  candidateEndNodeIds: string[],
  options: RouteOptions = {},
): CalculatedRouteResult {
  let best: CalculatedRouteResult | null = null;

  for (const startId of candidateStartNodeIds) {
    for (const endId of candidateEndNodeIds) {
      const result = findShortestWalkingRoute(nodes, edges, startId, endId, options);
      if (
        result.found &&
        (!best || result.totalDistanceMeters < best.totalDistanceMeters)
      ) {
        best = result;
      }
    }
  }

  return (
    best ?? {
      found: false,
      reason: 'No verified walking route is currently available between these locations.',
      startNodeId: candidateStartNodeIds[0] ?? null,
      endNodeId: candidateEndNodeIds[0] ?? null,
      nodePath: [],
      edgeSteps: [],
      polyline: [],
      totalDistanceMeters: 0,
      estimatedWalkingSeconds: 0,
      instructions: [],
    }
  );
}

/**
 * Safely connects a user's live GPS coordinate to the verified pedestrian network within tolerance.
 */
export function matchUserPositionToNetwork(
  position: LatLngPoint,
  accuracyMeters: number,
  nodes: GraphNode[],
  edges: GraphEdge[],
  toleranceMeters = 35,
  maxAccuracyMeters = 50,
): NetworkMatchResult {
  const publishedNodes = nodes.filter(
    (n) => n.publicationStatus === 'published' && n.verificationStatus === 'verified',
  );
  const nodeMap = new Map(publishedNodes.map((n) => [n.id, n]));

  if (accuracyMeters > maxAccuracyMeters) {
    return {
      matched: false,
      nearestNode: null,
      nearestEdgeId: null,
      distanceToNetworkMeters: Infinity,
      snappedPoint: null,
      reason: `GPS uncertainty (±${Math.round(accuracyMeters)} m) is too wide to match you reliably to a walkway. Choose Main Gate or Another Place instead.`,
    };
  }

  let bestNode: GraphNode | null = null;
  let bestNodeDist = Infinity;
  for (const n of publishedNodes) {
    const d = haversineDistanceMeters(
      position.latitude,
      position.longitude,
      n.latitude,
      n.longitude,
    );
    if (d < bestNodeDist) {
      bestNodeDist = d;
      bestNode = n;
    }
  }

  let bestEdgeId: string | null = null;
  let bestEdgeDist = Infinity;
  let bestEdgeProjected: LatLngPoint | null = null;
  let bestEdgeRef: GraphEdge | null = null;

  for (const edge of edges) {
    if (!isEdgeEligibleForPublicRouting(edge, nodeMap)) continue;
    const res = nearestPointOnPolylineMeters(position, edge.pathCoords);
    if (res.distanceMeters < bestEdgeDist) {
      bestEdgeDist = res.distanceMeters;
      bestEdgeId = edge.id;
      bestEdgeProjected = res.projected;
      bestEdgeRef = edge;
    }
  }

  const effectiveDist = Math.min(bestNodeDist, bestEdgeDist);
  if (effectiveDist <= toleranceMeters) {
    let resolvedNode = bestNode;
    if (bestEdgeRef && bestEdgeDist < bestNodeDist) {
      const fromN = nodeMap.get(bestEdgeRef.fromNodeId);
      const toN = nodeMap.get(bestEdgeRef.toNodeId);
      if (fromN && toN) {
        const dFrom = haversineDistanceMeters(
          position.latitude,
          position.longitude,
          fromN.latitude,
          fromN.longitude,
        );
        const dTo = haversineDistanceMeters(
          position.latitude,
          position.longitude,
          toN.latitude,
          toN.longitude,
        );
        resolvedNode = dFrom <= dTo ? fromN : toN;
      }
    }

    return {
      matched: true,
      nearestNode: resolvedNode,
      nearestEdgeId: bestEdgeId,
      distanceToNetworkMeters: Number(effectiveDist.toFixed(2)),
      snappedPoint:
        bestEdgeProjected ??
        (resolvedNode
          ? { latitude: resolvedNode.latitude, longitude: resolvedNode.longitude }
          : null),
      reason: 'Matched to verified campus pedestrian pathway.',
    };
  }

  return {
    matched: false,
    nearestNode: bestNode,
    nearestEdgeId: bestEdgeId,
    distanceToNetworkMeters: Number(effectiveDist.toFixed(2)),
    snappedPoint: null,
    reason: bestNode
      ? `You are ${Math.round(effectiveDist)} m from the nearest verified walkway (${bestNode.name}). Select a verified starting building or move closer to a mapped path.`
      : 'No verified pedestrian network is available near your current position.',
  };
}

export function evaluateLiveNavigationProgress(params: {
  userPosition: LatLngPoint;
  accuracyMeters: number;
  route: CalculatedRouteResult;
  consecutiveOffRouteCount: number;
  arrivalRadiusMeters?: number;
  arrivalMaxAccuracyMeters?: number;
  offRouteThresholdMeters?: number;
  rerouteMaxAccuracyMeters?: number;
  walkingSpeedMps?: number;
}): {
  distanceToRouteMeters: number;
  remainingDistanceMeters: number;
  remainingSeconds: number;
  arrived: boolean;
  shouldReroute: boolean;
  nextOffRouteCount: number;
  progressWarning: string | null;
} {
  const arrivalRadius = params.arrivalRadiusMeters ?? 18;
  const arrivalMaxAccuracy = params.arrivalMaxAccuracyMeters ?? 25;
  const offRouteThreshold = params.offRouteThresholdMeters ?? 30;
  const rerouteMaxAccuracy = params.rerouteMaxAccuracyMeters ?? 30;
  const speed = params.walkingSpeedMps ?? 1.35;

  if (!params.route.found || params.route.polyline.length === 0) {
    return {
      distanceToRouteMeters: Infinity,
      remainingDistanceMeters: 0,
      remainingSeconds: 0,
      arrived: false,
      shouldReroute: false,
      nextOffRouteCount: 0,
      progressWarning: null,
    };
  }

  const dest = params.route.polyline[params.route.polyline.length - 1];
  const distToDest = haversineDistanceMeters(
    params.userPosition.latitude,
    params.userPosition.longitude,
    dest.latitude,
    dest.longitude,
  );

  // Guard against false arrival declarations when GPS uncertainty is excessive
  const arrived = params.accuracyMeters <= arrivalMaxAccuracy && distToDest <= arrivalRadius;

  const snap = nearestPointOnPolylineMeters(params.userPosition, params.route.polyline);

  let remainingDistanceMeters = distToDest;
  if (snap.segmentIndex >= 0 && snap.projected) {
    const tail = [
      snap.projected,
      ...params.route.polyline.slice(snap.segmentIndex + 1),
    ];
    remainingDistanceMeters = calculatePolylineDistanceMeters(tail);
  }

  const reliableReading = params.accuracyMeters <= rerouteMaxAccuracy;
  const isCurrentlyOffRoute = reliableReading && snap.distanceMeters > offRouteThreshold;
  const nextOffRouteCount = isCurrentlyOffRoute ? params.consecutiveOffRouteCount + 1 : 0;
  const shouldReroute = nextOffRouteCount >= 2;

  let progressWarning: string | null = null;
  if (params.accuracyMeters > arrivalMaxAccuracy) {
    progressWarning = `GPS accuracy is currently wide (±${Math.round(params.accuracyMeters)} m). Automatic arrival and rerouting checks are paused until signal tightens.`;
  } else if (isCurrentlyOffRoute && !shouldReroute) {
    progressWarning = 'You appear slightly off the suggested walkway. Confirming position...';
  }

  return {
    distanceToRouteMeters: snap.distanceMeters,
    remainingDistanceMeters: Number(remainingDistanceMeters.toFixed(1)),
    remainingSeconds: Math.ceil(remainingDistanceMeters / speed),
    arrived,
    shouldReroute,
    nextOffRouteCount,
    progressWarning,
  };
}

export function mapRawEdgeRowToGraphEdge(row: {
  id: string;
  campus_id: string;
  from_node_id: string;
  to_node_id: string;
  edge_name: string | null;
  path_geojson: unknown;
  distance_meters: number;
  estimated_cost_seconds: number;
  directionality: EdgeDirectionality;
  is_pedestrian_accessible: boolean;
  is_step_free: boolean;
  is_covered: boolean;
  surface_type: PathSurfaceType;
  is_closed: boolean;
  verification_status: VerificationStatus;
  publication_status: PublicationStatus;
}): GraphEdge {
  return {
    id: row.id,
    campusId: row.campus_id,
    fromNodeId: row.from_node_id,
    toNodeId: row.to_node_id,
    edgeName: row.edge_name,
    pathCoords: parseLineStringGeoJson(row.path_geojson),
    distanceMeters: Number(row.distance_meters),
    estimatedCostSeconds: Number(row.estimated_cost_seconds),
    directionality: row.directionality,
    isPedestrianAccessible: row.is_pedestrian_accessible,
    isStepFree: row.is_step_free,
    isCovered: row.is_covered,
    surfaceType: row.surface_type,
    isClosed: row.is_closed,
    verificationStatus: row.verification_status,
    publicationStatus: row.publication_status,
  };
}
