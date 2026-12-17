import {
  calculatePolylineDistanceMeters,
  haversineDistanceMeters,
  nearestPointOnPolylineMeters,
  type LatLngPoint,
} from '../geospatial/geometry';
import {
  isPointInsidePolygon,
  isValidCoordinatePair,
  validateBoundaryPolygonGeoJson,
  validatePolylineInsidePolygon,
} from '../geospatial/polygonCoverage';
import {
  computeGoogleWalkingRoute,
  GOOGLE_ROUTES_ATTRIBUTION_TEXT,
  GOOGLE_WALKING_BETA_NOTICE,
  type GoogleWalkingRouteRequest,
  type GoogleWalkingRouteResult,
  type GoogleWalkingRouteStep,
} from '../map/googleRoutesService';
import type {
  CampusGatewayRow,
  PublicLocationRecord,
} from '../services/campusDataService';
import {
  findBestRouteBetweenNodes,
  matchUserPositionToNetwork,
  type CalculatedRouteResult,
  type GraphEdge,
  type GraphNode,
  type RouteEdgeStep,
  type RouteOptions,
  type TurnInstruction,
} from './dijkstraRouter';

export const DEFAULT_MAX_GATEWAY_GAP_METERS = 120;
export const OFF_CAMPUS_ACCESSIBILITY_NOTICE =
  'Pedestrian accessibility along off-campus community paths cannot be guaranteed by UAT Navigate.';

export type HybridEndpointKind =
  | 'campus_location'
  | 'verified_community_location'
  | 'google_place'
  | 'gps';

export interface HybridRouteEndpoint {
  kind: HybridEndpointKind;
  label: string;
  latitude: number;
  longitude: number;
  locationId?: string | null;
  placeId?: string | null;
  nodeIds?: string[];
  accuracyMeters?: number | null;
  formattedAddress?: string | null;
}

export interface VerifiedCampusGateway {
  id: string;
  campusId: string;
  name: string;
  slug: string;
  gatewayKind: CampusGatewayRow['gateway_kind'];
  operationalStatus: CampusGatewayRow['operational_status'];
  latitude: number;
  longitude: number;
  externalAccessLat: number;
  externalAccessLng: number;
  navigationNodeId: string;
  linkedNodeName: string;
  nodeToGatewayGapMeters: number;
  externalGapMeters: number;
  isStepFree: boolean;
  isAccessible: boolean;
  photoUrl: string | null;
  notes: string | null;
}

export type HybridLegKind = 'campus_graph' | 'gateway_transition' | 'google_walking';

export interface HybridTurnInstruction {
  stepNumber: number;
  legKind: HybridLegKind;
  maneuver: string;
  text: string;
  distanceMeters: number;
  coordinate: LatLngPoint;
}

export interface HybridRouteLeg {
  id: string;
  kind: HybridLegKind;
  provider: 'uat_dijkstra' | 'uat_gateway' | 'google_routes';
  label: string;
  polyline: LatLngPoint[];
  distanceMeters: number;
  durationSeconds: number;
  instructions: HybridTurnInstruction[];
}

export type HybridScenarioCode = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';

export interface HybridCalculatedRouteResult {
  found: boolean;
  scenario: HybridScenarioCode;
  requiresGoogleBasemap: boolean;
  reason?: string;
  journeySummary: string;
  startNodeId: string | null;
  endNodeId: string | null;
  nodePath: string[];
  edgeSteps: RouteEdgeStep[];
  campusLeg: {
    nodePath: string[];
    edgeSteps: RouteEdgeStep[];
    polyline: LatLngPoint[];
    distanceMeters: number;
    durationSeconds: number;
    instructions: TurnInstruction[];
  } | null;
  gateway: VerifiedCampusGateway | null;
  communityLeg: {
    provider: 'google_routes_rest_v2' | 'google_maps_js_routes';
    polyline: LatLngPoint[];
    distanceMeters: number;
    durationSeconds: number;
    steps: GoogleWalkingRouteStep[];
    warnings: string[];
  } | null;
  legs: HybridRouteLeg[];
  campusPolyline: LatLngPoint[];
  communityPolyline: LatLngPoint[];
  combinedPolyline: LatLngPoint[];
  totalDistanceMeters: number;
  estimatedWalkingSeconds: number;
  instructions: HybridTurnInstruction[];
  warnings: string[];
  accessibilityNotice: string | null;
  attributionText: string | null;
  googleCallsMade: number;
}

export interface HybridRoutingDependencies {
  computeGoogleWalkingRouteImpl?: (
    req: GoogleWalkingRouteRequest,
  ) => Promise<GoogleWalkingRouteResult>;
  maxGatewayGapMeters?: number;
  maxGoogleGatewayCandidates?: number;
}

export interface HybridRoutingInput {
  origin: HybridRouteEndpoint;
  destination: HybridRouteEndpoint;
  nodes: GraphNode[];
  edges: GraphEdge[];
  gateways: CampusGatewayRow[];
  locations?: PublicLocationRecord[];
  entrances?: Array<{
    id: string;
    location_id: string;
    navigation_node_id?: string | null;
    is_primary?: boolean;
  }>;
  communityBoundaryGeoJson: unknown | null;
  communityRoutingEnabled?: boolean;
  options?: RouteOptions;
}

function emptyFailureResult(
  scenario: HybridScenarioCode,
  reason: string,
  googleCallsMade = 0,
): HybridCalculatedRouteResult {
  return {
    found: false,
    scenario,
    requiresGoogleBasemap: false,
    reason,
    journeySummary: reason,
    startNodeId: null,
    endNodeId: null,
    nodePath: [],
    edgeSteps: [],
    campusLeg: null,
    gateway: null,
    communityLeg: null,
    legs: [],
    campusPolyline: [],
    communityPolyline: [],
    combinedPolyline: [],
    totalDistanceMeters: 0,
    estimatedWalkingSeconds: 0,
    instructions: [],
    warnings: [],
    accessibilityNotice: null,
    attributionText: null,
    googleCallsMade,
  };
}

