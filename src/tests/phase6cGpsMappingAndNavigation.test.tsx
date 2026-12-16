import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGeolocationTracker } from '../lib/hooks/useGeolocationTracker';
import { PUBLIC_TOUR_STORAGE_KEY } from '../lib/onboarding/tourSteps';
import { AdminFieldSurveyRecorderPage } from '../pages/admin/AdminFieldSurveyRecorderPage';
import { AdminSurveyReviewPage } from '../pages/admin/AdminSurveyReviewPage';
import { PublicMapPage } from '../pages/public/PublicMapPage';

const mocks = vi.hoisted(() => ({
  fetchAdminReferenceData: vi.fn(),
  fetchGpsPolicySettingsAdmin: vi.fn(),
  fetchAllPhotosAdmin: vi.fn(),
  saveLocationAdmin: vi.fn(),
  uploadCampusPhotoAdmin: vi.fn(),
  publishCampusPhotoAdmin: vi.fn(),
  createSurveySessionAdmin: vi.fn(),
  createSurveyCheckpointAdmin: vi.fn(),
  updateSurveySessionAdmin: vi.fn(),
  syncTrackPointsBatchAdmin: vi.fn(),
  createOrUpdateSurveySegmentAdmin: vi.fn(),
  fetchSurveySessionDetailAdmin: vi.fn(),
  fetchNavigationGraphAdmin: vi.fn(),
  saveNavigationNodeAdmin: vi.fn(),
  saveNavigationEdgeAdmin: vi.fn(),
  splitNavigationEdgeAtJunctionAdmin: vi.fn(),
  publishCampusNavigationGraphAdmin: vi.fn(),
  fetchPublicDirectory: vi.fn(),
  fetchPublicNavigationGraph: vi.fn(),
}));

vi.mock('../context/AdminAuthContext', () => ({
  useAdminAuth: () => ({
    user: { id: 'admin-1', email: 'wikiswisdom07@gmail.com' },
    membership: {
      id: 'm-1',
      email: 'wikiswisdom07@gmail.com',
      fullName: 'UAT Super Admin',
      role: 'super_admin',
    },
    signOut: vi.fn(),
  }),
}));

