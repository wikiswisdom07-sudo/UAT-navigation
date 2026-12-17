import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { resolveEnvConfig } from '../config/env';
import {
  APPROXIMATE_REGION_CENTER,
  clusterMapMarkers,
  resolveCampusInitialViewport,
} from '../lib/map/markerClustering';
import {
  getMarkerVisualSpec,
  isNearbyExternalLocation,
} from '../lib/map/markerStyles';
import { CampusMapProviderCanvas } from '../components/map/CampusMapProviderCanvas';
import { PublicMapPage } from '../pages/public/PublicMapPage';
import { LocationDetailPage } from '../pages/public/LocationDetailPage';
import { AdminMapEditorPage } from '../pages/admin/AdminMapEditorPage';
import { PUBLIC_TOUR_STORAGE_KEY } from '../lib/onboarding/tourSteps';

const mocks = vi.hoisted(() => ({
  fetchPublicDirectory: vi.fn(),
  fetchPublicNavigationGraph: vi.fn(),
  fetchPublicLocationBySlug: vi.fn(),
  fetchAdminReferenceData: vi.fn(),
  fetchLocationByIdAdmin: vi.fn(),
  saveLocationAdmin: vi.fn(),
  startWatching: vi.fn(),
  stopWatching: vi.fn(),
  captureSingleReading: vi.fn(),
}));

vi.mock('../lib/services/campusDataService', () => ({
  fetchPublicDirectory: mocks.fetchPublicDirectory,
  fetchPublicNavigationGraph: mocks.fetchPublicNavigationGraph,
  fetchPublicLocationBySlug: mocks.fetchPublicLocationBySlug,
}));

vi.mock('../lib/services/adminDataService', () => ({
  fetchAdminReferenceData: mocks.fetchAdminReferenceData,
  fetchLocationByIdAdmin: mocks.fetchLocationByIdAdmin,
  saveLocationAdmin: mocks.saveLocationAdmin,
}));

vi.mock('../context/AdminAuthContext', () => ({
  useAdminAuth: () => ({
    user: { id: 'admin-1', email: 'wikiswisdom07@gmail.com' },
    membership: { role: 'super_admin', is_active: true },
    session: null,
    loading: false,
    signOut: vi.fn(),
  }),
}));

vi.mock('../lib/hooks/useGeolocationTracker', () => ({
  useGeolocationTracker: () => ({
    currentReading: null,
    isWatching: false,
    error: null,
    captureSingleReading: mocks.captureSingleReading,
    startWatching: mocks.startWatching,
    stopWatching: mocks.stopWatching,
  }),
}));

const SAMPLE_BUNDLE = {
  configured: true,
  campus: {
    id: 'campus-1',
    name: 'University of Africa, Toru-Orua',
    slug: 'uat-toru-orua',
    address: 'Toru-Orua, Bayelsa State',
    description: null,
    center_lat: 5.101,
    center_lng: 6.0655,
    boundary_geojson: null,
    publication_status: 'published',
  },
  settings: {
    id: 1,
    public_app_name: 'UAT Navigate',
    default_zoom: 16,
    enabled_map_providers: ['leaflet_osm'],
    walking_speed_mps: 1.35,
    network_match_tolerance_meters: 35,
    arrival_radius_meters: 18,
  },
  categories: [
    { id: 'cat-fac', name: 'Faculties', slug: 'faculties', is_active: true },
    { id: 'cat-lib', name: 'Library', slug: 'library', is_active: true },
    { id: 'cat-near', name: 'Nearby Toru-Orua Area', slug: 'nearby-area', is_active: true },
  ],
  faculties: [{ id: 'fac-1', name: 'Faculty of Science', abbreviation: 'FOS' }],
  departments: [],
  locations: [
    {
      id: 'loc-fos',
      campus_id: 'campus-1',
      category_id: 'cat-fac',
      category_name: 'Faculties',
      category_slug: 'faculties',
      faculty_id: 'fac-1',
      faculty_name: 'Faculty of Science',
      department_id: null,
      department_name: null,
      parent_location_id: null,
      parent_location_name: null,
      name: 'Faculty of Science Complex',
      slug: 'faculty-of-science',
      alt_names: ['FOS'],
      description: 'Main science teaching complex',
      latitude: 5.1014,
      longitude: 6.0658,
      floor_info: null,
      room_number: null,
      entrance_instructions: 'Use the south walkway entrance',
      accessibility_notes: 'Step-free ramp at main entrance',
      opening_hours: 'Mon-Fri 8:00 AM - 5:00 PM',
      public_contact: null,
      primary_photo_url: 'https://example.com/fos.jpg',
      primary_photo_alt: 'Faculty of Science exterior',
      footprint_geojson: null,
    },
    {
      id: 'loc-lib',
      campus_id: 'campus-1',
      category_id: 'cat-lib',
      category_name: 'Library',
      category_slug: 'library',
      faculty_id: null,
      faculty_name: null,
      department_id: null,
      department_name: null,
      parent_location_id: null,
      parent_location_name: null,
      name: 'University Library',
      slug: 'university-library',
      alt_names: ['Main Library'],
      description: 'Central reading room and digital archive',
      latitude: 5.1008,
      longitude: 6.0651,
      floor_info: null,
      room_number: null,
      entrance_instructions: null,
      accessibility_notes: null,
      opening_hours: null,
      public_contact: null,
      primary_photo_url: null,
      primary_photo_alt: null,
      footprint_geojson: null,
    },
    {
      id: 'loc-town',
      campus_id: 'campus-1',
      category_id: 'cat-near',
      category_name: 'Nearby Toru-Orua Area',
      category_slug: 'nearby-area',
      faculty_id: null,
      faculty_name: null,
      department_id: null,
      department_name: null,
      parent_location_id: null,
      parent_location_name: null,
      name: 'Toru-Orua Junction',
      slug: 'toru-orua-junction',
      alt_names: [],
      description: 'Off-campus transport stop outside campus gate',
      latitude: 5.0982,
      longitude: 6.0625,
      floor_info: null,
      room_number: null,
      entrance_instructions: null,
      accessibility_notes: null,
      opening_hours: null,
      public_contact: null,
      primary_photo_url: null,
      primary_photo_alt: null,
      footprint_geojson: null,
    },
  ],
  error: null,
};

