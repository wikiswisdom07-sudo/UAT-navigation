import { describe, expect, it } from 'vitest';
import {
  evaluateLiveNavigationProgress,
  findBestRouteBetweenNodes,
  findShortestWalkingRoute,
  matchUserPositionToNetwork,
  type GraphEdge,
  type GraphNode,
} from '../lib/routing/dijkstraRouter';

// Synthetic grid fixtures strictly isolated to automated unit tests
const makeNode = (
  id: string,
  name: string,
  lat: number,
  lng: number,
  overrides: Partial<GraphNode> = {},
): GraphNode => ({
  id,
  campusId: 'test-campus',
  locationId: null,
  entranceId: null,
  nodeType: 'junction',
  name,
  latitude: lat,
  longitude: lng,
  isStepFree: true,
  verificationStatus: 'verified',
  publicationStatus: 'published',
  ...overrides,
});

const makeEdge = (
  id: string,
  from: GraphNode,
  to: GraphNode,
  distanceMeters: number,
  overrides: Partial<GraphEdge> = {},
): GraphEdge => ({
  id,
  campusId: 'test-campus',
  fromNodeId: from.id,
  toNodeId: to.id,
  edgeName: `${from.name} to ${to.name}`,
  pathCoords: [
    { latitude: from.latitude, longitude: from.longitude },
    { latitude: to.latitude, longitude: to.longitude },
  ],
  distanceMeters,
  estimatedCostSeconds: distanceMeters / 1.35,
  directionality: 'bidirectional',
  isPedestrianAccessible: true,
  isStepFree: true,
  isCovered: false,
  surfaceType: 'paved',
  isClosed: false,
  verificationStatus: 'verified',
  publicationStatus: 'published',
  ...overrides,
});