vi.mock('../context/SiteMediaContext', () => ({
  useSiteMediaOptional: () => ({
    loaded: true,
    assetsBySlot: {},
    getCampusPhoto: () => ({
      src: null,
      alt: 'Campus photograph pending upload',
      title: 'Campus photograph',
      caption: 'Pending upload',
      sourceNote: '',
      status: 'pending_upload',
    }),
    universityCrest: {
      authorized: false,
      src: null,
      alt: 'University of Africa, Toru-Orua crest',
    },
    refreshSiteMedia: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('../lib/services/adminDataService', () => ({
  fetchAdminReferenceData: mocks.fetchAdminReferenceData,
  fetchGpsPolicySettingsAdmin: mocks.fetchGpsPolicySettingsAdmin,
  fetchAllPhotosAdmin: mocks.fetchAllPhotosAdmin,
  saveLocationAdmin: mocks.saveLocationAdmin,
  uploadCampusPhotoAdmin: mocks.uploadCampusPhotoAdmin,
  publishCampusPhotoAdmin: mocks.publishCampusPhotoAdmin,
}));

vi.mock('../lib/services/fieldSurveyService', () => ({
  createSurveySessionAdmin: mocks.createSurveySessionAdmin,
  createSurveyCheckpointAdmin: mocks.createSurveyCheckpointAdmin,
  updateSurveySessionAdmin: mocks.updateSurveySessionAdmin,
  syncTrackPointsBatchAdmin: mocks.syncTrackPointsBatchAdmin,
  createOrUpdateSurveySegmentAdmin: mocks.createOrUpdateSurveySegmentAdmin,
  fetchSurveySessionDetailAdmin: mocks.fetchSurveySessionDetailAdmin,
  fetchNavigationGraphAdmin: mocks.fetchNavigationGraphAdmin,
  saveNavigationNodeAdmin: mocks.saveNavigationNodeAdmin,
  saveNavigationEdgeAdmin: mocks.saveNavigationEdgeAdmin,
  splitNavigationEdgeAtJunctionAdmin: mocks.splitNavigationEdgeAtJunctionAdmin,
  publishCampusNavigationGraphAdmin: mocks.publishCampusNavigationGraphAdmin,
  toggleTrackPointExclusionAdmin: vi.fn(),
}));

vi.mock('../lib/services/campusDataService', () => ({
  fetchPublicDirectory: mocks.fetchPublicDirectory,
  fetchPublicNavigationGraph: mocks.fetchPublicNavigationGraph,
}));

function makeGeoPosition(lat: number, lng: number, accuracy: number, heading = 90) {
  return {
    coords: {
      latitude: lat,
      longitude: lng,
      accuracy,
      altitude: 10,
      altitudeAccuracy: 4,
      heading,
      speed: 1.2,
    },
    timestamp: Date.now(),
  } as unknown as GeolocationPosition;
}

describe('Phase 6C: GPS Acquisition Warm-Up & Soft Recovery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it('transitions through getting_location -> improving_accuracy -> ready and downgrades transient watch timeouts to softWarning', async () => {
    let watchSuccessCb: PositionCallback | null = null;
    let watchErrorCb: PositionErrorCallback | null = null;

    const getCurrentPosition = vi.fn((ok: PositionCallback) => {
      ok(makeGeoPosition(5.1, 6.065, 38)); // initial coarse fix triggers improving_accuracy
    });
    const watchPosition = vi.fn((ok: PositionCallback, err?: PositionErrorCallback) => {
      watchSuccessCb = ok;
      watchErrorCb = err ?? null;
      return 101;
    });
    const clearWatch = vi.fn();

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition, watchPosition, clearWatch },
    });

    const { result } = renderHook(() => useGeolocationTracker());

    let resolvedAccuracy = 0;
    const fixPromise = act(async () => {
      const p = result.current.acquireInitialFix({
        targetAccuracyMeters: 12,
        settleWaitMs: 3000,
      });
      // Simulate sharp outdoor reading arriving via watchPosition during warm-up
      if (watchSuccessCb) {
        watchSuccessCb(makeGeoPosition(5.10002, 6.06501, 7));
      }
      const fix = await p;
      resolvedAccuracy = fix.accuracyMeters;
    });

    await fixPromise;
    expect(resolvedAccuracy).toBe(7);
    expect(result.current.acquisitionPhase).toBe('ready');
    expect(result.current.error).toBeNull();

    // Start continuous walk watching and trigger transient timeout (code=3)
    const onReading = vi.fn();
    act(() => {
      result.current.startWatching(onReading);
    });
    act(() => {
      watchSuccessCb?.(makeGeoPosition(5.1001, 6.0651, 9));
    });
    expect(onReading).toHaveBeenCalledTimes(1);

    act(() => {
      watchErrorCb?.({
        code: 3,
        TIMEOUT: 3,
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        message: 'timeout',
      } as GeolocationPositionError);
    });

    // Active reading remains preserved, error stays null, softWarning is surfaced
    expect(result.current.error).toBeNull();
    expect(result.current.softWarning).toContain('stronger outdoor GPS');
    expect(result.current.currentReading?.latitude).toBe(5.1001);
  });
});

