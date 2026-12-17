import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const envMockState = vi.hoisted(() => ({
  apiKey: '',
  isConfigured: false,
  hasRawKey: false,
  mapId: 'DEMO_MAP_ID',
}));

const supabaseMocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getUser: vi.fn(),
  getAal: vi.fn(),
  listFactors: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  storageFrom: vi.fn(),
  directoryReturn: null as unknown,
  locationDetailReturn: null as unknown,
}));

const leafletMockState = vi.hoisted(() => {
  const createdMarkers: Array<{ coords: [number, number]; tooltip?: string }> = [];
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
    createdMarkers,
    mapMock,
    layerMock,
  };
});

vi.mock('leaflet', () => {
  const mockL = {
    map: vi.fn(() => leafletMockState.mapMock),
    tileLayer: vi.fn(() => ({ addTo: vi.fn() })),
    layerGroup: vi.fn(() => leafletMockState.layerMock()),
    geoJSON: vi.fn(() => ({ addTo: vi.fn() })),
    polygon: vi.fn(() => ({ bindTooltip: vi.fn(), addTo: vi.fn() })),
    polyline: vi.fn(() => ({ bindTooltip: vi.fn(), addTo: vi.fn() })),
    circle: vi.fn(() => ({ addTo: vi.fn() })),
    circleMarker: vi.fn(() => ({ addTo: vi.fn() })),
    marker: vi.fn((coords: [number, number]) => {
      const entry: { coords: [number, number]; tooltip?: string } = { coords };
      leafletMockState.createdMarkers.push(entry);
      return {
        bindTooltip: vi.fn((label: string) => {
          entry.tooltip = label;
        }),
        on: vi.fn(),
        addTo: vi.fn(),
      };
    }),
    divIcon: vi.fn((opts: Record<string, unknown>) => opts),
    latLngBounds: vi.fn(() => ({ isValid: () => true })),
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

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    auth: {
      getSession: supabaseMocks.getSession,
      getUser: supabaseMocks.getUser,
      mfa: {
        getAuthenticatorAssuranceLevel: supabaseMocks.getAal,
        listFactors: supabaseMocks.listFactors,
      },
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
    },
    from: supabaseMocks.from,
    rpc: supabaseMocks.rpc,
    storage: {
      from: supabaseMocks.storageFrom,
    },
  })),
}));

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

vi.mock('../lib/services/campusDataService', async () => {
  const actual = await vi.importActual<typeof import('../lib/services/campusDataService')>(
    '../lib/services/campusDataService',
  );
  return {
    ...actual,
    fetchPublicDirectory: vi.fn(async () => supabaseMocks.directoryReturn),
    fetchPublicLocationBySlug: vi.fn(async () => supabaseMocks.locationDetailReturn),
    fetchPublicNavigationGraph: vi.fn(async () => ({
      configured: true,
      nodes: [
        {
          id: 'n-gate',
          campusId: 'c-1',
          locationId: 'loc-gate',
          entranceId: null,
          nodeType: 'entrance',
          name: 'Main Gate Node',
          latitude: 5.0545,
          longitude: 6.0845,
          isStepFree: true,
          verificationStatus: 'verified',
          publicationStatus: 'published',
        },
        {
          id: 'n-ict',
          campusId: 'c-1',
          locationId: 'loc-ict',
          entranceId: null,
          nodeType: 'entrance',
          name: 'ICT Centre Node',
          latitude: 5.0565,
          longitude: 6.0865,
          isStepFree: true,
          verificationStatus: 'verified',
          publicationStatus: 'published',
        },
      ],
      edges: [
        {
          id: 'e-1',
          campusId: 'c-1',
          fromNodeId: 'n-gate',
          toNodeId: 'n-ict',
          pathType: 'paved_walkway',
          surfaceType: 'paved',
          distanceMeters: 180,
          isStepFree: true,
          isCovered: false,
          isLitAtNight: true,
          isClosed: false,
          closureReason: null,
          isBidirectional: true,
          verificationStatus: 'verified',
          publicationStatus: 'published',
          pathCoords: [
            { latitude: 5.0545, longitude: 6.0845 },
            { latitude: 5.0565, longitude: 6.0865 },
          ],
          geometryGeoJson: {
            type: 'LineString',
            coordinates: [
              [6.0845, 5.0545],
              [6.0865, 5.0565],
            ],
          },
        },
      ],
      activeClosedEdgeIds: new Set<string>(),
      error: null,
    })),
  };
});

