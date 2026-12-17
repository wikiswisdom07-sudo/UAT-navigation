import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const envMockState = vi.hoisted(() => ({
  apiKey: '',
  isConfigured: false,
  hasRawKey: false,
  mapId: 'DEMO_MAP_ID',
}));

const leafletMockState = vi.hoisted(() => {
  const polylineCalls: Array<{
    coords: Array<[number, number]>;
    options: Record<string, unknown>;
    tooltip?: string;
  }> = [];
  const layerMock = () => {
    const layer = {
      clearLayers: vi.fn(),
      addTo: vi.fn(() => layer),
    };
    return layer;
  };
  const mapMock = {
    setView: vi.fn(),
    fitBounds: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    stop: vi.fn(),
    remove: vi.fn(),
    removeLayer: vi.fn(),
    invalidateSize: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    panTo: vi.fn(),
    setZoom: vi.fn(),
    getZoom: vi.fn(() => 16),
    getCenter: vi.fn(() => ({ lat: 5.055, lng: 6.085 })),
    latLngToLayerPoint: vi.fn(() => ({ x: 100, y: 100 })),
  };
  return {
    polylineCalls,
    mapMock,
    layerMock,
  };
});

const googleRoutesClientMockState = vi.hoisted(() => ({
  impl: null as null | ((req: unknown) => Promise<unknown>),
}));

const dataMocks = vi.hoisted(() => ({
  publicDirectory: null as unknown,
  publicGraph: null as unknown,
  adminGatewaysBundle: null as unknown,
  saveGatewayDraftRes: { ok: true, warning: null as string | null, data: null as unknown },
  verifyGatewayRes: { ok: true, data: null as unknown },
  publishGatewayRes: { ok: true, error: undefined as string | undefined, data: null as unknown },
  setOperationalRes: { ok: true, data: null as unknown },
}));

vi.mock('leaflet', () => {
  const mockL = {
    map: vi.fn(() => leafletMockState.mapMock),
    tileLayer: vi.fn(() => ({ addTo: vi.fn() })),
    layerGroup: vi.fn(() => leafletMockState.layerMock()),
    geoJSON: vi.fn(() => ({ addTo: vi.fn() })),
    polygon: vi.fn(() => ({ bindTooltip: vi.fn(), addTo: vi.fn() })),
    polyline: vi.fn((coords: Array<[number, number]>, options: Record<string, unknown>) => {
      const entry: {
        coords: Array<[number, number]>;
        options: Record<string, unknown>;
        tooltip?: string;
      } = { coords, options };
      leafletMockState.polylineCalls.push(entry);
      return {
        bindTooltip: vi.fn((label: string) => {
          entry.tooltip = label;
        }),
        addTo: vi.fn(),
      };
    }),
    circle: vi.fn(() => ({ addTo: vi.fn() })),
    circleMarker: vi.fn(() => ({ bindTooltip: vi.fn(() => ({ addTo: vi.fn() })), addTo: vi.fn() })),
    marker: vi.fn(() => ({
      bindTooltip: vi.fn(),
      on: vi.fn(),
      addTo: vi.fn(),
    })),
    divIcon: vi.fn((opts: Record<string, unknown>) => opts),
    latLngBounds: vi.fn(() => ({ isValid: () => true })),
    GridLayer: {
      extend: vi.fn(() => function DummyGrid() {}),
    },
  };
  return {
    default: mockL,
    ...mockL,
  };
});

vi.mock('../config/env', async () => {
  const actual = await vi.importActual<typeof import('../config/env')>('../config/env');
  return {
    ...actual,
    APP_ENV_CONFIG: {
      ...actual.APP_ENV_CONFIG,
      supabase: {
        ...actual.APP_ENV_CONFIG.supabase,
        url: 'https://uat-test.supabase.co',
        publishableKey: 'sb_publishable_test_key_12345',
        hasValidUrl: true,
        hasValidKey: true,
        isConfigured: true,
        hostLabel: 'uat-test.supabase.co',
      },
      get googleMaps() {
        return {
          apiKey: envMockState.apiKey,
          isConfigured: envMockState.isConfigured,
          hasRawKey: envMockState.hasRawKey,
          mapId: envMockState.mapId,
        };
      },
    },
  };
});

vi.mock('../context/AdminAuthContext', () => ({
  useAdminAuth: () => ({
    membership: {
      id: 'm-1',
      user_id: 'admin-uid-1',
      email: 'admin@uat.edu.ng',
      role: 'super_admin',
      is_active: true,
      auth_confirmed: true,
    },
    signOut: vi.fn(),
  }),
}));

const placesClientMockState = vi.hoisted(() => ({
  placeById: null as unknown,
}));

vi.mock('../lib/map/googlePlacesService', async () => {
  const actual = await vi.importActual<typeof import('../lib/map/googlePlacesService')>(
    '../lib/map/googlePlacesService',
  );
  return {
    ...actual,
    fetchCommunityPlaceDetails: vi.fn(async () => ({
      ok: Boolean(placesClientMockState.placeById),
      place: placesClientMockState.placeById,
      blockedReason: placesClientMockState.placeById ? null : 'Outside Toru-Orua boundary',
    })),
  };
});

vi.mock('../lib/map/googleRoutesService', async () => {
  const actual = await vi.importActual<typeof import('../lib/map/googleRoutesService')>(
    '../lib/map/googleRoutesService',
  );
  return {
    ...actual,
    computeGoogleWalkingRoute: vi.fn(async (req: unknown, deps?: unknown) => {
      if (googleRoutesClientMockState.impl) {
        return googleRoutesClientMockState.impl(req);
      }
      return actual.computeGoogleWalkingRoute(
        req as Parameters<typeof actual.computeGoogleWalkingRoute>[0],
        deps as Parameters<typeof actual.computeGoogleWalkingRoute>[1],
      );
    }),
  };
});

vi.mock('../lib/services/campusDataService', async () => {
  const actual = await vi.importActual<typeof import('../lib/services/campusDataService')>(
    '../lib/services/campusDataService',
  );
  return {
    ...actual,
    fetchPublicDirectory: vi.fn(async () => dataMocks.publicDirectory),
    fetchPublicNavigationGraph: vi.fn(async () => dataMocks.publicGraph),
  };
});

vi.mock('../lib/services/gatewayAdminService', async () => {
  const actual = await vi.importActual<typeof import('../lib/services/gatewayAdminService')>(
    '../lib/services/gatewayAdminService',
  );
  return {
    ...actual,
    fetchAdminGatewaysBundle: vi.fn(async () => dataMocks.adminGatewaysBundle),
    saveGatewayDraftAdmin: vi.fn(async () => dataMocks.saveGatewayDraftRes),
    verifyGatewayAdmin: vi.fn(async () => dataMocks.verifyGatewayRes),
    publishGatewayAdmin: vi.fn(async (params: Parameters<typeof actual.publishGatewayAdmin>[0]) => {
      if (dataMocks.publishGatewayRes.error) {
        return { ok: false, error: dataMocks.publishGatewayRes.error };
      }
      const metrics = actual.computeGatewayGapMetrics({
        gatewayLat: params.gateway.latitude,
        gatewayLng: params.gateway.longitude,
        externalLat: params.gateway.external_access_lat,
        externalLng: params.gateway.external_access_lng,
        nodeLat: params.linkedNode?.latitude ?? 0,
        nodeLng: params.linkedNode?.longitude ?? 0,
      });
      if (!params.linkedNode || metrics.exceedsSafetyThreshold) {
        return {
          ok: false,
          error: 'Cannot publish gateway because gap exceeds safety threshold.',
        };
      }
      return {
        ok: true,
        data: { ...params.gateway, publication_status: 'published', verification_status: 'verified' },
      };
    }),
    setGatewayOperationalStatusAdmin: vi.fn(async () => dataMocks.setOperationalRes),
  };
});

