import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeHeadingDegrees } from '../geospatial/compass';

export type CompassPermissionState =
  | 'unsupported'
  | 'prompt'
  | 'granted'
  | 'denied'
  | 'unavailable';

interface ExtendedDeviceOrientationEvent extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
}

interface DeviceOrientationStatic {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export interface DeviceCompassState {
  headingDegrees: number | null;
  isAbsolute: boolean;
  permissionState: CompassPermissionState;
  statusNote: string;
  requestCompassPermission: () => Promise<void>;
}

export function useDeviceCompass(enabled = true): DeviceCompassState {
  const [headingDegrees, setHeadingDegrees] = useState<number | null>(null);
  const [isAbsolute, setIsAbsolute] = useState(false);
  const [permissionState, setPermissionState] = useState<CompassPermissionState>(() => {
    if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
      return 'unsupported';
    }
    const ctor = DeviceOrientationEvent as unknown as DeviceOrientationStatic;
    return typeof ctor.requestPermission === 'function' ? 'prompt' : 'granted';
  });
  const receivedRef = useRef(false);

  const requestCompassPermission = useCallback(async () => {
    if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
      setPermissionState('unsupported');
      return;
    }

    const ctor = DeviceOrientationEvent as unknown as DeviceOrientationStatic;
    if (typeof ctor.requestPermission === 'function') {
      try {
        const result = await ctor.requestPermission();
        setPermissionState(result === 'granted' ? 'granted' : 'denied');
      } catch {
        setPermissionState('denied');
      }
    } else {
      setPermissionState('granted');
    }
  }, []);

  useEffect(() => {
    if (!enabled || permissionState !== 'granted' || typeof window === 'undefined') {
      return;
    }

    const handleOrientation = (ev: Event) => {
      const event = ev as ExtendedDeviceOrientationEvent;
      if (typeof event.webkitCompassHeading === 'number' && Number.isFinite(event.webkitCompassHeading)) {
        receivedRef.current = true;
        setHeadingDegrees(normalizeHeadingDegrees(event.webkitCompassHeading));
        setIsAbsolute(true);
        return;
      }

      if (typeof event.alpha === 'number' && Number.isFinite(event.alpha)) {
        // Standard alpha is counter-clockwise from North; clockwise compass heading is (360 - alpha)
        receivedRef.current = true;
        const clockwise = normalizeHeadingDegrees(360 - event.alpha);
        setHeadingDegrees(clockwise);
        setIsAbsolute(Boolean(event.absolute));
      }
    };

    window.addEventListener('deviceorientationabsolute', handleOrientation, true);
    window.addEventListener('deviceorientation', handleOrientation, true);

    const noSensorTimer = window.setTimeout(() => {
      setPermissionState((prev) =>
        prev === 'granted' && !receivedRef.current ? 'unavailable' : prev,
      );
    }, 3500);

    return () => {
      window.clearTimeout(noSensorTimer);
      window.removeEventListener('deviceorientationabsolute', handleOrientation, true);
      window.removeEventListener('deviceorientation', handleOrientation, true);
    };
  }, [enabled, permissionState]);

  let statusNote = 'Compass active';
  if (permissionState === 'unsupported') {
    statusNote = 'Orientation sensors unsupported in this browser; using North-up map.';
  } else if (permissionState === 'prompt') {
    statusNote = 'Tap Enable Compass to grant device orientation access.';
  } else if (permissionState === 'denied') {
    statusNote = 'Compass permission denied; using North-up map and GPS travel course.';
  } else if (permissionState === 'unavailable' || headingDegrees === null) {
    statusNote = 'Compass sensor unavailable on this device; GPS travel heading used while moving.';
  } else if (!isAbsolute) {
    statusNote = 'Relative heading (move or calibrate in figure-8 outdoors for magnetic North).';
  }

  return {
    headingDegrees,
    isAbsolute,
    permissionState,
    statusNote,
    requestCompassPermission,
  };
}