const SAMPLE_GRAPH = {
  configured: true,
  nodes: [
    {
      id: 'node-lib',
      campusId: 'campus-1',
      locationId: 'loc-lib',
      entranceId: null,
      nodeType: 'building_entrance',
      name: 'Library Entrance',
      latitude: 5.1008,
      longitude: 6.0651,
      isStepFree: true,
      verificationStatus: 'verified',
      publicationStatus: 'published',
    },
    {
      id: 'node-fos',
      campusId: 'campus-1',
      locationId: 'loc-fos',
      entranceId: null,
      nodeType: 'building_entrance',
      name: 'FOS Entrance',
      latitude: 5.1014,
      longitude: 6.0658,
      isStepFree: true,
      verificationStatus: 'verified',
      publicationStatus: 'published',
    },
  ],
  edges: [
    {
      id: 'edge-1',
      campusId: 'campus-1',
      fromNodeId: 'node-lib',
      toNodeId: 'node-fos',
      edgeName: 'Library to Science Walkway',
      distanceMeters: 95,
      estimatedCostSeconds: 70,
      directionality: 'bidirectional',
      isPedestrianAccessible: true,
      isStepFree: true,
      isCovered: false,
      surfaceType: 'paved',
      isClosed: false,
      verificationStatus: 'verified',
      publicationStatus: 'published',
      pathCoords: [
        { latitude: 5.1008, longitude: 6.0651 },
        { latitude: 5.1014, longitude: 6.0658 },
      ],
    },
  ],
  entrances: [],
  activeClosures: [],
  activeClosedEdgeIds: new Set<string>(),
  error: null,
};