import {
  handleWalkingRouteRequest,
  resetWalkingRouteHandlerStateForTests,
} from '../../server/walkingRouteHandler';
import { validatePolylineInsidePolygon } from '../lib/geospatial/polygonCoverage';
import {
  resetGoogleMapsLoaderForTests,
} from '../lib/map/googleMapsLoader';
import {
  computeGoogleWalkingRoute,
  decodeGooglePolyline,
  GOOGLE_ROUTES_ATTRIBUTION_TEXT,
  GOOGLE_WALKING_BETA_NOTICE,
  resetGoogleRoutesClientStateForTests,
  type GoogleWalkingRouteResult,
} from '../lib/map/googleRoutesService';
import {
  computeHybridWalkingRoute,
  evaluateEligibleGateways,
  evaluateHybridLiveNavigationProgress,
  OFF_CAMPUS_ACCESSIBILITY_NOTICE,
} from '../lib/routing/hybridRouter';
import type { GraphEdge, GraphNode } from '../lib/routing/dijkstraRouter';
import type { CampusGatewayRow, PublicDirectoryBundle, PublicLocationRecord, PublicNavigationGraphBundle } from '../lib/services/campusDataService';
import { computeGatewayGapMetrics } from '../lib/services/gatewayAdminService';
import { LeafletMapCanvas } from '../components/map/LeafletMapCanvas';
import { AdminGatewaysPage } from '../pages/admin/AdminGatewaysPage';
import { PublicMapPage } from '../pages/public/PublicMapPage';

// Toru-Orua approved outer community boundary covering campus (5.053..5.057, 6.083..6.087)
// plus community places around (5.044..5.064, 6.074..6.096) and exclusion hole on the east side
const TORU_ORUA_BOUNDARY_WITH_HOLE = {
  type: 'Polygon' as const,
  coordinates: [
    [
      [6.072, 5.042],
      [6.098, 5.042],
      [6.098, 5.068],
      [6.072, 5.068],
      [6.072, 5.042],
    ],
    // Exclusion hole [6.090..6.094, 5.050..5.053]
    [
      [6.090, 5.050],
      [6.094, 5.050],
      [6.094, 5.053],
      [6.090, 5.053],
      [6.090, 5.050],
    ],
  ],
};

