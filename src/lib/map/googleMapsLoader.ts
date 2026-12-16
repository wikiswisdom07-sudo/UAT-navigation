import { isValidGoogleMapsApiKey } from '../../config/env';

export type GoogleMapsRuntimeStatus =
  | 'unconfigured'
  | 'idle'
  | 'loading'
  | 'ready'
  | 'auth_error'
  | 'quota_error'
  | 'network_error'
  | 'load_error';

export interface GoogleMapsLoaderState {
  status: GoogleMapsRuntimeStatus;
  message: string;
  checkedAtIso: string | null;
}

export interface GoogleMapsListenerHandle {
  remove: () => void;
}

export interface GoogleMapsSymbolLike {
  path: string;
  strokeColor?: string;
  strokeOpacity?: number;
  strokeWeight?: number;
  fillColor?: string;
  fillOpacity?: number;
  scale?: number;
}

export interface GoogleMapsPolylineLike {
  setMap: (map: unknown) => void;
  setOptions?: (opts: Record<string, unknown>) => void;
}

export interface GoogleMapsPolygonLike {
  setMap: (map: unknown) => void;
}

export interface GoogleMapsCircleLike {
  setMap: (map: unknown) => void;
  setCenter?: (pos: { lat: number; lng: number }) => void;
  setRadius?: (radius: number) => void;
}

export interface GoogleMapsAdvancedMarkerLike {
  map: unknown;
  position: { lat: number; lng: number } | null;
  content?: HTMLElement | null;
  title?: string;
  zIndex?: number | null;
  addListener?: (event: string, cb: () => void) => GoogleMapsListenerHandle;
}

export interface GoogleMapsLegacyMarkerLike {
  setMap: (map: unknown) => void;
  addListener: (event: string, cb: () => void) => GoogleMapsListenerHandle;
}

export interface GoogleMapsInstanceLike {
  addListener: (
    event: string,
    cb: (ev: { latLng?: { lat: () => number; lng: () => number } }) => void,
  ) => GoogleMapsListenerHandle;
  setCenter: (pos: { lat: number; lng: number }) => void;
  panTo?: (pos: { lat: number; lng: number }) => void;
  getCenter?: () => { lat: () => number; lng: () => number } | undefined;
  getZoom?: () => number | undefined;
  setZoom?: (zoom: number) => void;
  setMapTypeId?: (mapTypeId: string) => void;
  getMapTypeId?: () => string | undefined;
  setHeading?: (heading: number) => void;
  setTilt?: (tilt: number) => void;
  fitBounds?: (bounds: unknown, padding?: number | Record<string, number>) => void;
}

export interface GoogleMapsGlobalApi {
  maps?: {
    importLibrary?: (name: string) => Promise<Record<string, unknown>>;
    event?: {
      removeListener?: (handle: GoogleMapsListenerHandle) => void;
    };
    Map: new (
      el: HTMLElement,
      opts: {
        center: { lat: number; lng: number };
        zoom: number;
        mapTypeId?: string;
        mapId?: string;
        disableDefaultUI?: boolean;
        gestureHandling?: string;
        clickableIcons?: boolean;
        internalUsageAttributionIds?: string[];
      },
    ) => GoogleMapsInstanceLike;
    LatLngBounds: new () => {
      extend: (pos: { lat: number; lng: number }) => void;
    };
    Polyline: new (opts: {
      path: Array<{ lat: number; lng: number }>;
      geodesic?: boolean;
      strokeColor?: string;
      strokeOpacity?: number;
      strokeWeight?: number;
      zIndex?: number;
      icons?: Array<{
        icon: GoogleMapsSymbolLike;
        offset?: string;
        repeat?: string;
      }>;
      map: unknown;
    }) => GoogleMapsPolylineLike;
    Polygon: new (opts: {
      paths: Array<Array<{ lat: number; lng: number }>>;
      strokeColor?: string;
      strokeOpacity?: number;
      strokeWeight?: number;
      fillColor?: string;
      fillOpacity?: number;
      clickable?: boolean;
      zIndex?: number;
      map: unknown;
    }) => GoogleMapsPolygonLike;
    Circle: new (opts: {
      center: { lat: number; lng: number };
      radius: number;
      strokeColor?: string;
      strokeOpacity?: number;
      strokeWeight?: number;
      fillColor?: string;
      fillOpacity?: number;
      zIndex?: number;
      map: unknown;
    }) => GoogleMapsCircleLike;
    Marker?: new (opts: {
      position: { lat: number; lng: number };
      map: unknown;
      title?: string;
      zIndex?: number;
      icon?: { url: string };
    }) => GoogleMapsLegacyMarkerLike;
    marker?: {
      AdvancedMarkerElement?: new (opts: {
        map: unknown;
        position: { lat: number; lng: number };
        content?: HTMLElement;
        title?: string;
        zIndex?: number;
        gmpClickable?: boolean;
      }) => GoogleMapsAdvancedMarkerLike;
    };
  };
}