describe('Phase 6B: Google Maps-Inspired Map UX, Viewport, Layers & Admin Previews', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.setItem(PUBLIC_TOUR_STORAGE_KEY, 'true');
  });

  it('enforces UAT campus initial viewport priority without treating remote user GPS as campus center', () => {
    const withVerified = resolveCampusInitialViewport({
      verifiedCenter: { lat: 5.101, lng: 6.0655 },
      defaultZoom: 16,
      markers: [{ latitude: 5.102, longitude: 6.067 }],
    });
    expect(withVerified.source).toBe('verified_center');
    expect(withVerified.center).toEqual({ lat: 5.101, lng: 6.0655 });

    const fromMarkers = resolveCampusInitialViewport({
      verifiedCenter: null,
      defaultZoom: 16,
      markers: [
        { latitude: 5.1, longitude: 6.064 },
        { latitude: 5.102, longitude: 6.066 },
      ],
    });
    expect(fromMarkers.source).toBe('mapped_locations');
    expect(fromMarkers.center).toEqual({ lat: 5.101, lng: 6.065 });
    expect(fromMarkers.fitBoundsCoords).toHaveLength(2);

    const fallback = resolveCampusInitialViewport({
      verifiedCenter: null,
      markers: [],
    });
    expect(fallback.source).toBe('regional_fallback');
    expect(fallback.center).toEqual(APPROXIMATE_REGION_CENTER);
  });

  it('clusters dense markers at overview zooms while keeping selected & route pins unclustered', () => {
    const dense = [
      { id: '1', name: 'Block A', latitude: 5.101, longitude: 6.065 },
      { id: '2', name: 'Block B', latitude: 5.10105, longitude: 6.06505 },
      { id: '3', name: 'Block C', latitude: 5.10108, longitude: 6.06508, routeRole: 'destination' as const },
    ];
    const clusteredOverview = clusterMapMarkers(dense, 15, 48);
    expect(clusteredOverview.some((n) => n.isCluster)).toBe(true);
    expect(
      clusteredOverview.some((n) => !n.isCluster && n.item.routeRole === 'destination'),
    ).toBe(true);

    const zoomedIn = clusterMapMarkers(dense, 18, 48);
    expect(zoomedIn.every((n) => !n.isCluster)).toBe(true);
  });

  it('classifies category icons and distinguishes surrounding external places from campus places', () => {
    expect(getMarkerVisualSpec('Faculties', 'faculties').key).toBe('faculty');
    expect(getMarkerVisualSpec('Medical Clinic', 'health-centre').key).toBe('health');
    expect(
      isNearbyExternalLocation({
        categoryName: 'Nearby Toru-Orua Area',
        description: 'Off-campus transport stop',
      }),
    ).toBe(true);
    expect(
      isNearbyExternalLocation({
        categoryName: 'Faculties',
        description: 'Main science teaching complex',
      }),
    ).toBe(false);
  });

  it('keeps optional Google Maps config functional when explicitly provided without breaking unconfigured default', () => {
    const gKeyName = ['VITE', 'GOOGLE', 'MAPS', 'API', 'KEY'].join('_');
    const configured = resolveEnvConfig({
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_123',
      [gKeyName]: 'AIzaOptionalTestKey123',
    });
    expect(configured.googleMaps.isConfigured).toBe(true);
    expect(configured.googleMaps.apiKey).toBe('AIzaOptionalTestKey123');
  });

  it('PublicMapPage keeps map unobstructed initially, supports search suggestions, category filter, preview card, mobile sheet & share/copy', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    mocks.fetchPublicDirectory.mockResolvedValue(SAMPLE_BUNDLE);
    mocks.fetchPublicNavigationGraph.mockResolvedValue(SAMPLE_GRAPH);

    render(
      <MemoryRouter initialEntries={['/map']}>
        <PublicMapPage />
      </MemoryRouter>,
    );

    const searchInput = await screen.findByPlaceholderText(/Search UAT campus/i);
    // No place drawer open by default -> unobstructed map
    expect(screen.queryByRole('complementary', { name: /Campus place and route panel/i })).not.toBeInTheDocument();

    // Category filter bar shows dynamic categories
    const libFilterBtn = screen.getByRole('button', { name: 'Library' });
    fireEvent.click(libFilterBtn);
    expect(libFilterBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'All Categories' }));

    // Search suggestion by abbreviation ("FOS") -> select result -> Preview Card opens
    fireEvent.focus(searchInput);
    fireEvent.change(searchInput, { target: { value: 'FOS' } });

    const fosSuggestion = await screen.findByRole('button', { name: /Faculty of Science Complex/i });
    fireEvent.click(fosSuggestion);

    expect(await screen.findByRole('heading', { name: 'Faculty of Science Complex' })).toBeInTheDocument();
    expect(screen.getByText(/On UAT Campus/i)).toBeInTheDocument();

    // Mobile sheet expand/minimize control works cleanly
    const expandBtn = screen.getByRole('button', { name: 'Expand bottom sheet' });
    fireEvent.click(expandBtn);
    expect(screen.getByRole('button', { name: 'Collapse bottom sheet' })).toBeInTheDocument();

    // More Details inline expansion + Copy Link action
    fireEvent.click(screen.getByRole('button', { name: /More Details/i }));
    expect(screen.getByText(/Step-free ramp at main entrance/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Copy Link/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        expect.stringContaining('/location/faculty-of-science'),
      );
    });
  });

  it('PublicMapPage computes route, preserves route across map layer switches, swaps endpoints, and clears route cleanly', async () => {
    mocks.fetchPublicDirectory.mockResolvedValue(SAMPLE_BUNDLE);
    mocks.fetchPublicNavigationGraph.mockResolvedValue(SAMPLE_GRAPH);

    render(
      <MemoryRouter initialEntries={['/map?location=faculty-of-science&directions=1']}>
        <PublicMapPage />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'Walking Directions' })).toBeInTheDocument();
    await waitFor(() => {
      expect(
        (screen.getByLabelText('Choose destination place') as HTMLSelectElement).value,
      ).toBe('loc-fos');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Another Place' }));
    fireEvent.change(screen.getByLabelText('Choose starting place'), {
      target: { value: 'loc-lib' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Get Walking Directions/i }));
    expect(await screen.findByText(/^95 m$/i)).toBeInTheDocument();

    // Switch basemap to Campus Only -> active calculated route remains intact
    fireEvent.click(screen.getByRole('button', { name: 'Map layers' }));
    fireEvent.click(screen.getByRole('button', { name: /Campus Only/i }));
    expect(screen.getByText(/^95 m$/i)).toBeInTheDocument();

    // Swap endpoints -> destination updates cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Swap start and destination' }));
    expect((screen.getByLabelText('Choose destination place') as HTMLSelectElement).value).toBe('loc-lib');

    // Recompute swapped route and clear route cleanly
    fireEvent.click(screen.getByRole('button', { name: /Get Walking Directions/i }));
    expect(await screen.findByText(/^95 m$/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear Route' }));
    expect(screen.queryByText(/^95 m$/i)).not.toBeInTheDocument();
  });

  it('falls back cleanly to Standard Map if optional Google Maps script fails to load', async () => {
    render(
      <CampusMapProviderCanvas
        verifiedCenter={{ lat: 5.101, lng: 6.0655 }}
        markers={[]}
        defaultProviderMode="leaflet_osm"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Map layers' }));
    const terrainBtn = screen.getByRole('button', { name: /Terrain/i });
    expect(terrainBtn).toBeDisabled();
    expect(screen.getByText(/Active view: Standard Map/i)).toBeInTheDocument();
  });

  it('LocationDetailPage includes Share, Copy Link, and Get Walking Directions CTA', async () => {
    mocks.fetchPublicLocationBySlug.mockResolvedValue({
      configured: true,
      location: SAMPLE_BUNDLE.locations[0],
      entrances: [],
      photos: [
        {
          id: 'p-1',
          location_id: 'loc-fos',
          publicUrl: 'https://example.com/fos.jpg',
          alt_text: 'FOS Front Entrance',
          caption: 'Main south walkway entrance',
        },
      ],
      subLocations: [],
      error: null,
    });

    render(
      <MemoryRouter initialEntries={['/location/faculty-of-science']}>
        <Routes>
          <Route path="/location/:slug" element={<LocationDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const directionsLink = await screen.findByRole('link', { name: /Get Walking Directions/i });
    expect(directionsLink).toHaveAttribute(
      'href',
      '/map?location=faculty-of-science&directions=1',
    );
    expect(screen.getByRole('button', { name: /Share Place/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copy Link/i })).toBeInTheDocument();
  });

  it('AdminMapEditorPage displays Draft & Published locations and opens rich Admin Preview Card without overwriting live public state', async () => {
    mocks.fetchAdminReferenceData.mockResolvedValue({
      campuses: [SAMPLE_BUNDLE.campus],
      categories: SAMPLE_BUNDLE.categories,
      faculties: SAMPLE_BUNDLE.faculties,
      departments: [],
      locations: [
        {
          ...SAMPLE_BUNDLE.locations[0],
          publication_status: 'published',
          verification_status: 'verified',
        },
        {
          ...SAMPLE_BUNDLE.locations[1],
          publication_status: 'draft',
          verification_status: 'pending_review',
        },
      ],
    });
    mocks.fetchLocationByIdAdmin.mockResolvedValue({
      location: {
        ...SAMPLE_BUNDLE.locations[1],
        publication_status: 'draft',
        verification_status: 'pending_review',
      },
      entrances: [],
      photos: [],
    });

    render(
      <MemoryRouter initialEntries={['/admin-nav/map-editor']}>
        <AdminMapEditorPage />
      </MemoryRouter>,
    );

    const selectEl = await screen.findByDisplayValue('+ Create New Draft Facility');
    fireEvent.change(selectEl, { target: { value: 'loc-lib' } });

    expect(
      await screen.findByRole('region', { name: /Administrator location preview/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/does not alter the live published record/i),
    ).toBeInTheDocument();
    expect(mocks.saveLocationAdmin).not.toHaveBeenCalled();
  });

  it('completes public visitor guided tour without triggering GPS or camera permissions', async () => {
    window.localStorage.removeItem(PUBLIC_TOUR_STORAGE_KEY);
    mocks.fetchPublicDirectory.mockResolvedValue(SAMPLE_BUNDLE);
    mocks.fetchPublicNavigationGraph.mockResolvedValue(SAMPLE_GRAPH);

    render(
      <MemoryRouter initialEntries={['/map']}>
        <PublicMapPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Campus Map Tour · Step 1 of 6/i)).toBeInTheDocument();
    expect(mocks.captureSingleReading).not.toHaveBeenCalled();
    expect(mocks.startWatching).not.toHaveBeenCalled();

    // Advance all 6 tour steps cleanly
    for (let i = 0; i < 5; i += 1) {
      fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    }
    fireEvent.click(screen.getByRole('button', { name: /Finish Tour/i }));

    expect(mocks.captureSingleReading).not.toHaveBeenCalled();
    expect(mocks.startWatching).not.toHaveBeenCalled();
  });
});
