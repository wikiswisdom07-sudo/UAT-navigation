import type { SurveySessionStatus } from '../supabase/schema.types';
import type { EvaluatedTrackPoint } from './gpsQuality';

const STORAGE_KEY = 'uat_nav_survey_recovery_v1';

export interface UnsyncedCheckpointDraft {
  clientCheckpointId: string;
  checkpointType: string;
  label: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  notes: string | null;
  locationId: string | null;
  capturedAtIso: string;
}

export interface SurveyRecoverySnapshot {
  sessionId: string;
  campusId: string;
  surveyName: string;
  administratorId: string;
  sessionStatus: SurveySessionStatus;
  startedAtIso: string;
  nextSequenceNumber: number;
  recordedDistanceMeters: number;
  points: EvaluatedTrackPoint[];
  pendingCheckpoints: UnsyncedCheckpointDraft[];
  lastUpdatedIso: string;
  interruptionNote: string | null;
}

export function saveSurveyRecoverySnapshot(snapshot: SurveyRecoverySnapshot): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Storage quota or restricted privacy context should not crash active field mapping
  }
}

export function loadSurveyRecoverySnapshot(): SurveyRecoverySnapshot | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SurveyRecoverySnapshot;
    if (!parsed || typeof parsed.sessionId !== 'string' || !Array.isArray(parsed.points)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearSurveyRecoverySnapshot(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

export function getUnsyncedPointCount(snapshot: SurveyRecoverySnapshot | null): number {
  if (!snapshot) return 0;
  return snapshot.points.filter((p) => p.syncStatus !== 'synced').length;
}
