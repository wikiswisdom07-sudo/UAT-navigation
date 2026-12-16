import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockEnv = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  storageFrom: vi.fn(),
  getSession: vi.fn(),
  getAuthenticatorAssuranceLevel: vi.fn(),
  listFactors: vi.fn(),
  validateAndStripExifImage: vi.fn(),
}));

vi.mock('../config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../config/env')>();
  return {
    ...actual,
    APP_ENV_CONFIG: {
      ...actual.APP_ENV_CONFIG,
      appEnv: 'test',
      supabase: {
        url: 'https://uat-test.supabase.co',
        publishableKey: 'sb_publishable_test_key',
        hasValidUrl: true,
        hasValidKey: true,
        isConfigured: true,
        usingLegacyAnonKeyFallback: false,
        keyConflictWarning: null,
        hostLabel: 'uat-test.supabase.co',
      },
    },
  };
});

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      getSession: mockEnv.getSession,
      mfa: {
        getAuthenticatorAssuranceLevel: mockEnv.getAuthenticatorAssuranceLevel,
        listFactors: mockEnv.listFactors,
      },
    },
    from: mockEnv.from,
    rpc: mockEnv.rpc,
    storage: {
      from: mockEnv.storageFrom,
    },
  }),
}));

vi.mock('../lib/supabase/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/supabase/client')>();
  const fakeClient = {
    auth: {
      getSession: mockEnv.getSession,
      mfa: {
        getAuthenticatorAssuranceLevel: mockEnv.getAuthenticatorAssuranceLevel,
        listFactors: mockEnv.listFactors,
      },
    },
    from: mockEnv.from,
    rpc: mockEnv.rpc,
    storage: {
      from: mockEnv.storageFrom,
    },
  };

  return {
    ...actual,
    isSupabaseConfigured: true,
    SUPABASE_CONFIG_STATUS: {
      hasUrl: true,
      hasPublishableKey: true,
      isConfigured: true,
      usingLegacyAnonKeyFallback: false,
      keyConflictWarning: null,
      hostLabel: 'uat-test.supabase.co',
      googleMapsConfigured: false,
      appEnv: 'test',
    },
    getSupabaseClient: () => fakeClient,
  };
});

vi.mock('../lib/media/imageProcessor', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/media/imageProcessor')>();
  return {
    ...actual,
    validateAndStripExifImage: mockEnv.validateAndStripExifImage,
  };
});

vi.mock('../context/AdminAuthContext', () => ({
  useAdminAuth: () => ({
    user: { id: '3fec0445-dacc-44fa-ab47-71fd8704ff55', email: 'wikistech07@gmail.com' },
    membership: {
      id: 'mem-1',
      userId: '3fec0445-dacc-44fa-ab47-71fd8704ff55',
      email: 'wikistech07@gmail.com',
      fullName: 'UAT Super Administrator',
      role: 'super_admin',
      isActive: true,
    },
    session: { access_token: 'test-token', user: { id: '3fec0445-dacc-44fa-ab47-71fd8704ff55' } },
    loading: false,
    authError: null,
    signOut: vi.fn(),
  }),
}));

