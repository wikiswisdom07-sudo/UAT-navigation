import type { SurveySessionStatus } from '../supabase/schema.types';
import type { EvaluatedTrackPoint } from './gpsQuality';

const LEGACY_STORAGE_KEY = 'uat_nav_survey_recovery_v1';

export function getRecoveryStorageKey(administratorId?: string | null): string {
  const trimmed = administratorId?.trim();
  return trimmed ? `${LEGACY_STORAGE_KEY}:${trimmed}` : LEGACY_STORAGE_KEY;
}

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
  lastConfirmedPosition?: {
    latitude: number;
    longitude: number;
    label: string;
    recordedAtIso: string;
  } | null;
}

export function saveSurveyRecoverySnapshot(snapshot: SurveyRecoverySnapshot): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const key = getRecoveryStorageKey(snapshot.administratorId);
    window.localStorage.setItem(key, JSON.stringify(snapshot));
  } catch {
    // Storage quota or restricted privacy context should not crash active field mapping
  }
}

export function loadSurveyRecoverySnapshot(
  administratorId?: string | null,
): SurveyRecoverySnapshot | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;

    const scopedKey = getRecoveryStorageKey(administratorId);
    const rawScoped = window.localStorage.getItem(scopedKey);
    if (rawScoped) {
      const parsed = JSON.parse(rawScoped) as SurveyRecoverySnapshot;
      if (parsed && typeof parsed.sessionId === 'string' && Array.isArray(parsed.points)) {
        if (
          administratorId &&
          parsed.administratorId &&
          parsed.administratorId !== administratorId
        ) {
          return null;
        }
        return parsed;
      }
    }

    // Legacy fallback only when administratorId matches the snapshot's owner
    if (scopedKey !== LEGACY_STORAGE_KEY) {
      const rawLegacy = window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (rawLegacy) {
        const parsed = JSON.parse(rawLegacy) as SurveyRecoverySnapshot;
        if (
          parsed &&
          typeof parsed.sessionId === 'string' &&
          Array.isArray(parsed.points) &&
          (!administratorId || !parsed.administratorId || parsed.administratorId === administratorId)
        ) {
          return parsed;
        }
      }
      return null;
    }

    // Zero-arg caller fallback: locate any active recovery snapshot in storage
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(`${LEGACY_STORAGE_KEY}:`)) {
        const raw = window.localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as SurveyRecoverySnapshot;
        if (parsed && typeof parsed.sessionId === 'string' && Array.isArray(parsed.points)) {
          return parsed;
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function clearSurveyRecoverySnapshot(administratorId?: string | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (administratorId) {
      window.localStorage.removeItem(getRecoveryStorageKey(administratorId));
      // Clear matching legacy key only if it belongs to this admin
      const rawLegacy = window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (rawLegacy) {
        try {
          const parsed = JSON.parse(rawLegacy) as SurveyRecoverySnapshot;
          if (!parsed?.administratorId || parsed.administratorId === administratorId) {
            window.localStorage.removeItem(LEGACY_STORAGE_KEY);
          }
        } catch {
          window.localStorage.removeItem(LEGACY_STORAGE_KEY);
        }
      }
      return;
    }

    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(`${LEGACY_STORAGE_KEY}:`)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage removal errors
  }
}

export function getUnsyncedPointCount(snapshot: SurveyRecoverySnapshot | null): number {
  if (!snapshot) return 0;
  return snapshot.points.filter((p) => p.syncStatus !== 'synced').length;
}
