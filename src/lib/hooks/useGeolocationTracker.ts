import { useCallback, useEffect, useRef, useState } from 'react';
import {
  classifyGpsAccuracy,
  type GpsAcquisitionPhase,
  type RawGpsReading,
} from '../geospatial/gpsQuality';

export type GpsPermissionStatus =
  | 'idle'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'unavailable'
  | 'timeout';

export type BrowserPermissionQueryState = 'granted' | 'prompt' | 'denied' | 'unknown';

export interface GeolocationErrorInfo {
  code: 'unsupported' | 'insecure_context' | 'permission_denied' | 'unavailable' | 'timeout';
  message: string;
}

function mapGeolocationError(err: GeolocationPositionError): {
  status: GpsPermissionStatus;
  error: GeolocationErrorInfo;
} {
  if (err.code === err.PERMISSION_DENIED) {
    return {
      status: 'denied',
      error: {
        code: 'permission_denied',
        message:
          'Location permission is turned off. Allow location access in browser site settings and turn on Precise Location.',
      },
    };
  }
  if (err.code === err.TIMEOUT) {
    return {
      status: 'timeout',
      error: {
        code: 'timeout',
        message:
          'Still waiting for a stronger outdoor GPS signal. Step away from building roofs or retry.',
      },
    };
  }
  return {
    status: 'unavailable',
    error: {
      code: 'unavailable',
      message:
        'Device location service is currently unavailable. Check that GPS / Location is switched on.',
    },
  };
}

function toRawReading(position: GeolocationPosition): RawGpsReading {
  const { coords, timestamp } = position;
  return {
    latitude: Number(coords.latitude.toFixed(7)),
    longitude: Number(coords.longitude.toFixed(7)),
    accuracyMeters: Number((coords.accuracy ?? 999).toFixed(2)),
    altitudeMeters:
      typeof coords.altitude === 'number' && Number.isFinite(coords.altitude)
        ? Number(coords.altitude.toFixed(2))
        : null,
    speedMps:
      typeof coords.speed === 'number' && Number.isFinite(coords.speed) && coords.speed >= 0
        ? Number(coords.speed.toFixed(2))
        : null,
    headingDegrees:
      typeof coords.heading === 'number' &&
      Number.isFinite(coords.heading) &&
      coords.heading >= 0 &&
      coords.heading <= 360
        ? Number(coords.heading.toFixed(1))
        : null,
    recordedAtIso: new Date(timestamp || Date.now()).toISOString(),
  };
}

function phaseForAccuracy(
  accuracyMeters: number,
  preferredMaxMeters = 12,
  cautionMaxMeters = 30,
): GpsAcquisitionPhase {
  const cls = classifyGpsAccuracy(accuracyMeters, {
    preferredMaxMeters,
    cautionMaxMeters,
  });
  if (cls === 'preferred') return 'ready';
  if (cls === 'caution') return 'moderate';
  return 'uncertain';
}

export interface AcquireInitialFixOptions {
  highAccuracy?: boolean;
  timeoutMs?: number;
  settleWaitMs?: number;
  targetAccuracyMeters?: number;
  cautionMaxMeters?: number;
  onProgress?: (reading: RawGpsReading, phase: GpsAcquisitionPhase) => void;
}