/**
 * Resolves all eligible published/verified/open campus gateways and rejects disconnected gaps.
 */
export function evaluateEligibleGateways(params: {
  gateways: CampusGatewayRow[];
  nodes: GraphNode[];
  stepFreeOnly?: boolean;
  maxGapMeters?: number;
}): {
  eligible: VerifiedCampusGateway[];
  rejectedReasons: string[];
} {
  const maxGap = params.maxGapMeters ?? DEFAULT_MAX_GATEWAY_GAP_METERS;
  const nodeMap = new Map(params.nodes.map((n) => [n.id, n]));
  const eligible: VerifiedCampusGateway[] = [];
  const rejectedReasons: string[] = [];

  for (const gw of params.gateways) {
    if (gw.publication_status !== 'published' || gw.verification_status !== 'verified') {
      continue;
    }
    if (!gw.is_enabled) {
      rejectedReasons.push(`${gw.name}: gateway is disabled.`);
      continue;
    }
    if (gw.operational_status !== 'open') {
      rejectedReasons.push(`${gw.name}: currently marked ${gw.operational_status}.`);
      continue;
    }
    if (!gw.is_accessible) {
      rejectedReasons.push(`${gw.name}: marked non-accessible for pedestrian routing.`);
      continue;
    }
    if (params.stepFreeOnly && !gw.is_step_free) {
      rejectedReasons.push(`${gw.name}: not marked step-free.`);
      continue;
    }

    if (!isValidCoordinatePair(gw.latitude, gw.longitude)) {
      rejectedReasons.push(`${gw.name}: invalid gateway coordinates.`);
      continue;
    }

    const extLat =
      typeof gw.external_access_lat === 'number' && Number.isFinite(gw.external_access_lat)
        ? gw.external_access_lat
        : gw.latitude;
    const extLng =
      typeof gw.external_access_lng === 'number' && Number.isFinite(gw.external_access_lng)
        ? gw.external_access_lng
        : gw.longitude;

    if (!isValidCoordinatePair(extLat, extLng)) {
      rejectedReasons.push(`${gw.name}: invalid external access coordinates.`);
      continue;
    }

    const linkedNode = nodeMap.get(gw.node_id);
    if (
      !linkedNode ||
      linkedNode.publicationStatus !== 'published' ||
      linkedNode.verificationStatus !== 'verified'
    ) {
      rejectedReasons.push(`${gw.name}: linked campus navigation node is missing or unpublished.`);
      continue;
    }

    if (params.stepFreeOnly && !linkedNode.isStepFree) {
      rejectedReasons.push(`${gw.name}: linked campus junction is not step-free.`);
      continue;
    }

    const nodeGap = haversineDistanceMeters(
      linkedNode.latitude,
      linkedNode.longitude,
      gw.latitude,
      gw.longitude,
    );
    const extGap = haversineDistanceMeters(gw.latitude, gw.longitude, extLat, extLng);

    if (nodeGap > maxGap || extGap > maxGap) {
      rejectedReasons.push(
        `${gw.name}: pedestrian connection gap (${Math.round(Math.max(nodeGap, extGap))} m) exceeds verified ${maxGap} m safety limit.`,
      );
      continue;
    }

    eligible.push({
      id: gw.id,
      campusId: gw.campus_id,
      name: gw.name,
      slug: gw.slug,
      gatewayKind: gw.gateway_kind,
      operationalStatus: gw.operational_status,
      latitude: gw.latitude,
      longitude: gw.longitude,
      externalAccessLat: extLat,
      externalAccessLng: extLng,
      navigationNodeId: linkedNode.id,
      linkedNodeName: linkedNode.name,
      nodeToGatewayGapMeters: Number(nodeGap.toFixed(1)),
      externalGapMeters: Number(extGap.toFixed(1)),
      isStepFree: gw.is_step_free,
      isAccessible: gw.is_accessible,
      photoUrl: gw.photo_url,
      notes: gw.admin_notes,
    });
  }

  return { eligible, rejectedReasons };
}

function resolveCandidateNodeIdsForEndpoint(
  endpoint: HybridRouteEndpoint,
  nodes: GraphNode[],
  edges: GraphEdge[],
  entrances: HybridRoutingInput['entrances'] = [],
): {
  matchedToCampusGraph: boolean;
  candidateNodeIds: string[];
  gpsErrorReason: string | null;
} {
  if (endpoint.nodeIds && endpoint.nodeIds.length > 0) {
    const validSet = new Set(
      nodes
        .filter((n) => n.publicationStatus === 'published' && n.verificationStatus === 'verified')
        .map((n) => n.id),
    );
    const filtered = endpoint.nodeIds.filter((id) => validSet.has(id));
    if (filtered.length > 0) {
      return { matchedToCampusGraph: true, candidateNodeIds: filtered, gpsErrorReason: null };
    }
  }

  if (endpoint.locationId) {
    const publishedSet = new Set(
      nodes
        .filter((n) => n.publicationStatus === 'published' && n.verificationStatus === 'verified')
        .map((n) => n.id),
    );
    const entranceObjIds = new Set(
      entrances.filter((e) => e.location_id === endpoint.locationId).map((e) => e.id),
    );
    const entranceNodeIds = entrances
      .filter((e) => e.location_id === endpoint.locationId && e.navigation_node_id)
      .sort((a, b) => Number(Boolean(b.is_primary)) - Number(Boolean(a.is_primary)))
      .map((e) => e.navigation_node_id!)
      .filter((id) => publishedSet.has(id));
    const directIds = nodes
      .filter(
        (n) =>
          (n.locationId === endpoint.locationId ||
            (n.entranceId && entranceObjIds.has(n.entranceId))) &&
          n.publicationStatus === 'published' &&
          n.verificationStatus === 'verified',
      )
      .map((n) => n.id);
    const unique = Array.from(new Set([...entranceNodeIds, ...directIds]));
    if (unique.length > 0) {
      return { matchedToCampusGraph: true, candidateNodeIds: unique, gpsErrorReason: null };
    }
  }

  if (endpoint.kind === 'gps') {
    const accuracy = endpoint.accuracyMeters ?? 15;
    const match = matchUserPositionToNetwork(
      { latitude: endpoint.latitude, longitude: endpoint.longitude },
      accuracy,
      nodes,
      edges,
      45,
      65,
    );
    if (match.matched && match.nearestNode) {
      return {
        matchedToCampusGraph: true,
        candidateNodeIds: [match.nearestNode.id],
        gpsErrorReason: null,
      };
    }
    return {
      matchedToCampusGraph: false,
      candidateNodeIds: [],
      gpsErrorReason: match.reason,
    };
  }

  return {
    matchedToCampusGraph: false,
    candidateNodeIds: [],
    gpsErrorReason: null,
  };
}