function makeCampusNodesAndEdges(): {
  nodes: GraphNode[];
  edges: GraphEdge[];
  gateways: CampusGatewayRow[];
} {
  const nodes: GraphNode[] = [
    {
      id: 'node-ict',
      campusId: 'campus-uat',
      locationId: 'loc-ict',
      entranceId: null,
      nodeType: 'entrance',
      name: 'ICT Centre Entrance',
      latitude: 5.055,
      longitude: 6.085,
      isStepFree: true,
      verificationStatus: 'verified',
      publicationStatus: 'published',
    },
    {
      id: 'node-main-gate',
      campusId: 'campus-uat',
      locationId: 'loc-main-gate',
      entranceId: null,
      nodeType: 'gate',
      name: 'Main Gate Junction',
      latitude: 5.0542,
      longitude: 6.0842,
      isStepFree: true,
      verificationStatus: 'verified',
      publicationStatus: 'published',
    },
    {
      id: 'node-north-gate',
      campusId: 'campus-uat',
      locationId: 'loc-north-gate',
      entranceId: null,
      nodeType: 'gate',
      name: 'North Gate Walkway',
      latitude: 5.0568,
      longitude: 6.0868,
      isStepFree: true,
      verificationStatus: 'verified',
      publicationStatus: 'published',
    },
    {
      id: 'node-staff-lodge',
      campusId: 'campus-uat',
      locationId: 'loc-staff-lodge',
      entranceId: null,
      nodeType: 'entrance',
      name: 'UAT Staff Lodge Entrance (Mapped)',
      latitude: 5.0528,
      longitude: 6.0832,
      isStepFree: true,
      verificationStatus: 'verified',
      publicationStatus: 'published',
    },
  ];

  const edges: GraphEdge[] = [
    {
      id: 'edge-ict-maingate',
      campusId: 'campus-uat',
      fromNodeId: 'node-ict',
      toNodeId: 'node-main-gate',
      edgeName: 'ICT to Main Gate Spine',
      surfaceType: 'paved',
      distanceMeters: 125,
      estimatedCostSeconds: 93,
      directionality: 'bidirectional',
      isPedestrianAccessible: true,
      isStepFree: true,
      isCovered: true,
      isClosed: false,
      verificationStatus: 'verified',
      publicationStatus: 'published',
      pathCoords: [
        { latitude: 5.055, longitude: 6.085 },
        { latitude: 5.0542, longitude: 6.0842 },
      ],
    },
    {
      id: 'edge-ict-northgate',
      campusId: 'campus-uat',
      fromNodeId: 'node-ict',
      toNodeId: 'node-north-gate',
      edgeName: 'ICT to North Gate Walkway',
      surfaceType: 'paved',
      distanceMeters: 280,
      estimatedCostSeconds: 208,
      directionality: 'bidirectional',
      isPedestrianAccessible: true,
      isStepFree: true,
      isCovered: false,
      isClosed: false,
      verificationStatus: 'verified',
      publicationStatus: 'published',
      pathCoords: [
        { latitude: 5.055, longitude: 6.085 },
        { latitude: 5.0568, longitude: 6.0868 },
      ],
    },
    {
      id: 'edge-maingate-stafflodge',
      campusId: 'campus-uat',
      fromNodeId: 'node-main-gate',
      toNodeId: 'node-staff-lodge',
      edgeName: 'Main Gate to Staff Lodge Walkway',
      surfaceType: 'paved',
      distanceMeters: 190,
      estimatedCostSeconds: 141,
      directionality: 'bidirectional',
      isPedestrianAccessible: true,
      isStepFree: true,
      isCovered: false,
      isClosed: false,
      verificationStatus: 'verified',
      publicationStatus: 'published',
      pathCoords: [
        { latitude: 5.0542, longitude: 6.0842 },
        { latitude: 5.0528, longitude: 6.0832 },
      ],
    },
  ];

  const gateways: CampusGatewayRow[] = [
    {
      id: 'gw-main',
      campus_id: 'campus-uat',
      location_id: 'loc-main-gate',
      node_id: 'node-main-gate',
      name: 'UAT Main Gate',
      slug: 'uat-main-gate',
      gateway_kind: 'main_gate',
      operational_status: 'open',
      latitude: 5.0541,
      longitude: 6.0841,
      external_access_lat: 5.054,
      external_access_lng: 6.084,
      is_enabled: true,
      is_accessible: true,
      is_step_free: true,
      accessibility_notes: null,
      photo_url: null,
      admin_notes: 'Primary pedestrian exit onto Toru-Orua main road',
      verification_status: 'verified',
      publication_status: 'published',
      verified_by: 'admin-1',
      verified_at: '2026-12-01T00:00:00Z',
      published_by: 'admin-1',
      published_at: '2026-12-01T00:00:00Z',
      created_by: 'admin-1',
      updated_by: 'admin-1',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
    {
      id: 'gw-north',
      campus_id: 'campus-uat',
      location_id: 'loc-north-gate',
      node_id: 'node-north-gate',
      name: 'UAT North Gate',
      slug: 'uat-north-gate',
      gateway_kind: 'pedestrian_gate',
      operational_status: 'open',
      latitude: 5.0569,
      longitude: 6.0869,
      external_access_lat: 5.057,
      external_access_lng: 6.087,
      is_enabled: true,
      is_accessible: true,
      is_step_free: false,
      accessibility_notes: null,
      photo_url: null,
      admin_notes: 'North stepped pedestrian access',
      verification_status: 'verified',
      publication_status: 'published',
      verified_by: 'admin-1',
      verified_at: '2026-12-01T00:00:00Z',
      published_by: 'admin-1',
      published_at: '2026-12-01T00:00:00Z',
      created_by: 'admin-1',
      updated_by: 'admin-1',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
  ];

  return { nodes, edges, gateways };
}

function makeFakeGoogleOkResult(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number,
  distanceMeters = 520,
): GoogleWalkingRouteResult {
  const midLat = Number(((originLat + destLat) / 2).toFixed(6));
  const midLng = Number(((originLng + destLng) / 2).toFixed(6));
  return {
    ok: true,
    provider: 'google_routes_rest_v2',
    blockedReason: null,
    distanceMeters,
    durationSeconds: Math.ceil(distanceMeters / 1.3),
    polyline: [
      { latitude: originLat, longitude: originLng },
      { latitude: midLat, longitude: midLng },
      { latitude: destLat, longitude: destLng },
    ],
    warnings: ['Walking directions are in beta. Use caution.'],
    betaPedestrianNotice: GOOGLE_WALKING_BETA_NOTICE,
    attributionText: GOOGLE_ROUTES_ATTRIBUTION_TEXT,
    steps: [
      {
        instruction: 'Head southwest along Toru-Orua Market Road',
        maneuver: 'TURN_LEFT',
        distanceMeters,
        durationSeconds: Math.ceil(distanceMeters / 1.3),
        coordinate: { latitude: originLat, longitude: originLng },
      },
    ],
    capability: {
      status: 'ready',
      message: 'Ready',
      checkedAtIso: '2026-12-17T00:00:00Z',
    },
  };
}

describe('Phase 8B — Hybrid Campus + Toru-Orua Community Pedestrian Navigation & Gateways', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    envMockState.apiKey = '';
    envMockState.isConfigured = false;
    envMockState.hasRawKey = false;
    googleRoutesClientMockState.impl = null;
    leafletMockState.polylineCalls.length = 0;
    resetWalkingRouteHandlerStateForTests();
    resetGoogleRoutesClientStateForTests();
    resetGoogleMapsLoaderForTests();
    delete (window as unknown as { google?: unknown }).google;
  });

  afterEach(() => {
    resetWalkingRouteHandlerStateForTests();
    resetGoogleRoutesClientStateForTests();
    resetGoogleMapsLoaderForTests();
  });

  it('Scenario 1: Campus -> Campus uses Dijkstra only (0 Google calls) even when Google Routes is unconfigured', async () => {
    const { nodes, edges, gateways } = makeCampusNodesAndEdges();
    const googleSpy = vi.fn();

    const result = await computeHybridWalkingRoute(
      {
        origin: {
          kind: 'campus_location',
          label: 'UAT Main Gate',
          latitude: 5.0542,
          longitude: 6.0842,
          locationId: 'loc-main-gate',
          nodeIds: ['node-main-gate'],
        },
        destination: {
          kind: 'campus_location',
          label: 'ICT Centre',
          latitude: 5.055,
          longitude: 6.085,
          locationId: 'loc-ict',
          nodeIds: ['node-ict'],
        },
        nodes,
        edges,
        gateways,
        communityBoundaryGeoJson: null,
      },
      { computeGoogleWalkingRouteImpl: googleSpy },
    );

    expect(result.found).toBe(true);
    expect(result.scenario).toBe('A');
    expect(result.requiresGoogleBasemap).toBe(false);
    expect(result.googleCallsMade).toBe(0);
    expect(googleSpy).not.toHaveBeenCalled();
    expect(result.legs).toHaveLength(1);
    expect(result.legs[0].kind).toBe('campus_graph');
    expect(result.communityPolyline).toHaveLength(0);
  });

  it('Scenario 2: Campus Gate -> Approved Community Place transitions via external gateway point to Google walking leg', async () => {
    const { nodes, edges, gateways } = makeCampusNodesAndEdges();
    const googleSpy = vi.fn(async (req) =>
      makeFakeGoogleOkResult(req.originLat, req.originLng, req.destLat, req.destLng, 440),
    );

    const result = await computeHybridWalkingRoute(
      {
        origin: {
          kind: 'campus_location',
          label: 'UAT Main Gate',
          latitude: 5.0542,
          longitude: 6.0842,
          locationId: 'loc-main-gate',
          nodeIds: ['node-main-gate'],
        },
        destination: {
          kind: 'google_place',
          placeId: 'gp-hezza',
          label: 'HEZZA Guest House',
          latitude: 5.049,
          longitude: 6.079,
        },
        nodes,
        edges,
        gateways,
        communityBoundaryGeoJson: TORU_ORUA_BOUNDARY_WITH_HOLE,
      },
      { computeGoogleWalkingRouteImpl: googleSpy, maxGoogleGatewayCandidates: 1 },
    );

    expect(result.found).toBe(true);
    expect(result.scenario).toBe('B');
    expect(result.requiresGoogleBasemap).toBe(true);
    expect(result.gateway?.id).toBe('gw-main');
    expect(result.legs.map((l) => l.kind)).toEqual([
      'gateway_transition',
      'google_walking',
    ]);
    expect(result.googleCallsMade).toBe(1);
    expect(googleSpy).toHaveBeenCalledWith({
      originLat: 5.054,
      originLng: 6.084,
      destLat: 5.049,
      destLng: 6.079,
    });
  });

  it('Scenario 3: Campus Building -> Community Place combines UAT campus Dijkstra -> Gateway -> Google walking leg', async () => {
    const { nodes, edges, gateways } = makeCampusNodesAndEdges();
    const googleSpy = vi.fn(async (req) =>
      makeFakeGoogleOkResult(req.originLat, req.originLng, req.destLat, req.destLng, 610),
    );

    const result = await computeHybridWalkingRoute(
      {
        origin: {
          kind: 'campus_location',
          label: 'ICT Centre',
          latitude: 5.055,
          longitude: 6.085,
          locationId: 'loc-ict',
          nodeIds: ['node-ict'],
        },
        destination: {
          kind: 'google_place',
          placeId: 'gp-market',
          label: 'Toru-Orua Market Square',
          latitude: 5.047,
          longitude: 6.077,
        },
        nodes,
        edges,
        gateways,
        communityBoundaryGeoJson: TORU_ORUA_BOUNDARY_WITH_HOLE,
      },
      { computeGoogleWalkingRouteImpl: googleSpy, maxGoogleGatewayCandidates: 1 },
    );

    expect(result.found).toBe(true);
    expect(result.scenario).toBe('C');
    expect(result.gateway?.id).toBe('gw-main');
    expect(result.legs.map((l) => l.kind)).toEqual([
      'campus_graph',
      'gateway_transition',
      'google_walking',
    ]);
    expect(result.campusPolyline.length).toBeGreaterThanOrEqual(2);
    expect(result.communityPolyline.length).toBeGreaterThanOrEqual(2);
    expect(result.attributionText).toBe(GOOGLE_ROUTES_ATTRIBUTION_TEXT);
  });

  it('Scenario 4: Community Place -> Campus Building computes Google walking -> Gateway -> UAT Dijkstra inbound', async () => {
    const { nodes, edges, gateways } = makeCampusNodesAndEdges();
    const googleSpy = vi.fn(async (req) =>
      makeFakeGoogleOkResult(req.originLat, req.originLng, req.destLat, req.destLng, 590),
    );

    const result = await computeHybridWalkingRoute(
      {
        origin: {
          kind: 'google_place',
          placeId: 'gp-lodge',
          label: 'Toru-Orua Riverside Lodge',
          latitude: 5.047,
          longitude: 6.077,
        },
        destination: {
          kind: 'campus_location',
          label: 'ICT Centre',
          latitude: 5.055,
          longitude: 6.085,
          locationId: 'loc-ict',
          nodeIds: ['node-ict'],
        },
        nodes,
        edges,
        gateways,
        communityBoundaryGeoJson: TORU_ORUA_BOUNDARY_WITH_HOLE,
      },
      { computeGoogleWalkingRouteImpl: googleSpy, maxGoogleGatewayCandidates: 1 },
    );

    expect(result.found).toBe(true);
    expect(result.scenario).toBe('D');
    expect(result.legs.map((l) => l.kind)).toEqual([
      'google_walking',
      'gateway_transition',
      'campus_graph',
    ]);
    expect(result.gateway?.id).toBe('gw-main');
  });

  it('Scenario 5: Community Place -> Community Place succeeds within Toru-Orua boundary without campus nodes', async () => {
    const { nodes, edges, gateways } = makeCampusNodesAndEdges();
    const googleSpy = vi.fn(async (req) =>
      makeFakeGoogleOkResult(req.originLat, req.originLng, req.destLat, req.destLng, 350),
    );

    const result = await computeHybridWalkingRoute(
      {
        origin: {
          kind: 'google_place',
          placeId: 'gp-a',
          label: 'Toru-Orua Health Post',
          latitude: 5.046,
          longitude: 6.078,
        },
        destination: {
          kind: 'google_place',
          placeId: 'gp-b',
          label: 'HEZZA Guest House',
          latitude: 5.049,
          longitude: 6.081,
        },
        nodes,
        edges,
        gateways,
        communityBoundaryGeoJson: TORU_ORUA_BOUNDARY_WITH_HOLE,
      },
      { computeGoogleWalkingRouteImpl: googleSpy },
    );

    expect(result.found).toBe(true);
    expect(result.scenario).toBe('E');
    expect(result.gateway).toBeNull();
    expect(result.legs).toHaveLength(1);
    expect(result.legs[0].kind).toBe('google_walking');
    expect(result.googleCallsMade).toBe(1);
  });

  it('Scenario 6: Independently mapped & verified UAT community locations take priority over Google Routes (0 Google calls)', async () => {
    const { nodes, edges, gateways } = makeCampusNodesAndEdges();
    const googleSpy = vi.fn();

    const result = await computeHybridWalkingRoute(
      {
        origin: {
          kind: 'campus_location',
          label: 'ICT Centre',
          latitude: 5.055,
          longitude: 6.085,
          locationId: 'loc-ict',
          nodeIds: ['node-ict'],
        },
        destination: {
          kind: 'verified_community_location',
          label: 'UAT Staff Lodge (Verified Community)',
          latitude: 5.0528,
          longitude: 6.0832,
          locationId: 'loc-staff-lodge',
          nodeIds: ['node-staff-lodge'],
        },
        nodes,
        edges,
        gateways,
        communityBoundaryGeoJson: TORU_ORUA_BOUNDARY_WITH_HOLE,
      },
      { computeGoogleWalkingRouteImpl: googleSpy },
    );

    expect(result.found).toBe(true);
    expect(result.scenario).toBe('F');
    expect(result.requiresGoogleBasemap).toBe(false);
    expect(result.googleCallsMade).toBe(0);
    expect(googleSpy).not.toHaveBeenCalled();
  });

  it('Scenario 7: Out-of-boundary endpoint is rejected before calling Google Routes', async () => {
    const { nodes, edges, gateways } = makeCampusNodesAndEdges();
    const googleSpy = vi.fn();

    const result = await computeHybridWalkingRoute(
      {
        origin: {
          kind: 'campus_location',
          label: 'ICT Centre',
          latitude: 5.055,
          longitude: 6.085,
          locationId: 'loc-ict',
          nodeIds: ['node-ict'],
        },
        destination: {
          kind: 'google_place',
          placeId: 'gp-yenagoa',
          label: 'Yenagoa Town Hall',
          latitude: 4.925,
          longitude: 6.267,
        },
        nodes,
        edges,
        gateways,
        communityBoundaryGeoJson: TORU_ORUA_BOUNDARY_WITH_HOLE,
      },
      { computeGoogleWalkingRouteImpl: googleSpy },
    );

    expect(result.found).toBe(false);
    expect(result.scenario).toBe('G');
    expect(result.googleCallsMade).toBe(0);
    expect(googleSpy).not.toHaveBeenCalled();
    expect(result.reason).toContain('outside the approved Toru-Orua');
  });

  it('Scenario 8: External Google polyline escaping outer polygon or crossing an exclusion hole is rejected without clipping', async () => {
    const { nodes, edges, gateways } = makeCampusNodesAndEdges();

    const holeCheck = validatePolylineInsidePolygon(
      [
        { latitude: 5.048, longitude: 6.088 },
        { latitude: 5.0515, longitude: 6.092 }, // Inside the exclusion hole!
        { latitude: 5.055, longitude: 6.095 },
      ],
      TORU_ORUA_BOUNDARY_WITH_HOLE,
    );
    expect(holeCheck.valid).toBe(false);
    expect(holeCheck.outsidePointCount).toBeGreaterThan(0);

    const escapingGoogleSpy = vi.fn(async () => ({
      ...makeFakeGoogleOkResult(5.054, 6.084, 5.055, 6.095, 900),
      polyline: [
        { latitude: 5.054, longitude: 6.084 },
        { latitude: 5.075, longitude: 6.084 }, // Exits north of Toru-Orua outer ring!
        { latitude: 5.055, longitude: 6.095 },
      ],
    }));

    const result = await computeHybridWalkingRoute(
      {
        origin: {
          kind: 'campus_location',
          label: 'UAT Main Gate',
          latitude: 5.0542,
          longitude: 6.0842,
          locationId: 'loc-main-gate',
          nodeIds: ['node-main-gate'],
        },
        destination: {
          kind: 'google_place',
          placeId: 'gp-east',
          label: 'East Compound',
          latitude: 5.055,
          longitude: 6.095,
        },
        nodes,
        edges,
        gateways,
        communityBoundaryGeoJson: TORU_ORUA_BOUNDARY_WITH_HOLE,
      },
      { computeGoogleWalkingRouteImpl: escapingGoogleSpy, maxGoogleGatewayCandidates: 1 },
    );

    expect(result.found).toBe(false);
    expect(result.scenario).toBe('G');
    expect(result.combinedPolyline).toHaveLength(0);
  });

  it('Scenario 9: Closed/disabled/unverified gateways excluded; multi-gateway selector picks optimal gateway efficiently', async () => {
    const { nodes, edges, gateways } = makeCampusNodesAndEdges();
    const closedMain: CampusGatewayRow = {
      ...gateways[0],
      operational_status: 'closed',
    };
    const unverifiedGate: CampusGatewayRow = {
      ...gateways[0],
      id: 'gw-draft',
      name: 'Unverified West Gate',
      verification_status: 'unverified',
      publication_status: 'draft',
    };
    const googleSpy = vi.fn(async (req) =>
      makeFakeGoogleOkResult(req.originLat, req.originLng, req.destLat, req.destLng, 380),
    );

    const { eligible } = evaluateEligibleGateways({
      gateways: [closedMain, unverifiedGate, gateways[1]],
      nodes,
    });
    expect(eligible.map((g) => g.id)).toEqual(['gw-north']);

    const route = await computeHybridWalkingRoute(
      {
        origin: {
          kind: 'campus_location',
          label: 'ICT Centre',
          latitude: 5.055,
          longitude: 6.085,
          locationId: 'loc-ict',
          nodeIds: ['node-ict'],
        },
        destination: {
          kind: 'google_place',
          placeId: 'gp-north-shop',
          label: 'North Gate Pharmacy',
          latitude: 5.061,
          longitude: 6.091,
        },
        nodes,
        edges,
        gateways: [closedMain, gateways[1]],
        communityBoundaryGeoJson: TORU_ORUA_BOUNDARY_WITH_HOLE,
      },
      { computeGoogleWalkingRouteImpl: googleSpy, maxGoogleGatewayCandidates: 1 },
    );

    expect(route.found).toBe(true);
    expect(route.gateway?.id).toBe('gw-north');
    expect(route.googleCallsMade).toBe(1);
  });

  it('Scenario 10: Disconnected gateway with >120m gap to node or external access is rejected without bridge fabrication', async () => {
    const { nodes, gateways } = makeCampusNodesAndEdges();
    const farGapGateway: CampusGatewayRow = {
      ...gateways[0],
      id: 'gw-far',
      name: 'Disconnected Gate',
      latitude: 5.0595, // >500m away from node-main-gate
      longitude: 6.0905,
    };

    const { eligible, rejectedReasons } = evaluateEligibleGateways({
      gateways: [farGapGateway],
      nodes,
      maxGapMeters: 120,
    });

    expect(eligible).toHaveLength(0);
    expect(rejectedReasons[0]).toContain('120 m');
  });

  it('Scenario 11: Server walking handler enforces WALK, rejects DRIVE/Null Island, dedupes, rate-limits, and redacts keys', async () => {
    const invalidNullIsland = await handleWalkingRouteRequest({
      method: 'POST',
      body: { origin: { lat: 0, lng: 0 }, destination: { lat: 5.05, lng: 6.08 } },
      serverApiKey: 'test-server-key',
    });
    expect(invalidNullIsland.status).toBe(400);

    const driveRejected = await handleWalkingRouteRequest({
      method: 'POST',
      body: {
        origin: { lat: 5.054, lng: 6.084 },
        destination: { lat: 5.049, lng: 6.079 },
        travelMode: 'DRIVE',
      },
      serverApiKey: 'test-server-key',
    });
    expect(driveRejected.status).toBe(400);
    expect(driveRejected.body.ok).toBe(false);

    const upstreamFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        routes: [
          {
            distanceMeters: 420,
            duration: '340s',
            warnings: ['Pedestrian beta warning'],
            polyline: { encodedPolyline: '_~kb@_}nb@_seK_seK' },
            legs: [
              {
                steps: [
                  {
                    distanceMeters: 420,
                    staticDuration: '340s',
                    navigationInstruction: { instructions: 'Walk south', maneuver: 'STRAIGHT' },
                  },
                ],
              },
            ],
          },
        ],
      }),
    })) as unknown as typeof fetch;

    const ok1 = await handleWalkingRouteRequest({
      method: 'POST',
      clientIp: '10.0.0.1',
      serverApiKey: 'AIzaSyTestSecretShouldNotLeak123456',
      fetchImpl: upstreamFetch,
      body: {
        origin: { lat: 5.054, lng: 6.084 },
        destination: { lat: 5.049, lng: 6.079 },
        routingPreference: 'TRAFFIC_AWARE', // Must be stripped!
      },
    });
    expect(ok1.status).toBe(200);
    expect(ok1.body.ok).toBe(true);

    // Check upstream payload enforces WALK, omits routingPreference, and sets solution ID
    const callInit = (upstreamFetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1];
    const sentBody = JSON.parse(callInit.body as string);
    expect(sentBody.travelMode).toBe('WALK');
    expect(sentBody.routingPreference).toBeUndefined();
    expect(callInit.headers['X-Goog-Maps-Solution-ID']).toBe('gmp_mcp_codeassist_v1_aistudio');

    // Coalesce identical call -> upstreamFetch called only once
    const ok2 = await handleWalkingRouteRequest({
      method: 'POST',
      clientIp: '10.0.0.1',
      serverApiKey: 'AIzaSyTestSecretShouldNotLeak123456',
      fetchImpl: upstreamFetch,
      body: { origin: { lat: 5.054, lng: 6.084 }, destination: { lat: 5.049, lng: 6.079 } },
    });
    expect(ok2.status).toBe(200);
    expect(upstreamFetch).toHaveBeenCalledTimes(1);

    // Rate limiting check (25th request on same IP -> 429)
    for (let i = 0; i < 22; i++) {
      await handleWalkingRouteRequest({
        method: 'POST',
        clientIp: '10.0.0.1',
        serverApiKey: 'k',
        fetchImpl: upstreamFetch,
        body: { origin: { lat: 5.054, lng: 6.084 }, destination: { lat: 5.049, lng: 6.079 } },
      });
    }
    const throttled = await handleWalkingRouteRequest({
      method: 'POST',
      clientIp: '10.0.0.1',
      serverApiKey: 'k',
      fetchImpl: upstreamFetch,
      body: { origin: { lat: 5.054, lng: 6.084 }, destination: { lat: 5.049, lng: 6.079 } },
    });
    expect(throttled.status).toBe(429);

    // Upstream 403 classification without key leakage
    const deniedFetch = vi.fn(async () => ({
      ok: false,
      status: 403,
      text: async () => 'PERMISSION_DENIED for AIzaSySecretKeyLeak12345',
    })) as unknown as typeof fetch;
    const denied = await handleWalkingRouteRequest({
      method: 'POST',
      clientIp: '10.0.0.99',
      serverApiKey: 'AIzaSySecretKeyLeak12345',
      fetchImpl: deniedFetch,
      body: { origin: { lat: 5.0541, lng: 6.0841 }, destination: { lat: 5.0491, lng: 6.0791 } },
    });
    expect(denied.status).toBe(403);
    expect(JSON.stringify(denied.body)).not.toContain('AIzaSySecretKeyLeak12345');
  });

  it('Scenario 12: Client googleRoutesService falls back to Maps JS Route.computeRoutes with attribution and trips circuit breaker on 403', async () => {
    const computeRoutesSpy = vi.fn(async () => ({
      routes: [
        {
          distanceMeters: 480,
          durationMillis: 360000,
          path: [
            { lat: () => 5.054, lng: () => 6.084 },
            { lat: () => 5.049, lng: () => 6.079 },
          ],
          warnings: ['Use caution along community road'],
          legs: [
            {
              steps: [
                {
                  instructions: 'Walk southwest on community road',
                  maneuver: 'STRAIGHT',
                  distanceMeters: 480,
                  durationMillis: 360000,
                  path: [{ lat: () => 5.054, lng: () => 6.084 }],
                },
              ],
            },
          ],
        },
      ],
    }));

    (window as unknown as { google: unknown }).google = {
      maps: {
        Map: vi.fn(() => ({
          setCenter: vi.fn(),
          setZoom: vi.fn(),
          setMapTypeId: vi.fn(),
          fitBounds: vi.fn(),
          addListener: vi.fn(() => ({ remove: vi.fn() })),
          getCenter: vi.fn(() => ({ lat: () => 5.055, lng: () => 6.085 })),
          getZoom: vi.fn(() => 16),
        })),
        importLibrary: vi.fn(async (name: string) => {
          if (name === 'routes') {
            return {
              Route: {
                computeRoutes: computeRoutesSpy,
              },
            };
          }
          return {};
        }),
      },
    };

    const proxy404Fetch = vi.fn(async () => ({
      ok: false,
      status: 404,
      headers: new Headers({ 'content-type': 'text/html' }),
    })) as unknown as typeof fetch;

    const fallbackResult = await computeGoogleWalkingRoute(
      { originLat: 5.054, originLng: 6.084, destLat: 5.049, destLng: 6.079 },
      {
        fetchImpl: proxy404Fetch,
        apiKeyOverride: 'AIzaSyBrowserKeyExample00000000000000000',
      },
    );

    expect(fallbackResult.ok).toBe(true);
    expect(fallbackResult.provider).toBe('google_maps_js_routes');
    expect(computeRoutesSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        travelMode: 'WALKING',
        internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
      }),
    );

    // Circuit breaker test on proxy 403
    resetGoogleRoutesClientStateForTests();
    const proxy403Fetch = vi.fn(async () => ({
      ok: false,
      status: 403,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ ok: false, code: 'permission_denied', message: 'Forbidden key' }),
    })) as unknown as typeof fetch;

    const blocked = await computeGoogleWalkingRoute(
      { originLat: 5.0541, originLng: 6.0841, destLat: 5.0491, destLng: 6.0791, bypassDedupe: true },
      { fetchImpl: proxy403Fetch },
    );
    expect(blocked.ok).toBe(false);
    expect(blocked.errorCode).toBe('permission_denied');
  });

  it('Scenario 13: LeafletMapCanvas filters out google_routes polylines while preserving UAT campus polylines', () => {
    render(
      <LeafletMapCanvas
        centerLat={5.055}
        centerLng={6.085}
        markers={[]}
        polylines={[
          {
            id: 'uat-leg',
            coords: [
              { latitude: 5.055, longitude: 6.085 },
              { latitude: 5.0542, longitude: 6.0842 },
            ],
            label: 'UAT Campus Walkway',
            sourceProvider: 'uat',
          },
          {
            id: 'google-leg',
            coords: [
              { latitude: 5.054, longitude: 6.084 },
              { latitude: 5.049, longitude: 6.079 },
            ],
            label: 'Google Community Leg',
            sourceProvider: 'google_routes',
          },
        ]}
      />,
    );

    const renderedLabels = leafletMockState.polylineCalls.map((c) => c.tooltip).filter(Boolean);
    expect(renderedLabels).toContain('UAT Campus Walkway');
    expect(renderedLabels).not.toContain('Google Community Leg');
  });

  it('Scenario 14: PublicMapPage auto-switches to Google Maps for hybrid route, renders gateway + warnings + attribution, and keeps UAT leg safe when switching back to OSM', async () => {
    envMockState.apiKey = 'AIzaSyTestBrowserKey0000000000000000000';
    envMockState.isConfigured = true;
    envMockState.hasRawKey = true;

    const { nodes, edges, gateways } = makeCampusNodesAndEdges();
    const locations: PublicLocationRecord[] = [
      {
        id: 'loc-main-gate',
        campus_id: 'campus-uat',
        category_id: 'cat-gate',
        category_name: 'Campus Gate',
        category_slug: 'gate',
        faculty_id: null,
        faculty_name: null,
        department_id: null,
        department_name: null,
        parent_location_id: null,
        parent_location_name: null,
        name: 'UAT Main Gate',
        slug: 'uat-main-gate',
        alt_names: [],
        description: 'Main campus entrance',
        room_number: null,
        floor_info: null,
        entrance_instructions: 'Pedestrian gate beside security post',
        accessibility_notes: null,
        opening_hours: null,
        public_contact: null,
        latitude: 5.0542,
        longitude: 6.0842,
        survey_accuracy_meters: 4,
        collection_method: 'field_gps',
        coordinate_provenance: 'Admin Field GPS',
        footprint_geojson: null,
        coverage_scope: 'campus',
        google_place_id: null,
        verification_status: 'verified',
        verification_notes: null,
        publication_status: 'published',
        last_verified_at: '2026-12-01T00:00:00Z',
        created_by: null,
        updated_by: null,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
        primary_photo_url: null,
        primary_photo_alt: null,
      },
      {
        id: 'loc-ict',
        campus_id: 'campus-uat',
        category_id: 'cat-acad',
        category_name: 'Academic Facility',
        category_slug: 'academic',
        faculty_id: null,
        faculty_name: null,
        department_id: null,
        department_name: null,
        parent_location_id: null,
        parent_location_name: null,
        name: 'ICT Centre',
        slug: 'ict-centre',
        alt_names: [],
        description: 'University ICT building',
        room_number: null,
        floor_info: null,
        entrance_instructions: 'Front foyer entrance',
        accessibility_notes: null,
        opening_hours: null,
        public_contact: null,
        latitude: 5.055,
        longitude: 6.085,
        survey_accuracy_meters: 4,
        collection_method: 'field_gps',
        coordinate_provenance: 'Admin Field GPS',
        footprint_geojson: null,
        coverage_scope: 'campus',
        google_place_id: null,
        verification_status: 'verified',
        verification_notes: null,
        publication_status: 'published',
        last_verified_at: '2026-12-01T00:00:00Z',
        created_by: null,
        updated_by: null,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
        primary_photo_url: null,
        primary_photo_alt: null,
      },
    ];

    dataMocks.publicDirectory = {
      configured: true,
      campus: { id: 'campus-uat', name: 'UAT Toru-Orua', center_lat: 5.055, center_lng: 6.085 },
      categories: [],
      faculties: [],
      departments: [],
      locations,
      communityBoundary: {
        id: 'bnd-1',
        campus_id: 'campus-uat',
        area_scope: 'community',
        name: 'Toru-Orua Boundary',
        status: 'published',
        boundary_geojson: TORU_ORUA_BOUNDARY_WITH_HOLE,
      },
      campusBoundary: null,
      communityCurations: [],
      communityDiscoveryOperational: true,
      settings: {
        community_discovery_enabled: true,
        enabled_map_providers: ['leaflet_osm', 'google_roadmap', 'campus_only'],
        verified_map_center_lat: 5.055,
        verified_map_center_lng: 6.085,
      },
      error: null,
    } as unknown as PublicDirectoryBundle;

    dataMocks.publicGraph = {
      configured: true,
      nodes,
      edges,
      entrances: [],
      gateways,
      activeClosedEdgeIds: new Set<string>(),
      error: null,
    } as unknown as PublicNavigationGraphBundle;

    googleRoutesClientMockState.impl = async (req) => {
      const r = req as { originLat: number; originLng: number; destLat: number; destLng: number };
      return makeFakeGoogleOkResult(r.originLat, r.originLng, r.destLat, r.destLng, 490);
    };

    window.localStorage.setItem('uat_nav_public_tour_completed_v1', 'true');

    placesClientMockState.placeById = {
      placeId: 'gp-hezza',
      name: 'HEZZA Guest House',
      formattedAddress: 'Toru-Orua Road, Bayelsa',
      primaryTypeLabel: 'Lodging',
      latitude: 5.049,
      longitude: 6.079,
      photos: [],
      insideApprovedBoundary: true,
      sourceLabel: 'Community Place (via Google Maps)',
      aroundCategory: 'accommodation',
      googleMapsUri: 'https://maps.google.com/?q=5.049,6.079',
      curation: null,
    };

    (window as unknown as { google: unknown }).google = {
      maps: {
        Map: vi.fn(function MockMap() {
          return {
            setCenter: vi.fn(),
            setZoom: vi.fn(),
            setMapTypeId: vi.fn(),
            fitBounds: vi.fn(),
            addListener: vi.fn(() => ({ remove: vi.fn() })),
            getCenter: vi.fn(() => ({ lat: () => 5.055, lng: () => 6.085 })),
            getZoom: vi.fn(() => 16),
          };
        }),
        LatLngBounds: vi.fn(function MockLatLngBounds() {
          return { extend: vi.fn(), isEmpty: () => false };
        }),
        Polyline: vi.fn(function MockPolyline() {
          return { setMap: vi.fn(), setOptions: vi.fn() };
        }),
        Polygon: vi.fn(function MockPolygon() {
          return { setMap: vi.fn() };
        }),
        Circle: vi.fn(function MockCircle() {
          return { setMap: vi.fn() };
        }),
        Marker: vi.fn(function MockMarker() {
          return { setMap: vi.fn(), addListener: vi.fn() };
        }),
        event: { removeListener: vi.fn() },
        importLibrary: vi.fn(async () => ({})),
      },
    };

    render(
      <MemoryRouter initialEntries={['/map?placeId=gp-hezza&directions=1']}>
        <PublicMapPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('HEZZA Guest House').length).toBeGreaterThanOrEqual(1);
    });

    // Pick ICT Centre as starting building to trigger Scenario C (campus_graph -> gateway_transition -> google_walking)
    const anotherPlaceBtn = screen.getByRole('button', { name: /Another Place/i });
    await act(async () => {
      fireEvent.click(anotherPlaceBtn);
    });
    const startSelect = screen.getByLabelText('Choose starting place') as HTMLSelectElement;
    await act(async () => {
      fireEvent.change(startSelect, { target: { value: 'loc-ict' } });
    });

    const getDirectionsBtn = screen.getByRole('button', { name: /Get Walking Directions/i });
    await act(async () => {
      fireEvent.click(getDirectionsBtn);
    });

    // Auto-switched to Google basemap, renders gateway card, accessibility notice & attribution
    await waitFor(() => {
      expect(screen.getByText(/Gateway: UAT Main Gate/i)).toBeTruthy();
    });
    expect(screen.getByText(GOOGLE_ROUTES_ATTRIBUTION_TEXT)).toBeTruthy();
    expect(screen.getByText(OFF_CAMPUS_ACCESSIBILITY_NOTICE)).toBeTruthy();

    // Switch back to OpenStreetMap -> Google walking leg is hidden and clear warning is shown
    const layersBtn = screen.getByRole('button', { name: /Map layers/i });
    await act(async () => {
      fireEvent.click(layersBtn);
    });
    const osmBtn = screen.getByRole('button', { name: /OpenStreetMap/i });
    await act(async () => {
      fireEvent.click(osmBtn);
    });

    await waitFor(() => {
      expect(
        screen.getByText(/Off-campus walking geometry .* is hidden while viewing OpenStreetMap/i),
      ).toBeTruthy();
    });
  });

  it('Scenario 15: stepFreeOnly excludes stepped gateways and hybrid Google routes include off-campus accessibility notice', async () => {
    const { nodes, edges, gateways } = makeCampusNodesAndEdges();
    const onlySteppedGate: CampusGatewayRow = {
      ...gateways[1], // is_step_free: false
      id: 'gw-stepped',
      name: 'Stepped Side Gate',
    };

    const blockedStepFree = await computeHybridWalkingRoute(
      {
        origin: {
          kind: 'campus_location',
          label: 'ICT Centre',
          latitude: 5.055,
          longitude: 6.085,
          locationId: 'loc-ict',
          nodeIds: ['node-ict'],
        },
        destination: {
          kind: 'google_place',
          placeId: 'gp-1',
          label: 'Community Clinic',
          latitude: 5.06,
          longitude: 6.09,
        },
        nodes,
        edges,
        gateways: [onlySteppedGate],
        communityBoundaryGeoJson: TORU_ORUA_BOUNDARY_WITH_HOLE,
        options: { stepFreeOnly: true },
      },
      { computeGoogleWalkingRouteImpl: vi.fn() },
    );
    expect(blockedStepFree.found).toBe(false);
    expect(blockedStepFree.reason).toContain('not marked step-free');

    const googleSpy = vi.fn(async (req) =>
      makeFakeGoogleOkResult(req.originLat, req.originLng, req.destLat, req.destLng, 300),
    );
    const hybridOk = await computeHybridWalkingRoute(
      {
        origin: {
          kind: 'campus_location',
          label: 'ICT Centre',
          latitude: 5.055,
          longitude: 6.085,
          locationId: 'loc-ict',
          nodeIds: ['node-ict'],
        },
        destination: {
          kind: 'google_place',
          placeId: 'gp-1',
          label: 'Community Clinic',
          latitude: 5.048,
          longitude: 6.078,
        },
        nodes,
        edges,
        gateways: [gateways[0]], // step-free main gate
        communityBoundaryGeoJson: TORU_ORUA_BOUNDARY_WITH_HOLE,
        options: { stepFreeOnly: true },
      },
      { computeGoogleWalkingRouteImpl: googleSpy, maxGoogleGatewayCandidates: 1 },
    );
    expect(hybridOk.found).toBe(true);
    expect(hybridOk.accessibilityNotice).toBe(OFF_CAMPUS_ACCESSIBILITY_NOTICE);
  });

  it('Scenario 16: Multi-leg live navigation announces gateway handoff, enforces 2-tick & 25s reroute cooldown, pauses on weak GPS, and detects arrival', async () => {
    const { nodes, edges, gateways } = makeCampusNodesAndEdges();
    const googleSpy = vi.fn(async (req) =>
      makeFakeGoogleOkResult(req.originLat, req.originLng, req.destLat, req.destLng, 500),
    );

    const route = await computeHybridWalkingRoute(
      {
        origin: {
          kind: 'campus_location',
          label: 'ICT Centre',
          latitude: 5.055,
          longitude: 6.085,
          locationId: 'loc-ict',
          nodeIds: ['node-ict'],
        },
        destination: {
          kind: 'google_place',
          placeId: 'gp-1',
          label: 'Toru-Orua Pharmacy',
          latitude: 5.049,
          longitude: 6.079,
        },
        nodes,
        edges,
        gateways,
        communityBoundaryGeoJson: TORU_ORUA_BOUNDARY_WITH_HOLE,
      },
      { computeGoogleWalkingRouteImpl: googleSpy, maxGoogleGatewayCandidates: 1 },
    );
    expect(route.found).toBe(true);

    // 1. Wide GPS accuracy pauses checks
    const weakGps = evaluateHybridLiveNavigationProgress({
      userPosition: { latitude: 5.0545, longitude: 6.0845 },
      accuracyMeters: 55,
      route,
      activeLegIndex: 0,
      consecutiveOffRouteCount: 0,
      lastRerouteTimestampMs: 0,
      nowTimestampMs: 100_000,
    });
    expect(weakGps.progressWarning).toContain('wide');
    expect(weakGps.shouldTriggerReroute).toBe(false);

    // 2. Arriving at gateway triggers transition announcement & moves activeLegIndex to google_walking
    const atGateway = evaluateHybridLiveNavigationProgress({
      userPosition: { latitude: 5.0541, longitude: 6.0841 },
      accuracyMeters: 6,
      route,
      activeLegIndex: 0,
      consecutiveOffRouteCount: 0,
      lastRerouteTimestampMs: 0,
      nowTimestampMs: 105_000,
    });
    expect(atGateway.gatewayTransitionAnnounced).toBe(true);
    expect(atGateway.activeLegKind).toBe('google_walking');
    expect(atGateway.announcement).toContain('UAT Main Gate');

    // 3. First off-route tick on Google leg -> increments counter, no reroute yet
    const off1 = evaluateHybridLiveNavigationProgress({
      userPosition: { latitude: 5.052, longitude: 6.091 },
      accuracyMeters: 6,
      route,
      activeLegIndex: atGateway.activeLegIndex,
      consecutiveOffRouteCount: 0,
      lastRerouteTimestampMs: 100_000,
      nowTimestampMs: 110_000,
    });
    expect(off1.nextOffRouteCount).toBe(1);
    expect(off1.shouldTriggerReroute).toBe(false);

    // 4. Second off-route tick inside 25s cooldown -> still cooled down
    const off2Cooldown = evaluateHybridLiveNavigationProgress({
      userPosition: { latitude: 5.052, longitude: 6.091 },
      accuracyMeters: 6,
      route,
      activeLegIndex: atGateway.activeLegIndex,
      consecutiveOffRouteCount: off1.nextOffRouteCount,
      lastRerouteTimestampMs: 100_000,
      nowTimestampMs: 115_000,
    });
    expect(off2Cooldown.shouldTriggerReroute).toBe(false);
    expect(off2Cooldown.progressWarning).toContain('cooldown');

    // 5. After 25s cooldown -> triggers hybrid recalculation
    const off2AfterCooldown = evaluateHybridLiveNavigationProgress({
      userPosition: { latitude: 5.052, longitude: 6.091 },
      accuracyMeters: 6,
      route,
      activeLegIndex: atGateway.activeLegIndex,
      consecutiveOffRouteCount: off1.nextOffRouteCount,
      lastRerouteTimestampMs: 100_000,
      nowTimestampMs: 130_000,
    });
    expect(off2AfterCooldown.shouldTriggerReroute).toBe(true);
    expect(off2AfterCooldown.rerouteScope).toBe('hybrid_recalculate');

    // 6. Arrival at final destination
    const arrived = evaluateHybridLiveNavigationProgress({
      userPosition: { latitude: 5.049, longitude: 6.079 },
      accuracyMeters: 6,
      route,
      activeLegIndex: atGateway.activeLegIndex,
      consecutiveOffRouteCount: 0,
      lastRerouteTimestampMs: 100_000,
      nowTimestampMs: 140_000,
    });
    expect(arrived.arrivedAtDestination).toBe(true);
  });

  it('Scenario 17: Gateway Admin gap metrics, publish guard, and AdminGatewaysPage UI actions', async () => {
    const okGaps = computeGatewayGapMetrics({
      gatewayLat: 5.0541,
      gatewayLng: 6.0841,
      externalLat: 5.054,
      externalLng: 6.084,
      nodeLat: 5.0542,
      nodeLng: 6.0842,
    });
    expect(okGaps.exceedsSafetyThreshold).toBe(false);

    const badGaps = computeGatewayGapMetrics({
      gatewayLat: 5.058,
      gatewayLng: 6.088,
      externalLat: 5.054,
      externalLng: 6.084,
      nodeLat: 5.0542,
      nodeLng: 6.0842,
    });
    expect(badGaps.exceedsSafetyThreshold).toBe(true);

    const { gateways } = makeCampusNodesAndEdges();
    dataMocks.adminGatewaysBundle = {
      configured: true,
      campusId: 'campus-uat',
      campusCenter: { lat: 5.055, lng: 6.085 },
      gateways: [{ ...gateways[0], publication_status: 'draft', verification_status: 'unverified' }],
      nodes: [
        {
          id: 'node-main-gate',
          campus_id: 'campus-uat',
          location_id: 'loc-main-gate',
          entrance_id: null,
          node_type: 'gate',
          name: 'Main Gate Junction',
          latitude: 5.0542,
          longitude: 6.0842,
          is_step_free: true,
          verification_status: 'verified',
          publication_status: 'published',
        },
      ],
      locations: [],
      communityBoundary: {
        id: 'bnd-1',
        campus_id: 'campus-uat',
        area_scope: 'community',
        name: 'Toru-Orua Boundary',
        status: 'published',
        boundary_geojson: TORU_ORUA_BOUNDARY_WITH_HOLE,
      },
      error: null,
    };

    render(
      <MemoryRouter>
        <AdminGatewaysPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('UAT Main Gate')).toBeTruthy();
    });

    const verifyBtn = screen.getByRole('button', { name: /Verify/i });
    await act(async () => {
      fireEvent.click(verifyBtn);
    });
    expect(screen.getByText(/Gateway verified/i)).toBeTruthy();
  });

  it('Scenario 18: Community Google Routes 403/429 failure degrades safely while Campus -> Campus stays operational', async () => {
    const { nodes, edges, gateways } = makeCampusNodesAndEdges();
    const deniedSpy = vi.fn(async () => ({
      ok: false,
      provider: 'none' as const,
      errorCode: 'api_disabled' as const,
      blockedReason: 'Routes API disabled',
      distanceMeters: 0,
      durationSeconds: 0,
      polyline: [],
      warnings: [],
      betaPedestrianNotice: GOOGLE_WALKING_BETA_NOTICE,
      attributionText: GOOGLE_ROUTES_ATTRIBUTION_TEXT,
      steps: [],
      capability: {
        status: 'disabled_api' as const,
        message: 'Disabled',
        checkedAtIso: '2026-12-17T00:00:00Z',
      },
    }));

    const communityRes = await computeHybridWalkingRoute(
      {
        origin: {
          kind: 'campus_location',
          label: 'ICT Centre',
          latitude: 5.055,
          longitude: 6.085,
          locationId: 'loc-ict',
          nodeIds: ['node-ict'],
        },
        destination: {
          kind: 'google_place',
          placeId: 'gp-1',
          label: 'Community Market',
          latitude: 5.048,
          longitude: 6.078,
        },
        nodes,
        edges,
        gateways,
        communityBoundaryGeoJson: TORU_ORUA_BOUNDARY_WITH_HOLE,
      },
      { computeGoogleWalkingRouteImpl: deniedSpy, maxGoogleGatewayCandidates: 1 },
    );
    expect(communityRes.found).toBe(false);
    expect(communityRes.scenario).toBe('H');
    expect(communityRes.reason).toContain('Verified UAT campus routing remains active');

    const campusRes = await computeHybridWalkingRoute({
      origin: {
        kind: 'campus_location',
        label: 'ICT Centre',
        latitude: 5.055,
        longitude: 6.085,
        locationId: 'loc-ict',
        nodeIds: ['node-ict'],
      },
      destination: {
        kind: 'campus_location',
        label: 'UAT Main Gate',
        latitude: 5.0542,
        longitude: 6.0842,
        locationId: 'loc-main-gate',
        nodeIds: ['node-main-gate'],
      },
      nodes,
      edges,
      gateways,
      communityBoundaryGeoJson: TORU_ORUA_BOUNDARY_WITH_HOLE,
    });
    expect(campusRes.found).toBe(true);
    expect(campusRes.scenario).toBe('A');
  });

  it('Scenario 19: vite.config.ts PWA Workbox enforces NetworkOnly for routes.googleapis.com and /api/routes/*', () => {
    const viteSource = fs.readFileSync(
      path.resolve(process.cwd(), 'vite.config.ts'),
      'utf8',
    );
    expect(viteSource).toContain('routes\\.googleapis\\.com');
    expect(viteSource).toContain('/api\\/routes\\/');
    expect(viteSource).toContain("handler: 'NetworkOnly'");
    expect(viteSource).toContain('uat-google-fonts');
    // Polyline decoder sanity check
    expect(decodeGooglePolyline('_~kb@_}nb@_seK_seK').length).toBeGreaterThanOrEqual(2);
  });
});