import {
  buildPolygonGeoJsonFromLatLngs,
  COMMUNITY_BOUNDARY_DISCLAIMER,
  isCommunityDiscoveryOperational,
  isPointInsidePolygon,
  validateBoundaryPolygonGeoJson,
} from '../lib/geospatial/polygonCoverage';
import {
  loadGooglePlacesLibrary,
  resetGoogleMapsLoaderForTests,
} from '../lib/map/googleMapsLoader';
import {
  AROUND_CAMPUS_CATEGORIES,
  autocompleteCommunityPlaces,
  discoverNearbyCommunityPlaces,
  fetchCommunityPlaceDetails,
  isDuplicateOfCampusRecord,
  searchCommunityPlacesByText,
} from '../lib/map/googlePlacesService';
import {
  createManualCommunityLocation,
  disableCommunityDiscoveryForCampus,
  publishCoverageBoundary,
  restoreLastValidCoverageBoundary,
  saveCoverageBoundaryDraft,
  upsertCommunityPlaceCuration,
  verifyCoverageBoundary,
} from '../lib/services/communityAdminService';
import { LeafletMapCanvas } from '../components/map/LeafletMapCanvas';
import { ExploreDirectoryPage } from '../pages/public/ExploreDirectoryPage';
import { LocationDetailPage } from '../pages/public/LocationDetailPage';
import { PublicMapPage } from '../pages/public/PublicMapPage';
import { AdminCommunityPlacesPage } from '../pages/admin/AdminCommunityPlacesPage';
import type { PublicDirectoryBundle, PublicLocationRecord } from '../lib/services/campusDataService';
import type { Json } from '../lib/supabase/schema.types';

// Synthetic test polygon representing an approved community area around Toru-Orua coordinates
const SAMPLE_COMMUNITY_POLYGON = buildPolygonGeoJsonFromLatLngs([
  { lat: 5.05, lng: 6.08 },
  { lat: 5.05, lng: 6.095 },
  { lat: 5.065, lng: 6.095 },
  { lat: 5.065, lng: 6.08 },
]);

const PUBLISHED_COMMUNITY_BOUNDARY = {
  id: 'bnd-comm-1',
  campus_id: 'c-1',
  area_scope: 'community' as const,
  boundary_name: 'Toru-Orua Community Operational Area',
  description: COMMUNITY_BOUNDARY_DISCLAIMER,
  is_official_admin_boundary: false,
  boundary_geojson: SAMPLE_COMMUNITY_POLYGON as unknown as Json,
  status: 'published' as const,
  is_discovery_enabled: true,
  version_number: 1,
  verification_notes: 'Verified test boundary',
  verified_at: '2026-12-01T10:00:00Z',
  verified_by: 'admin-uid-1',
  published_at: '2026-12-01T10:05:00Z',
  published_by: 'admin-uid-1',
  created_by: 'admin-uid-1',
  updated_by: 'admin-uid-1',
  created_at: '2026-12-01T09:50:00Z',
  updated_at: '2026-12-01T10:05:00Z',
};

const PUBLISHED_CAMPUS_BOUNDARY = {
  ...PUBLISHED_COMMUNITY_BOUNDARY,
  id: 'bnd-campus-1',
  area_scope: 'campus' as const,
  boundary_name: 'UAT Main Campus',
  boundary_geojson: buildPolygonGeoJsonFromLatLngs([
    { lat: 5.053, lng: 6.083 },
    { lat: 5.053, lng: 6.088 },
    { lat: 5.058, lng: 6.088 },
    { lat: 5.058, lng: 6.083 },
  ]) as unknown as Json,
};

function makeCampusLocation(overrides: Partial<PublicLocationRecord> = {}): PublicLocationRecord {
  return {
    id: 'loc-gate',
    campus_id: 'c-1',
    name: 'UAT Main Gate',
    slug: 'uat-main-gate',
    description: 'Primary university entrance at Toru-Orua.',
    category_id: 'cat-1',
    category_name: 'Campus Gate',
    category_slug: 'gate',
    faculty_id: null,
    faculty_name: null,
    department_id: null,
    department_name: null,
    parent_location_id: null,
    parent_location_name: null,
    floor_info: null,
    room_number: null,
    entrance_instructions: 'Approach via the main entrance gatehouse.',
    accessibility_notes: 'Level paved walkway.',
    opening_hours: '24/7',
    public_contact: null,
    alt_names: ['Main Gate', 'University Gate'],
    latitude: 5.0545,
    longitude: 6.0845,
    survey_accuracy_meters: 4,
    collection_method: 'field_gps',
    coordinate_provenance: 'Admin Field GPS Survey',
    coverage_scope: 'campus',
    google_place_id: null,
    footprint_geojson: null,
    verification_status: 'verified',
    verification_notes: null,
    publication_status: 'published',
    last_verified_at: '2026-12-01T10:00:00Z',
    created_by: 'admin-uid-1',
    updated_by: 'admin-uid-1',
    created_at: '2026-12-01T09:50:00Z',
    updated_at: '2026-12-01T10:00:00Z',
    primary_photo_url: null,
    primary_photo_alt: null,
    ...overrides,
  };
}

