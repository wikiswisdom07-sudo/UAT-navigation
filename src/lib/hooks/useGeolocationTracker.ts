import { useCallback, useEffect, useRef, useState } from 'react';
import type { RawGpsReading } from '../geospatial/gpsQuality';

export type GpsPermissionStatus =
  | 'idle'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'unavailable'
  | 'timeout';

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
          'Location permission was denied. Enable GPS access in your browser site settings to capture coordinates or navigate.',
      },
    };
  }
  if (err.code === err.TIMEOUT) {
    return {
      status: 'timeout',
      error: {
        code: 'timeout',
        message:
          'GPS signal acquisition timed out. Move to an open outdoor area away from thick overhangs and retry.',
      },
    };
  }
  return {
    status: 'unavailable',
    error: {
      code: 'unavailable',
      message:
        'Device GPS position is currently unavailable. Check that location services are turned on.',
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

export function useGeolocationTracker() {
  const watchIdRef = useRef<number | null>(null);
  const [permissionStatus, setPermissionStatus] = useState<GpsPermissionStatus>('idle');
  const [watching, setWatching] = useState(false);
  const [currentReading, setCurrentReading] = useState<RawGpsReading | null>(null);
  const [error, setError] = useState<GeolocationErrorInfo | null>(null);

  const checkEnvironment = useCallback((): GeolocationErrorInfo | null => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      return {
        code: 'unsupported',
        message: 'Geolocation API is not supported by this browser.',
      };
    }
    const isLocalhost =
      window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (!window.isSecureContext && !isLocalhost) {
      return {
        code: 'insecure_context',
        message: 'GPS access requires HTTPS. Open UAT Navigate over a secure HTTPS URL.',
      };
    }
    return null;
  }, []);

  const stopWatching = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setWatching(false);
  }, []);

  const captureSingleReading = useCallback(
    (highAccuracy = true): Promise<RawGpsReading> => {
      return new Promise((resolve, reject) => {
        const envErr = checkEnvironment();
        if (envErr) {
          setPermissionStatus('unavailable');
          setError(envErr);
          reject(new Error(envErr.message));
          return;
        }

        setPermissionStatus('requesting');
        setError(null);

        navigator.geolocation.getCurrentPosition(
          (position) => {
            const reading = toRawReading(position);
            setPermissionStatus('granted');
            setCurrentReading(reading);
            setError(null);
            resolve(reading);
          },
          (geoErr) => {
            const mapped = mapGeolocationError(geoErr);
            setPermissionStatus(mapped.status);
            setError(mapped.error);
            reject(new Error(mapped.error.message));
          },
          {
            enableHighAccuracy: highAccuracy,
            timeout: 15000,
            maximumAge: 0,
          },
        );
      });
    },
    [checkEnvironment],
  );

  const startWatching = useCallback(
    (
      onReading: (reading: RawGpsReading) => void,
      options?: { highAccuracy?: boolean; onError?: (err: GeolocationErrorInfo) => void },
    ) => {
      const envErr = checkEnvironment();
      if (envErr) {
        setPermissionStatus('unavailable');
        setError(envErr);
        options?.onError?.(envErr);
        return false;
      }

      // Prevent duplicate watchers
      stopWatching();
      setPermissionStatus('requesting');
      setError(null);

      const id = navigator.geolocation.watchPosition(
        (position) => {
          const reading = toRawReading(position);
          setPermissionStatus('granted');
          setCurrentReading(reading);
          setError(null);
          onReading(reading);
        },
        (geoErr) => {
          const mapped = mapGeolocationError(geoErr);
          setPermissionStatus(mapped.status);
          setError(mapped.error);
          options?.onError?.(mapped.error);
        },
        {
          enableHighAccuracy: options?.highAccuracy ?? true,
          timeout: 15000,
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
    watching,
    currentReading,
    error,
    captureSingleReading,
    startWatching,
    stopWatching,
  };
}