export function useGeolocationTracker() {
  const watchIdRef = useRef<number | null>(null);
  const currentReadingRef = useRef<RawGpsReading | null>(null);
  const initialFixCleanupRef = useRef<(() => void) | null>(null);
  const isMountedRef = useRef(true);

  const [permissionStatus, setPermissionStatus] = useState<GpsPermissionStatus>('idle');
  const [browserPermissionState, setBrowserPermissionState] =
    useState<BrowserPermissionQueryState>('unknown');
  const [acquisitionPhase, setAcquisitionPhase] = useState<GpsAcquisitionPhase>('idle');
  const [watching, setWatching] = useState(false);
  const [currentReading, setCurrentReading] = useState<RawGpsReading | null>(null);
  const [error, setError] = useState<GeolocationErrorInfo | null>(null);
  const [softWarning, setSoftWarning] = useState<string | null>(null);

  currentReadingRef.current = currentReading;

  const checkEnvironment = useCallback((): GeolocationErrorInfo | null => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      return {
        code: 'unsupported',
        message: 'Location services are not supported by this browser.',
      };
    }
    const isLocalhost =
      window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (!window.isSecureContext && !isLocalhost) {
      return {
        code: 'insecure_context',
        message: 'Location access requires HTTPS. Open UAT Navigate over a secure HTTPS address.',
      };
    }
    return null;
  }, []);

  const refreshBrowserPermissionState = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.permissions ||
      typeof navigator.permissions.query !== 'function'
    ) {
      return;
    }
    try {
      const result = await navigator.permissions.query({
        name: 'geolocation' as PermissionName,
      });
      if (!isMountedRef.current) return;
      if (result.state === 'granted' || result.state === 'prompt' || result.state === 'denied') {
        setBrowserPermissionState(result.state);
        if (result.state === 'denied') {
          setPermissionStatus('denied');
        }
      }
    } catch {
      // Safari / older browsers do not expose geolocation via Permissions API
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    void refreshBrowserPermissionState();
    return () => {
      isMountedRef.current = false;
      initialFixCleanupRef.current?.();
      initialFixCleanupRef.current = null;
    };
  }, [refreshBrowserPermissionState]);

  const stopWatching = useCallback(() => {
    if (
      watchIdRef.current !== null &&
      typeof navigator !== 'undefined' &&
      'geolocation' in navigator
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (isMountedRef.current) {
      setWatching(false);
    }
  }, []);

  const clearError = useCallback(() => {
    setError(null);
    setSoftWarning(null);
  }, []);

  /**
   * Warm-up GPS acquisition: obtains an immediate fix, and if accuracy is wider than targetAccuracyMeters
   * while watchPosition is supported, briefly refines outdoors before settling with the sharpest reading.
   */
  const acquireInitialFix = useCallback(
    (options: AcquireInitialFixOptions = {}): Promise<RawGpsReading> => {
      const {
        highAccuracy = true,
        timeoutMs = 15000,
        settleWaitMs = 3500,
        targetAccuracyMeters = 12,
        cautionMaxMeters = 30,
        onProgress,
      } = options;

      return new Promise((resolve, reject) => {
        const envErr = checkEnvironment();
        if (envErr) {
          setPermissionStatus('unavailable');
          setAcquisitionPhase('failed');
          setError(envErr);
          reject(new Error(envErr.message));
          return;
        }

        initialFixCleanupRef.current?.();
        setPermissionStatus('requesting');
        setAcquisitionPhase('getting_location');
        setError(null);
        setSoftWarning(null);

        let settled = false;
        let tempWatchId: number | null = null;
        let settleTimer: number | null = null;
        let bestReading: RawGpsReading | null = null;

        const cleanup = () => {
          if (settleTimer !== null) {
            window.clearTimeout(settleTimer);
            settleTimer = null;
          }
          if (
            tempWatchId !== null &&
            typeof navigator !== 'undefined' &&
            'geolocation' in navigator
          ) {
            navigator.geolocation.clearWatch(tempWatchId);
            tempWatchId = null;
          }
          if (initialFixCleanupRef.current === cleanup) {
            initialFixCleanupRef.current = null;
          }
        };
        initialFixCleanupRef.current = cleanup;

        const finishSuccess = (reading: RawGpsReading) => {
          if (settled) return;
          settled = true;
          cleanup();
          if (!isMountedRef.current) {
            resolve(reading);
            return;
          }
          const finalPhase = phaseForAccuracy(
            reading.accuracyMeters,
            targetAccuracyMeters,
            cautionMaxMeters,
          );
          setPermissionStatus('granted');
          setBrowserPermissionState('granted');
          setAcquisitionPhase(finalPhase);
          setCurrentReading(reading);
          setError(null);
          if (finalPhase === 'uncertain') {
            setSoftWarning(
              `Location is uncertain (±${Math.round(reading.accuracyMeters)} m). Stand outdoors where the sky is clear if accuracy needs to improve.`,
            );
          } else {
            setSoftWarning(null);
          }
          resolve(reading);
        };

        const finishFailure = (geoErr: GeolocationPositionError) => {
          if (settled) return;
          if (bestReading) {
            finishSuccess(bestReading);
            return;
          }
          settled = true;
          cleanup();
          const mapped = mapGeolocationError(geoErr);
          if (isMountedRef.current) {
            setPermissionStatus(mapped.status);
            if (mapped.status === 'denied') {
              setBrowserPermissionState('denied');
            }
            setAcquisitionPhase('failed');
            setError(mapped.error);
          }
          reject(new Error(mapped.error.message));
        };

        const recordCandidate = (reading: RawGpsReading) => {
          if (
            !bestReading ||
            reading.accuracyMeters < bestReading.accuracyMeters ||
            Date.parse(reading.recordedAtIso) > Date.parse(bestReading.recordedAtIso) + 5000
          ) {
            bestReading = reading;
          }
          if (isMountedRef.current) {
            setCurrentReading(bestReading);
            setPermissionStatus('granted');
          }

          if (bestReading.accuracyMeters <= targetAccuracyMeters) {
            finishSuccess(bestReading);
            return true;
          }

          if (isMountedRef.current) {
            setAcquisitionPhase('improving_accuracy');
            onProgress?.(bestReading, 'improving_accuracy');
          }
          return false;
        };

        navigator.geolocation.getCurrentPosition(
          (position) => {
            if (!isMountedRef.current && settled) return;
            const firstReading = toRawReading(position);
            const done = recordCandidate(firstReading);
            if (done) return;

            // Only wait for brief warm-up refinement if watchPosition is not already active
            if (settleWaitMs <= 0 || typeof navigator.geolocation.watchPosition !== 'function') {
              finishSuccess(bestReading ?? firstReading);
              return;
            }

            tempWatchId = navigator.geolocation.watchPosition(
              (watchPos) => {
                recordCandidate(toRawReading(watchPos));
              },
              () => {
                // Keep bestReading on transient refinement error
              },
              {
                enableHighAccuracy: highAccuracy,
                timeout: Math.max(4000, settleWaitMs),
                maximumAge: 0,
              },
            );

            settleTimer = window.setTimeout(() => {
              finishSuccess(bestReading ?? firstReading);
            }, settleWaitMs);
          },
          (geoErr) => {
            finishFailure(geoErr);
          },
          {
            enableHighAccuracy: highAccuracy,
            timeout: timeoutMs,
            maximumAge: 0,
          },
        );
      });
    },
    [checkEnvironment],
  );

  const captureSingleReading = useCallback(
    (highAccuracy = true): Promise<RawGpsReading> => {
      return acquireInitialFix({
        highAccuracy,
        timeoutMs: 15000,
        settleWaitMs: 0,
      });
    },
    [acquireInitialFix],
  );

  const startWatching = useCallback(
    (
      onReading: (reading: RawGpsReading) => void,
      options?: {
        highAccuracy?: boolean;
        preferredMaxMeters?: number;
        cautionMaxMeters?: number;
        onError?: (err: GeolocationErrorInfo) => void;
      },
    ) => {
      const envErr = checkEnvironment();
      if (envErr) {
        setPermissionStatus('unavailable');
        setAcquisitionPhase('failed');
        setError(envErr);
        options?.onError?.(envErr);
        return false;
      }

      // Guarantee a single active watcher instance
      stopWatching();
      setPermissionStatus('requesting');
      if (!currentReadingRef.current) {
        setAcquisitionPhase('getting_location');
      }
      setError(null);
      setSoftWarning(null);

      const prefMax = options?.preferredMaxMeters ?? 12;
      const cautMax = options?.cautionMaxMeters ?? 30;

      const id = navigator.geolocation.watchPosition(
        (position) => {
          const reading = toRawReading(position);
          const readingAgeMs = Date.now() - Date.parse(reading.recordedAtIso);
          const isStaleReading = Number.isFinite(readingAgeMs) && readingAgeMs > 30000;
          const phase = isStaleReading
            ? 'uncertain'
            : phaseForAccuracy(reading.accuracyMeters, prefMax, cautMax);

          setPermissionStatus('granted');
          setBrowserPermissionState('granted');
          setAcquisitionPhase(phase);
          setCurrentReading(reading);
          setError(null);
          if (isStaleReading) {
            setSoftWarning(
              'GPS reading is older than 30 seconds — holding gently until a fresh outdoor update arrives.',
            );
          } else if (phase === 'uncertain') {
            setSoftWarning(
              `Weak signal (±${Math.round(reading.accuracyMeters)} m) — recording continues and flags uncertain points for review.`,
            );
          } else {
            setSoftWarning(null);
          }
          onReading(reading);
        },
        (geoErr) => {
          const mapped = mapGeolocationError(geoErr);
          // Transient timeout while already tracking outdoors should remain soft & recoverable
          if (geoErr.code === geoErr.TIMEOUT && currentReadingRef.current) {
            setSoftWarning(mapped.error.message);
            return;
          }
          setPermissionStatus(mapped.status);
          if (mapped.status === 'denied') {
            setBrowserPermissionState('denied');
            setAcquisitionPhase('failed');
          }
          setError(mapped.error);
          options?.onError?.(mapped.error);
        },
        {
          enableHighAccuracy: options?.highAccuracy ?? true,
          timeout: 20000,
          maximumAge: 0,
        },
      );

      watchIdRef.current = id;
      setWatching(true);
      return true;
    },
    [checkEnvironment, stopWatching],
  );

  useEffect(() => {
    return () => {
      stopWatching();
    };
  }, [stopWatching]);

  return {
    permissionStatus,
    browserPermissionState,
    acquisitionPhase,
    watching,
    currentReading,
    error,
    softWarning,
    clearError,
    refreshBrowserPermissionState,
    acquireInitialFix,
    captureSingleReading,
    startWatching,
    stopWatching,
  };
}