function mapCampusTurnInstructions(
  instructions: TurnInstruction[],
): HybridTurnInstruction[] {
  return instructions.map((inst) => ({
    stepNumber: inst.stepNumber,
    legKind: 'campus_graph',
    maneuver: inst.maneuver,
    text: inst.text,
    distanceMeters: inst.distanceMeters,
    coordinate: inst.coordinate,
  }));
}

function mapGoogleStepsToInstructions(
  steps: GoogleWalkingRouteStep[],
  destinationLabel: string,
  polyline: LatLngPoint[],
): HybridTurnInstruction[] {
  if (steps.length === 0 && polyline.length >= 2) {
    return [
      {
        stepNumber: 1,
        legKind: 'google_walking',
        maneuver: 'WALK',
        text: `Follow the Toru-Orua pedestrian path toward ${destinationLabel}.`,
        distanceMeters: Math.round(calculatePolylineDistanceMeters(polyline)),
        coordinate: polyline[0],
      },
    ];
  }

  return steps.map((step, idx) => ({
    stepNumber: idx + 1,
    legKind: 'google_walking',
    maneuver: step.maneuver || 'WALK',
    text: step.instruction,
    distanceMeters: Math.round(step.distanceMeters),
    coordinate: step.coordinate,
  }));
}

function renumberInstructions(items: HybridTurnInstruction[]): HybridTurnInstruction[] {
  return items.map((item, index) => ({
    ...item,
    stepNumber: index + 1,
  }));
}

function buildCampusOnlyHybridResult(
  scenario: 'A' | 'F',
  campusRoute: CalculatedRouteResult,
  originLabel: string,
  destinationLabel: string,
): HybridCalculatedRouteResult {
  const campusInstructions = mapCampusTurnInstructions(campusRoute.instructions);
  const legLabel =
    scenario === 'F'
      ? `Verified UAT walkway (${originLabel} → ${destinationLabel})`
      : `Verified UAT campus paths (${originLabel} → ${destinationLabel})`;

  return {
    found: true,
    scenario,
    requiresGoogleBasemap: false,
    journeySummary: `Walk via verified UAT pedestrian paths (${Math.round(campusRoute.totalDistanceMeters)} m)`,
    startNodeId: campusRoute.startNodeId,
    endNodeId: campusRoute.endNodeId,
    nodePath: campusRoute.nodePath,
    edgeSteps: campusRoute.edgeSteps,
    campusLeg: {
      nodePath: campusRoute.nodePath,
      edgeSteps: campusRoute.edgeSteps,
      polyline: campusRoute.polyline,
      distanceMeters: campusRoute.totalDistanceMeters,
      durationSeconds: campusRoute.estimatedWalkingSeconds,
      instructions: campusRoute.instructions,
    },
    gateway: null,
    communityLeg: null,
    legs: [
      {
        id: 'leg-campus-1',
        kind: 'campus_graph',
        provider: 'uat_dijkstra',
        label: legLabel,
        polyline: campusRoute.polyline,
        distanceMeters: campusRoute.totalDistanceMeters,
        durationSeconds: campusRoute.estimatedWalkingSeconds,
        instructions: campusInstructions,
      },
    ],
    campusPolyline: campusRoute.polyline,
    communityPolyline: [],
    combinedPolyline: campusRoute.polyline,
    totalDistanceMeters: campusRoute.totalDistanceMeters,
    estimatedWalkingSeconds: campusRoute.estimatedWalkingSeconds,
    instructions: renumberInstructions(campusInstructions),
    warnings: [],
    accessibilityNotice: null,
    attributionText: null,
    googleCallsMade: 0,
  };
}

function buildGatewayTransitionLeg(
  gateway: VerifiedCampusGateway,
  linkedNode: GraphNode | undefined,
  direction: 'exit_campus' | 'enter_campus',
): HybridRouteLeg {
  const gatewayPt: LatLngPoint = {
    latitude: gateway.latitude,
    longitude: gateway.longitude,
  };
  const externalPt: LatLngPoint = {
    latitude: gateway.externalAccessLat,
    longitude: gateway.externalAccessLng,
  };
  const nodePt: LatLngPoint = linkedNode
    ? { latitude: linkedNode.latitude, longitude: linkedNode.longitude }
    : gatewayPt;

  const polyline =
    direction === 'exit_campus' ? [nodePt, gatewayPt, externalPt] : [externalPt, gatewayPt, nodePt];
  const dist = Math.round(calculatePolylineDistanceMeters(polyline));
  const durationSeconds = Math.ceil(dist / 1.35);

  const actionText =
    direction === 'exit_campus'
      ? `Exit UAT campus via ${gateway.name} onto the Toru-Orua community access road.`
      : `Enter UAT campus via ${gateway.name} onto the verified campus walkway.`;

  return {
    id: `leg-gateway-${gateway.id}`,
    kind: 'gateway_transition',
    provider: 'uat_gateway',
    label: gateway.name,
    polyline,
    distanceMeters: dist,
    durationSeconds,
    instructions: [
      {
        stepNumber: 1,
        legKind: 'gateway_transition',
        maneuver: 'straight',
        text: actionText,
        distanceMeters: dist,
        coordinate: gatewayPt,
      },
    ],
  };
}