describe('Dijkstra Pedestrian Campus Router', () => {
  const nA = makeNode('A', 'Gate', 5.1, 6.065);
  const nB = makeNode('B', 'Quad North', 5.1005, 6.065);
  const nC = makeNode('C', 'Library Entrance', 5.1005, 6.0656);
  const nD = makeNode('D', 'Side Path', 5.1002, 6.0656);
  const nIsolated = makeNode('Z', 'Disconnected Block', 5.102, 6.068);

  const eAB = makeEdge('eAB', nA, nB, 55, { edgeName: 'Main Spine' });
  const eBC = makeEdge('eBC', nB, nC, 65, { edgeName: 'Library Walk', isCovered: true });
  const eAD = makeEdge('eAD', nA, nD, 75, { edgeName: 'East Detour' });
  const eDC = makeEdge('eDC', nD, nC, 70, { edgeName: 'East Link' });

  const nodes = [nA, nB, nC, nD, nIsolated];
  const edges = [eAB, eBC, eAD, eDC];

  it('finds the shortest multi-segment path and generates turn-by-turn steps', () => {
    const res = findShortestWalkingRoute(nodes, edges, 'A', 'C');
    expect(res.found).toBe(true);
    expect(res.nodePath).toEqual(['A', 'B', 'C']);
    expect(res.totalDistanceMeters).toBe(120);
    expect(res.instructions[0].maneuver).toBe('depart');
    expect(res.instructions[res.instructions.length - 1].maneuver).toBe('arrive');
  });

  it('supports reverse traversal on bidirectional edges and enforces one-way edges', () => {
    const rev = findShortestWalkingRoute(nodes, edges, 'C', 'A');
    expect(rev.found).toBe(true);
    expect(rev.nodePath).toEqual(['C', 'B', 'A']);

    const oneWayOnly = [
      makeEdge('e1', nA, nB, 50, { directionality: 'forward_only' }),
      makeEdge('e2', nB, nC, 50, { directionality: 'forward_only' }),
    ];
    expect(findShortestWalkingRoute(nodes, oneWayOnly, 'A', 'C').found).toBe(true);
    expect(findShortestWalkingRoute(nodes, oneWayOnly, 'C', 'A').found).toBe(false);
  });

  it('excludes unverified, draft, non-pedestrian, closed, and invalid-weight edges', () => {
    const blockedEdges = [
      makeEdge('eAB', nA, nB, 55, { isClosed: true }),
      makeEdge('eBC', nB, nC, 65),
      makeEdge('eAD', nA, nD, 75, { verificationStatus: 'pending_review' }),
      makeEdge('eDC', nD, nC, 70),
    ];
    const blocked = findShortestWalkingRoute(nodes, blockedEdges, 'A', 'C');
    expect(blocked.found).toBe(false);
    expect(blocked.reason).toContain('No verified walking route');

    // Also excludes via activeClosedEdgeIds set (route_closures table)
    const viaClosure = findShortestWalkingRoute(nodes, [eAB, eBC], 'A', 'C', {
      activeClosedEdgeIds: new Set(['eAB']),
    });
    expect(viaClosure.found).toBe(false);

    // Rejects non-positive distance edge
    const badWeight = findShortestWalkingRoute(
      nodes,
      [makeEdge('bad', nA, nB, 0), eBC],
      'A',
      'C',
    );
    expect(badWeight.found).toBe(false);
  });

  it('reroutes to an alternative valid path when the primary path has stairs and stepFreeOnly is enabled', () => {
    const mixedEdges = [
      makeEdge('eAB', nA, nB, 55, { isStepFree: false }),
      eBC,
      eAD,
      eDC,
    ];
    const accessible = findShortestWalkingRoute(nodes, mixedEdges, 'A', 'C', {
      stepFreeOnly: true,
    });
    expect(accessible.found).toBe(true);
    expect(accessible.nodePath).toEqual(['A', 'D', 'C']);
    expect(accessible.totalDistanceMeters).toBe(145);
  });

  it('handles identical start/end nodes and disconnected destinations gracefully', () => {
    const same = findShortestWalkingRoute(nodes, edges, 'A', 'A');
    expect(same.found).toBe(true);
    expect(same.totalDistanceMeters).toBe(0);

    const disconnected = findShortestWalkingRoute(nodes, edges, 'A', 'Z');
    expect(disconnected.found).toBe(false);
    expect(disconnected.reason).toBe(
      'No verified walking route is currently available between these locations.',
    );
  });

  it('selects the optimal path across multiple entrances of a destination building', () => {
    const nE2 = makeNode('E2', 'Library South Entrance', 5.1003, 6.0656);
    const eDE2 = makeEdge('eDE2', nD, nE2, 12);
    const best = findBestRouteBetweenNodes(
      [...nodes, nE2],
      [...edges, eDE2],
      ['A'],
      ['C', 'E2'],
    );
    expect(best.found).toBe(true);
    expect(best.endNodeId).toBe('E2');
    expect(best.totalDistanceMeters).toBe(87);
  });

  it('matches live user GPS to network within tolerance and refuses off-network matching', () => {
    const near = matchUserPositionToNetwork(
      { latitude: 5.10005, longitude: 6.06502 },
      8,
      nodes,
      edges,
      35,
    );
    expect(near.matched).toBe(true);
    expect(near.nearestNode?.id).toBe('A');

    const tooFar = matchUserPositionToNetwork(
      { latitude: 5.105, longitude: 6.075 },
      8,
      nodes,
      edges,
      35,
    );
    expect(tooFar.matched).toBe(false);

    const poorGps = matchUserPositionToNetwork(
      { latitude: 5.1, longitude: 6.065 },
      95,
      nodes,
      edges,
      35,
    );
    expect(poorGps.matched).toBe(false);
  });

  it('requires >=2 consecutive reliable off-route readings before triggering reroute and prevents false arrival on poor GPS', () => {
    const route = findShortestWalkingRoute(nodes, edges, 'A', 'C');

    // First off-route reading should NOT trigger immediate reroute
    const step1 = evaluateLiveNavigationProgress({
      userPosition: { latitude: 5.1012, longitude: 6.0662 },
      accuracyMeters: 8,
      route,
      consecutiveOffRouteCount: 0,
    });
    expect(step1.shouldReroute).toBe(false);
    expect(step1.nextOffRouteCount).toBe(1);

    // Second consecutive reliable off-route reading triggers reroute
    const step2 = evaluateLiveNavigationProgress({
      userPosition: { latitude: 5.1012, longitude: 6.0662 },
      accuracyMeters: 8,
      route,
      consecutiveOffRouteCount: step1.nextOffRouteCount,
    });
    expect(step2.shouldReroute).toBe(true);

    // Poor GPS (>25m) near destination must NOT trigger false arrival
    const poorNearDest = evaluateLiveNavigationProgress({
      userPosition: { latitude: nC.latitude, longitude: nC.longitude },
      accuracyMeters: 45,
      route,
      consecutiveOffRouteCount: 0,
    });
    expect(poorNearDest.arrived).toBe(false);

    // Accurate GPS within arrival radius declares arrival
    const arrivedOk = evaluateLiveNavigationProgress({
      userPosition: { latitude: nC.latitude, longitude: nC.longitude },
      accuracyMeters: 6,
      route,
      consecutiveOffRouteCount: 0,
    });
    expect(arrivedOk.arrived).toBe(true);
  });

  it('consolidates consecutive same-named straight crossing segments and honors configurable GPS accuracy ceilings', () => {
    const p1 = makeNode('P1', 'Gate', 5.1, 6.065, { nodeType: 'building_entrance' });
    const p2 = makeNode('P2', 'Cross 1', 5.1003, 6.065, { nodeType: 'crossing' });
    const p3 = makeNode('P3', 'Admin Block', 5.1006, 6.065, { nodeType: 'building_entrance' });
    const seg1 = makeEdge('s1', p1, p2, 33, { edgeName: 'Central Avenue' });
    const seg2 = makeEdge('s2', p2, p3, 33, { edgeName: 'Central Avenue' });

    const straightRoute = findShortestWalkingRoute([p1, p2, p3], [seg1, seg2], 'P1', 'P3');
    expect(straightRoute.found).toBe(true);
    // Consolidated into Depart (66 m) + Arrive without redundant straight step at crossing
    expect(straightRoute.instructions).toHaveLength(2);
    expect(straightRoute.instructions[0].distanceMeters).toBe(66);

    // Accuracy 55m exceeds default maxAccuracyMeters=50, but passes when widened to 70m
    expect(
      matchUserPositionToNetwork(
        { latitude: 5.1, longitude: 6.065 },
        55,
        [p1, p2, p3],
        [seg1, seg2],
        35,
      ).matched,
    ).toBe(false);
    expect(
      matchUserPositionToNetwork(
        { latitude: 5.1, longitude: 6.065 },
        55,
        [p1, p2, p3],
        [seg1, seg2],
        35,
        70,
      ).matched,
    ).toBe(true);
  });
});