export interface LoadedGoogleMapsBundle {
  ok: boolean;
  status: GoogleMapsRuntimeStatus;
  message: string;
  gmaps: NonNullable<GoogleMapsGlobalApi['maps']> | null;
  AdvancedMarkerElement:
    | (new (opts: {
        map: unknown;
        position: { lat: number; lng: number };
        content?: HTMLElement;
        title?: string;
        zIndex?: number;
        gmpClickable?: boolean;
      }) => GoogleMapsAdvancedMarkerLike)
    | null;
}

const DEFAULT_SCRIPT_TIMEOUT_MS = 10000;
const CALLBACK_NAME = '__uatGoogleMapsInitCallback';
const SCRIPT_SELECTOR = 'script[data-uat-gmaps-loader="true"], script[src*="maps.googleapis.com/maps/api/js"]';

let currentState: GoogleMapsLoaderState = {
  status: 'idle',
  message: 'Google Maps script has not been requested yet.',
  checkedAtIso: null,
};

let inFlightPromise: Promise<LoadedGoogleMapsBundle> | null = null;
let cachedReadyBundle: LoadedGoogleMapsBundle | null = null;
let lastLoadedKey = '';
let authHookInstalled = false;
let consoleObserverInstalled = false;
let originalConsoleError: ((...args: unknown[]) => void) | null = null;
const listeners = new Set<(state: GoogleMapsLoaderState) => void>();

function notifyListeners(next: GoogleMapsLoaderState) {
  currentState = next;
  for (const cb of listeners) {
    try {
      cb(next);
    } catch {
      // Ignore subscriber failure
    }
  }
}

export function getGoogleMapsLoaderState(): GoogleMapsLoaderState {
  return currentState;
}

export function subscribeGoogleMapsStatus(
  cb: (state: GoogleMapsLoaderState) => void,
): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function classifyGoogleErrorText(text: string): {
  status: GoogleMapsRuntimeStatus;
  message: string;
} | null {
  const lower = text.toLowerCase();
  if (
    lower.includes('overquotamaperror') ||
    lower.includes('exceeded your daily request quota') ||
    lower.includes('rate limit')
  ) {
    return {
      status: 'quota_error',
      message:
        'Google Maps quota limit reached for this API key. Falling back to Standard OpenStreetMap.',
    };
  }
  if (
    lower.includes('invalidkeymaperror') ||
    lower.includes('referernotallowedmaperror') ||
    lower.includes('apinotactivatedmaperror') ||
    lower.includes('billingnotenabledmaperror') ||
    lower.includes('expiredkeymaperror') ||
    lower.includes('deletedapikeymaperror')
  ) {
    return {
      status: 'auth_error',
      message:
        'Google Maps rejected the API key, domain referrer, billing status, or API activation. Falling back to Standard OpenStreetMap.',
    };
  }
  return null;
}

function installErrorObservers() {
  if (typeof window === 'undefined') return;

  if (!authHookInstalled) {
    authHookInstalled = true;
    const win = window as unknown as {
      gm_authFailure?: () => void;
    };
    const previousAuthFailure = win.gm_authFailure;
    win.gm_authFailure = () => {
      if (typeof previousAuthFailure === 'function' && previousAuthFailure !== win.gm_authFailure) {
        try {
          previousAuthFailure();
        } catch {
          // Ignore legacy hook error
        }
      }
      notifyListeners({
        status: 'auth_error',
        message:
          'Google Maps authentication failed (check API key, HTTP referrer restrictions, billing, or Maps JavaScript API activation). Falling back to Standard OpenStreetMap.',
        checkedAtIso: new Date().toISOString(),
      });
    };
  }

  if (!consoleObserverInstalled && typeof console !== 'undefined' && typeof console.error === 'function') {
    consoleObserverInstalled = true;
    originalConsoleError = console.error.bind(console);
    console.error = (...args: unknown[]) => {
      const joined = args
        .map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.message : ''))
        .join(' ');
      const classified = classifyGoogleErrorText(joined);
      if (classified) {
        notifyListeners({
          status: classified.status,
          message: classified.message,
          checkedAtIso: new Date().toISOString(),
        });
      }
      originalConsoleError?.(...args);
    };
  }
}

