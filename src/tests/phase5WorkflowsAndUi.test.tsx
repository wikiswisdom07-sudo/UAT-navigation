import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PhotoPickerField } from '../components/media/PhotoPickerField';
import { GuidedTourDialog } from '../components/onboarding/GuidedTourDialog';
import { prepareProposedSegmentsFromSession } from '../lib/geospatial/guidedRouteBuilder';
import type { EvaluatedTrackPoint } from '../lib/geospatial/gpsQuality';
import { saveSurveyRecoverySnapshot } from '../lib/geospatial/surveyRecoveryBuffer';
import {
  ADMIN_GUIDED_TOUR_STEPS,
  ADMIN_TOUR_STORAGE_KEY,
  PUBLIC_TOUR_STORAGE_KEY,
  hasCompletedTour,
} from '../lib/onboarding/tourSteps';
import { AdminDashboardPage } from '../pages/admin/AdminDashboardPage';
import { AdminFacultiesPage } from '../pages/admin/AdminFacultiesPage';
import { AdminFieldSurveyRecorderPage } from '../pages/admin/AdminFieldSurveyRecorderPage';
import { AdminHelpPage } from '../pages/admin/AdminHelpPage';
import { AdminMediaPage } from '../pages/admin/AdminMediaPage';
import { AdminSurveyReviewPage } from '../pages/admin/AdminSurveyReviewPage';
import { HelpPage } from '../pages/public/HelpPage';
import { PublicMapPage } from '../pages/public/PublicMapPage';

const mocks = vi.hoisted(() => ({
  fetchAdminReferenceData: vi.fn(),
  fetchAdminDashboardSnapshot: vi.fn(),
  fetchAllPhotosAdmin: vi.fn(),
  fetchSiteMediaAssetsAdmin: vi.fn(),
  saveLocationAdmin: vi.fn(),
  uploadCampusPhotoAdmin: vi.fn(),
  uploadSiteMediaAssetAdmin: vi.fn(),
  publishCampusPhotoAdmin: vi.fn(),
  publishSiteMediaAssetAdmin: vi.fn(),
  fetchPhase3DashboardCounts: vi.fn(),
  fetchSurveySessionsAdmin: vi.fn(),
  createSurveySessionAdmin: vi.fn(),
  createSurveyCheckpointAdmin: vi.fn(),
  updateSurveySessionAdmin: vi.fn(),
  syncTrackPointsBatchAdmin: vi.fn(),
  createOrUpdateSurveySegmentAdmin: vi.fn(),
  fetchSurveySessionDetailAdmin: vi.fn(),
  fetchNavigationGraphAdmin: vi.fn(),
  saveNavigationNodeAdmin: vi.fn(),
  saveNavigationEdgeAdmin: vi.fn(),
  publishCampusNavigationGraphAdmin: vi.fn(),
  fetchPublicDirectory: vi.fn(),
  fetchPublicNavigationGraph: vi.fn(),
}));