function makeDirectoryBundle(overrides: Partial<PublicDirectoryBundle> = {}): PublicDirectoryBundle {
  return {
    configured: true,
    campus: {
      id: 'c-1',
      name: 'University of Africa, Toru-Orua',
      slug: 'uat-toru-orua',
      university_name: 'University of Africa, Toru-Orua',
      description: 'Main university campus at Toru-Orua.',
      address: 'Toru-Orua, Sagbama LGA, Bayelsa State, Nigeria',
      center_lat: 5.055,
      center_lng: 6.085,
      boundary_geojson: PUBLISHED_CAMPUS_BOUNDARY.boundary_geojson,
      publication_status: 'published',
      created_at: '2026-12-01T09:50:00Z',
      updated_at: '2026-12-01T10:00:00Z',
    },
    settings: {
      id: 'set-1',
      campus_id: 'c-1',
      community_discovery_enabled: true,
      enable_google_maps_provider: true,
      gps_preferred_max_meters: 10,
      gps_caution_max_meters: 25,
      walking_speed_mps: 1.35,
    } as unknown as PublicDirectoryBundle['settings'],
    categories: [
      {
        id: 'cat-1',
        name: 'Campus Gate',
        slug: 'gate',
        icon_identifier: 'gate',
        description: null,
        display_order: 1,
        is_active: true,
        created_at: '2026-12-01T09:50:00Z',
        updated_at: '2026-12-01T09:50:00Z',
      },
      {
        id: 'cat-2',
        name: 'Academic Building',
        slug: 'academic',
        icon_identifier: 'building',
        description: null,
        display_order: 2,
        is_active: true,
        created_at: '2026-12-01T09:50:00Z',
        updated_at: '2026-12-01T09:50:00Z',
      },
    ],
    faculties: [],
    departments: [],
    locations: [
      makeCampusLocation(),
      makeCampusLocation({
        id: 'loc-ict',
        name: 'UAT ICT Centre',
        slug: 'uat-ict-centre',
        category_id: 'cat-2',
        category_name: 'Academic Building',
        category_slug: 'academic',
        latitude: 5.0565,
        longitude: 6.0865,
        alt_names: ['ICT Building'],
      }),
    ],
    campusBoundary: PUBLISHED_CAMPUS_BOUNDARY,
    communityBoundary: PUBLISHED_COMMUNITY_BOUNDARY,
    communityCurations: [],
    communityDiscoveryOperational: true,
    error: null,
    ...overrides,
  };
}

function makeChain(result: { data?: unknown; error?: unknown }) {
  const chain: Record<string, unknown> = {
    select: vi.fn(() => chain),
    insert: vi.fn(() => chain),
    update: vi.fn(() => chain),
    upsert: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    order: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    single: vi.fn(async () => result),
    maybeSingle: vi.fn(async () => result),
    then: (resolve: (val: unknown) => unknown) => Promise.resolve(result).then(resolve),
  };
  return chain;
}