import {
  getDiagnosticTestObjectPath,
  inferImageContentTypeFromPath,
  isValidStorageBucket,
  normalizeSafeStoragePath,
  STORAGE_BUCKETS,
} from '../config/storage';
import { ErrorAlert } from '../components/ui/ErrorAlert';
import {
  deletePhotoAdmin,
  fetchAdminDashboardSnapshot,
  fetchAdminReferenceData,
  fetchAllPhotosAdmin,
  fetchLocationByIdAdmin,
  fetchSettingsAndCampusAdmin,
  publishCampusPhotoAdmin,
  publishSiteMediaAssetAdmin,
  saveDepartmentAdmin,
  saveFacultyAdmin,
  saveLocationAdmin,
  setPrimaryPhotoAdmin,
  uploadCampusPhotoAdmin,
  uploadSiteMediaAssetAdmin,
} from '../lib/services/adminDataService';
import { resolvePublishedPhotoUrl } from '../lib/services/campusDataService';
import {
  fetchPhase3DashboardCounts,
  publishCampusNavigationGraphAdmin,
  syncTrackPointsBatchAdmin,
} from '../lib/services/fieldSurveyService';
import {
  runStorageUploadSelfTest,
  runSupabaseConnectionDiagnostics,
} from '../lib/supabase/client';
import {
  AppSupabaseError,
  mapSupabaseError,
  sanitizeTechnicalText,
} from '../lib/supabase/errorMapper';
import { buildUniqueLocationSlug } from '../lib/validation/locationValidation';
import { AdminSettingsPage } from '../pages/admin/AdminSettingsPage';

function makeChain(result: { data?: unknown; count?: number | null; error?: unknown }) {
  const payload = {
    data: result.data ?? null,
    count: result.count ?? null,
    error: result.error ?? null,
  };
  const chain: Record<string, unknown> = {
    select: vi.fn().mockImplementation(() => chain),
    insert: vi.fn().mockImplementation(() => chain),
    update: vi.fn().mockImplementation(() => chain),
    upsert: vi.fn().mockImplementation(() => chain),
    delete: vi.fn().mockImplementation(() => chain),
    eq: vi.fn().mockImplementation(() => chain),
    neq: vi.fn().mockImplementation(() => chain),
    in: vi.fn().mockImplementation(() => chain),
    order: vi.fn().mockImplementation(() => chain),
    limit: vi.fn().mockImplementation(() => chain),
    maybeSingle: vi.fn().mockResolvedValue(payload),
    single: vi.fn().mockResolvedValue(payload),
    then: (resolve: (val: unknown) => void) => resolve(payload),
  };
  return chain;
}