function computeCommunityFailureMessage(googleRes: GoogleWalkingRouteResult): string {
  switch (googleRes.errorCode) {
    case 'unconfigured':
      return 'Off-campus Toru-Orua walking directions are not available without Google Routes configuration. Verified UAT campus navigation remains operational.';
    case 'api_disabled':
    case 'permission_denied':
      return 'Google Walking Routes authorization is currently disabled or restricted. Verified UAT campus routing remains active.';
    case 'quota_exceeded':
      return 'Google Walking Routes daily quota or rate limit was temporarily reached. Try again later or use campus routes.';
    case 'no_route_found':
      return 'No Google pedestrian walking route could be found between the campus gateway and this community place.';
    default:
      return (
        googleRes.blockedReason ||
        'Could not calculate off-campus walking directions right now.'
      );
  }
}

/**
 * Orchestrates intelligent hybrid pedestrian routing across:
 * - Scenario A: Campus -> Campus (UAT Dijkstra only, zero Google calls)
 * - Scenario B: Campus Gate -> Approved Community Place
 * - Scenario C: Campus Origin -> Campus Gateway -> Approved Community Place
 * - Scenario D: Community Place -> Campus Gateway -> Campus Destination
 * - Scenario E: Community Place -> Community Place (within approved Toru-Orua boundary)
 * - Scenario F: Verified UAT Community Paths prioritized over Google Routes
 * - Scenario G: Out-of-boundary endpoints or escaping polylines strictly rejected
 * - Scenario H: Disconnected, closed gateways, or unavailable API handled gracefully
 */