async function resolveLibraries(): Promise<LoadedGoogleMapsBundle> {
  const win = window as unknown as { google?: GoogleMapsGlobalApi };
  const gmaps = win.google?.maps;
  if (!gmaps) {
    return {
      ok: false,
      status: 'load_error',
      message: 'Google Maps script finished loading without exposing google.maps.',
      gmaps: null,
      AdvancedMarkerElement: null,
    };
  }

  if (currentState.status === 'auth_error' || currentState.status === 'quota_error') {
    return {
      ok: false,
      status: currentState.status,
      message: currentState.message,
      gmaps: null,
      AdvancedMarkerElement: null,
    };
  }

  let advancedMarkerCtor = gmaps.marker?.AdvancedMarkerElement ?? null;

  if (typeof gmaps.importLibrary === 'function') {
    try {
      await gmaps.importLibrary('maps');
    } catch {
      return {
        ok: false,
        status: 'load_error',
        message: 'Could not initialize Google Maps core library.',
        gmaps: null,
        AdvancedMarkerElement: null,
      };
    }

    try {
      const markerLib = (await gmaps.importLibrary('marker')) as {
        AdvancedMarkerElement?: LoadedGoogleMapsBundle['AdvancedMarkerElement'];
      };
      if (markerLib?.AdvancedMarkerElement) {
        advancedMarkerCtor = markerLib.AdvancedMarkerElement;
      }
    } catch {
      // Optional marker library fallback if mocked or blocked
    }
  }

  const liveState = getGoogleMapsLoaderState();
  if (liveState.status === 'auth_error' || liveState.status === 'quota_error') {
    return {
      ok: false,
      status: liveState.status,
      message: liveState.message,
      gmaps: null,
      AdvancedMarkerElement: null,
    };
  }

  if (typeof gmaps.Map !== 'function') {
    return {
      ok: false,
      status: 'load_error',
      message: 'Google Maps Map constructor is unavailable.',
      gmaps: null,
      AdvancedMarkerElement: null,
    };
  }

  const bundle: LoadedGoogleMapsBundle = {
    ok: true,
    status: 'ready',
    message: 'Google Maps JavaScript API initialized and ready.',
    gmaps,
    AdvancedMarkerElement: advancedMarkerCtor,
  };
  cachedReadyBundle = bundle;

  notifyListeners({
    status: 'ready',
    message: bundle.message,
    checkedAtIso: new Date().toISOString(),
  });

  return bundle;
}

/**
 * Lazily loads the official Google Maps JavaScript API only when requested.
 * Deduplicates script injection, detects authentication/quota/network failures without
 * exposing any API key, and never throws uncaught rejections to the UI.
 */