describe('Phase 6A Storage Config, Error Mapper, Services & System Health', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEnv.getSession.mockResolvedValue({
      data: {
        session: {
          user: { id: '3fec0445-dacc-44fa-ab47-71fd8704ff55', email: 'wikistech07@gmail.com' },
        },
      },
      error: null,
    });
    mockEnv.getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: 'aal1', nextLevel: 'aal1' },
      error: null,
    });
    mockEnv.listFactors.mockResolvedValue({ data: { totp: [] }, error: null });
    mockEnv.validateAndStripExifImage.mockResolvedValue({
      blob: new Blob(['fake-webp'], { type: 'image/webp' }),
      mimeType: 'image/webp',
      extension: 'webp',
      width: 800,
      height: 600,
      originalBytes: 120000,
      processedBytes: 42000,
    });
  });

  it('1. validates centralized storage bucket config, safe path normalization, and MIME inference', () => {
    expect(STORAGE_BUCKETS.DRAFT).toBe('campus-photos-draft');
    expect(STORAGE_BUCKETS.PUBLISHED).toBe('campus-photos-published');
    expect(isValidStorageBucket('campus-photos-draft')).toBe(true);
    expect(isValidStorageBucket('campus-photos-published')).toBe(true);
    expect(isValidStorageBucket('unknown-bucket')).toBe(false);

    expect(normalizeSafeStoragePath('/locations/loc-1/img.webp')).toBe('locations/loc-1/img.webp');
    expect(() => normalizeSafeStoragePath('../secret/key.txt')).toThrow(/Invalid storage/i);

    expect(inferImageContentTypeFromPath('a/b/photo.jpg', 'application/octet-stream')).toBe(
      'image/jpeg',
    );
    expect(inferImageContentTypeFromPath('a/b/photo.png', '')).toBe('image/png');
    expect(inferImageContentTypeFromPath('a/b/photo.webp', 'image/webp')).toBe('image/webp');
    expect(getDiagnosticTestObjectPath('user-123')).toMatch(
      /^diagnostics\/user-123\/healthcheck-.*\.png$/,
    );
  });

  it('2. classifies PostgreSQL, Storage, and network errors cleanly while redacting secrets', () => {
    const bucketMissing = mapSupabaseError(
      { statusCode: '404', message: 'Bucket not found' },
      'upload photo',
      { isStorage: true },
    );
    expect(bucketMissing).toBeInstanceOf(AppSupabaseError);
    expect(bucketMissing.category).toBe('storage');
    expect(bucketMissing.userMessage).toMatch(/migrations 0004 and 0009/i);

    const rlsStorage = mapSupabaseError(
      { statusCode: '403', message: 'new row violates row-level security policy' },
      'publish photo',
      { isStorage: true },
    );
    expect(rlsStorage.category).toBe('permission');
    expect(rlsStorage.userMessage).toMatch(/403/i);

    const pg42501 = mapSupabaseError(
      { code: '42501', message: 'permission denied for table faculties' },
      'create faculty',
    );
    expect(pg42501.category).toBe('permission');
    expect(pg42501.userMessage).toContain('42501');
    expect(pg42501.userMessage).toContain('permission denied');

    const dupSlug = mapSupabaseError(
      { code: '23505', message: 'duplicate key value violates unique constraint "campus_locations_slug_key"' },
      'save location',
    );
    expect(dupSlug.category).toBe('conflict');
    expect(dupSlug.userMessage).toMatch(/URL slug/i);

    const fkErr = mapSupabaseError(
      { code: '23503', message: 'violates foreign key constraint' },
      'save department',
    );
    expect(fkErr.category).toBe('validation');

    const tooBig = mapSupabaseError(
      { statusCode: '413', message: 'The object exceeded the maximum allowed size' },
      'upload photo',
      { isStorage: true },
    );
    expect(tooBig.category).toBe('validation');
    expect(tooBig.userMessage).toMatch(/5 MB/i);

    const redacted = sanitizeTechnicalText(
      'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.abc_def sb_secret_12345',
    );
    expect(redacted).not.toContain('eyJhbGci');
    expect(redacted).not.toContain('sb_secret_12345');
  });

  it('3. enforces private draft isolation on resolvePublishedPhotoUrl', () => {
    const getPublicUrl = vi.fn().mockReturnValue({
      data: { publicUrl: 'https://uat-test.supabase.co/storage/v1/object/public/campus-photos-published/locations/1/a.webp' },
    });
    mockEnv.storageFrom.mockReturnValue({ getPublicUrl });

    expect(resolvePublishedPhotoUrl(STORAGE_BUCKETS.DRAFT, 'locations/1/a.webp')).toBeNull();
    expect(resolvePublishedPhotoUrl(STORAGE_BUCKETS.PUBLISHED, '../bad/path.webp')).toBeNull();
    expect(resolvePublishedPhotoUrl(STORAGE_BUCKETS.PUBLISHED, 'locations/1/a.webp')).toContain(
      'campus-photos-published',
    );
  });

  it('4. uploads location photo to campus-photos-draft and cleans up orphaned file if DB insert fails', async () => {
    const uploadMock = vi.fn().mockResolvedValue({ error: null });
    const removeMock = vi.fn().mockResolvedValue({ error: null });
    mockEnv.storageFrom.mockReturnValue({ upload: uploadMock, remove: removeMock });

    mockEnv.from.mockReturnValue(
      makeChain({
        data: null,
        error: { code: '42501', message: 'new row violates row-level security policy' },
      }),
    );

    const fakeFile = new File(['abc'], 'senate.jpg', { type: 'image/jpeg' });

    await expect(
      uploadCampusPhotoAdmin({
        file: fakeFile,
        locationId: 'loc-1',
        caption: 'Front view',
        altText: 'Senate Building exterior',
        photoType: 'exterior',
        photographerOrSource: 'Admin',
        usageAuthorization: 'Campus survey',
        uploadedBy: 'admin-1',
      }),
    ).rejects.toThrow(/42501/);

    expect(mockEnv.storageFrom).toHaveBeenCalledWith(STORAGE_BUCKETS.DRAFT);
    expect(uploadMock).toHaveBeenCalledWith(
      expect.stringMatching(/^locations\/loc-1\/.*\.webp$/),
      expect.any(Blob),
      expect.objectContaining({ contentType: 'image/webp', upsert: false }),
    );
    expect(removeMock).toHaveBeenCalledTimes(1);
  });

  it('5. publishes location photo from draft to published with normalized MIME and rolls back published copy on DB failure', async () => {
    const draftDownload = vi.fn().mockResolvedValue({
      data: new Blob(['bytes'], { type: 'application/octet-stream' }),
      error: null,
    });
    const draftRemove = vi.fn().mockResolvedValue({ error: null });
    const pubUpload = vi.fn().mockResolvedValue({ error: null });
    const pubRemove = vi.fn().mockResolvedValue({ error: null });

    mockEnv.storageFrom.mockImplementation((bucket: string) => {
      if (bucket === STORAGE_BUCKETS.DRAFT) {
        return { download: draftDownload, remove: draftRemove };
      }
      return { upload: pubUpload, remove: pubRemove };
    });

    // Simulate DB metadata update failure during publish
    mockEnv.from.mockReturnValue(
      makeChain({ data: null, error: { code: '42501', message: 'permission denied' } }),
    );

    await expect(
      publishCampusPhotoAdmin({
        id: 'photo-1',
        location_id: 'loc-1',
        storage_bucket: STORAGE_BUCKETS.DRAFT,
        storage_path: 'locations/loc-1/front.jpg',
        caption: null,
        alt_text: 'Front view',
        photo_type: 'exterior',
        photographer_or_source: null,
        usage_authorization: null,
        display_order: 0,
        is_primary: false,
        publication_status: 'draft',
        uploaded_by: 'admin-1',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
    ).rejects.toThrow(/permission denied/i);

    expect(pubUpload).toHaveBeenCalledWith(
      'locations/loc-1/front.jpg',
      expect.any(Blob),
      expect.objectContaining({ contentType: 'image/jpeg', upsert: false }),
    );
    // Published copy rolled back; draft copy NOT removed
    expect(pubRemove).toHaveBeenCalledWith(['locations/loc-1/front.jpg']);
    expect(draftRemove).not.toHaveBeenCalled();
  });

  it('6. preserves existing site_media_assets slot and cleans up draft upload when DB update fails', async () => {
    const uploadMock = vi.fn().mockResolvedValue({ error: null });
    const removeMock = vi.fn().mockResolvedValue({ error: null });
    mockEnv.storageFrom.mockReturnValue({ upload: uploadMock, remove: removeMock });

    const existingRow = {
      id: 'sm-1',
      slot_key: 'campusHero',
      storage_bucket: STORAGE_BUCKETS.PUBLISHED,
      storage_path: 'site-media/campusHero/old.webp',
      display_order: 0,
    };

    mockEnv.from
      .mockReturnValueOnce(makeChain({ data: existingRow, error: null }))
      .mockReturnValueOnce(
        makeChain({ data: null, error: { code: '42501', message: 'permission denied' } }),
      );

    await expect(
      uploadSiteMediaAssetAdmin({
        file: new File(['abc'], 'hero.webp', { type: 'image/webp' }),
        slotKey: 'campusHero',
        title: 'UAT Main Gate',
        caption: 'Campus arrival',
        altText: 'Main gate view',
        photographerOrSource: 'Staff',
        usageAuthorization: 'Authorized',
        uploadedBy: 'admin-1',
      }),
    ).rejects.toThrow(/permission denied/i);

    // Cleaned up only the newly uploaded draft path; old published file was untouched
    expect(removeMock).toHaveBeenCalledTimes(1);
    expect(removeMock.mock.calls[0][0][0]).not.toBe('site-media/campusHero/old.webp');

    // Also verify publishSiteMediaAssetAdmin happy path clears draft copy
    const dl = vi.fn().mockResolvedValue({
      data: new Blob(['ok'], { type: 'image/webp' }),
      error: null,
    });
    const draftRm = vi.fn().mockResolvedValue({ error: null });
    const pubUp = vi.fn().mockResolvedValue({ error: null });
    mockEnv.storageFrom.mockImplementation((b: string) =>
      b === STORAGE_BUCKETS.DRAFT ? { download: dl, remove: draftRm } : { upload: pubUp },
    );
    mockEnv.from.mockReturnValue(makeChain({ data: existingRow, error: null }));

    await publishSiteMediaAssetAdmin({
      id: 'sm-1',
      slot_key: 'campusHero',
      title: 'UAT Main Gate',
      caption: null,
      alt_text: 'Main gate view',
      storage_bucket: STORAGE_BUCKETS.DRAFT,
      storage_path: 'site-media/campusHero/new.webp',
      photographer_or_source: null,
      usage_authorization: null,
      is_authorized: false,
      display_order: 0,
      publication_status: 'draft',
      uploaded_by: 'admin-1',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    expect(pubUp).toHaveBeenCalledWith(
      'site-media/campusHero/new.webp',
      expect.any(Blob),
      expect.objectContaining({ contentType: 'image/webp', upsert: false }),
    );
    expect(draftRm).toHaveBeenCalledWith(['site-media/campusHero/new.webp']);
  });

  it('7. never swallows query errors on admin reads, primary photo updates, or storage deletion', async () => {
    const errChain = makeChain({
      data: null,
      error: { code: '42501', message: 'permission denied for table campus_locations' },
    });
    mockEnv.from.mockReturnValue(errChain);

    await expect(fetchAdminDashboardSnapshot()).rejects.toThrow(/42501/);
    await expect(fetchAdminReferenceData()).rejects.toThrow(/42501/);
    await expect(fetchLocationByIdAdmin('loc-1')).rejects.toThrow(/42501/);
    await expect(fetchAllPhotosAdmin()).rejects.toThrow(/42501/);
    await expect(fetchSettingsAndCampusAdmin()).rejects.toThrow(/42501/);
    await expect(fetchPhase3DashboardCounts()).rejects.toThrow(/42501/);

    // setPrimaryPhotoAdmin clears only existing primary and restores on failure
    mockEnv.from
      .mockReturnValueOnce(makeChain({ data: { id: 'photo-old' }, error: null }))
      .mockReturnValueOnce(makeChain({ data: null, error: null }))
      .mockReturnValueOnce(
        makeChain({ data: null, error: { code: '42501', message: 'permission denied' } }),
      )
      .mockReturnValueOnce(makeChain({ data: null, error: null }));

    await expect(setPrimaryPhotoAdmin('loc-1', 'photo-new')).rejects.toThrow(/permission denied/i);

    // deletePhotoAdmin reports non-404 storage remove errors
    mockEnv.from.mockReturnValue(makeChain({ data: null, error: null }));
    mockEnv.storageFrom.mockReturnValue({
      remove: vi.fn().mockResolvedValue({ error: { statusCode: '403', message: 'denied' } }),
    });

    await expect(
      deletePhotoAdmin({
        id: 'photo-1',
        location_id: 'loc-1',
        storage_bucket: STORAGE_BUCKETS.DRAFT,
        storage_path: 'locations/loc-1/img.webp',
        caption: null,
        alt_text: 'Alt',
        photo_type: 'exterior',
        photographer_or_source: null,
        usage_authorization: null,
        display_order: 0,
        is_primary: false,
        publication_status: 'draft',
        uploaded_by: 'admin-1',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
    ).rejects.toThrow(/403/);
  });

  it('8. handles faculties, departments, locations, survey batches, safe slugs, and publish RPC cleanly', async () => {
    expect(buildUniqueLocationSlug('!!!')).toMatch(/^place-[a-z0-9]+$/);
    expect(buildUniqueLocationSlug('Senate Building')).toMatch(/^senate-building-[a-z0-9]+$/);

    mockEnv.from.mockReturnValue(
      makeChain({
        data: null,
        error: { code: '23505', message: 'duplicate key value violates unique constraint "slug"' },
      }),
    );

    await expect(
      saveLocationAdmin(
        {
          campus_id: 'c-1',
          category_id: 'cat-1',
          faculty_id: null,
          department_id: null,
          parent_location_id: null,
          name: 'Senate Building',
          slug: 'senate-building',
          alt_names: [],
          description: null,
          latitude: 5.0,
          longitude: 6.0,
          floor_info: null,
          room_number: null,
          entrance_instructions: null,
          accessibility_notes: null,
          opening_hours: null,
          public_contact: null,
          survey_accuracy_meters: 5,
          collection_method: 'field_gps',
          coordinate_provenance: null,
          verification_status: 'unverified',
          verification_notes: null,
          publication_status: 'draft',
        },
        'admin-1',
      ),
    ).rejects.toThrow(/URL slug/i);

    await expect(
      saveFacultyAdmin({
        campus_id: 'c-1',
        name: 'Basic Sciences',
        abbreviation: 'FBAS',
        description: null,
        publication_status: 'draft',
      }),
    ).rejects.toThrow(/URL slug|duplicate/i);

    await expect(
      saveDepartmentAdmin({
        campus_id: 'c-1',
        faculty_id: 'f-1',
        name: 'Computer Science',
        abbreviation: 'CSC',
        description: null,
        publication_status: 'draft',
      }),
    ).rejects.toThrow(/URL slug|duplicate/i);

    mockEnv.from.mockReturnValue(
      makeChain({ data: [{ id: 'pt-1', client_point_id: 'cp-1' }], error: null }),
    );
    const synced = await syncTrackPointsBatchAdmin('sess-1', [
      {
        clientPointId: 'cp-1',
        sequenceNumber: 1,
        latitude: 5.01,
        longitude: 6.01,
        accuracyMeters: 6,
        altitudeMeters: null,
        speedMps: 1.2,
        headingDegrees: 90,
        qualityClass: 'preferred',
        isExcluded: false,
        isGapMarker: false,
        flagReason: null,
        recordedAtIso: new Date().toISOString(),
        syncStatus: 'pending',
        distanceFromPreviousMeters: 0,
      },
    ]);
    expect(synced).toHaveLength(1);

    mockEnv.rpc.mockResolvedValue({
      data: null,
      error: { message: 'Only Reviewers or Super Administrators may publish the campus navigation graph.' },
    });
    await expect(
      publishCampusNavigationGraphAdmin({
        campusId: 'c-1',
        revisionLabel: 'Rev 1',
        summary: 'Initial',
      }),
    ).rejects.toThrow(/Only Reviewers or Super Administrators/i);
  });

  it('9. runs subsystem diagnostics & temporary Storage upload self-test with cleanup verification', async () => {
    mockEnv.from.mockImplementation((table: string) => {
      if (table === 'admin_memberships') {
        return makeChain({ data: { role: 'super_admin', is_active: true }, error: null });
      }
      return makeChain({ data: [{ id: 'row-1' }], error: null });
    });

    const uploadFn = vi.fn().mockResolvedValue({ error: null });
    const createSignedUrlFn = vi
      .fn()
      .mockResolvedValue({ data: { signedUrl: 'https://uat-test.supabase.co/signed/ok' }, error: null });
    const removeFn = vi.fn().mockResolvedValue({ error: null });
    const listFn = vi.fn().mockResolvedValue({ data: [], error: null });

    mockEnv.storageFrom.mockReturnValue({
      list: listFn,
      upload: uploadFn,
      createSignedUrl: createSignedUrlFn,
      remove: removeFn,
    });

    const diag = await runSupabaseConnectionDiagnostics();
    expect(diag.subsystems.database.status).toBe('Connected');
    expect(diag.subsystems.authMembership.status).toBe('Connected');
    expect(diag.subsystems.draftBucket.status).toBe('Connected');
    expect(diag.subsystems.publishedBucket.status).toBe('Connected');

    const selfTest = await runStorageUploadSelfTest();
    expect(selfTest.status).toBe('Connected');
    expect(selfTest.cleanupCompleted).toBe(true);
    expect(uploadFn).toHaveBeenCalledWith(
      expect.stringMatching(/^diagnostics\/.*\/healthcheck-.*\.png$/),
      expect.any(Blob),
      expect.objectContaining({ contentType: 'image/png', upsert: false }),
    );
    expect(removeFn).toHaveBeenCalledTimes(1);
  });

  it('10. renders AdminSettingsPage Advanced -> System Health and ErrorAlert technical details', async () => {
    mockEnv.from.mockImplementation((table: string) => {
      if (table === 'application_settings') {
        return makeChain({
          data: {
            id: 1,
            public_app_name: 'UAT Navigate',
            landing_tagline: 'Your Campus. Your Direction.',
            public_contact_email: null,
            default_zoom: 16,
            enabled_map_providers: ['leaflet_osm'],
            gps_preferred_max_meters: 10,
            gps_caution_max_meters: 25,
            walking_speed_mps: 1.35,
            network_match_tolerance_meters: 35,
            arrival_radius_meters: 18,
          },
          error: null,
        });
      }
      if (table === 'campuses') {
        return makeChain({
          data: {
            id: 'c-1',
            name: 'UAT Main Campus',
            address: 'Toru-Orua',
            description: null,
            center_lat: null,
            center_lng: null,
          },
          error: null,
        });
      }
      if (table === 'admin_memberships') {
        const memberRow = {
          id: 'mem-1',
          user_id: '3fec0445-dacc-44fa-ab47-71fd8704ff55',
          email: 'wikistech07@gmail.com',
          full_name: 'UAT Super Administrator',
          role: 'super_admin',
          is_active: true,
        };
        const chain = makeChain({ data: [memberRow], error: null });
        chain.maybeSingle = vi.fn().mockResolvedValue({ data: memberRow, error: null });
        return chain;
      }
      return makeChain({ data: [], error: null });
    });

    mockEnv.storageFrom.mockReturnValue({
      list: vi.fn().mockResolvedValue({ data: [], error: null }),
      upload: vi.fn().mockResolvedValue({ error: null }),
      createSignedUrl: vi.fn().mockResolvedValue({
        data: { signedUrl: 'https://uat-test.supabase.co/signed/diag' },
        error: null,
      }),
      remove: vi.fn().mockResolvedValue({ error: null }),
    });

    await act(async () => {
      render(
        <MemoryRouter>
          <AdminSettingsPage />
        </MemoryRouter>,
      );
    });

    const advButton = await screen.findByRole('button', { name: /Advanced · System Health/i });
    fireEvent.click(advButton);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Test Connection/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Test Storage Upload/i })).toBeInTheDocument();
      expect(screen.getByText(/Draft Bucket \(campus-photos-draft\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Not tested/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Test Storage Upload/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Upload, signed preview URL, and temporary file cleanup succeeded/i),
      ).toBeInTheDocument();
    });

    const sampleErr = mapSupabaseError(
      { code: '42501', message: 'permission denied for table location_photos' },
      'publish location photo',
    );
    render(<ErrorAlert error={sampleErr} />);
    expect(screen.getByText(/Access blocked \(permission denied, code 42501\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Technical details/i)).toBeInTheDocument();
  });
});