function installGooglePlacesGlobal(options?: {
  searchByTextImpl?: (req: Record<string, unknown>) => Promise<{ places: unknown[] }>;
  searchNearbyImpl?: (req: Record<string, unknown>) => Promise<{ places: unknown[] }>;
  autocompleteImpl?: (req: Record<string, unknown>) => Promise<{ suggestions: unknown[] }>;
  importLibraryImpl?: (name: string) => Promise<unknown>;
  placeFetchFieldsImpl?: (place: Record<string, unknown>, opts: { fields: string[] }) => Promise<void>;
}) {
  const searchByText = vi.fn(
    options?.searchByTextImpl ??
      (async () => ({
        places: [
          {
            id: 'gp-lodge-1',
            displayName: 'University of Africa Staff Lodge',
            formattedAddress: 'Toru-Orua, Bayelsa State',
            location: { lat: () => 5.058, lng: () => 6.089 },
            primaryType: 'lodging',
            primaryTypeDisplayName: 'Lodging',
            types: ['lodging', 'point_of_interest'],
            googleMapsURI: 'https://maps.google.com/?cid=101',
            businessStatus: 'OPERATIONAL',
            attributions: [],
          },
          {
            id: 'gp-outside-1',
            displayName: 'Sagbama Distant Plaza',
            formattedAddress: 'Sagbama, Bayelsa State',
            location: { lat: () => 5.14, lng: () => 6.19 },
            primaryType: 'shopping_mall',
            types: ['shopping_mall'],
            googleMapsURI: 'https://maps.google.com/?cid=999',
          },
        ],
      })),
  );

  const searchNearby = vi.fn(
    options?.searchNearbyImpl ??
      (async () => ({
        places: [
          {
            id: 'gp-hezza-1',
            displayName: 'HEZZA',
            formattedAddress: 'Toru-Orua Community',
            location: { lat: () => 5.0595, lng: () => 6.0885 },
            primaryType: 'restaurant',
            primaryTypeDisplayName: 'Restaurant',
            types: ['restaurant', 'food'],
            googleMapsURI: 'https://maps.google.com/?cid=202',
          },
        ],
      })),
  );

  const fetchAutocompleteSuggestions = vi.fn(
    options?.autocompleteImpl ??
      (async () => ({
        suggestions: [
          {
            placePrediction: {
              placeId: 'gp-lodge-1',
              text: { toString: () => 'University of Africa Staff Lodge, Toru-Orua' },
              mainText: { text: 'University of Africa Staff Lodge' },
              secondaryText: { text: 'Toru-Orua, Bayelsa' },
              toPlace: () => ({
                id: 'gp-lodge-1',
                displayName: 'University of Africa Staff Lodge',
                location: { lat: () => 5.058, lng: () => 6.089 },
                primaryType: 'lodging',
                types: ['lodging'],
                fetchFields: vi.fn(async () => {}),
              }),
            },
          },
        ],
      })),
  );

  class MockPlace {
    id: string;
    displayName?: string;
    formattedAddress?: string;
    location?: { lat: () => number; lng: () => number };
    primaryType?: string;
    types?: string[];
    googleMapsURI?: string;
    photos?: unknown[];

    constructor(opts: { id: string }) {
      this.id = opts.id;
    }

    async fetchFields(opts: { fields: string[] }) {
      if (options?.placeFetchFieldsImpl) {
        await options.placeFetchFieldsImpl(this as unknown as Record<string, unknown>, opts);
        return;
      }
      if (this.id === 'gp-outside-direct') {
        this.displayName = 'Yenagoa Mall';
        this.location = { lat: () => 4.9267, lng: () => 6.2676 };
        this.primaryType = 'shopping_mall';
        this.types = ['shopping_mall'];
      } else {
        this.displayName = 'HEZZA';
        this.formattedAddress = 'Toru-Orua Community';
        this.location = { lat: () => 5.0595, lng: () => 6.0885 };
        this.primaryType = 'restaurant';
        this.types = ['restaurant'];
        this.googleMapsURI = 'https://maps.google.com/?cid=202';
        this.photos = [
          {
            getURI: () => 'https://lh3.googleusercontent.com/ephemeral-test-photo',
            authorAttributions: [
              { displayName: 'Community Photographer', uri: 'https://maps.google.com/contrib/1' },
            ],
          },
        ];
      }
    }

    static searchByText = searchByText;
    static searchNearby = searchNearby;
  }

  class MockSessionToken {}

  const placesLib = {
    Place: MockPlace,
    AutocompleteSuggestion: { fetchAutocompleteSuggestions },
    AutocompleteSessionToken: MockSessionToken,
  };

  const importLibrary = vi.fn(
    options?.importLibraryImpl ??
      (async (name: string) => {
        if (name === 'places') return placesLib;
        if (name === 'marker') return { AdvancedMarkerElement: vi.fn() };
        return {};
      }),
  );

  (window as unknown as { google: unknown }).google = {
    maps: {
      importLibrary,
      Map: vi.fn(),
      LatLngBounds: vi.fn(() => ({ extend: vi.fn() })),
      Polyline: vi.fn(() => ({ setMap: vi.fn() })),
      Polygon: vi.fn(() => ({ setMap: vi.fn() })),
      Circle: vi.fn(() => ({ setMap: vi.fn() })),
      places: placesLib,
    },
  };

  return { searchByText, searchNearby, fetchAutocompleteSuggestions, importLibrary };
}