export async function computeHybridWalkingRoute(
  input: HybridRoutingInput,
  deps?: HybridRoutingDependencies,
): Promise<HybridCalculatedRouteResult> {
  const walkingCompute = deps?.computeGoogleWalkingRouteImpl ?? computeGoogleWalkingRoute;
  const maxGatewayGapMeters = deps?.maxGatewayGapMeters ?? DEFAULT_MAX_GATEWAY_GAP_METERS;
  const maxGoogleGatewayCandidates = deps?.maxGoogleGatewayCandidates ?? 2;
  const options = input.options ?? {};

  if (
    !isValidCoordinatePair(input.origin.latitude, input.origin.longitude) ||
    !isValidCoordinatePair(input.destination.latitude, input.destination.longitude)
  ) {
    return emptyFailureResult(
      'H',
      'Select valid origin and destination coordinates before computing directions.',
    );
  }

  const originMatch = resolveCandidateNodeIdsForEndpoint(
    input.origin,
    input.nodes,
    input.edges,
    input.entrances,
  );
  const destMatch = resolveCandidateNodeIdsForEndpoint(
    input.destination,
    input.nodes,
    input.edges,
    input.entrances,
  );

  const originIsGraphBased =
    input.origin.kind === 'campus_location' ||
    input.origin.kind === 'verified_community_location' ||
    (input.origin.kind === 'gps' && originMatch.matchedToCampusGraph);
  const destIsGraphBased =
    input.destination.kind === 'campus_location' ||
    input.destination.kind === 'verified_community_location' ||
    (input.destination.kind === 'gps' && destMatch.matchedToCampusGraph);

  // Scenario A & Scenario F: Attempt verified UAT pedestrian graph routing FIRST (0 Google calls)
  if (originIsGraphBased && destIsGraphBased && originMatch.candidateNodeIds.length > 0 && destMatch.candidateNodeIds.length > 0) {
    const directDijkstra = findBestRouteBetweenNodes(
      input.nodes,
      input.edges,
      originMatch.candidateNodeIds,
      destMatch.candidateNodeIds,
      options,
    );

    if (directDijkstra.found) {
      const scenario: 'A' | 'F' =
        input.origin.kind === 'verified_community_location' ||
        input.destination.kind === 'verified_community_location'
          ? 'F'
          : 'A';
      return buildCampusOnlyHybridResult(
        scenario,
        directDijkstra,
        input.origin.label,
        input.destination.label,
      );
    }

    // Both endpoints are pure UAT campus locations and Dijkstra found no path -> pure Campus-to-Campus failure
    if (
      input.origin.kind === 'campus_location' &&
      input.destination.kind === 'campus_location'
    ) {
      return emptyFailureResult(
        'A',
        directDijkstra.reason ??
          'No verified walking route is currently available between these campus locations.',
      );
    }
  }

  // Pure Campus -> Campus where a building lacks mapped entrance nodes
  if (
    input.origin.kind === 'campus_location' &&
    input.destination.kind === 'campus_location'
  ) {
    return emptyFailureResult(
      'A',
      'A walking route to this place has not been mapped yet.',
    );
  }

  // GPS was selected as origin near campus? Wait — if GPS failed due to wide accuracy AND destination is campus, check if GPS is outside Toru-Orua or simply imprecise
  if (
    input.origin.kind === 'gps' &&
    !originMatch.matchedToCampusGraph &&
    input.destination.kind === 'campus_location' &&
    input.origin.accuracyMeters &&
    input.origin.accuracyMeters > 80
  ) {
    return emptyFailureResult(
      'H',
      originMatch.gpsErrorReason ??
        'Your GPS accuracy is currently too wide to start hybrid navigation safely.',
    );
  }

  // From here onward, at least one leg involves an external Toru-Orua community path -> require valid community boundary!
  if (input.communityRoutingEnabled === false) {
    return emptyFailureResult(
      'G',
      'Toru-Orua community routing is currently disabled by campus administrators.',
    );
  }

  const boundaryValidation = validateBoundaryPolygonGeoJson(input.communityBoundaryGeoJson);
  if (!boundaryValidation.valid || !boundaryValidation.normalizedPolygon) {
    return emptyFailureResult(
      'G',
      'Toru-Orua approved coverage boundary has not been published yet, so off-campus pedestrian routing is paused.',
    );
  }

  // Scenario G: Strictly enforce endpoint containment inside Toru-Orua polygon BEFORE any Google Routes call
  if (!originIsGraphBased) {
    if (
      !isPointInsidePolygon(
        input.origin.latitude,
        input.origin.longitude,
        boundaryValidation.normalizedPolygon,
      )
    ) {
      return emptyFailureResult(
        'G',
        `${input.origin.label} is outside the approved Toru-Orua community coverage area. Directions are restricted to UAT campus and Toru-Orua.`,
      );
    }
  }

  if (!destIsGraphBased) {
    if (
      !isPointInsidePolygon(
        input.destination.latitude,
        input.destination.longitude,
        boundaryValidation.normalizedPolygon,
      )
    ) {
      return emptyFailureResult(
        'G',
        `${input.destination.label} is outside the approved Toru-Orua community coverage area. Directions are restricted to UAT campus and Toru-Orua.`,
      );
    }
  }

  const nodeMap = new Map(input.nodes.map((n) => [n.id, n]));
  let googleCallsMade = 0;

  // Scenario E: Community -> Community (neither endpoint matched to campus graph)
  if (!originIsGraphBased && !destIsGraphBased) {
    googleCallsMade += 1;
    const googleRes = await walkingCompute({
      originLat: input.origin.latitude,
      originLng: input.origin.longitude,
      destLat: input.destination.latitude,
      destLng: input.destination.longitude,
    });

    if (!googleRes.ok) {
      return emptyFailureResult('H', computeCommunityFailureMessage(googleRes), googleCallsMade);
    }

    const polyCheck = validatePolylineInsidePolygon(
      googleRes.polyline,
      boundaryValidation.normalizedPolygon,
    );
    if (!polyCheck.valid) {
      return emptyFailureResult(
        'G',
        polyCheck.reason ??
          'The walking path exits the approved Toru-Orua community coverage boundary and cannot be displayed.',
        googleCallsMade,
      );
    }

    const googleInstructions = mapGoogleStepsToInstructions(
      googleRes.steps,
      input.destination.label,
      googleRes.polyline,
    );
    const warnings = Array.from(
      new Set([GOOGLE_WALKING_BETA_NOTICE, ...googleRes.warnings]),
    );

    return {
      found: true,
      scenario: 'E',
      requiresGoogleBasemap: true,
      journeySummary: `Walk within Toru-Orua from ${input.origin.label} to ${input.destination.label} (${Math.round(googleRes.distanceMeters)} m)`,
      startNodeId: null,
      endNodeId: null,
      nodePath: [],
      edgeSteps: [],
      campusLeg: null,
      gateway: null,
      communityLeg: {
        provider:
          googleRes.provider === 'google_maps_js_routes'
            ? 'google_maps_js_routes'
            : 'google_routes_rest_v2',
        polyline: googleRes.polyline,
        distanceMeters: googleRes.distanceMeters,
        durationSeconds: googleRes.durationSeconds,
        steps: googleRes.steps,
        warnings: googleRes.warnings,
      },
      legs: [
        {
          id: 'leg-community-1',
          kind: 'google_walking',
          provider: 'google_routes',
          label: `Toru-Orua walking leg (${input.origin.label} → ${input.destination.label})`,
          polyline: googleRes.polyline,
          distanceMeters: googleRes.distanceMeters,
          durationSeconds: googleRes.durationSeconds,
          instructions: googleInstructions,
        },
      ],
      campusPolyline: [],
      communityPolyline: googleRes.polyline,
      combinedPolyline: googleRes.polyline,
      totalDistanceMeters: googleRes.distanceMeters,
      estimatedWalkingSeconds: googleRes.durationSeconds,
      instructions: renumberInstructions(googleInstructions),
      warnings,
      accessibilityNotice: OFF_CAMPUS_ACCESSIBILITY_NOTICE,
      attributionText: GOOGLE_ROUTES_ATTRIBUTION_TEXT,
      googleCallsMade,
    };
  }

  // Scenarios B, C, or D: Transition through an eligible published verified Campus Gateway
  const { eligible: eligibleGateways, rejectedReasons } = evaluateEligibleGateways({
    gateways: input.gateways,
    nodes: input.nodes,
    stepFreeOnly: options.stepFreeOnly,
    maxGapMeters: maxGatewayGapMeters,
  });

  if (eligibleGateways.length === 0) {
    const detail = rejectedReasons.length > 0 ? ` (${rejectedReasons[0]})` : '';
    return emptyFailureResult(
      'H',
      `No open verified campus gateway is currently available to connect campus paths with Toru-Orua${detail}`,
    );
  }

  // Determine direction:
  // Outbound (Scenario B or C): origin is on UAT campus graph -> destination is community
  // Inbound (Scenario D): origin is community -> destination is on UAT campus graph
  const isOutbound = originIsGraphBased && !destIsGraphBased;

  if (isOutbound && originMatch.candidateNodeIds.length === 0) {
    return emptyFailureResult(
      'H',
      `${input.origin.label} does not have a verified campus walkway connection.`,
    );
  }
  if (!isOutbound && destMatch.candidateNodeIds.length === 0) {
    return emptyFailureResult(
      'H',
      `${input.destination.label} does not have a verified campus walkway connection.`,
    );
  }

  interface GatewayCandidatePlan {
    gateway: VerifiedCampusGateway;
    campusRoute: CalculatedRouteResult;
    estimatedExternalDistMeters: number;
    estimatedTotalMeters: number;
    isDirectAtGateway: boolean;
  }

  const candidatePlans: GatewayCandidatePlan[] = [];
  for (const gw of eligibleGateways) {
    const campusRoute = isOutbound
      ? findBestRouteBetweenNodes(
          input.nodes,
          input.edges,
          originMatch.candidateNodeIds,
          [gw.navigationNodeId],
          options,
        )
      : findBestRouteBetweenNodes(
          input.nodes,
          input.edges,
          [gw.navigationNodeId],
          destMatch.candidateNodeIds,
          options,
        );

    if (!campusRoute.found) {
      continue;
    }

    const externalEndpoint = isOutbound ? input.destination : input.origin;
    const estimatedExternalDistMeters = haversineDistanceMeters(
      gw.externalAccessLat,
      gw.externalAccessLng,
      externalEndpoint.latitude,
      externalEndpoint.longitude,
    );

    const isDirectAtGateway =
      isOutbound &&
      (originMatch.candidateNodeIds.includes(gw.navigationNodeId) ||
        campusRoute.totalDistanceMeters < 5);

    candidatePlans.push({
      gateway: gw,
      campusRoute,
      estimatedExternalDistMeters,
      estimatedTotalMeters:
        campusRoute.totalDistanceMeters + estimatedExternalDistMeters,
      isDirectAtGateway,
    });
  }

  if (candidatePlans.length === 0) {
    return emptyFailureResult(
      'H',
      'No verified campus pedestrian walkway connects this campus location to an open campus gate.',
    );
  }

  // Prioritize minimum total walking estimate locally BEFORE calling Google Routes API
  candidatePlans.sort((a, b) => a.estimatedTotalMeters - b.estimatedTotalMeters);

  // Deduplicate external access coordinates and cap candidate Google Routes probes
  const seenExternalCoords = new Set<string>();
  const shortlisted: GatewayCandidatePlan[] = [];
  for (const plan of candidatePlans) {
    const key = `${plan.gateway.externalAccessLat.toFixed(5)},${plan.gateway.externalAccessLng.toFixed(5)}`;
    if (!seenExternalCoords.has(key)) {
      seenExternalCoords.add(key);
      shortlisted.push(plan);
    }
    if (shortlisted.length >= Math.max(1, maxGoogleGatewayCandidates)) {
      break;
    }
  }

  let bestCombined: {
    plan: GatewayCandidatePlan;
    googleRes: GoogleWalkingRouteResult;
    totalMeters: number;
  } | null = null;
  let lastBoundaryRejection: string | null = null;
  let lastApiFailure: GoogleWalkingRouteResult | null = null;

  for (const plan of shortlisted) {
    googleCallsMade += 1;
    const req: GoogleWalkingRouteRequest = isOutbound
      ? {
          originLat: plan.gateway.externalAccessLat,
          originLng: plan.gateway.externalAccessLng,
          destLat: input.destination.latitude,
          destLng: input.destination.longitude,
        }
      : {
          originLat: input.origin.latitude,
          originLng: input.origin.longitude,
          destLat: plan.gateway.externalAccessLat,
          destLng: plan.gateway.externalAccessLng,
        };

    const googleRes = await walkingCompute(req);
    if (!googleRes.ok) {
      lastApiFailure = googleRes;
      if (
        googleRes.errorCode === 'api_disabled' ||
        googleRes.errorCode === 'permission_denied' ||
        googleRes.errorCode === 'quota_exceeded' ||
        googleRes.errorCode === 'unconfigured'
      ) {
        break;
      }
      continue;
    }

    const polyCheck = validatePolylineInsidePolygon(
      googleRes.polyline,
      boundaryValidation.normalizedPolygon,
    );
    if (!polyCheck.valid) {
      lastBoundaryRejection =
        polyCheck.reason ??
        'Calculated external walking leg leaves the approved Toru-Orua community coverage boundary.';
      continue;
    }

    const totalMeters =
      plan.campusRoute.totalDistanceMeters +
      googleRes.distanceMeters +
      plan.gateway.nodeToGatewayGapMeters +
      plan.gateway.externalGapMeters;

    if (!bestCombined || totalMeters < bestCombined.totalMeters) {
      bestCombined = { plan, googleRes, totalMeters };
    }
  }

  if (!bestCombined) {
    if (lastBoundaryRejection) {
      return emptyFailureResult('G', lastBoundaryRejection, googleCallsMade);
    }
    if (lastApiFailure) {
      return emptyFailureResult(
        'H',
        computeCommunityFailureMessage(lastApiFailure),
        googleCallsMade,
      );
    }
    return emptyFailureResult(
      'H',
      'Could not establish a valid hybrid walking route through any campus gateway.',
      googleCallsMade,
    );
  }

  const { plan, googleRes } = bestCombined;
  const { gateway, campusRoute } = plan;
  const linkedNode = nodeMap.get(gateway.navigationNodeId);
  const transitionLeg = buildGatewayTransitionLeg(
    gateway,
    linkedNode,
    isOutbound ? 'exit_campus' : 'enter_campus',
  );

  const googleInstructions = mapGoogleStepsToInstructions(
    googleRes.steps,
    isOutbound ? input.destination.label : gateway.name,
    googleRes.polyline,
  );
  const campusInstructions = mapCampusTurnInstructions(campusRoute.instructions);

  const campusLegObj = {
    nodePath: campusRoute.nodePath,
    edgeSteps: campusRoute.edgeSteps,
    polyline: campusRoute.polyline,
    distanceMeters: campusRoute.totalDistanceMeters,
    durationSeconds: campusRoute.estimatedWalkingSeconds,
    instructions: campusRoute.instructions,
  };

  const communityLegObj = {
    provider:
      googleRes.provider === 'google_maps_js_routes'
        ? ('google_maps_js_routes' as const)
        : ('google_routes_rest_v2' as const),
    polyline: googleRes.polyline,
    distanceMeters: googleRes.distanceMeters,
    durationSeconds: googleRes.durationSeconds,
    steps: googleRes.steps,
    warnings: googleRes.warnings,
  };

  const scenario: HybridScenarioCode = isOutbound
    ? plan.isDirectAtGateway
      ? 'B'
      : 'C'
    : 'D';

  const legs: HybridRouteLeg[] = [];
  if (isOutbound) {
    if (!plan.isDirectAtGateway && campusRoute.polyline.length >= 2) {
      legs.push({
        id: 'leg-campus-outbound',
        kind: 'campus_graph',
        provider: 'uat_dijkstra',
        label: `UAT Campus (${input.origin.label} → ${gateway.name})`,
        polyline: campusRoute.polyline,
        distanceMeters: campusRoute.totalDistanceMeters,
        durationSeconds: campusRoute.estimatedWalkingSeconds,
        instructions: campusInstructions,
      });
    }
    legs.push(transitionLeg);
    legs.push({
      id: 'leg-community-outbound',
      kind: 'google_walking',
      provider: 'google_routes',
      label: `Toru-Orua (${gateway.name} → ${input.destination.label})`,
      polyline: googleRes.polyline,
      distanceMeters: googleRes.distanceMeters,
      durationSeconds: googleRes.durationSeconds,
      instructions: googleInstructions,
    });
  } else {
    legs.push({
      id: 'leg-community-inbound',
      kind: 'google_walking',
      provider: 'google_routes',
      label: `Toru-Orua (${input.origin.label} → ${gateway.name})`,
      polyline: googleRes.polyline,
      distanceMeters: googleRes.distanceMeters,
      durationSeconds: googleRes.durationSeconds,
      instructions: googleInstructions,
    });
    legs.push(transitionLeg);
    if (campusRoute.polyline.length >= 2) {
      legs.push({
        id: 'leg-campus-inbound',
        kind: 'campus_graph',
        provider: 'uat_dijkstra',
        label: `UAT Campus (${gateway.name} → ${input.destination.label})`,
        polyline: campusRoute.polyline,
        distanceMeters: campusRoute.totalDistanceMeters,
        durationSeconds: campusRoute.estimatedWalkingSeconds,
        instructions: campusInstructions,
      });
    }
  }

  const combinedInstructions = renumberInstructions(
    legs.flatMap((leg) => leg.instructions),
  );
  const combinedPolyline = legs.flatMap((leg) => leg.polyline);
  const totalDistanceMeters = Number(
    legs.reduce((sum, l) => sum + l.distanceMeters, 0).toFixed(1),
  );
  const estimatedWalkingSeconds = legs.reduce((sum, l) => sum + l.durationSeconds, 0);

  const journeySummary =
    scenario === 'B'
      ? `Start at ${gateway.name} → Walk ${Math.round(googleRes.distanceMeters)} m in Toru-Orua to ${input.destination.label}`
      : scenario === 'C'
        ? `Walk ${Math.round(campusRoute.totalDistanceMeters)} m through UAT campus → Exit via ${gateway.name} → Walk ${Math.round(googleRes.distanceMeters)} m in Toru-Orua`
        : `Walk ${Math.round(googleRes.distanceMeters)} m in Toru-Orua → Enter via ${gateway.name} → Walk ${Math.round(campusRoute.totalDistanceMeters)} m inside UAT campus`;

  const warnings = Array.from(
    new Set([GOOGLE_WALKING_BETA_NOTICE, ...googleRes.warnings]),
  );

  return {
    found: true,
    scenario,
    requiresGoogleBasemap: true,
    journeySummary,
    startNodeId: campusRoute.startNodeId,
    endNodeId: campusRoute.endNodeId,
    nodePath: campusRoute.nodePath,
    edgeSteps: campusRoute.edgeSteps,
    campusLeg: plan.isDirectAtGateway ? null : campusLegObj,
    gateway,
    communityLeg: communityLegObj,
    legs,
    campusPolyline: plan.isDirectAtGateway ? [] : campusRoute.polyline,
    communityPolyline: googleRes.polyline,
    combinedPolyline,
    totalDistanceMeters,
    estimatedWalkingSeconds,
    instructions: combinedInstructions,
    warnings,
    accessibilityNotice: OFF_CAMPUS_ACCESSIBILITY_NOTICE,
    attributionText: GOOGLE_ROUTES_ATTRIBUTION_TEXT,
    googleCallsMade,
  };
}