vi.mock('../context/AdminAuthContext', () => ({
  useAdminAuth: () => ({
    user: { id: 'admin-1', email: 'wikistech07@gmail.com' },
    membership: {
      id: 'm-1',
      email: 'wikistech07@gmail.com',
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
  fetchAdminDashboardSnapshot: mocks.fetchAdminDashboardSnapshot,
  fetchGpsPolicySettingsAdmin: vi.fn().mockResolvedValue(null),
  fetchAllPhotosAdmin: mocks.fetchAllPhotosAdmin,
  fetchSiteMediaAssetsAdmin: mocks.fetchSiteMediaAssetsAdmin,
  saveLocationAdmin: mocks.saveLocationAdmin,
  uploadCampusPhotoAdmin: mocks.uploadCampusPhotoAdmin,
  uploadSiteMediaAssetAdmin: mocks.uploadSiteMediaAssetAdmin,
  publishCampusPhotoAdmin: mocks.publishCampusPhotoAdmin,
  publishSiteMediaAssetAdmin: mocks.publishSiteMediaAssetAdmin,
  setPrimaryPhotoAdmin: vi.fn(),
  deletePhotoAdmin: vi.fn(),
  deleteSiteMediaAssetAdmin: vi.fn(),
  unpublishSiteMediaAssetAdmin: vi.fn(),
  updateSiteMediaMetadataAdmin: vi.fn(),
  saveFacultyAdmin: vi.fn(),
}));

vi.mock('../lib/services/fieldSurveyService', () => ({
  fetchPhase3DashboardCounts: mocks.fetchPhase3DashboardCounts,
  fetchSurveySessionsAdmin: mocks.fetchSurveySessionsAdmin,
  createSurveySessionAdmin: mocks.createSurveySessionAdmin,
  createSurveyCheckpointAdmin: mocks.createSurveyCheckpointAdmin,
  updateSurveySessionAdmin: mocks.updateSurveySessionAdmin,
  syncTrackPointsBatchAdmin: mocks.syncTrackPointsBatchAdmin,
  createOrUpdateSurveySegmentAdmin: mocks.createOrUpdateSurveySegmentAdmin,
  fetchSurveySessionDetailAdmin: mocks.fetchSurveySessionDetailAdmin,
  fetchNavigationGraphAdmin: mocks.fetchNavigationGraphAdmin,
  saveNavigationNodeAdmin: mocks.saveNavigationNodeAdmin,
  saveNavigationEdgeAdmin: mocks.saveNavigationEdgeAdmin,
  splitNavigationEdgeAtJunctionAdmin: vi.fn(),
  publishCampusNavigationGraphAdmin: mocks.publishCampusNavigationGraphAdmin,
  toggleTrackPointExclusionAdmin: vi.fn(),
}));

vi.mock('../lib/services/campusDataService', () => ({
  fetchPublicDirectory: mocks.fetchPublicDirectory,
  fetchPublicNavigationGraph: mocks.fetchPublicNavigationGraph,
}));

vi.mock('../components/map/CampusMapProviderCanvas', () => ({
  CampusMapProviderCanvas: () => (
    <div data-testid="mock-campus-map">Mock Campus Map Canvas</div>
  ),
}));

function makeTrackPoint(
  seq: number,
  lat: number,
  lng: number,
  iso: string,
  opts: Partial<EvaluatedTrackPoint> = {},
): EvaluatedTrackPoint {
  return {
    clientPointId: `pt-${seq}`,
    sequenceNumber: seq,
    latitude: lat,
    longitude: lng,
    accuracyMeters: 6,
    altitudeMeters: 12,
    speedMps: 1.3,
    headingDegrees: 90,
    qualityClass: 'preferred',
    isExcluded: false,
    isGapMarker: false,
    flagReason: null,
    recordedAtIso: iso,
    syncStatus: 'synced',
    distanceFromPreviousMeters: 12,
    ...opts,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();

  if (typeof URL.createObjectURL !== 'function') {
    Object.defineProperty(URL, 'createObjectURL', {
      writable: true,
      value: vi.fn(() => 'blob:mock-preview'),
    });
  } else {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-preview');
  }
  if (typeof URL.revokeObjectURL !== 'function') {
    Object.defineProperty(URL, 'revokeObjectURL', {
      writable: true,
      value: vi.fn(),
    });
  } else {
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  }

  mocks.fetchAdminReferenceData.mockResolvedValue({
    campuses: [
      {
        id: 'camp-1',
        name: 'Toru-Orua Campus',
        university_name: 'University of Africa, Toru-Orua',
        center_lat: 5.1004,
        center_lng: 6.0652,
      },
    ],
    faculties: [
      {
        id: 'fac-1',
        campus_id: 'camp-1',
        name: 'Faculty of Basic and Applied Sciences',
        abbreviation: 'FBAS',
        description: 'Science programmes',
        publication_status: 'published',
      },
      {
        id: 'fac-2',
        campus_id: 'camp-1',
        name: 'Faculty of Arts and Humanities',
        abbreviation: 'FAH',
        description: null,
        publication_status: 'draft',
      },
    ],
    departments: [],
    categories: [{ id: 'cat-1', name: 'Academic Building' }],
    locations: [
      {
        id: 'loc-1',
        campus_id: 'camp-1',
        category_id: 'cat-1',
        faculty_id: 'fac-1',
        department_id: null,
        parent_location_id: null,
        name: 'Science Complex',
        slug: 'science-complex',
        alt_names: [],
        description: null,
        latitude: 5.101,
        longitude: 6.066,
        floor_info: null,
        room_number: null,
        entrance_instructions: null,
        accessibility_notes: null,
        opening_hours: null,
        public_contact: null,
        survey_accuracy_meters: 6,
        collection_method: 'field_gps',
        coordinate_provenance: 'GPS walk',
        verification_status: 'verified',
        verification_notes: null,
        publication_status: 'published',
      },
    ],
  });

  mocks.fetchAdminDashboardSnapshot.mockResolvedValue({
    publishedLocations: 4,
    draftLocations: 2,
    pendingPhotos: 1,
    recentLocations: [],
  });
  mocks.fetchPhase3DashboardCounts.mockResolvedValue({
    surveySessions: 2,
    recordedSegments: 5,
    verifiedEdges: 4,
    publishedEdges: 4,
    navigationNodes: 6,
    pendingReviewSessions: 1,
    activeClosures: 0,
  });
  mocks.fetchSurveySessionsAdmin.mockResolvedValue([]);
  mocks.fetchAllPhotosAdmin.mockResolvedValue([]);
  mocks.fetchSiteMediaAssetsAdmin.mockResolvedValue([]);
  mocks.fetchNavigationGraphAdmin.mockResolvedValue({
    nodes: [],
    edges: [],
    closures: [],
    revisions: [],
  });
});

describe('Phase 5 Guided Multi-Stop Route Builder', () => {
  it('slices multi-checkpoint walks into clean consecutive segments and flags gaps honestly without fabricating geometry', () => {
    const t0 = '2026-07-01T09:00:00.000Z';
    const t1 = '2026-07-01T09:00:10.000Z';
    const t2 = '2026-07-01T09:00:20.000Z';
    const t3 = '2026-07-01T09:01:00.000Z';

    const points: EvaluatedTrackPoint[] = [
      makeTrackPoint(1, 5.1, 6.065, t0),
      makeTrackPoint(2, 5.1002, 6.0652, t1),
      makeTrackPoint(3, 5.1004, 6.0654, t2),
      // Note: no points between t2 and t3 for the second leg
    ];

    const checkpoints = [
      {
        id: 'cp-1',
        session_id: 'sess-1',
        track_point_id: null,
        location_id: 'loc-gate',
        entrance_id: null,
        checkpoint_type: 'building_entrance' as const,
        label: 'Main Gate',
        latitude: 5.1,
        longitude: 6.065,
        accuracy_meters: 5,
        notes: null,
        photo_id: null,
        verification_status: 'pending_review' as const,
        captured_at: t0,
        created_at: t0,
        updated_at: t0,
      },
      {
        id: 'cp-2',
        session_id: 'sess-1',
        track_point_id: null,
        location_id: 'loc-lib',
        entrance_id: null,
        checkpoint_type: 'building_entrance' as const,
        label: 'Central Library',
        latitude: 5.1004,
        longitude: 6.0654,
        accuracy_meters: 5,
        notes: null,
        photo_id: null,
        verification_status: 'pending_review' as const,
        captured_at: t2,
        created_at: t2,
        updated_at: t2,
      },
      {
        id: 'cp-3',
        session_id: 'sess-1',
        track_point_id: null,
        location_id: 'loc-sci',
        entrance_id: null,
        checkpoint_type: 'building_entrance' as const,
        label: 'Faculty of Science',
        latitude: 5.101,
        longitude: 6.066,
        accuracy_meters: 6,
        notes: null,
        photo_id: null,
        verification_status: 'pending_review' as const,
        captured_at: t3,
        created_at: t3,
        updated_at: t3,
      },
    ];

    const existingNodes = [
      {
        id: 'node-gate',
        campus_id: 'camp-1',
        location_id: 'loc-gate',
        entrance_id: null,
        node_type: 'building_entrance' as const,
        name: 'Main Gate Entrance',
        latitude: 5.10002,
        longitude: 6.06502,
        is_step_free: true,
        verification_status: 'verified' as const,
        publication_status: 'published' as const,
        source_checkpoint_id: null,
      },
    ];

    const summary = prepareProposedSegmentsFromSession({
      surveyName: 'Morning Walk',
      points,
      checkpoints,
      existingNodes: existingNodes as never,
    });

    expect(summary.segments).toHaveLength(2);
    expect(summary.segments[0].segmentName).toBe('Main Gate to Central Library');
    expect(summary.segments[0].processedCoords.length).toBeGreaterThanOrEqual(2);
    expect(summary.segments[0].suggestedStartNodeId).toBe('node-gate');
    expect(summary.segments[0].suggestedJunctionNote).toContain('Main Gate Entrance');

    // Second segment has missing GPS data -> fewer than 2 coords so no polyline is fabricated
    expect(summary.segments[1].segmentName).toBe('Central Library to Faculty of Science');
    expect(summary.segments[1].processedCoords.length).toBeLessThan(2);
    expect(summary.segments[1].hasIncompleteRecording).toBe(true);
    expect(summary.segments[1].issueMessages).toContain(
      'This section of your walk has an incomplete GPS recording.',
    );
  });
});

describe('Phase 5 Media Picker & Website Image Upload Repair', () => {
  it('provides separate Take Photo (environment) and Choose From Gallery inputs, instant preview, HEIC message, and same-file reselection', () => {
    const onFileChange = vi.fn();
    const { rerender } = render(
      <PhotoPickerField
        file={null}
        onFileChange={onFileChange}
        galleryInputId="test-gallery"
        cameraInputId="test-camera"
      />,
    );

    const cameraInput = screen.getByLabelText(/Take Photo using device camera/i) as HTMLInputElement;
    const galleryInput = screen.getByLabelText(/Choose From Gallery/i) as HTMLInputElement;

    expect(cameraInput).toHaveAttribute('capture', 'environment');
    expect(galleryInput).not.toHaveAttribute('capture');

    // Reject HEIC with plain-English instructions
    const heicFile = new File(['heic-bytes'], 'IMG_1001.heic', { type: 'image/heic' });
    fireEvent.change(galleryInput, { target: { files: [heicFile] } });
    expect(
      screen.getByText(/This photo is in HEIC format\. Please use Take Photo or convert the image to JPG or PNG\./i),
    ).toBeInTheDocument();

    // Select a valid JPEG file
    const jpgFile = new File(['jpeg-bytes'], 'senate_front.jpg', { type: 'image/jpeg' });
    fireEvent.change(galleryInput, { target: { files: [jpgFile] } });
    expect(onFileChange).toHaveBeenCalledWith(jpgFile);

    rerender(
      <PhotoPickerField
        file={jpgFile}
        onFileChange={onFileChange}
        galleryInputId="test-gallery"
        cameraInputId="test-camera"
      />,
    );

    expect(screen.getByAltText(/Selected photograph preview: senate_front\.jpg/i)).toHaveAttribute(
      'src',
      'blob:mock-preview',
    );

    // Click Remove and confirm same file can be selected again
    fireEvent.click(screen.getByRole('button', { name: /Remove/i }));
    expect(onFileChange).toHaveBeenLastCalledWith(null);

    rerender(
      <PhotoPickerField
        file={null}
        onFileChange={onFileChange}
        galleryInputId="test-gallery"
        cameraInputId="test-camera"
      />,
    );
    fireEvent.change(galleryInput, { target: { files: [jpgFile] } });
    expect(onFileChange).toHaveBeenLastCalledWith(jpgFile);
  });

  it('triggers synchronized hidden file input when clicking Website Images Upload Image card button', async () => {
    render(
      <MemoryRouter initialEntries={['/admin-nav/media?tab=landing']}>
        <AdminMediaPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Website Images \(0\/10\)/i)).toBeInTheDocument();
    const hiddenInput = screen.getByLabelText(
      /Choose image file for Landing Hero Banner/i,
    ) as HTMLInputElement;
    const clickSpy = vi.spyOn(hiddenInput, 'click');

    const uploadButtons = screen.getAllByRole('button', { name: /^Upload Image$/i });
    fireEvent.click(uploadButtons[0]);
    expect(clickSpy).toHaveBeenCalledTimes(1);

    const bannerFile = new File(['png-bytes'], 'hero-uat.png', { type: 'image/png' });
    fireEvent.change(hiddenInput, { target: { files: [bannerFile] } });

    expect(await screen.findByText(/Ready to save "hero-uat\.png"/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Upload Draft Image/i })).not.toBeDisabled();
    expect(screen.getByRole('button', { name: /Upload & Publish to Website/i })).toBeInTheDocument();
  });
});

describe('Phase 5 Simplified Admin Dashboard, Guided Tour & Help', () => {
  it('renders plain-English dashboard, unfinished walk banner, and completes/persists the 8-step tour', async () => {
    saveSurveyRecoverySnapshot({
      sessionId: 'sess-rec-1',
      campusId: 'camp-1',
      surveyName: 'Main Gate to Library Walk',
      administratorId: 'admin-1',
      sessionStatus: 'paused',
      startedAtIso: '2026-07-01T08:00:00.000Z',
      nextSequenceNumber: 4,
      recordedDistanceMeters: 145,
      points: [],
      pendingCheckpoints: [],
      lastUpdatedIso: '2026-07-01T08:05:00.000Z',
      interruptionNote: null,
    });

    render(
      <MemoryRouter initialEntries={['/admin-nav']}>
        <Routes>
          <Route path="/admin-nav" element={<AdminDashboardPage />} />
          <Route path="/admin-nav/help" element={<AdminHelpPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Welcome back, Admin\./i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Start Campus Mapping/i })).toBeInTheDocument();
    expect(
      screen.getByText(/Continue Your Mapping Session: Main Gate to Library Walk/i),
    ).toBeInTheDocument();

    // Auto-opened 8-step admin tour
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Admin Quick Tour · Step 1 of 8/i)).toBeInTheDocument();

    for (let i = 0; i < 7; i++) {
      fireEvent.click(screen.getByRole('button', { name: /^Next$/i }));
    }
    expect(screen.getByText(/Admin Quick Tour · Step 8 of 8/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Finish Tour/i }));
    expect(hasCompletedTour(ADMIN_TOUR_STORAGE_KEY)).toBe(true);
  });

  it('allows restarting the Admin tour from AdminHelpPage back to /admin-nav?tour=1', async () => {
    window.localStorage.setItem(ADMIN_TOUR_STORAGE_KEY, 'true');

    render(
      <MemoryRouter initialEntries={['/admin-nav/help']}>
        <Routes>
          <Route path="/admin-nav/help" element={<AdminHelpPage />} />
          <Route path="/admin-nav" element={<AdminDashboardPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Restart Interactive Tour/i }));
    expect(hasCompletedTour(ADMIN_TOUR_STORAGE_KEY)).toBe(false);
    expect(await screen.findByText(/Welcome back, Admin\./i)).toBeInTheDocument();
    expect(screen.getByText(/Admin Quick Tour · Step 1 of 8/i)).toBeInTheDocument();
  });

  it('GuidedTourDialog supports Previous, Next, and Escape dismissal', () => {
    const onClose = vi.fn();
    const onComplete = vi.fn();

    render(
      <GuidedTourDialog
        open
        steps={ADMIN_GUIDED_TOUR_STEPS}
        tourLabel="Admin Quick Tour"
        onClose={onClose}
        onComplete={onComplete}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /^Next$/i }));
    expect(screen.getByText(/Step 2 of 8/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Previous/i }));
    expect(screen.getByText(/Step 1 of 8/i)).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('Phase 5 Guided Campus Mapping Recorder (7-Stage Flow)', () => {
  it('starts a guided walk cleanly, prevents duplicate starts, handles non-fatal photo failure with Retry Photo, and opens Mark This Place', async () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success({
        coords: {
          latitude: 5.1004,
          longitude: 6.0652,
          accuracy: 7,
          altitude: 10,
          altitudeAccuracy: 4,
          heading: 90,
          speed: 0,
          toJSON: () => ({}),
        },
        timestamp: Date.now(),
        toJSON: () => ({}),
      });
    });
    const watchPosition = vi.fn(() => 42);
    const clearWatch = vi.fn();

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition,
        watchPosition,
        clearWatch,
      },
    });

    mocks.saveLocationAdmin.mockImplementation(async (payload) => ({
      ...payload,
      id: 'loc-new-start',
    }));
    mocks.uploadCampusPhotoAdmin.mockRejectedValueOnce(new Error('Storage unavailable'));
    mocks.createSurveySessionAdmin.mockResolvedValue({
      id: 'sess-new-1',
      campus_id: 'camp-1',
      administrator_id: 'admin-1',
      survey_name: 'Walk from Main Gate',
      starting_location_id: 'loc-new-start',
      session_status: 'recording',
      review_status: 'pending_review',
      started_at: '2026-07-01T09:00:00.000Z',
      ended_at: null,
      recorded_distance_meters: 0,
      point_count: 0,
      checkpoint_count: 0,
      gap_count: 0,
      notes: null,
    });
    mocks.createSurveyCheckpointAdmin.mockResolvedValue({
      id: 'cp-start-1',
      session_id: 'sess-new-1',
      location_id: 'loc-new-start',
      entrance_id: null,
      checkpoint_type: 'building_entrance',
      label: 'Main Gate',
      latitude: 5.1004,
      longitude: 6.0652,
      accuracy_meters: 7,
      notes: 'Starting place',
      photo_id: null,
      captured_at: '2026-07-01T09:00:00.000Z',
    });
    mocks.updateSurveySessionAdmin.mockResolvedValue({});

    render(
      <MemoryRouter>
        <AdminFieldSurveyRecorderPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Ready to map the campus\?/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Get My Location/i }));
    expect(await screen.findByText(/GPS ready \(±7 m\)/i)).toBeInTheDocument();

    const nameInput = screen.getByPlaceholderText(/e\.g\. Main Gate, University Library/i);
    fireEvent.change(nameInput, { target: { value: 'Main Gate' } });

    // Attach optional photo (mocked to fail non-fatally)
    const galleryInput = screen.getByLabelText(/Choose From Gallery/i) as HTMLInputElement;
    const gatePhoto = new File(['img'], 'gate.jpg', { type: 'image/jpeg' });
    fireEvent.change(galleryInput, { target: { files: [gatePhoto] } });

    const startBtn = screen.getByRole('button', { name: /Save Place & Start Walking/i });
    fireEvent.click(startBtn);
    fireEvent.click(startBtn);

    // Transitioned to Stage 3 Walking Screen despite photo upload failure
    expect(await screen.findByRole('button', { name: /Mark This Place/i })).toBeInTheDocument();
    expect(mocks.saveLocationAdmin).toHaveBeenCalledTimes(1);
    expect(mocks.createSurveySessionAdmin).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /Retry Photo/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pause Mapping/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Finish Mapping/i })).toBeInTheDocument();

    // Open Stage 4 "Mark This Place" modal during active walk without stopping watchPosition
    fireEvent.click(screen.getByRole('button', { name: /Mark This Place/i }));
    expect(screen.getByRole('dialog', { name: /Mark This Place/i })).toBeInTheDocument();
    expect(clearWatch).not.toHaveBeenCalled();
  });
});