describe('Phase 8A — Google Places Integration, Community Discovery & Coverage Governance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetGoogleMapsLoaderForTests();
    leafletMockState.createdMarkers.length = 0;
    envMockState.apiKey = '';
    envMockState.isConfigured = false;
    envMockState.hasRawKey = false;
    delete (window as unknown as { google?: unknown }).google;
    supabaseMocks.directoryReturn = makeDirectoryBundle();
    supabaseMocks.locationDetailReturn = {
      configured: true,
      location: makeCampusLocation({
        coverage_scope: 'community',
        name: 'HEZZA Guest Point',
        slug: 'hezza-guest-point',
      }),
      photos: [],
      entrances: [],
      subLocations: [],
      error: null,
    };
    supabaseMocks.getUser.mockResolvedValue({ data: { user: { id: 'admin-uid-1' } } });
    supabaseMocks.getSession.mockResolvedValue({ data: { session: { user: { id: 'admin-uid-1' } } } });
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (window as unknown as { google?: unknown }).google;
  });

  it('1. loads modern Places API (New) and performs bounded text & nearby discovery inside Toru-Orua polygon', async () => {
    envMockState.apiKey = 'AIzaSyTestValidPhase8AKey1234567890';
    envMockState.isConfigured = true;
    envMockState.hasRawKey = true;
    const spies = installGooglePlacesGlobal();

    const textRes = await searchCommunityPlacesByText('University of Africa Staff Lodge', {
      apiKey: envMockState.apiKey,
      boundary: PUBLISHED_COMMUNITY_BOUNDARY,
      campusLocations: [makeCampusLocation()],
    });

    expect(textRes.ok).toBe(true);
    expect(textRes.items).toHaveLength(1);
    expect(textRes.items[0].name).toBe('University of Africa Staff Lodge');
    expect(textRes.items[0].sourceLabel).toBe('Google Maps — Community Location');
    expect(textRes.excludedOutsideCount).toBe(1);
    expect(spies.searchByText).toHaveBeenCalledWith(
      expect.objectContaining({
        internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
        locationRestriction: expect.objectContaining({
          north: expect.any(Number),
          south: expect.any(Number),
          east: expect.any(Number),
          west: expect.any(Number),
        }),
      }),
    );

    const nearbyRes = await discoverNearbyCommunityPlaces('food', {
      apiKey: envMockState.apiKey,
      boundary: PUBLISHED_COMMUNITY_BOUNDARY,
      campusLocations: [makeCampusLocation()],
    });

    expect(nearbyRes.ok).toBe(true);
    expect(nearbyRes.items[0].name).toBe('HEZZA');
    expect(spies.searchNearby).toHaveBeenCalledWith(
      expect.objectContaining({
        internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
        includedPrimaryTypes: expect.arrayContaining(['restaurant']),
      }),
    );
  });

  it('2. reports unconfigured Google Maps key cleanly without crashing or breaking campus search', async () => {
    const res = await loadGooglePlacesLibrary('');
    expect(res.ok).toBe(false);
    expect(res.capability.status).toBe('unconfigured');
    expect(res.placesLib).toBeNull();
  });

  it('3. detects restricted/disabled Places API (New) and halts retries cleanly via circuit breaker', async () => {
    envMockState.apiKey = 'AIzaSyTestRestrictedKey1234567890';
    envMockState.isConfigured = true;
    envMockState.hasRawKey = true;
    const spies = installGooglePlacesGlobal({
      searchByTextImpl: async () => {
        throw new Error('Places API (New) has not been used in project or is disabled.');
      },
    });

    const first = await searchCommunityPlacesByText('HEZZA', {
      apiKey: envMockState.apiKey,
      boundary: PUBLISHED_COMMUNITY_BOUNDARY,
    });
    expect(first.ok).toBe(false);
    expect(first.capability.status).toBe('disabled_api');
    expect(spies.searchByText).toHaveBeenCalledTimes(1);

    // Subsequent request is halted by circuit breaker without hitting Google again
    const second = await searchCommunityPlacesByText('Staff Lodge', {
      apiKey: envMockState.apiKey,
      boundary: PUBLISHED_COMMUNITY_BOUNDARY,
    });
    expect(second.ok).toBe(false);
    expect(second.capability.status).toBe('disabled_api');
    expect(spies.searchByText).toHaveBeenCalledTimes(1);
  });

  it('4. rejects malformed API key format safely without injecting scripts', async () => {
    const res = await loadGooglePlacesLibrary('bad key with spaces $$$');
    expect(res.ok).toBe(false);
    expect(res.capability.status).toBe('permission_denied');
  });

  it('5. handles Google Places quota exhaustion cleanly without breaking verified UAT campus navigation', async () => {
    envMockState.apiKey = 'AIzaSyTestQuotaKey123456789012345';
    envMockState.isConfigured = true;
    envMockState.hasRawKey = true;
    installGooglePlacesGlobal({
      searchNearbyImpl: async () => {
        throw new Error('RESOURCE_EXHAUSTED: 429 quota exceeded');
      },
    });

    const res = await discoverNearbyCommunityPlaces('pharmacy', {
      apiKey: envMockState.apiKey,
      boundary: PUBLISHED_COMMUNITY_BOUNDARY,
    });
    expect(res.ok).toBe(false);
    expect(res.capability.status).toBe('quota_error');
  });

  it('6. blocks public community discovery when boundary is missing, draft, disabled, or global toggle is off', async () => {
    envMockState.apiKey = 'AIzaSyTestValidPhase8AKey1234567890';
    envMockState.isConfigured = true;
    installGooglePlacesGlobal();

    expect(isCommunityDiscoveryOperational(null, true)).toBe(false);
    expect(
      isCommunityDiscoveryOperational({ ...PUBLISHED_COMMUNITY_BOUNDARY, status: 'draft' }, true),
    ).toBe(false);
    expect(
      isCommunityDiscoveryOperational(
        { ...PUBLISHED_COMMUNITY_BOUNDARY, is_discovery_enabled: false },
        true,
      ),
    ).toBe(false);
    expect(isCommunityDiscoveryOperational(PUBLISHED_COMMUNITY_BOUNDARY, false)).toBe(false);

    const blocked = await searchCommunityPlacesByText('HEZZA', {
      apiKey: envMockState.apiKey,
      boundary: { ...PUBLISHED_COMMUNITY_BOUNDARY, status: 'draft' },
      globalDiscoveryEnabled: true,
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.blockedReason).toMatch(/disabled until a verified Toru-Orua/i);
  });

  it('7. rejects malformed, unclosed, Null Island, self-intersecting, and oversized polygons', async () => {
    // Unclosed polygon
    const unclosed = validateBoundaryPolygonGeoJson({
      type: 'Polygon',
      coordinates: [
        [
          [6.08, 5.05],
          [6.09, 5.05],
          [6.09, 5.06],
          [6.08, 5.06],
        ],
      ],
    });
    expect(unclosed.valid).toBe(false);

    // Self-intersecting bowtie polygon
    const bowtie = validateBoundaryPolygonGeoJson({
      type: 'Polygon',
      coordinates: [
        [
          [6.08, 5.05],
          [6.09, 5.06],
          [6.09, 5.05],
          [6.08, 5.06],
          [6.08, 5.05],
        ],
      ],
    });
    expect(bowtie.valid).toBe(false);

    // Null Island [0, 0]
    const nullIsland = validateBoundaryPolygonGeoJson({
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [0.01, 0],
          [0.01, 0.01],
          [0, 0],
        ],
      ],
    });
    expect(nullIsland.valid).toBe(false);

    // Oversized (> 1.5 deg span)
    const oversized = validateBoundaryPolygonGeoJson({
      type: 'Polygon',
      coordinates: [
        [
          [5.0, 4.0],
          [8.0, 4.0],
          [8.0, 7.0],
          [5.0, 7.0],
          [5.0, 4.0],
        ],
      ],
    });
    expect(oversized.valid).toBe(false);

    const saveAttempt = await saveCoverageBoundaryDraft({
      campusId: 'c-1',
      areaScope: 'community',
      boundaryName: 'Bad Bowtie',
      boundaryGeoJson: {
        type: 'Polygon',
        coordinates: [
          [
            [6.08, 5.05],
            [6.09, 5.06],
            [6.09, 5.05],
            [6.08, 5.06],
            [6.08, 5.05],
          ],
        ],
      },
    });
    expect(saveAttempt.ok).toBe(false);
    expect(supabaseMocks.from).not.toHaveBeenCalled();
  });

  it('8. accepts inside-polygon point & blocks direct ?placeId= / ?lat=&lng= URLs strictly outside community polygon', async () => {
    expect(isPointInsidePolygon(5.058, 6.089, SAMPLE_COMMUNITY_POLYGON)).toBe(true);
    expect(isPointInsidePolygon(4.9267, 6.2676, SAMPLE_COMMUNITY_POLYGON)).toBe(false);

    envMockState.apiKey = 'AIzaSyTestValidPhase8AKey1234567890';
    envMockState.isConfigured = true;
    installGooglePlacesGlobal();

    const insideDetails = await fetchCommunityPlaceDetails('gp-inside-1', {
      apiKey: envMockState.apiKey,
      boundary: PUBLISHED_COMMUNITY_BOUNDARY,
    });
    expect(insideDetails.ok).toBe(true);
    expect(insideDetails.outsideBoundaryBlocked).toBe(false);
    expect(insideDetails.place?.photos[0]?.uri).toContain('ephemeral-test-photo');

    const outsideDetails = await fetchCommunityPlaceDetails('gp-outside-direct', {
      apiKey: envMockState.apiKey,
      boundary: PUBLISHED_COMMUNITY_BOUNDARY,
    });
    expect(outsideDetails.ok).toBe(false);
    expect(outsideDetails.outsideBoundaryBlocked).toBe(true);
    expect(outsideDetails.place).toBeNull();
  });

  it('9. prioritizes verified UAT campus/community records and deduplicates matching Google Places', () => {
    const campusLoc = makeCampusLocation({
      name: 'University of Africa ICT Centre',
      latitude: 5.0565,
      longitude: 6.0865,
    });

    const dupMatch = isDuplicateOfCampusRecord(
      {
        placeId: 'gp-ict-dup',
        name: 'UAT ICT Centre',
        formattedAddress: 'Toru-Orua',
        latitude: 5.0566,
        longitude: 6.08655,
        primaryType: 'university',
        primaryTypeLabel: 'University',
        types: ['university'],
        aroundCategory: 'university_facilities',
        googleMapsUri: null,
        businessStatus: null,
        attributions: [],
        photos: [],
        insideApprovedBoundary: true,
        sourceLabel: 'Google Maps — Community Location',
        curation: null,
      },
      [campusLoc],
    );

    expect(dupMatch?.id).toBe(campusLoc.id);
  });

  it('10. enforces debounced search, AutocompleteSessionToken, and skips Google Places when On Campus scope is active', async () => {
    envMockState.apiKey = 'AIzaSyTestValidPhase8AKey1234567890';
    envMockState.isConfigured = true;
    const spies = installGooglePlacesGlobal();

    const autoRes = await autocompleteCommunityPlaces('Staff Lodge', {
      apiKey: envMockState.apiKey,
      boundary: PUBLISHED_COMMUNITY_BOUNDARY,
      sessionToken: { token: 'mock' },
    });
    expect(autoRes.ok).toBe(true);
    expect(autoRes.items[0].primaryText).toBe('University of Africa Staff Lodge');
    expect(spies.fetchAutocompleteSuggestions).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionToken: { token: 'mock' },
        internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
      }),
    );

    // Render PublicMapPage and switch scope to 'On Campus' before searching
    render(
      <MemoryRouter initialEntries={['/map']}>
        <PublicMapPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'All Places' })).toBeInTheDocument();
    });

    // Switch to 'On Campus'
    fireEvent.click(screen.getByRole('tab', { name: 'On Campus' }));
    const searchBox = screen.getByRole('searchbox', {
      name: /Search UAT campus and Toru-Orua community/i,
    });
    fireEvent.change(searchBox, { target: { value: 'Staff Lodge' } });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 320));
    });

    // On Campus scope MUST NOT query Google Places
    expect(spies.searchByText).not.toHaveBeenCalled();

    // Switch to 'Around Campus' and verify Google Places executes
    fireEvent.click(screen.getByRole('tab', { name: 'Around Campus' }));
    await waitFor(() => {
      expect(spies.searchByText).toHaveBeenCalled();
    });
  });

  it('11. exercises full boundary draft -> verify -> publish -> disable -> restore lifecycle & ToS-compliant curation', async () => {
    supabaseMocks.from.mockImplementation((table: string) => {
      if (table === 'coverage_boundaries') {
        return makeChain({ data: PUBLISHED_COMMUNITY_BOUNDARY, error: null });
      }
      if (table === 'community_place_curations') {
        return makeChain({
          data: {
            id: 'cur-1',
            campus_id: 'c-1',
            google_place_id: 'gp-lodge-1',
            display_label: 'University of Africa Staff Lodge',
            curation_status: 'featured',
            is_verified_by_uat: true,
            admin_notes: 'Verified staff lodging within Toru-Orua.',
            accuracy_flag: 'none',
            flag_details: null,
            duplicate_campus_location_id: null,
          },
          error: null,
        });
      }
      if (table === 'campus_locations') {
        return makeChain({
          data: { id: 'loc-manual-comm', name: 'Toru-Orua Health Post', slug: 'toru-orua-health-post' },
          error: null,
        });
      }
      return makeChain({ data: null, error: null });
    });

    supabaseMocks.rpc.mockResolvedValue({ data: PUBLISHED_COMMUNITY_BOUNDARY, error: null });

    const draftRes = await saveCoverageBoundaryDraft({
      campusId: 'c-1',
      areaScope: 'community',
      boundaryName: 'Toru-Orua Community Operational Area',
      boundaryGeoJson: SAMPLE_COMMUNITY_POLYGON,
      existingBoundaries: [],
    });
    expect(draftRes.ok).toBe(true);

    const verifyRes = await verifyCoverageBoundary('bnd-comm-1', 'Checked polygon closure');
    expect(verifyRes.ok).toBe(true);

    const pubRes = await publishCoverageBoundary('bnd-comm-1', true);
    expect(pubRes.ok).toBe(true);
    expect(supabaseMocks.rpc).toHaveBeenCalledWith('publish_coverage_boundary', {
      p_boundary_id: 'bnd-comm-1',
      p_enable_discovery: true,
    });

    const disableRes = await disableCommunityDiscoveryForCampus('c-1');
    expect(disableRes.ok).toBe(true);

    const restoreRes = await restoreLastValidCoverageBoundary('c-1', 'community');
    expect(restoreRes.ok).toBe(true);
    expect(supabaseMocks.rpc).toHaveBeenCalledWith('restore_last_valid_coverage_boundary', {
      p_campus_id: 'c-1',
      p_area_scope: 'community',
    });

    const curationRes = await upsertCommunityPlaceCuration({
      campusId: 'c-1',
      googlePlaceId: 'gp-lodge-1',
      displayLabel: 'University of Africa Staff Lodge',
      curationStatus: 'featured',
      isVerifiedByUat: true,
      adminNotes: 'Verified staff lodging within Toru-Orua.',
      accuracyFlag: 'none',
    });
    expect(curationRes.ok).toBe(true);

    // Reject manual community place outside approved polygon
    const outsideManual = await createManualCommunityLocation({
      campusId: 'c-1',
      categoryId: 'cat-1',
      name: 'Far Outside Store',
      latitude: 4.9267,
      longitude: 6.2676,
      communityBoundaryGeoJson: SAMPLE_COMMUNITY_POLYGON,
    });
    expect(outsideManual.ok).toBe(false);

    // Accept manual community place inside approved polygon
    const insideManual = await createManualCommunityLocation({
      campusId: 'c-1',
      categoryId: 'cat-1',
      name: 'Toru-Orua Health Post',
      latitude: 5.058,
      longitude: 6.089,
      communityBoundaryGeoJson: SAMPLE_COMMUNITY_POLYGON,
      publishImmediately: true,
    });
    expect(insideManual.ok).toBe(true);
  });

  it('12. enforces Leaflet/OSM presentation separation & Vite PWA Workbox NetworkOnly exclusion for Places API', () => {
    render(
      <LeafletMapCanvas
        centerLat={5.055}
        centerLng={6.085}
        markers={[
          {
            id: 'uat-1',
            name: 'UAT Main Gate',
            latitude: 5.0545,
            longitude: 6.0845,
            sourceProvider: 'uat',
          },
          {
            id: 'gp-1',
            name: 'HEZZA',
            latitude: 5.0595,
            longitude: 6.0885,
            sourceProvider: 'google_places',
          },
        ]}
      />,
    );

    expect(leafletMockState.createdMarkers).toHaveLength(1);
    expect(leafletMockState.createdMarkers[0].tooltip).toBe('UAT Main Gate');

    const viteConfigText = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf8');
    const googleMatch = viteConfigText.match(
      /urlPattern:\s*(\/\^https:\\\/\\\/\(\?:maps\\\.googleapis[\s\S]*?\/i)/,
    );
    expect(googleMatch).not.toBeNull();
    // eslint-disable-next-line no-new-func
    const regex = new Function(`return ${googleMatch![1]};`)() as RegExp;
    expect(regex.test('https://places.googleapis.com/v1/places:searchText')).toBe(true);
    expect(viteConfigText).toContain("handler: 'NetworkOnly'");
  });

  it('13. renders explicit UAT source labels on ExploreDirectoryPage and LocationDetailPage', async () => {
    supabaseMocks.directoryReturn = makeDirectoryBundle({
      locations: [
        makeCampusLocation({ name: 'UAT Senate Building', coverage_scope: 'campus' }),
        makeCampusLocation({
          id: 'loc-comm-1',
          name: 'HEZZA Guest Point',
          slug: 'hezza-guest-point',
          coverage_scope: 'community',
        }),
      ],
    });

    render(
      <MemoryRouter initialEntries={['/explore']}>
        <Routes>
          <Route path="/explore" element={<ExploreDirectoryPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('UAT Navigate — Verified Campus Location')).toBeInTheDocument();
      expect(screen.getByText('UAT Navigate — Verified Community Location')).toBeInTheDocument();
    });

    render(
      <MemoryRouter initialEntries={['/location/hezza-guest-point']}>
        <Routes>
          <Route path="/location/:slug" element={<LocationDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getAllByText('UAT Navigate — Verified Community Location').length,
      ).toBeGreaterThanOrEqual(1);
    });
  });

  it('14. renders all 10 Around Campus category chips and blocks out-of-area ?lat=&lng= shared URL on PublicMapPage', async () => {
    render(
      <MemoryRouter initialEntries={['/map?lat=4.9267&lng=6.2676']}>
        <PublicMapPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Shared coordinate link lies outside the approved Toru-Orua coverage boundary/i),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Around Campus' }));

    // Ensure all 10 Around Campus discovery categories (plus All) render as buttons
    for (const cat of AROUND_CAMPUS_CATEGORIES) {
      expect(screen.getByRole('button', { name: cat.label })).toBeInTheDocument();
    }
  });

  it('15. renders AdminCommunityPlacesPage with operational boundary disclaimer and moderation tabs', async () => {
    supabaseMocks.from.mockImplementation((table: string) => {
      if (table === 'campuses') {
        return makeChain({
          data: [makeDirectoryBundle().campus],
          error: null,
        });
      }
      if (table === 'application_settings') {
        return makeChain({
          data: { id: 'set-1', campus_id: 'c-1', community_discovery_enabled: true },
          error: null,
        });
      }
      if (table === 'coverage_boundaries') {
        return makeChain({ data: [PUBLISHED_COMMUNITY_BOUNDARY], error: null });
      }
      if (table === 'community_place_curations') {
        return makeChain({ data: [], error: null });
      }
      if (table === 'location_categories') {
        return makeChain({ data: makeDirectoryBundle().categories, error: null });
      }
      if (table === 'campus_locations') {
        return makeChain({ data: [], error: null });
      }
      return makeChain({ data: [], error: null });
    });

    render(
      <MemoryRouter initialEntries={['/admin-nav/community-places']}>
        <AdminCommunityPlacesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /Community Places & Coverage Boundaries/i }),
      ).toBeInTheDocument();
    });

    expect(screen.getAllByText(COMMUNITY_BOUNDARY_DISCLAIMER).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('tab', { name: /Coverage Boundaries/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Places Moderation/i })).toBeInTheDocument();
  });
});