describe('Phase 6C: Guided Field Mapping, Draft Save & Gap-Blocked Review', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();

    mocks.fetchGpsPolicySettingsAdmin.mockResolvedValue({
      gps_preferred_max_meters: 10,
      gps_caution_max_meters: 25,
      network_match_tolerance_meters: 35,
      arrival_radius_meters: 18,
      walking_speed_mps: 1.35,
    });

    mocks.fetchAdminReferenceData.mockResolvedValue({
      campuses: [
        {
          id: 'camp-1',
          name: 'UAT Toru-Orua',
          slug: 'uat',
          center_lat: 5.1006,
          center_lng: 6.0654,
          boundary_geojson: null,
        },
      ],
      categories: [{ id: 'cat-1', name: 'Academic Building', slug: 'academic-building' }],
      faculties: [],
      departments: [],
      locations: [
        {
          id: 'loc-gate',
          name: 'Main Gate',
          slug: 'main-gate',
          latitude: 5.1,
          longitude: 6.065,
          campus_id: 'camp-1',
          category_id: 'cat-1',
          publication_status: 'published',
        },
      ],
    });
  });

  it('displays Device Readiness Check, calm permission guidance, and Save Approximate Draft (Needs Review) when stop GPS is wide', async () => {
    const getCurrentPosition = vi.fn((ok: PositionCallback) => {
      ok(makeGeoPosition(5.1004, 6.0652, 42)); // wide uncertain accuracy (>25m)
    });
    const watchPosition = vi.fn(() => 201);
    const clearWatch = vi.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition, watchPosition, clearWatch },
    });

    mocks.saveLocationAdmin.mockResolvedValue({
      id: 'loc-new-start',
      name: 'Senate Building',
      slug: 'senate-building',
      latitude: 5.1004,
      longitude: 6.0652,
    });
    mocks.createSurveySessionAdmin.mockResolvedValue({
      id: 'sess-6c',
      campus_id: 'camp-1',
      administrator_id: 'admin-1',
      survey_name: 'Walk from Senate Building',
      starting_location_id: 'loc-new-start',
      session_status: 'recording',
      review_status: 'pending_review',
      started_at: '2026-07-01T09:00:00.000Z',
      ended_at: null,
      recorded_distance_meters: 0,
      point_count: 1,
      checkpoint_count: 1,
      gap_count: 0,
      notes: null,
    });
    mocks.createSurveyCheckpointAdmin.mockResolvedValue({
      id: 'chk-1',
      session_id: 'sess-6c',
      location_id: 'loc-new-start',
      entrance_id: null,
      checkpoint_type: 'building_entrance',
      label: 'Senate Building',
      latitude: 5.1004,
      longitude: 6.0652,
      accuracy_meters: 42,
      notes: null,
      photo_id: null,
      captured_at: '2026-07-01T09:00:00.000Z',
    });
    mocks.updateSurveySessionAdmin.mockResolvedValue({});

    render(
      <MemoryRouter>
        <AdminFieldSurveyRecorderPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Device Readiness Check/i)).toBeInTheDocument();
    expect(screen.getByText(/Location Permission/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Get My Location/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/Uncertain GPS \(±42 m\)/i).length).toBeGreaterThan(0);
    });

    // Even with coarse 42m reading indoors/edge, user sees calm note and can start a draft walk
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Main Gate, University Library/i), {
      target: { value: 'Senate Building' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Place & Start Walking/i }));

    const markBtn = await screen.findByRole('button', { name: /Mark This Place/i });
    fireEvent.click(markBtn);

    // Wide GPS (42m) presents honest "Save Approximate Draft (Needs Review)" submit CTA
    expect(
      await screen.findByRole('button', { name: /Save Approximate Draft \(Needs Review\)/i }),
    ).toBeInTheDocument();

    // Test permission denied calm fallback card without red alert crash
    getCurrentPosition.mockImplementationOnce((_ok: PositionCallback, err?: PositionErrorCallback) => {
      err?.({
        code: 1,
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
        message: 'denied',
      } as GeolocationPositionError);
    });
    fireEvent.click(screen.getByRole('button', { name: /Refresh GPS Position/i }));
    expect(
      await screen.findByText(/Android Chrome: Site Settings > Location/i),
    ).toBeInTheDocument();
  });

  it('blocks gap-affected segments from automatic edge publication and splits existing walkway edges at confirmed junctions', async () => {
    const t0 = '2026-07-01T09:00:00.000Z';
    const t1 = '2026-07-01T09:00:40.000Z';
    const t2 = '2026-07-01T09:01:20.000Z';

    mocks.fetchAllPhotosAdmin.mockResolvedValue([]);
    mocks.fetchNavigationGraphAdmin.mockResolvedValue({
      nodes: [
        {
          id: 'node-exist-a',
          campus_id: 'camp-1',
          location_id: null,
          entrance_id: null,
          node_type: 'junction',
          name: 'Spine South',
          latitude: 5.1,
          longitude: 6.065,
          is_step_free: true,
          verification_status: 'verified',
          publication_status: 'published',
        },
        {
          id: 'node-exist-b',
          campus_id: 'camp-1',
          location_id: null,
          entrance_id: null,
          node_type: 'junction',
          name: 'Spine North',
          latitude: 5.101,
          longitude: 6.065,
          is_step_free: true,
          verification_status: 'verified',
          publication_status: 'published',
        },
      ],
      edges: [
        {
          id: 'edge-spine',
          campus_id: 'camp-1',
          from_node_id: 'node-exist-a',
          to_node_id: 'node-exist-b',
          edge_name: 'Main Campus Spine',
          path_geojson: {
            type: 'LineString',
            coordinates: [
              [6.065, 5.1],
              [6.065, 5.1005],
              [6.065, 5.101],
            ],
          },
          distance_meters: 111,
          estimated_cost_seconds: 82,
          directionality: 'bidirectional',
          is_pedestrian_accessible: true,
          is_step_free: true,
          is_covered: false,
          surface_type: 'paved',
          is_closed: false,
          verification_status: 'verified',
          publication_status: 'published',
        },
      ],
    });

    mocks.fetchSurveySessionDetailAdmin.mockResolvedValue({
      session: {
        id: 'sess-gap-1',
        campus_id: 'camp-1',
        administrator_id: 'admin-1',
        survey_name: 'Spine to Library Walk',
        starting_location_id: 'loc-gate',
        session_status: 'awaiting_review',
        review_status: 'pending_review',
        started_at: t0,
        ended_at: t2,
        recorded_distance_meters: 120,
        point_count: 4,
        checkpoint_count: 3,
        gap_count: 1,
        notes: null,
      },
      points: [
        {
          id: 'pt-1',
          session_id: 'sess-gap-1',
          client_point_id: 'c1',
          sequence_number: 1,
          latitude: 5.1004,
          longitude: 6.06503,
          accuracy_meters: 6,
          altitude_meters: null,
          speed_mps: 1.2,
          heading_degrees: 90,
          quality_class: 'preferred',
          is_excluded: false,
          is_gap_marker: false,
          flag_reason: null,
          recorded_at: t0,
        },
        {
          id: 'pt-2',
          session_id: 'sess-gap-1',
          client_point_id: 'c2',
          sequence_number: 2,
          latitude: 5.1004,
          longitude: 6.0653,
          accuracy_meters: 7,
          altitude_meters: null,
          speed_mps: 1.2,
          heading_degrees: 90,
          quality_class: 'preferred',
          is_excluded: false,
          is_gap_marker: false,
          flag_reason: null,
          recorded_at: '2026-07-01T09:00:20.000Z',
        },
        {
          id: 'pt-3',
          session_id: 'sess-gap-1',
          client_point_id: 'c3',
          sequence_number: 3,
          latitude: 5.1004,
          longitude: 6.0656,
          accuracy_meters: 8,
          altitude_meters: null,
          speed_mps: 1.2,
          heading_degrees: 90,
          quality_class: 'preferred',
          is_excluded: false,
          is_gap_marker: true, // gap in 2nd segment!
          flag_reason: 'signal_gap_detected',
          recorded_at: t2,
        },
      ],
      checkpoints: [
        {
          id: 'chk-junc',
          session_id: 'sess-gap-1',
          location_id: null,
          entrance_id: null,
          checkpoint_type: 'pedestrian_intersection',
          label: 'Spine Crosswalk',
          latitude: 5.1004,
          longitude: 6.06503,
          accuracy_meters: 6,
          notes: null,
          photo_id: null,
          captured_at: t0,
        },
        {
          id: 'chk-mid',
          session_id: 'sess-gap-1',
          location_id: 'loc-gate',
          entrance_id: null,
          checkpoint_type: 'building_entrance',
          label: 'Library South',
          latitude: 5.1004,
          longitude: 6.0653,
          accuracy_meters: 7,
          notes: null,
          photo_id: null,
          captured_at: t1,
        },
        {
          id: 'chk-end',
          session_id: 'sess-gap-1',
          location_id: 'loc-gate',
          entrance_id: null,
          checkpoint_type: 'building_entrance',
          label: 'Admin Hall',
          latitude: 5.1004,
          longitude: 6.0656,
          accuracy_meters: 8,
          notes: null,
          photo_id: null,
          captured_at: t2,
        },
      ],
      segments: [],
    });

    mocks.saveNavigationNodeAdmin.mockImplementation(async (payload) => ({
      id: `node-${Math.random().toString(36).slice(2, 6)}`,
      ...payload,
    }));
    mocks.saveNavigationEdgeAdmin.mockResolvedValue({ id: 'edge-pub-1' });
    mocks.splitNavigationEdgeAtJunctionAdmin.mockResolvedValue({
      updatedEdge: { id: 'edge-spine' },
      createdEdge: { id: 'edge-spine-2' },
    });
    mocks.createOrUpdateSurveySegmentAdmin.mockResolvedValue({});
    mocks.updateSurveySessionAdmin.mockResolvedValue({});
    mocks.publishCampusNavigationGraphAdmin.mockResolvedValue({});

    render(
      <MemoryRouter initialEntries={['/admin-nav/field-mapping/review/sess-gap-1']}>
        <Routes>
          <Route
            path="/admin-nav/field-mapping/review/:id"
            element={<AdminSurveyReviewPage />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/Blocked from automatic publishing/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Record Missing Section/i })).toBeInTheDocument();

    // Junction split suggestion appears for Spine Crosswalk sitting ~3m off Main Campus Spine
    const splitBtn = await screen.findByRole('button', { name: /Split Path & Connect/i });
    fireEvent.click(splitBtn);
    await waitFor(() => {
      expect(mocks.splitNavigationEdgeAtJunctionAdmin).toHaveBeenCalledTimes(1);
    });

    // Only the clean 1st segment publishes an edge; 2nd gap segment is skipped safely
    fireEvent.click(screen.getByRole('button', { name: /Approve & Publish Campus Map/i }));
    await waitFor(() => {
      expect(mocks.saveNavigationEdgeAdmin).toHaveBeenCalledTimes(1);
      expect(mocks.updateSurveySessionAdmin).toHaveBeenCalledWith(
        'sess-gap-1',
        expect.objectContaining({ session_status: 'awaiting_review' }),
      );
    });
  });
});