describe('Phase 5 Faculty Statuses & Multi-Stop Walk Review', () => {
  it('shows Not mapped yet vs Published on Map and Map This Place action on AdminFacultiesPage', async () => {
    render(
      <MemoryRouter>
        <AdminFacultiesPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText('Faculty of Basic and Applied Sciences'),
    ).toBeInTheDocument();
    expect(screen.getByText('Published on Map')).toBeInTheDocument();
    expect(screen.getByText('Not mapped yet')).toBeInTheDocument();

    const captureLink = screen.getByRole('link', { name: /Map This Place/i });
    expect(captureLink).toHaveAttribute('href', '/admin-nav/field-mapping/new?facultyId=fac-2');
    expect(screen.getByRole('link', { name: /Building \/ Room/i })).toHaveAttribute(
      'href',
      '/admin-nav/locations/loc-1',
    );
  });

  it('publishes multi-stop walk sections cleanly and shows Stage 7 confirmation', async () => {
    const t0 = '2026-07-01T09:00:00.000Z';
    const t1 = '2026-07-01T09:00:20.000Z';

    mocks.fetchSurveySessionDetailAdmin.mockResolvedValue({
      session: {
        id: 'sess-rev-1',
        campus_id: 'camp-1',
        administrator_id: 'admin-1',
        survey_name: 'Science Walk',
        starting_location_id: 'loc-1',
        session_status: 'awaiting_review',
        review_status: 'pending_review',
        started_at: t0,
        ended_at: t1,
        recorded_distance_meters: 95,
        point_count: 3,
        checkpoint_count: 2,
        gap_count: 0,
        notes: null,
      },
      points: [
        {
          id: 'p1',
          session_id: 'sess-rev-1',
          client_point_id: 'cp-p1',
          sequence_number: 1,
          latitude: 5.1,
          longitude: 6.065,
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
          id: 'p2',
          session_id: 'sess-rev-1',
          client_point_id: 'cp-p2',
          sequence_number: 2,
          latitude: 5.1004,
          longitude: 6.0654,
          accuracy_meters: 6,
          altitude_meters: null,
          speed_mps: 1.2,
          heading_degrees: 90,
          quality_class: 'preferred',
          is_excluded: false,
          is_gap_marker: false,
          flag_reason: null,
          recorded_at: '2026-07-01T09:00:10.000Z',
        },
        {
          id: 'p3',
          session_id: 'sess-rev-1',
          client_point_id: 'cp-p3',
          sequence_number: 3,
          latitude: 5.1008,
          longitude: 6.0658,
          accuracy_meters: 6,
          altitude_meters: null,
          speed_mps: 1.2,
          heading_degrees: 90,
          quality_class: 'preferred',
          is_excluded: false,
          is_gap_marker: false,
          flag_reason: null,
          recorded_at: t1,
        },
      ],
      checkpoints: [
        {
          id: 'chk-1',
          session_id: 'sess-rev-1',
          location_id: 'loc-1',
          entrance_id: null,
          checkpoint_type: 'building_entrance',
          label: 'Science Complex',
          latitude: 5.1,
          longitude: 6.065,
          accuracy_meters: 6,
          notes: null,
          photo_id: null,
          captured_at: t0,
        },
        {
          id: 'chk-2',
          session_id: 'sess-rev-1',
          location_id: 'loc-2',
          entrance_id: null,
          checkpoint_type: 'building_entrance',
          label: 'Central Library',
          latitude: 5.1008,
          longitude: 6.0658,
          accuracy_meters: 6,
          notes: null,
          photo_id: null,
          captured_at: t1,
        },
      ],
      segments: [],
    });

    mocks.saveNavigationNodeAdmin.mockImplementation(async (payload) => ({
      ...payload,
      id: `node-${payload.name}`,
    }));
    mocks.createOrUpdateSurveySegmentAdmin.mockResolvedValue({ id: 'seg-saved-1' });
    mocks.saveNavigationEdgeAdmin.mockResolvedValue({ id: 'edge-saved-1' });
    mocks.updateSurveySessionAdmin.mockResolvedValue({});
    mocks.publishCampusNavigationGraphAdmin.mockResolvedValue({});

    render(
      <MemoryRouter initialEntries={['/admin-nav/field-mapping/review/sess-rev-1']}>
        <Routes>
          <Route
            path="/admin-nav/field-mapping/review/:id"
            element={<AdminSurveyReviewPage />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Science Complex to Central Library/i)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Add Photo/i }).length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: /Approve & Publish Campus Map/i }));

    expect(
      await screen.findByRole('heading', { name: /Your campus map has been updated\./i }),
    ).toBeInTheDocument();
    expect(mocks.publishCampusNavigationGraphAdmin).toHaveBeenCalledTimes(1);
  });
});

