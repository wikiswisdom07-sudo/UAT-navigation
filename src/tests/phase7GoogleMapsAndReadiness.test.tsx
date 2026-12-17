import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const envMockState = vi.hoisted(() => ({
  apiKey: '',
  isConfigured: false,
  hasRawKey: false,
  mapId: 'DEMO_MAP_ID',
}));

const supabaseMocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getAal: vi.fn(),
  listFactors: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  storageFrom: vi.fn(),
  bundleReturn: null as unknown,
  geoQualityReturn: {
    preferredMaxMeters: 10,
    cautionMaxMeters: 25,
    walkingSpeedMps: 1.35,
    networkToleranceMeters: 35,
    arrivalRadiusMeters: 18,
  },
}));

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

vi.mock('../lib/services/campusDataService', async () => {
  const actual = await vi.importActual<typeof import('../lib/services/campusDataService')>(
    '../lib/services/campusDataService',
  );
  return {
    ...actual,
    fetchPublicCampusBundle: vi.fn(async () => supabaseMocks.bundleReturn),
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
          id: 'n-sci',
          campusId: 'c-1',
          locationId: 'loc-sci',
          entranceId: null,
          nodeType: 'entrance',
          name: 'Faculty of Science Node',
          latitude: 5.0555,
          longitude: 6.0855,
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
          toNodeId: 'n-sci',
          edgeName: 'Central Spine Walkway',
          pathCoords: [
            { latitude: 5.0545, longitude: 6.0845 },
            { latitude: 5.0555, longitude: 6.0855 },
          ],
          distanceMeters: 155,
          estimatedCostSeconds: 115,
          directionality: 'bidirectional',
          isPedestrianAccessible: true,
          isStepFree: true,
          isCovered: false,
          surfaceType: 'paved',
          isClosed: false,
          verificationStatus: 'verified',
          publicationStatus: 'published',
        },
      ],
      entrances: [],
      activeClosures: [],
      activeClosedEdgeIds: new Set<string>(),
      error: null,
    })),
    fetchPublicDirectory: vi.fn(async () => supabaseMocks.bundleReturn),
    fetchActiveGpsQualitySettings: vi.fn(async () => supabaseMocks.geoQualityReturn),
  };
});

vi.mock('../context/AdminAuthContext', () => ({
  useAdminAuth: () => ({
    user: { id: 'admin-uid-1', email: 'wikistech07@gmail.com' },
    membership: {
      id: 'mem-1',
      user_id: 'admin-uid-1',
      email: 'wikistech07@gmail.com',
      full_name: 'UAT Super Administrator',
      role: 'super_admin',
      is_active: true,
    },
    signOut: vi.fn(),
  }),
}));

vi.mock('../lib/media/imageProcessor', () => ({
  buildUniquePhotoPath: vi.fn((locId: string, ext: string) => `locations/${locId}/photo-uniq.${ext}`),
  buildUniqueSiteMediaPath: vi.fn((slot: string, ext: string) => `site-media/${slot}/media-uniq.${ext}`),
  validateAndStripExifImage: vi.fn(async () => ({
    blob: new Blob(['img'], { type: 'image/webp' }),
    extension: 'webp',
    mimeType: 'image/webp',
    width: 800,
    height: 600,
  })),
}));

import { isValidGoogleMapsApiKey } from '../config/env';
import { CampusMapProviderCanvas } from '../components/map/CampusMapProviderCanvas';
import {
  getGoogleMapsLoaderState,
  loadGoogleMapsApi,
  probeGoogleMapsAvailability,
  resetGoogleMapsLoaderForTests,
} from '../lib/map/googleMapsLoader';
import { useGeolocationTracker } from '../lib/hooks/useGeolocationTracker';
import {
  deletePhotoAdmin,
  publishCampusPhotoAdmin,
  uploadCampusPhotoAdmin,
} from '../lib/services/adminDataService';
import { splitNavigationEdgeAtJunctionAdmin } from '../lib/services/fieldSurveyService';
import { runSupabaseConnectionDiagnostics } from '../lib/supabase/client';
import { AdminSettingsPage } from '../pages/admin/AdminSettingsPage';
import { PublicMapPage } from '../pages/public/PublicMapPage';
import { AdminFieldSurveyRecorderPage } from '../pages/admin/AdminFieldSurveyRecorderPage';