describe('Phase 6C: End-to-End Public Walking Directions & Arrival Photo Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.setItem(PUBLIC_TOUR_STORAGE_KEY, 'true');
  });

  it('computes Main Gate -> Destination route, watches live walking GPS, shows arrival photo, and confirms arrival', async () => {
    let navWatchCb: PositionCallback | null = null;
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn(),
        watchPosition: vi.fn((ok: PositionCallback) => {
          navWatchCb = ok;
          return 301;
        }),
        clearWatch: vi.fn(),
      },
    });

    mocks.fetchPublicDirectory.mockResolvedValue({
      configured: true,
      campus: {
        id: 'camp-1',
        name: 'UAT Toru-Orua',
        slug: 'uat',
        center_lat: 5.1004,
        center_lng: 6.0654,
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
        arrival_radius_meters: 20,
      },
      categories: [{ id: 'cat-1', name: 'Faculties', slug: 'faculties', is_active: true }],
      faculties: [],
      departments: [],
      locations: [
        {
          id: 'loc-gate',
          campus_id: 'camp-1',
          category_id: 'cat-1',
          category_name: 'Faculties',
          category_slug: 'faculties',
          faculty_id: null,
          faculty_name: null,
          department_id: null,
          department_name: null,
          parent_location_id: null,
          parent_location_name: null,
          name: 'Main Gate',
          slug: 'main-gate',
          alt_names: [],
          description: 'University entrance',
          latitude: 5.1,
          longitude: 6.065,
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
          id: 'loc-lib',
          campus_id: 'camp-1',
          category_id: 'cat-1',
          category_name: 'Faculties',
          category_slug: 'faculties',
          faculty_id: null,
          faculty_name: null,
          department_id: null,
          department_name: null,
          parent_location_id: null,
          parent_location_name: null,
          name: 'University Library',
          slug: 'university-library',
          alt_names: [],
          description: 'Library',
          latitude: 5.1008,
          longitude: 6.0658,
          floor_info: null,
          room_number: null,
          entrance_instructions: 'Enter through glass doors on east plaza.',
          accessibility_notes: null,
          opening_hours: null,
          public_contact: null,
          primary_photo_url: 'https://example.com/lib-entrance.jpg',
          primary_photo_alt: 'University Library entrance photo',
          footprint_geojson: null,
        },
      ],
      error: null,
    });

    mocks.fetchPublicNavigationGraph.mockResolvedValue({
      configured: true,
      nodes: [
        {
          id: 'n-gate',
          campusId: 'camp-1',
          locationId: 'loc-gate',
          entranceId: null,
          nodeType: 'gate',
          name: 'Main Gate',
          latitude: 5.1,
          longitude: 6.065,
          isStepFree: true,
          verificationStatus: 'verified',
          publicationStatus: 'published',
        },
        {
          id: 'n-lib',
          campusId: 'camp-1',
          locationId: 'loc-lib',
          entranceId: null,
          nodeType: 'building_entrance',
          name: 'University Library',
          latitude: 5.1008,
          longitude: 6.0658,
          isStepFree: true,
          verificationStatus: 'verified',
          publicationStatus: 'published',
        },
      ],
      edges: [
        {
          id: 'e-gate-lib',
          campusId: 'camp-1',
          fromNodeId: 'n-gate',
          toNodeId: 'n-lib',
          edgeName: 'Main Spine Walkway',
          distanceMeters: 125,
          estimatedCostSeconds: 93,
          directionality: 'bidirectional',
          isPedestrianAccessible: true,
          isStepFree: true,
          isCovered: false,
          surfaceType: 'paved',
          isClosed: false,
          verificationStatus: 'verified',
          publicationStatus: 'published',
          pathCoords: [
            { latitude: 5.1, longitude: 6.065 },
            { latitude: 5.1008, longitude: 6.0658 },
          ],
        },
      ],
      entrances: [],
      activeClosures: [],
      activeClosedEdgeIds: new Set<string>(),
      error: null,
    });

    render(
      <MemoryRouter initialEntries={['/map?location=university-library&directions=1']}>
        <PublicMapPage />
      </MemoryRouter>,
    );

    const gateBtn = await screen.findByRole('button', { name: 'Main Gate' });
    fireEvent.click(gateBtn);
    fireEvent.click(screen.getByRole('button', { name: /Get Walking Directions/i }));

    expect(await screen.findByText(/^125 m$/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Start Navigation/i }));
    expect(await screen.findByText(/Walking to University Library/i)).toBeInTheDocument();

    // Arrive cleanly with accurate GPS inside arrival radius
    act(() => {
      navWatchCb?.(makeGeoPosition(5.1008, 6.0658, 7));
    });

    expect(await screen.findByText(/Arrived at University Library/i)).toBeInTheDocument();
    expect(screen.getByAltText('University Library entrance photo')).toBeInTheDocument();
    expect(screen.getByText(/Enter through glass doors on east plaza/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Confirm Arrival/i }));
    expect(await screen.findByText(/Arrival confirmed\./i)).toBeInTheDocument();
  });
});
