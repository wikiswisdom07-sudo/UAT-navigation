import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import {
  getPublishValidationErrors,
  validateCoordinates,
} from '../lib/validation/locationValidation';
import {
  loadSurveyRecoverySnapshot,
  saveSurveyRecoverySnapshot,
  clearSurveyRecoverySnapshot,
  getUnsyncedPointCount,
} from '../lib/geospatial/surveyRecoveryBuffer';

describe('Publication, Coordinate & Recovery Security Checks', () => {
  it('blocks publishing locations lacking verified coordinates or pending review', () => {
    const unverifiedErrs = getPublishValidationErrors({
      name: 'Sample Block',
      campusId: 'camp-1',
      categoryId: 'cat-1',
      latitude: 5.1,
      longitude: 6.065,
      parentLocationId: null,
      verificationStatus: 'pending_review',
    });
    expect(unverifiedErrs.length).toBeGreaterThan(0);

    const noCoordsErrs = getPublishValidationErrors({
      name: 'Sample Block',
      campusId: 'camp-1',
      categoryId: 'cat-1',
      latitude: null,
      longitude: null,
      parentLocationId: null,
      verificationStatus: 'verified',
    });
    expect(noCoordsErrs.length).toBeGreaterThan(0);

    const validErrs = getPublishValidationErrors({
      name: 'Sample Block',
      campusId: 'camp-1',
      categoryId: 'cat-1',
      latitude: 5.1,
      longitude: 6.065,
      parentLocationId: null,
      verificationStatus: 'verified',
    });
    expect(validErrs).toHaveLength(0);
  });

  it('rejects null island and non-numeric coordinate submissions', () => {
    expect(validateCoordinates('0', '0').valid).toBe(false);
    expect(validateCoordinates('abc', '6.06').valid).toBe(false);
    expect(validateCoordinates('5.1005', '6.0652').valid).toBe(true);
  });

  it('persists and clears survey recovery buffers without crashing', () => {
    clearSurveyRecoverySnapshot();
    expect(loadSurveyRecoverySnapshot()).toBeNull();

    saveSurveyRecoverySnapshot({
      sessionId: 'sess-1',
      campusId: 'camp-1',
      surveyName: 'Main Gate Path',
      administratorId: 'admin-1',
      sessionStatus: 'recording',
      startedAtIso: '2026-06-01T10:00:00.000Z',
      nextSequenceNumber: 2,
      recordedDistanceMeters: 25,
      points: [
        {
          clientPointId: 'pt-1',
          sequenceNumber: 1,
          latitude: 5.1,
          longitude: 6.065,
          accuracyMeters: 6,
          altitudeMeters: null,
          speedMps: 1.2,
          headingDegrees: 90,
          qualityClass: 'preferred',
          isExcluded: false,
          isGapMarker: false,
          flagReason: null,
          syncStatus: 'pending',
          distanceFromPreviousMeters: 0,
          recordedAtIso: '2026-06-01T10:00:00.000Z',
        },
      ],
      pendingCheckpoints: [],
      lastUpdatedIso: '2026-06-01T10:00:05.000Z',
      interruptionNote: null,
    });

    const loaded = loadSurveyRecoverySnapshot();
    expect(loaded?.sessionId).toBe('sess-1');
    expect(getUnsyncedPointCount(loaded)).toBe(1);
    clearSurveyRecoverySnapshot();
    expect(loadSurveyRecoverySnapshot()).toBeNull();
  });

  it('enforces RLS separation and admin route protection in migration and App routing', () => {
    const rlsSql = readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/0006_phase3_functions_rls_and_audit.sql'),
      'utf8',
    );
    expect(rlsSql).toContain('CREATE POLICY survey_sessions_admin_select');
    expect(rlsSql).toContain('CREATE POLICY nav_nodes_public_read');
    expect(rlsSql).toContain('publish_campus_navigation_graph');

    const appSource = readFileSync(
      path.resolve(process.cwd(), 'src/App.tsx'),
      'utf8',
    );
    expect(appSource).toContain('<RequireAdminAuth>');
    expect(appSource).toContain('/admin-nav/field-mapping/new');
    expect(appSource).toContain('/admin-nav/routes');
  });
});