function makeChain(result: { data: unknown; error: unknown }) {
  const chain: Record<string, unknown> = {};
  const methods = [
    'select',
    'insert',
    'update',
    'delete',
    'upsert',
    'eq',
    'neq',
    'in',
    'order',
    'limit',
    'gt',
  ];
  for (const method of methods) {
    chain[method] = vi.fn(() => chain);
  }
  chain.maybeSingle = vi.fn().mockResolvedValue(result);
  chain.single = vi.fn().mockResolvedValue(result);
  chain.then = (resolve: (val: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return chain;
}

function installGoogleMapsMockGlobal() {
  const mapInstances: Array<{
    setMapTypeId: ReturnType<typeof vi.fn>;
    setCenter: ReturnType<typeof vi.fn>;
    setZoom: ReturnType<typeof vi.fn>;
    setHeading: ReturnType<typeof vi.fn>;
    setTilt: ReturnType<typeof vi.fn>;
    fitBounds: ReturnType<typeof vi.fn>;
    addListener: ReturnType<typeof vi.fn>;
    opts: Record<string, unknown>;
  }> = [];

  const MapCtor = vi.fn(function (
    _el: HTMLElement,
    opts: Record<string, unknown>,
  ) {
    const inst = {
      opts,
      setMapTypeId: vi.fn(),
      setCenter: vi.fn(),
      panTo: vi.fn(),
      setZoom: vi.fn(),
      getZoom: vi.fn(() => 16),
      getCenter: vi.fn(() => ({ lat: () => 5.055, lng: () => 6.085 })),
      setHeading: vi.fn(),
      setTilt: vi.fn(),
      fitBounds: vi.fn(),
      addListener: vi.fn(() => ({ remove: vi.fn() })),
    };
    mapInstances.push(inst);
    return inst;
  });

  const AdvancedMarkerCtor = vi.fn(function (opts: Record<string, unknown>) {
    return {
      ...opts,
      addListener: vi.fn(() => ({ remove: vi.fn() })),
    };
  });

  const PolylineCtor = vi.fn(function () {
    return { setMap: vi.fn() };
  });

  const PolygonCtor = vi.fn(function () {
    return { setMap: vi.fn() };
  });

  const CircleCtor = vi.fn(function () {
    return { setMap: vi.fn() };
  });

  const LatLngBoundsCtor = vi.fn(function () {
    return { extend: vi.fn() };
  });

  (window as unknown as { google?: unknown }).google = {
    maps: {
      importLibrary: vi.fn(async (lib: string) => {
        if (lib === 'marker') {
          return { AdvancedMarkerElement: AdvancedMarkerCtor };
        }
        return { Map: MapCtor };
      }),
      event: {
        removeListener: vi.fn(),
      },
      Map: MapCtor,
      LatLngBounds: LatLngBoundsCtor,
      Polyline: PolylineCtor,
      Polygon: PolygonCtor,
      Circle: CircleCtor,
      marker: {
        AdvancedMarkerElement: AdvancedMarkerCtor,
      },
    },
  };

  return {
    mapInstances,
    MapCtor,
    AdvancedMarkerCtor,
    PolylineCtor,
    PolygonCtor,
    CircleCtor,
  };
}

describe('Phase 7 — Google Maps Activation, 6 Views, Atomic Graph Split & Readiness', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.setItem('uat_nav_public_tour_completed_v1', 'true');
    resetGoogleMapsLoaderForTests();
    document
      .querySelectorAll('script[data-uat-gmaps-loader="true"], script[src*="maps.googleapis.com"]')
      .forEach((node) => node.remove());
    delete (window as unknown as { google?: unknown }).google;

    envMockState.apiKey = '';
    envMockState.isConfigured = false;
    envMockState.hasRawKey = false;

    supabaseMocks.getSession.mockResolvedValue({
      data: { session: { user: { id: 'admin-uid-1', email: 'wikistech07@gmail.com' } } },
      error: null,
    });
    supabaseMocks.getAal.mockResolvedValue({
      data: { currentLevel: 'aal1' },
      error: null,
    });
    supabaseMocks.listFactors.mockResolvedValue({
      data: { totp: [] },
      error: null,
    });

    supabaseMocks.bundleReturn = {
      configured: true,
      error: null,
      campus: {
        id: 'c-1',
        name: 'UAT Main Campus',
        address: 'Toru-Orua, Bayelsa State',
        description: null,
        center_lat: 5.055,
        center_lng: 6.085,
        boundary_geojson: null,
      },
      settings: {
        id: 1,
        public_app_name: 'UAT Navigate',
        landing_tagline: 'Your Campus. Your Direction.',
        public_contact_email: null,
        verified_map_center_lat: 5.055,
        verified_map_center_lng: 6.085,
        default_zoom: 16,
        enabled_map_providers: [
          'leaflet_osm',
          'campus_only',
          'google_roadmap',
          'google_satellite',
          'google_hybrid',
          'google_terrain',
        ],
        gps_preferred_max_meters: 10,
        gps_caution_max_meters: 25,
        walking_speed_mps: 1.35,
        network_match_tolerance_meters: 35,
        arrival_radius_meters: 18,
      },
      categories: [],
      faculties: [],
      departments: [],
      locations: [
        {
          id: 'loc-gate',
          name: 'UAT Main Gate',
          slug: 'main-gate',
          category_id: 'cat-1',
          category_name: 'University Gates',
          category_slug: 'university-gates',
          faculty_name: null,
          department_name: null,
          short_code: 'GATE',
          description: 'University entrance gate',
          latitude: 5.0545,
          longitude: 6.0845,
          footprint_geojson: null,
          entrance_instructions: 'Main security checkpoint',
          primary_photo_url: null,
          primary_photo_alt: null,
          entrances: [],
          photos: [],
        },
        {
          id: 'loc-sci',
          name: 'Faculty of Science',
          slug: 'faculty-of-science',
          category_id: 'cat-2',
          category_name: 'Academic Buildings',
          category_slug: 'academic-buildings',
          faculty_name: 'Science',
          department_name: 'Computer Science',
          short_code: 'FOS',
          description: 'Science lecture and lab complex',
          latitude: 5.0555,
          longitude: 6.0855,
          footprint_geojson: null,
          entrance_instructions: 'Enter via east portico',
          primary_photo_url: null,
          primary_photo_alt: null,
          entrances: [],
          photos: [],
        },
      ],
      mediaAssets: [],
      navigationNodes: [
        {
          id: 'n-gate',
          campus_id: 'c-1',
          location_id: 'loc-gate',
          entrance_id: null,
          node_type: 'entrance',
          name: 'Main Gate Node',
          latitude: 5.0545,
          longitude: 6.0845,
          is_step_free: true,
        },
        {
          id: 'n-sci',
          campus_id: 'c-1',
          location_id: 'loc-sci',
          entrance_id: null,
          node_type: 'entrance',
          name: 'Faculty of Science Node',
          latitude: 5.0555,
          longitude: 6.0855,
          is_step_free: true,
        },
      ],
      navigationEdges: [
        {
          id: 'e-1',
          campus_id: 'c-1',
          from_node_id: 'n-gate',
          to_node_id: 'n-sci',
          edge_name: 'Central Spine Walkway',
          path_geojson: {
            type: 'LineString',
            coordinates: [
              [6.0845, 5.0545],
              [6.0855, 5.0555],
            ],
          },
          distance_meters: 155,
          estimated_cost_seconds: 115,
          directionality: 'bidirectional',
          is_pedestrian_accessible: true,
          is_step_free: true,
          is_covered: false,
          surface_type: 'paved',
          is_closed: false,
        },
      ],
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (window as unknown as { gm_authFailure?: () => void }).gm_authFailure;
  });

  it('1. validates optional Google Maps key formatting and rejects whitespace or placeholder values', () => {
    expect(isValidGoogleMapsApiKey('')).toBe(false);
    expect(isValidGoogleMapsApiKey('   ')).toBe(false);
    expect(isValidGoogleMapsApiKey('YOUR_GOOGLE_MAPS_API_KEY')).toBe(false);
    expect(isValidGoogleMapsApiKey('AIzaSy with spaces inside 123456')).toBe(false);
    expect(isValidGoogleMapsApiKey('AIzaSyValidTestToken_1234567890')).toBe(true);
  });

  it('2. leaves Google Maps disabled cleanly with zero script injection when key is unset', async () => {
    envMockState.apiKey = '';
    envMockState.isConfigured = false;
    envMockState.hasRawKey = false;

    render(
      <CampusMapProviderCanvas
        verifiedCenter={{ lat: 5.055, lng: 6.085 }}
        markers={[
          {
            id: 'loc-1',
            name: 'Main Gate',
            latitude: 5.0545,
            longitude: 6.0845,
          },
        ]}
      />,
    );

    expect(
      document.querySelectorAll('script[src*="maps.googleapis.com"]'),
    ).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: /Layers/i }));

    expect(screen.getByRole('button', { name: /Standard Map/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Campus Only/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Google Roadmap/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Satellite/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Hybrid/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Terrain/i })).toBeDisabled();

    const probe = await probeGoogleMapsAvailability('');
    expect(probe.status).toBe('unconfigured');
    expect(document.querySelectorAll('script[src*="maps.googleapis.com"]')).toHaveLength(0);
  });

  it('3. lazily loads Google Maps once and switches all 4 Google views on a single Map instance', async () => {
    envMockState.apiKey = 'AIzaSyValidTestToken_1234567890';
    envMockState.isConfigured = true;
    envMockState.hasRawKey = true;

    const gMock = installGoogleMapsMockGlobal();

    render(
      <CampusMapProviderCanvas
        verifiedCenter={{ lat: 5.055, lng: 6.085 }}
        markers={[
          { id: 'loc-1', name: 'Main Gate', latitude: 5.0545, longitude: 6.0845 },
          { id: 'loc-2', name: 'Faculty of Science', latitude: 5.0555, longitude: 6.0855 },
        ]}
        polylines={[
          {
            id: 'route-1',
            coords: [
              { latitude: 5.0545, longitude: 6.0845 },
              { latitude: 5.0555, longitude: 6.0855 },
            ],
            color: '#205A3E',
          },
        ]}
        userLocation={{ latitude: 5.0546, longitude: 6.0846, accuracyMeters: 8 }}
      />,
    );

    // Zero Google scripts injected while on default Standard Map (OSM)
    expect(document.querySelectorAll('script[src*="maps.googleapis.com"]')).toHaveLength(0);

    // Switch to Campus Only -> still zero Google scripts
    fireEvent.click(screen.getByRole('button', { name: /Layers/i }));
    fireEvent.click(screen.getByRole('button', { name: /Campus Only/i }));
    expect(document.querySelectorAll('script[src*="maps.googleapis.com"]')).toHaveLength(0);

    // Activate Google Roadmap
    fireEvent.click(screen.getByRole('button', { name: /Layers/i }));
    fireEvent.click(screen.getByRole('button', { name: /Google Roadmap/i }));

    await waitFor(() => {
      expect(gMock.MapCtor).toHaveBeenCalledTimes(1);
    });

    expect(gMock.mapInstances[0].opts.internalUsageAttributionIds).toEqual([
      'gmp_mcp_codeassist_v1_aistudio',
    ]);
    expect(gMock.AdvancedMarkerCtor).toHaveBeenCalled();
    expect(gMock.PolylineCtor).toHaveBeenCalled();
    expect(gMock.CircleCtor).toHaveBeenCalled();

    // Switch between Satellite, Hybrid, Terrain without recreating Map instance
    fireEvent.click(screen.getByRole('button', { name: /Layers/i }));
    fireEvent.click(screen.getByRole('button', { name: /Satellite.*Aerial imagery/i }));
    await waitFor(() => {
      expect(gMock.mapInstances[0].setMapTypeId).toHaveBeenCalledWith('satellite');
    });

    fireEvent.click(screen.getByRole('button', { name: /Layers/i }));
    fireEvent.click(screen.getByRole('button', { name: /Hybrid.*Satellite \+ street labels/i }));
    await waitFor(() => {
      expect(gMock.mapInstances[0].setMapTypeId).toHaveBeenCalledWith('hybrid');
    });

    fireEvent.click(screen.getByRole('button', { name: /Layers/i }));
    fireEvent.click(screen.getByRole('button', { name: /Terrain.*Physical relief/i }));
    await waitFor(() => {
      expect(gMock.mapInstances[0].setMapTypeId).toHaveBeenCalledWith('terrain');
    });

    // Crucial: Single Map instance reused across all 4 Google views (no extra paid loads)
    expect(gMock.MapCtor).toHaveBeenCalledTimes(1);
  });

  it('4. handles gm_authFailure and OverQuotaMapError by reverting to OSM without leaking API keys', async () => {
    const secretLikeKey = 'AIzaSySecretKeyShouldNeverAppearInUi999';
    envMockState.apiKey = secretLikeKey;
    envMockState.isConfigured = true;
    envMockState.hasRawKey = true;

    const gMock = installGoogleMapsMockGlobal();

    render(
      <CampusMapProviderCanvas
        verifiedCenter={{ lat: 5.055, lng: 6.085 }}
        markers={[{ id: 'loc-1', name: 'Main Gate', latitude: 5.0545, longitude: 6.0845 }]}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Layers/i }));
    fireEvent.click(screen.getByRole('button', { name: /Satellite.*Aerial imagery/i }));

    await waitFor(() => {
      expect(gMock.MapCtor).toHaveBeenCalledTimes(1);
    });

    // Simulate async Google Maps key/referrer rejection
    act(() => {
      (window as unknown as { gm_authFailure?: () => void }).gm_authFailure?.();
    });

    await waitFor(() => {
      expect(
        screen.getByText(/falling back to Standard OpenStreetMap/i),
      ).toBeInTheDocument();
    });

    expect(document.body.textContent).not.toContain(secretLikeKey);
    expect(getGoogleMapsLoaderState().status).toBe('auth_error');

    // Also test quota error detection via console observer without key leakage
    resetGoogleMapsLoaderForTests();
    await loadGoogleMapsApi(secretLikeKey);
    console.error('Google Maps JavaScript API error: OverQuotaMapError');
    expect(getGoogleMapsLoaderState().status).toBe('quota_error');
    expect(getGoogleMapsLoaderState().message).not.toContain(secretLikeKey);
  });

  it('5. preserves active walking route and navigation state across map layer switches on PublicMapPage', async () => {
    envMockState.apiKey = 'AIzaSyValidTestToken_1234567890';
    envMockState.isConfigured = true;
    envMockState.hasRawKey = true;
    const gMock = installGoogleMapsMockGlobal();

    render(
      <MemoryRouter>
        <PublicMapPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Open walking directions/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Open walking directions/i }));
    await screen.findByRole('heading', { name: 'Walking Directions' });
    fireEvent.click(screen.getByRole('button', { name: 'Another Place' }));
    fireEvent.change(screen.getByLabelText(/Choose starting place/i), {
      target: { value: 'loc-gate' },
    });

    const destSelect = screen.getByLabelText(/Choose destination place/i);
    fireEvent.change(destSelect, { target: { value: 'loc-sci' } });

    fireEvent.click(screen.getByRole('button', { name: /Get Walking Directions/i }));

    await waitFor(() => {
      expect(screen.getByText(/^155 m$/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Start Navigation/i })).toBeInTheDocument();
    });

    // Switch across Campus Only -> Google Roadmap -> Google Hybrid mid-navigation
    fireEvent.click(screen.getByRole('button', { name: /Map layers/i }));
    fireEvent.click(screen.getByRole('button', { name: /Campus Only/i }));
    expect(screen.getByText(/^155 m$/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Map layers/i }));
    fireEvent.click(screen.getByRole('button', { name: /Google Roadmap/i }));

    await waitFor(() => {
      expect(gMock.MapCtor).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText(/^155 m$/i)).toBeInTheDocument();
  });

  it('6. supports switching map layers in AdminFieldSurveyRecorderPage without resetting active GPS watching', async () => {
    envMockState.apiKey = 'AIzaSyValidTestToken_1234567890';
    envMockState.isConfigured = true;
    envMockState.hasRawKey = true;
    const gMock = installGoogleMapsMockGlobal();

    const watchPosition = vi.fn(() => 42);
    const clearWatch = vi.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        watchPosition,
        clearWatch,
        getCurrentPosition: vi.fn((ok: PositionCallback) =>
          ok({
            coords: {
              latitude: 5.055,
              longitude: 6.085,
              accuracy: 7,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: 1.1,
            },
            timestamp: Date.now(),
          } as GeolocationPosition),
        ),
      },
    });

    supabaseMocks.from.mockImplementation((table: string) => {
      if (table === 'campuses') {
        return makeChain({
          data: { id: 'c-1', name: 'UAT Main Campus', center_lat: 5.055, center_lng: 6.085 },
          error: null,
        });
      }
      if (table === 'campus_locations') {
        return makeChain({ data: [], error: null });
      }
      if (table === 'survey_sessions') {
        return makeChain({ data: [], error: null });
      }
      return makeChain({ data: [], error: null });
    });

    render(
      <MemoryRouter>
        <AdminFieldSurveyRecorderPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Field Map View/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Satellite' })).toBeEnabled();
    });

    const initialWatchCalls = watchPosition.mock.calls.length;

    // Switch field map view to Satellite
    fireEvent.click(screen.getByRole('button', { name: 'Satellite' }));
    await waitFor(() => {
      expect(gMock.MapCtor).toHaveBeenCalledTimes(1);
    });

    // Switching map view does not restart GPS watcher
    expect(watchPosition.mock.calls.length).toBe(initialWatchCalls);
  });

  it('7. cleans up GPS watchers on unmount and flags stale GPS readings (>30s)', () => {
    let capturedSuccess: PositionCallback | null = null;
    const watchPosition = vi.fn((ok: PositionCallback) => {
      capturedSuccess = ok;
      return 99;
    });
    const clearWatch = vi.fn();

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        watchPosition,
        clearWatch,
        getCurrentPosition: vi.fn(),
      },
    });

    const { result, unmount } = renderHook(() => useGeolocationTracker());

    act(() => {
      result.current.startWatching(() => {});
      result.current.startWatching(() => {});
    });

    // Restarting watcher replaces the previous watcher via clearWatch (never leaks duplicate watchers)
    expect(watchPosition).toHaveBeenCalledTimes(2);
    expect(clearWatch).toHaveBeenCalledTimes(1);

    act(() => {
      capturedSuccess?.({
        coords: {
          latitude: 5.055,
          longitude: 6.085,
          accuracy: 8,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: 0.4,
        },
        timestamp: Date.now() - 45_000,
      } as GeolocationPosition);
    });

    expect(result.current.softWarning).toMatch(/older than 30 seconds/i);

    unmount();
    expect(clearWatch).toHaveBeenCalledTimes(2);
    expect(clearWatch).toHaveBeenLastCalledWith(99);
  });

  it('8. cleans up draft upload on DB insert failure and published copy on DB update failure', async () => {
    const uploadFn = vi.fn().mockResolvedValue({ error: null });
    const removeFn = vi.fn().mockResolvedValue({ error: null });
    const downloadFn = vi.fn().mockResolvedValue({
      data: new Blob(['img'], { type: 'image/webp' }),
      error: null,
    });

    supabaseMocks.storageFrom.mockReturnValue({
      upload: uploadFn,
      remove: removeFn,
      download: downloadFn,
    });

    supabaseMocks.from.mockImplementation((table: string) => {
      if (table === 'location_photos') {
        return makeChain({
          data: null,
          error: { code: '42501', message: 'permission denied for table location_photos' },
        });
      }
      return makeChain({ data: null, error: null });
    });

    const fakeFile = new File(['abc'], 'gate.webp', { type: 'image/webp' });
    await expect(
      uploadCampusPhotoAdmin({
        file: fakeFile,
        locationId: 'loc-gate',
        caption: 'Gate view',
        altText: 'University main gate',
        photoType: 'entrance',
        photographerOrSource: 'Admin',
        usageAuthorization: 'Official UAT',
        uploadedBy: 'admin-uid-1',
      }),
    ).rejects.toThrow();

    expect(removeFn).toHaveBeenCalledTimes(1);

    // Publish rollback when DB status update fails after copying to published bucket
    removeFn.mockClear();
    await expect(
      publishCampusPhotoAdmin({
        id: 'photo-1',
        location_id: 'loc-gate',
        storage_bucket: 'campus-photos-draft',
        storage_path: 'locations/loc-gate/test.webp',
        caption: null,
        alt_text: 'Gate',
        photo_type: 'entrance',
        photographer_or_source: null,
        usage_authorization: null,
        is_primary: false,
        display_order: 0,
        publication_status: 'draft',
        uploaded_by: 'admin-uid-1',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
    ).rejects.toThrow();

    expect(removeFn).toHaveBeenCalledWith(['locations/loc-gate/test.webp']);

    // Clean delete propagates cleanly
    supabaseMocks.from.mockImplementation(() => makeChain({ data: null, error: null }));
    removeFn.mockResolvedValue({ error: null });
    await deletePhotoAdmin({
      id: 'photo-1',
      location_id: 'loc-gate',
      storage_bucket: 'campus-photos-draft',
      storage_path: 'locations/loc-gate/test.webp',
      caption: null,
      alt_text: 'Gate',
      photo_type: 'entrance',
      photographer_or_source: null,
      usage_authorization: null,
      is_primary: false,
      display_order: 0,
      publication_status: 'draft',
      uploaded_by: 'admin-uid-1',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    expect(removeFn).toHaveBeenCalled();
  });

  it('9. executes atomic junction split RPC and safely rolls back Part 1 if legacy fallback Part 2 fails', async () => {
    const existingEdge = {
      id: 'edge-1',
      campus_id: 'c-1',
      from_node_id: 'node-a',
      to_node_id: 'node-b',
      edge_name: 'Library Path',
      path_geojson: {
        type: 'LineString',
        coordinates: [
          [6.084, 5.054],
          [6.085, 5.055],
          [6.086, 5.056],
        ],
      },
      distance_meters: 220,
      estimated_cost_seconds: 163,
      directionality: 'bidirectional' as const,
      is_pedestrian_accessible: true,
      is_step_free: true,
      is_covered: false,
      surface_type: 'paved' as const,
      is_closed: false,
      verification_status: 'verified' as const,
      publication_status: 'draft' as const,
      source_segment_id: 'seg-1',
      revision_number: 1,
      created_by: 'admin-uid-1',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const junctionNode = {
      id: 'node-j',
      campus_id: 'c-1',
      location_id: null,
      entrance_id: null,
      node_type: 'junction' as const,
      name: 'Mid Junction',
      latitude: 5.055,
      longitude: 6.085,
      is_step_free: true,
      verification_status: 'verified' as const,
      publication_status: 'draft' as const,
      source_checkpoint_id: null,
      created_by: 'admin-uid-1',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    // Guard against invalid self-endpoint split
    await expect(
      splitNavigationEdgeAtJunctionAdmin({
        existingEdge,
        junctionNode: { ...junctionNode, id: 'node-a' },
        firstHalfCoords: [
          { latitude: 5.054, longitude: 6.084 },
          { latitude: 5.055, longitude: 6.085 },
        ],
        secondHalfCoords: [
          { latitude: 5.055, longitude: 6.085 },
          { latitude: 5.056, longitude: 6.086 },
        ],
        firstDistanceMeters: 110,
        secondDistanceMeters: 110,
        actorId: 'admin-uid-1',
      }),
    ).rejects.toThrow(/already starts or ends/i);

    // Primary atomic RPC path
    supabaseMocks.rpc.mockResolvedValueOnce({
      data: { first_edge_id: 'edge-1', second_edge_id: 'edge-2' },
      error: null,
    });
    supabaseMocks.from.mockImplementation(() =>
      makeChain({
        data: { ...existingEdge, edge_name: 'Library Path (Split)' },
        error: null,
      }),
    );

    const atomicRes = await splitNavigationEdgeAtJunctionAdmin({
      existingEdge,
      junctionNode,
      firstHalfCoords: [
        { latitude: 5.054, longitude: 6.084 },
        { latitude: 5.055, longitude: 6.085 },
      ],
      secondHalfCoords: [
        { latitude: 5.055, longitude: 6.085 },
        { latitude: 5.056, longitude: 6.086 },
      ],
      firstDistanceMeters: 110,
      secondDistanceMeters: 110,
      actorId: 'admin-uid-1',
    });

    expect(supabaseMocks.rpc).toHaveBeenCalledWith(
      'split_navigation_edge_at_junction',
      expect.objectContaining({
        p_existing_edge_id: 'edge-1',
        p_junction_node_id: 'node-j',
      }),
    );
    expect(atomicRes.firstEdge.id).toBe('edge-1');

    // Legacy fallback rollback check when RPC is absent (42883) and Part 2 insert fails
    supabaseMocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: '42883', message: 'function split_navigation_edge_at_junction does not exist' },
    });

    const updateSpy = vi.fn(() => makeChain({ data: existingEdge, error: null }));
    const insertSpy = vi.fn(() =>
      makeChain({ data: null, error: { code: '42501', message: 'permission denied' } }),
    );
    supabaseMocks.from.mockImplementation(() => ({
      update: updateSpy,
      insert: insertSpy,
    }));

    await expect(
      splitNavigationEdgeAtJunctionAdmin({
        existingEdge,
        junctionNode,
        firstHalfCoords: [
          { latitude: 5.054, longitude: 6.084 },
          { latitude: 5.055, longitude: 6.085 },
        ],
        secondHalfCoords: [
          { latitude: 5.055, longitude: 6.085 },
          { latitude: 5.056, longitude: 6.086 },
        ],
        firstDistanceMeters: 110,
        secondDistanceMeters: 110,
        actorId: 'admin-uid-1',
      }),
    ).rejects.toThrow(/permission denied/i);

    // Update called twice: once for Part 1 split, once for automatic rollback
    expect(updateSpy).toHaveBeenCalledTimes(2);
  });

  it('10. reports all 14 accurate System Health diagnostics without false positives or secret leaks', async () => {
    const testKey = 'AIzaSyDiagnosticSecretKeyShouldBeHidden';
    const memberRow = {
      id: 'mem-1',
      user_id: 'admin-uid-1',
      email: 'wikistech07@gmail.com',
      full_name: 'UAT Super Administrator',
      role: 'super_admin',
      is_active: true,
    };
    supabaseMocks.from.mockImplementation((table: string) => {
      if (table === 'admin_memberships') {
        const chain = makeChain({ data: [memberRow], error: null });
        chain.maybeSingle = vi.fn().mockResolvedValue({ data: memberRow, error: null });
        return chain;
      }
      if (table === 'application_settings') {
        return makeChain({
          data: {
            id: 1,
            public_app_name: 'UAT Navigate',
            landing_tagline: 'Your Campus. Your Direction.',
            public_contact_email: null,
            default_zoom: 16,
            enabled_map_providers: ['leaflet_osm', 'google_roadmap', 'google_satellite'],
            gps_preferred_max_meters: 10,
            gps_caution_max_meters: 25,
            walking_speed_mps: 1.35,
            network_match_tolerance_meters: 35,
            arrival_radius_meters: 18,
          },
          error: null,
        });
      }
      if (table === 'navigation_nodes') {
        return makeChain({ data: [{ id: 'n-1' }, { id: 'n-2' }], error: null });
      }
      if (table === 'navigation_edges') {
        return makeChain({
          data: [
            {
              id: 'e-1',
              from_node_id: 'n-1',
              to_node_id: 'n-2',
              distance_meters: 120,
              publication_status: 'published',
              is_closed: false,
            },
          ],
          error: null,
        });
      }
      return makeChain({ data: [], error: null });
    });

    supabaseMocks.rpc.mockResolvedValue({
      data: {
        authorized: true,
        role: 'super_admin',
        can_write_survey: true,
        can_publish: true,
      },
      error: null,
    });

    supabaseMocks.storageFrom.mockReturnValue({
      list: vi.fn().mockResolvedValue({ data: [], error: null }),
      getPublicUrl: vi.fn((p: string) => ({
        data: { publicUrl: `https://uat-test.supabase.co/storage/v1/object/public/campus-photos-published/${p}` },
      })),
    });

    // Case A: Google Maps key present, BEFORE probing live script -> MUST NOT claim Operational!
    envMockState.apiKey = testKey;
    envMockState.isConfigured = true;
    envMockState.hasRawKey = true;

    const preProbe = await runSupabaseConnectionDiagnostics({ probeGoogleMaps: false });
    expect(preProbe.detailedChecks).toHaveLength(16);
    expect(
      preProbe.detailedChecks.find((c) => c.id === 'google_maps_configuration')?.status,
    ).toBe('Operational');
    expect(
      preProbe.detailedChecks.find((c) => c.id === 'google_maps_script_init')?.status,
    ).toBe('Requires attention');
    expect(
      preProbe.detailedChecks.find((c) => c.id === 'google_places_capability'),
    ).toBeTruthy();
    expect(
      preProbe.detailedChecks.find((c) => c.id === 'google_routes_capability'),
    ).toBeTruthy();
    expect(JSON.stringify(preProbe)).not.toContain(testKey);

    // Case B: Google Maps probe succeeds
    installGoogleMapsMockGlobal();
    const postProbe = await runSupabaseConnectionDiagnostics({ probeGoogleMaps: true });
    expect(
      postProbe.detailedChecks.find((c) => c.id === 'google_maps_script_init')?.status,
    ).toBe('Operational');
    expect(
      postProbe.detailedChecks.find((c) => c.id === 'google_maps_layers')?.status,
    ).toBe('Operational');
    expect(
      postProbe.detailedChecks.find((c) => c.id === 'authorized_database_write')?.status,
    ).toBe('Operational');
    expect(
      postProbe.detailedChecks.find((c) => c.id === 'navigation_graph_integrity')?.status,
    ).toBe('Operational');

    // Also render AdminSettingsPage and open Advanced -> System Health
    render(
      <MemoryRouter>
        <AdminSettingsPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /Advanced · System Health/i }));
    await waitFor(() => {
      expect(screen.getByText(/Google Maps Script Initialization/i)).toBeInTheDocument();
      expect(screen.getByText(/Navigation Graph Integrity/i)).toBeInTheDocument();
      expect(screen.getByText(/Authorized Database Write Access/i)).toBeInTheDocument();
    });
  });

  it('11. excludes all Google Maps hosts from Vite PWA Workbox caching while preserving font caching', () => {
    const viteConfigText = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf8');
    const googleMatch = viteConfigText.match(/urlPattern:\s*(\/\^https:\\\/\\\/\(\?:maps\\\.googleapis[\s\S]*?\/i)/);
    expect(googleMatch).not.toBeNull();

    const patternLiteral = googleMatch![1];
    const body = patternLiteral.slice(1, patternLiteral.lastIndexOf('/'));
    const googleRegex = new RegExp(body, 'i');

    expect(googleRegex.test('https://maps.googleapis.com/maps/api/js?v=weekly')).toBe(true);
    expect(googleRegex.test('https://maps.gstatic.com/mapfiles/api-3/images/foo.png')).toBe(true);
    expect(googleRegex.test('https://khms0.googleapis.com/kh?v=900')).toBe(true);
    expect(googleRegex.test('https://mt1.googleapis.com/vt?lyrs=m')).toBe(true);
    expect(googleRegex.test('https://fonts.googleapis.com/css2?family=Inter')).toBe(false);
  });
});