describe('Phase 5 Public Map Two-Question Directions & Visitor Tour', () => {
  it('shows two-question planner, Main Gate shortcut when present, honest unmapped path message, and 6-step visitor tour', async () => {
    mocks.fetchPublicDirectory.mockResolvedValue({
      configured: true,
      campus: {
        id: 'camp-1',
        name: 'Toru-Orua Campus',
        center_lat: 5.1004,
        center_lng: 6.0652,
      },
      settings: null,
      categories: [{ id: 'cat-1', name: 'Landmark' }],
      faculties: [],
      departments: [],
      locations: [
        {
          id: 'loc-gate',
          name: 'Main Gate',
          slug: 'main-gate',
          category_id: 'cat-1',
          category_name: 'Landmark',
          faculty_id: null,
          faculty_name: null,
          department_id: null,
          department_name: null,
          parent_location_id: null,
          alt_names: [],
          description: 'Primary entrance to UAT',
          latitude: 5.1,
          longitude: 6.065,
          floor_info: null,
          room_number: null,
          entrance_instructions: null,
          accessibility_notes: null,
          opening_hours: null,
          public_contact: null,
          primaryPhotoUrl: null,
          photos: [],
        },
        {
          id: 'loc-lib',
          name: 'Central Library',
          slug: 'central-library',
          category_id: 'cat-1',
          category_name: 'Landmark',
          faculty_id: null,
          faculty_name: null,
          department_id: null,
          department_name: null,
          parent_location_id: null,
          alt_names: ['UAT Library'],
          description: 'University Library',
          latitude: 5.1012,
          longitude: 6.066,
          floor_info: null,
          room_number: null,
          entrance_instructions: null,
          accessibility_notes: null,
          opening_hours: null,
          public_contact: null,
          primaryPhotoUrl: null,
          photos: [],
        },
      ],
      error: null,
    });
    mocks.fetchPublicNavigationGraph.mockResolvedValue({
      configured: true,
      nodes: [],
      edges: [],
      entrances: [],
      activeClosures: [],
      activeClosedEdgeIds: new Set(),
      error: null,
    });

    render(
      <MemoryRouter initialEntries={['/map']}>
        <PublicMapPage />
      </MemoryRouter>,
    );

    // 6-step visitor tour opens automatically on first visit
    expect(await screen.findByText(/Campus Map Tour · Step 1 of 6/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Skip Tour/i }));
    expect(hasCompletedTour(PUBLIC_TOUR_STORAGE_KEY)).toBe(true);

    // Map is unobstructed by default; click Directions trigger to open planner
    fireEvent.click(screen.getByRole('button', { name: /Open walking directions/i }));

    expect(screen.getByText(/1\. Where are you\?/i)).toBeInTheDocument();
    expect(screen.getByText(/2\. Where are you going\?/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Use My Current Location/i })).toBeInTheDocument();
    const mainGateBtn = screen.getByRole('button', { name: /^Main Gate$/i });
    expect(mainGateBtn).toBeInTheDocument();

    fireEvent.click(mainGateBtn);
    fireEvent.click(screen.getByRole('button', { name: /Get Walking Directions/i }));

    expect(
      await screen.findByText(/A walking route to this place has not been mapped yet\./i),
    ).toBeInTheDocument();
  });

  it('HelpPage restarts the interactive map tour and navigates to /map?tour=1', async () => {
    window.localStorage.setItem(PUBLIC_TOUR_STORAGE_KEY, 'true');

    mocks.fetchPublicDirectory.mockResolvedValue({
      configured: false,
      campus: null,
      settings: null,
      categories: [],
      faculties: [],
      departments: [],
      locations: [],
      error: null,
    });
    mocks.fetchPublicNavigationGraph.mockResolvedValue({
      configured: false,
      nodes: [],
      edges: [],
      entrances: [],
      activeClosures: [],
      activeClosedEdgeIds: new Set(),
      error: null,
    });

    render(
      <MemoryRouter initialEntries={['/help']}>
        <Routes>
          <Route path="/help" element={<HelpPage />} />
          <Route path="/map" element={<PublicMapPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Start Interactive Map Tour/i }));
    expect(hasCompletedTour(PUBLIC_TOUR_STORAGE_KEY)).toBe(false);
    expect(await screen.findByText(/Campus Map Tour · Step 1 of 6/i)).toBeInTheDocument();
  });
});