export async function loadGoogleMapsApi(
  apiKey: string,
  timeoutMs = DEFAULT_SCRIPT_TIMEOUT_MS,
): Promise<LoadedGoogleMapsBundle> {
  const trimmedKey = apiKey.trim();

  if (!trimmedKey || !isValidGoogleMapsApiKey(trimmedKey)) {
    const msg = 'Optional Google Maps API key is missing or malformed.';
    notifyListeners({
      status: trimmedKey ? 'auth_error' : 'unconfigured',
      message: msg,
      checkedAtIso: new Date().toISOString(),
    });
    return {
      ok: false,
      status: trimmedKey ? 'auth_error' : 'unconfigured',
      message: msg,
      gmaps: null,
      AdvancedMarkerElement: null,
    };
  }

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      ok: false,
      status: 'load_error',
      message: 'Browser DOM unavailable for Google Maps loading.',
      gmaps: null,
      AdvancedMarkerElement: null,
    };
  }

  if (
    lastLoadedKey === trimmedKey &&
    (currentState.status === 'auth_error' || currentState.status === 'quota_error')
  ) {
    return {
      ok: false,
      status: currentState.status,
      message: currentState.message,
      gmaps: null,
      AdvancedMarkerElement: null,
    };
  }

  installErrorObservers();

  const win = window as unknown as {
    google?: GoogleMapsGlobalApi;
    [CALLBACK_NAME]?: () => void;
  };

  if (
    cachedReadyBundle?.ok &&
    lastLoadedKey === trimmedKey &&
    currentState.status === 'ready' &&
    win.google?.maps === cachedReadyBundle.gmaps
  ) {
    return cachedReadyBundle;
  }

  if (win.google?.maps?.Map || typeof win.google?.maps?.importLibrary === 'function') {
    lastLoadedKey = trimmedKey;
    return resolveLibraries();
  }

  if (inFlightPromise && lastLoadedKey === trimmedKey) {
    return inFlightPromise;
  }

  lastLoadedKey = trimmedKey;
  notifyListeners({
    status: 'loading',
    message: 'Loading Google Maps JavaScript API...',
    checkedAtIso: new Date().toISOString(),
  });

  inFlightPromise = new Promise<LoadedGoogleMapsBundle>((resolve) => {
    let settled = false;
    const finish = (bundle: LoadedGoogleMapsBundle) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (win[CALLBACK_NAME]) {
        delete win[CALLBACK_NAME];
      }
      if (!bundle.ok) {
        inFlightPromise = null;
      }
      resolve(bundle);
    };

    const timer = window.setTimeout(() => {
      const msg =
        'Google Maps script timed out. Check internet connectivity or switch to Standard OpenStreetMap.';
      notifyListeners({
        status: 'network_error',
        message: msg,
        checkedAtIso: new Date().toISOString(),
      });
      finish({
        ok: false,
        status: 'network_error',
        message: msg,
        gmaps: null,
        AdvancedMarkerElement: null,
      });
    }, timeoutMs);

    const resolveAfterTick = () => {
      // Allow a brief tick so immediate gm_authFailure/console errors settle
      window.setTimeout(() => {
        void resolveLibraries().then((bundle) => {
          if (!bundle.ok) {
            notifyListeners({
              status: bundle.status,
              message: bundle.message,
              checkedAtIso: new Date().toISOString(),
            });
          }
          finish(bundle);
        });
      }, 25);
    };

    win[CALLBACK_NAME] = resolveAfterTick;

    const existingScript = document.querySelector(SCRIPT_SELECTOR) as HTMLScriptElement | null;
    if (existingScript) {
      if (win.google?.maps?.Map || typeof win.google?.maps?.importLibrary === 'function') {
        resolveAfterTick();
        return;
      }
      existingScript.addEventListener('load', resolveAfterTick, { once: true });
      existingScript.addEventListener(
        'error',
        () => {
          const msg =
            'Could not load Google Maps script (network or content security block). Using Standard OpenStreetMap.';
          notifyListeners({
            status: 'network_error',
            message: msg,
            checkedAtIso: new Date().toISOString(),
          });
          finish({
            ok: false,
            status: 'network_error',
            message: msg,
            gmaps: null,
            AdvancedMarkerElement: null,
          });
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      trimmedKey,
    )}&v=weekly&loading=async&callback=${CALLBACK_NAME}`;
    script.async = true;
    script.defer = true;
    script.setAttribute('data-uat-gmaps-loader', 'true');
    script.addEventListener('load', () => {
      if (!win[CALLBACK_NAME]) {
        resolveAfterTick();
      }
    });
    script.addEventListener('error', () => {
      const msg =
        'Could not reach Google Maps JavaScript API. Using Standard OpenStreetMap.';
      notifyListeners({
        status: 'network_error',
        message: msg,
        checkedAtIso: new Date().toISOString(),
      });
      finish({
        ok: false,
        status: 'network_error',
        message: msg,
        gmaps: null,
        AdvancedMarkerElement: null,
      });
    });

    document.head.appendChild(script);
  });

  return inFlightPromise;
}

/**
 * Explicitly probes Google Maps script initialization & authentication for System Health checks.
 */
export async function probeGoogleMapsAvailability(
  apiKey: string,
): Promise<GoogleMapsLoaderState> {
  if (!apiKey || !isValidGoogleMapsApiKey(apiKey)) {
    const next: GoogleMapsLoaderState = {
      status: apiKey.trim() ? 'auth_error' : 'unconfigured',
      message: apiKey.trim()
        ? 'Configured Google Maps API key appears malformed or contains invalid characters.'
        : 'Optional VITE_GOOGLE_MAPS_API_KEY is not configured.',
      checkedAtIso: new Date().toISOString(),
    };
    notifyListeners(next);
    return next;
  }

  const res = await loadGoogleMapsApi(apiKey, 6500);
  return {
    status: res.status,
    message: res.message,
    checkedAtIso: new Date().toISOString(),
  };
}

/**
 * Resets internal loader state cleanly for isolated unit/integration tests.
 */
export function resetGoogleMapsLoaderForTests() {
  inFlightPromise = null;
  cachedReadyBundle = null;
  lastLoadedKey = '';
  if (consoleObserverInstalled && originalConsoleError) {
    console.error = originalConsoleError;
    consoleObserverInstalled = false;
    originalConsoleError = null;
  }
  authHookInstalled = false;
  currentState = {
    status: 'idle',
    message: 'Google Maps script has not been requested yet.',
    checkedAtIso: null,
  };
}