export interface HybridLiveNavInput {
  userPosition: LatLngPoint;
  accuracyMeters: number;
  route: HybridCalculatedRouteResult;
  activeLegIndex: number;
  consecutiveOffRouteCount: number;
  lastRerouteTimestampMs: number;
  nowTimestampMs?: number;
  rerouteCooldownMs?: number;
  arrivalRadiusMeters?: number;
  arrivalMaxAccuracyMeters?: number;
  offRouteThresholdMeters?: number;
  rerouteMaxAccuracyMeters?: number;
}

export interface HybridLiveNavEvaluation {
  activeLegIndex: number;
  activeLegKind: HybridLegKind;
  gatewayTransitionAnnounced: boolean;
  arrivedAtDestination: boolean;
  distanceToActiveLegMeters: number;
  remainingDistanceMeters: number;
  remainingSeconds: number;
  shouldTriggerReroute: boolean;
  rerouteScope: 'campus_only' | 'hybrid_recalculate' | null;
  nextOffRouteCount: number;
  announcement: string | null;
  progressWarning: string | null;
}

/**
 * Evaluates multi-leg GPS progress during hybrid campus + Toru-Orua live navigation.
 * Announces gateway arrival handoff, protects against false GPS triggers, and cools down Google reroutes.
 */
export function evaluateHybridLiveNavigationProgress(
  input: HybridLiveNavInput,
): HybridLiveNavEvaluation {
  const nowMs = input.nowTimestampMs ?? Date.now();
  const rerouteCooldownMs = input.rerouteCooldownMs ?? 25_000;
  const arrivalRadius = input.arrivalRadiusMeters ?? 18;
  const arrivalMaxAcc = input.arrivalMaxAccuracyMeters ?? 25;
  const offRouteThreshold = input.offRouteThresholdMeters ?? 32;
  const rerouteMaxAcc = input.rerouteMaxAccuracyMeters ?? 30;
  const legs = input.route.legs;

  if (!input.route.found || legs.length === 0) {
    return {
      activeLegIndex: 0,
      activeLegKind: 'campus_graph',
      gatewayTransitionAnnounced: false,
      arrivedAtDestination: false,
      distanceToActiveLegMeters: Infinity,
      remainingDistanceMeters: 0,
      remainingSeconds: 0,
      shouldTriggerReroute: false,
      rerouteScope: null,
      nextOffRouteCount: 0,
      announcement: null,
      progressWarning: null,
    };
  }

  let legIdx = Math.max(0, Math.min(legs.length - 1, input.activeLegIndex));
  let activeLeg = legs[legIdx];
  let gatewayTransitionAnnounced = false;
  let announcement: string | null = null;

  const finalLeg = legs[legs.length - 1];
  const destPt = finalLeg.polyline[finalLeg.polyline.length - 1];
  const distToFinalDest = destPt
    ? haversineDistanceMeters(
        input.userPosition.latitude,
        input.userPosition.longitude,
        destPt.latitude,
        destPt.longitude,
      )
    : Infinity;

  const reliableArrivalGps = input.accuracyMeters <= arrivalMaxAcc;

  if (reliableArrivalGps && distToFinalDest <= arrivalRadius) {
    return {
      activeLegIndex: legs.length - 1,
      activeLegKind: finalLeg.kind,
      gatewayTransitionAnnounced: false,
      arrivedAtDestination: true,
      distanceToActiveLegMeters: distToFinalDest,
      remainingDistanceMeters: 0,
      remainingSeconds: 0,
      shouldTriggerReroute: false,
      rerouteScope: null,
      nextOffRouteCount: 0,
      announcement: 'You have arrived near your destination. Confirm arrival when ready.',
      progressWarning: null,
    };
  }

  // Check if user reached the campus gateway transition point
  if (
    input.route.gateway &&
    legIdx < legs.length - 1 &&
    activeLeg.kind !== 'google_walking' &&
    reliableArrivalGps
  ) {
    const gw = input.route.gateway;
    const distToGateway = Math.min(
      haversineDistanceMeters(
        input.userPosition.latitude,
        input.userPosition.longitude,
        gw.latitude,
        gw.longitude,
      ),
      haversineDistanceMeters(
        input.userPosition.latitude,
        input.userPosition.longitude,
        gw.externalAccessLat,
        gw.externalAccessLng,
      ),
    );
    if (distToGateway <= arrivalRadius + 4) {
      const nextGoogleOrCampusIdx = legs.findIndex(
        (l, idx) => idx > legIdx && l.kind !== 'gateway_transition',
      );
      if (nextGoogleOrCampusIdx !== -1) {
        legIdx = nextGoogleOrCampusIdx;
        activeLeg = legs[legIdx];
        gatewayTransitionAnnounced = true;
        announcement =
          activeLeg.kind === 'google_walking'
            ? `Reached ${gw.name}. Continuing onto Toru-Orua community walking directions.`
            : `Reached ${gw.name}. Entering verified UAT campus pedestrian walkways.`;
      }
    }
  } else if (
    input.route.gateway &&
    legIdx === 0 &&
    activeLeg.kind === 'google_walking' &&
    legs.length > 1 &&
    reliableArrivalGps
  ) {
    const gw = input.route.gateway;
    const distToGateway = haversineDistanceMeters(
      input.userPosition.latitude,
      input.userPosition.longitude,
      gw.latitude,
      gw.longitude,
    );
    if (distToGateway <= arrivalRadius + 4) {
      const campusIdx = legs.findIndex((l) => l.kind === 'campus_graph');
      if (campusIdx !== -1) {
        legIdx = campusIdx;
        activeLeg = legs[legIdx];
        gatewayTransitionAnnounced = true;
        announcement = `Reached ${gw.name}. Continuing inside UAT campus walkways.`;
      }
    }
  }

  const snap = nearestPointOnPolylineMeters(input.userPosition, activeLeg.polyline);
  let remainingOnActive =
    snap.segmentIndex >= 0 && snap.projected
      ? calculatePolylineDistanceMeters([
          snap.projected,
          ...activeLeg.polyline.slice(snap.segmentIndex + 1),
        ])
      : activeLeg.distanceMeters;

  if (!Number.isFinite(remainingOnActive)) {
    remainingOnActive = activeLeg.distanceMeters;
  }

  const downstreamMeters = legs
    .slice(legIdx + 1)
    .reduce((sum, l) => sum + l.distanceMeters, 0);
  const totalRemainingMeters = Number((remainingOnActive + downstreamMeters).toFixed(1));

  const reliableRerouteGps = input.accuracyMeters <= rerouteMaxAcc;
  const isOffRoute = reliableRerouteGps && snap.distanceMeters > offRouteThreshold;
  const nextOffRouteCount = isOffRoute ? input.consecutiveOffRouteCount + 1 : 0;

  let shouldTriggerReroute = false;
  let rerouteScope: HybridLiveNavEvaluation['rerouteScope'] = null;
  if (nextOffRouteCount >= 2) {
    if (activeLeg.kind === 'campus_graph') {
      shouldTriggerReroute = true;
      rerouteScope = 'campus_only';
    } else if (nowMs - input.lastRerouteTimestampMs >= rerouteCooldownMs) {
      shouldTriggerReroute = true;
      rerouteScope = 'hybrid_recalculate';
    }
  }

  let progressWarning: string | null = null;
  if (!reliableArrivalGps) {
    progressWarning = `GPS accuracy is currently wide (±${Math.round(input.accuracyMeters)} m). Arrival and rerouting checks are paused until GPS tightens.`;
  } else if (isOffRoute && !shouldTriggerReroute) {
    progressWarning =
      activeLeg.kind === 'google_walking' && nextOffRouteCount >= 2
        ? 'Off route detected — waiting for reroute cooldown before refreshing Google directions.'
        : 'You appear slightly off the suggested walkway. Confirming position...';
  }

  return {
    activeLegIndex: legIdx,
    activeLegKind: activeLeg.kind,
    gatewayTransitionAnnounced,
    arrivedAtDestination: false,
    distanceToActiveLegMeters: snap.distanceMeters,
    remainingDistanceMeters: totalRemainingMeters,
    remainingSeconds: Math.ceil(totalRemainingMeters / 1.35),
    shouldTriggerReroute,
    rerouteScope,
    nextOffRouteCount,
    announcement,
    progressWarning,
  };
}
