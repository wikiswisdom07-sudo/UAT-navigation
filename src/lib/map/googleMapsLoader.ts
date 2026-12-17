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

export type GooglePlacesCapabilityStatus =
  | 'unconfigured'
  | 'unknown'
  | 'ready'
  | 'disabled_api'
  | 'permission_denied'
  | 'quota_error'
  | 'invalid_request'
  | 'unavailable';

export type GoogleRoutesCapabilityStatus =
  | 'unconfigured'
  | 'unknown'
  | 'ready'
  | 'disabled_api'
  | 'permission_denied'
  | 'quota_error'
  | 'invalid_request'
  | 'unavailable';

export interface GoogleMapsLoaderState {
  status: GoogleMapsRuntimeStatus;
  message: string;
  checkedAtIso: string | null;
}

export interface GooglePlacesCapabilityState {
  status: GooglePlacesCapabilityStatus;
  photosSupported: boolean;
  message: string;
  checkedAtIso: string | null;
}

export interface GoogleRoutesCapabilityState {
  status: GoogleRoutesCapabilityStatus;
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

export interface GooglePlaceLocationLike {
  lat: (() => number) | number;
  lng: (() => number) | number;
}

export interface GooglePlacePhotoAttributionLike {
  displayName?: string | null;
  uri?: string | null;
  photoURI?: string | null;
}

export interface GooglePlacePhotoLike {
  getURI?: (opts?: { maxWidth?: number; maxHeight?: number }) => string;
  authorAttributions?: GooglePlacePhotoAttributionLike[] | null;
}

export interface GooglePlaceAttributionLike {
  provider?: string | null;
  providerURI?: string | null;
}

export interface GooglePlaceInstanceLike {
  id?: string | null;
  displayName?: string | null;
  formattedAddress?: string | null;
  location?: GooglePlaceLocationLike | null;
  primaryType?: string | null;
  primaryTypeDisplayName?: string | null;
  types?: string[] | null;
  googleMapsURI?: string | null;
  businessStatus?: string | null;
  photos?: GooglePlacePhotoLike[] | null;
  attributions?: GooglePlaceAttributionLike[] | null;
  fetchFields?: (opts: { fields: string[] }) => Promise<{ place?: GooglePlaceInstanceLike } | void>;
}

export interface GooglePlacesLibraryLike {
  Place: {
    new (opts: { id: string; requestedLanguage?: string; requestedRegion?: string }): GooglePlaceInstanceLike;
    searchByText: (request: Record<string, unknown>) => Promise<{ places?: GooglePlaceInstanceLike[] }>;
    searchNearby: (request: Record<string, unknown>) => Promise<{ places?: GooglePlaceInstanceLike[] }>;
  };
  AutocompleteSuggestion?: {
    fetchAutocompleteSuggestions: (request: Record<string, unknown>) => Promise<{
      suggestions?: Array<{
        placePrediction?: {
          placeId?: string;
          text?: { toString: () => string } | string;
          mainText?: { text?: string } | string;
          secondaryText?: { text?: string } | string;
          toPlace: () => GooglePlaceInstanceLike;
        };
      }>;
    }>;
  };
  AutocompleteSessionToken?: new () => unknown;
}

export interface GoogleRoutesStepLike {
  instructions?: string | null;
  maneuver?: string | null;
  distanceMeters?: number | null;
  durationMillis?: number | null;
  staticDurationMillis?: number | null;
  path?: GooglePlaceLocationLike[] | null;
}

export interface GoogleRoutesLegLike {
  steps?: GoogleRoutesStepLike[] | null;
  distanceMeters?: number | null;
  durationMillis?: number | null;
}

export interface GoogleRoutesRouteLike {
  path?: GooglePlaceLocationLike[] | null;
  distanceMeters?: number | null;
  durationMillis?: number | null;
  warnings?: string[] | null;
  legs?: GoogleRoutesLegLike[] | null;
  viewport?: unknown;
}

export interface GoogleRoutesLibraryLike {
  Route: {
    computeRoutes: (request: {
      origin: { lat: number; lng: number };
      destination: { lat: number; lng: number };
      travelMode: 'WALKING';
      fields: string[];
      internalUsageAttributionIds?: string[];
    }) => Promise<{ routes?: GoogleRoutesRouteLike[] }>;
  };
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
    places?: Partial<GooglePlacesLibraryLike>;
    routes?: Partial<GoogleRoutesLibraryLike>;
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
const SCRIPT_SELECTOR =
  'script[data-uat-gmaps-loader="true"], script[src*="maps.googleapis.com/maps/api/js"]';

let currentState: GoogleMapsLoaderState = {
  status: 'idle',
  message: 'Google Maps script has not been requested yet.',
  checkedAtIso: null,
};

let currentPlacesState: GooglePlacesCapabilityState = {
  status: 'unknown',
  photosSupported: false,
  message: 'Google Places capability has not been checked yet.',
  checkedAtIso: null,
};

let currentRoutesState: GoogleRoutesCapabilityState = {
  status: 'unknown',
  message: 'Google Routes capability has not been checked yet.',
  checkedAtIso: null,
};

let inFlightPromise: Promise<LoadedGoogleMapsBundle> | null = null;
let cachedReadyBundle: LoadedGoogleMapsBundle | null = null;
let cachedPlacesLib: GooglePlacesLibraryLike | null = null;
let cachedRoutesLib: GoogleRoutesLibraryLike | null = null;
let lastLoadedKey = '';
let authHookInstalled = false;
let consoleObserverInstalled = false;
let originalConsoleError: ((...args: unknown[]) => void) | null = null;
const listeners = new Set<(state: GoogleMapsLoaderState) => void>();
const placesListeners = new Set<(state: GooglePlacesCapabilityState) => void>();
const routesListeners = new Set<(state: GoogleRoutesCapabilityState) => void>();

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

function notifyPlacesListeners(next: GooglePlacesCapabilityState) {
  currentPlacesState = next;
  for (const cb of placesListeners) {
    try {
      cb(next);
    } catch {
      // Ignore subscriber failure
    }
  }
}

function notifyRoutesListeners(next: GoogleRoutesCapabilityState) {
  currentRoutesState = next;
  for (const cb of routesListeners) {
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

export function getGooglePlacesCapabilityState(): GooglePlacesCapabilityState {
  return currentPlacesState;
}

export function getGoogleRoutesCapabilityState(): GoogleRoutesCapabilityState {
  return currentRoutesState;
}

export function subscribeGoogleMapsStatus(
  cb: (state: GoogleMapsLoaderState) => void,
): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function subscribeGooglePlacesCapability(
  cb: (state: GooglePlacesCapabilityState) => void,
): () => void {
  placesListeners.add(cb);
  return () => {
    placesListeners.delete(cb);
  };
}

export function subscribeGoogleRoutesCapability(
  cb: (state: GoogleRoutesCapabilityState) => void,
): () => void {
  routesListeners.add(cb);
  return () => {
    routesListeners.delete(cb);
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

export function classifyGooglePlacesError(err: unknown): {
  status: GooglePlacesCapabilityStatus;
  message: string;
  haltQueries: boolean;
} {
  const raw =
    typeof err === 'string'
      ? err
      : err instanceof Error
        ? `${err.name} ${err.message}`
        : typeof err === 'object' && err !== null
          ? JSON.stringify(err)
          : String(err ?? '');
  const lower = raw.toLowerCase();

  if (
    lower.includes('resource_exhausted') ||
    lower.includes('over_query_limit') ||
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    return {
      status: 'quota_error',
      message:
        'Google Places API quota or rate limit exceeded. Community Google search is paused cleanly; verified UAT campus search remains available.',
      haltQueries: true,
    };
  }

  if (
    lower.includes('has not been used') ||
    lower.includes('is disabled') ||
    lower.includes('places api (new)') ||
    lower.includes('legacyapinots') ||
    lower.includes('apinotactivated') ||
    lower.includes('places_api')
  ) {
    return {
      status: 'disabled_api',
      message:
        'Places API (New) is not enabled for this Google Maps API key. Verified UAT campus search remains active.',
      haltQueries: true,
    };
  }

  if (
    lower.includes('permission_denied') ||
    lower.includes('request_denied') ||
    lower.includes('403') ||
    lower.includes('forbidden') ||
    lower.includes('referer') ||
    lower.includes('invalid key') ||
    lower.includes('api key not valid') ||
    lower.includes('billing')
  ) {
    return {
      status: 'permission_denied',
      message:
        'Google Places API denied access for this key or domain referrer. Community Places search is paused cleanly.',
      haltQueries: true,
    };
  }

  if (lower.includes('invalid_argument') || lower.includes('400')) {
    return {
      status: 'invalid_request',
      message:
        'Google Places rejected a malformed search parameter. Adjust the search query or boundary and try again.',
      haltQueries: false,
    };
  }

  return {
    status: 'unavailable',
    message:
      'Google Places service is temporarily unreachable. Verified UAT campus search remains operational.',
    haltQueries: false,
  };
}

export function reportGooglePlacesRuntimeError(err: unknown): GooglePlacesCapabilityState {
  const classified = classifyGooglePlacesError(err);
  const next: GooglePlacesCapabilityState = {
    status: classified.status,
    photosSupported: classified.status === 'ready' ? currentPlacesState.photosSupported : false,
    message: classified.message,
    checkedAtIso: new Date().toISOString(),
  };
  if (classified.haltQueries) {
    cachedPlacesLib = null;
  }
  notifyPlacesListeners(next);
  return next;
}

export function markGooglePlacesPhotosUnsupported() {
  if (!currentPlacesState.photosSupported) return;
  notifyPlacesListeners({
    ...currentPlacesState,
    photosSupported: false,
    checkedAtIso: new Date().toISOString(),
  });
}

export function classifyGoogleRoutesError(err: unknown): {
  status: GoogleRoutesCapabilityStatus;
  message: string;
  haltQueries: boolean;
} {
  const raw =
    typeof err === 'string'
      ? err
      : err instanceof Error
        ? `${err.name} ${err.message}`
        : typeof err === 'object' && err !== null
          ? JSON.stringify(err)
          : String(err ?? '');
  const lower = raw.toLowerCase();

  if (
    lower.includes('resource_exhausted') ||
    lower.includes('over_query_limit') ||
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    return {
      status: 'quota_error',
      message:
        'Google Routes API quota or rate limit exceeded. Off-campus walking routing is paused cleanly; verified UAT campus routing remains active.',
      haltQueries: true,
    };
  }

  if (
    lower.includes('has not been used') ||
    lower.includes('is disabled') ||
    lower.includes('routes api') ||
    lower.includes('directions-backend') ||
    lower.includes('apinotactivated') ||
    lower.includes('routes library')
  ) {
    return {
      status: 'disabled_api',
      message:
        'Google Routes API is not enabled for this API key or project. Verified UAT campus routing remains operational.',
      haltQueries: true,
    };
  }

  if (
    lower.includes('permission_denied') ||
    lower.includes('request_denied') ||
    lower.includes('403') ||
    lower.includes('forbidden') ||
    lower.includes('referer') ||
    lower.includes('invalid key') ||
    lower.includes('api key not valid') ||
    lower.includes('billing')
  ) {
    return {
      status: 'permission_denied',
      message:
        'Google Routes API denied access for this key, referrer, or billing profile. Off-campus walking directions are paused cleanly.',
      haltQueries: true,
    };
  }

  if (lower.includes('invalid_argument') || lower.includes('400')) {
    return {
      status: 'invalid_request',
      message:
        'Google Routes rejected a malformed waypoint or walking parameter.',
      haltQueries: false,
    };
  }

  return {
    status: 'unavailable',
    message:
      'Google Routes service is temporarily unreachable. Verified UAT campus routing remains operational.',
    haltQueries: false,
  };
}

export function reportGoogleRoutesRuntimeError(err: unknown): GoogleRoutesCapabilityState {
  const classified = classifyGoogleRoutesError(err);
  const next: GoogleRoutesCapabilityState = {
    status: classified.status,
    message: classified.message,
    checkedAtIso: new Date().toISOString(),
  };
  if (classified.haltQueries) {
    cachedRoutesLib = null;
  }
  notifyRoutesListeners(next);
  return next;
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
      notifyPlacesListeners({
        status: 'permission_denied',
        photosSupported: false,
        message: 'Google Places unavailable because Google Maps key authentication failed.',
        checkedAtIso: new Date().toISOString(),
      });
      notifyRoutesListeners({
        status: 'permission_denied',
        message: 'Google Routes unavailable because Google Maps key authentication failed.',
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
        notifyPlacesListeners({
          status: classified.status === 'quota_error' ? 'quota_error' : 'permission_denied',
          photosSupported: false,
          message: classified.message,
          checkedAtIso: new Date().toISOString(),
        });
        notifyRoutesListeners({
          status: classified.status === 'quota_error' ? 'quota_error' : 'permission_denied',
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
    notifyPlacesListeners({
      status: trimmedKey ? 'permission_denied' : 'unconfigured',
      photosSupported: false,
      message: msg,
      checkedAtIso: new Date().toISOString(),
    });
    notifyRoutesListeners({
      status: trimmedKey ? 'permission_denied' : 'unconfigured',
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
 * Loads the modern Places API (New) library (`google.maps.importLibrary('places')`)
 * without assuming Places is enabled just because core Maps initialized.
 * Halts cleanly when latched in a non-retryable auth/disabled/quota error state.
 */
export async function loadGooglePlacesLibrary(apiKey: string): Promise<{
  ok: boolean;
  placesLib: GooglePlacesLibraryLike | null;
  capability: GooglePlacesCapabilityState;
}> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey || !isValidGoogleMapsApiKey(trimmedKey)) {
    const cap: GooglePlacesCapabilityState = {
      status: trimmedKey ? 'permission_denied' : 'unconfigured',
      photosSupported: false,
      message: trimmedKey
        ? 'Google Maps API key format is invalid; Google Places is disabled.'
        : 'Optional VITE_GOOGLE_MAPS_API_KEY is not configured.',
      checkedAtIso: new Date().toISOString(),
    };
    notifyPlacesListeners(cap);
    return { ok: false, placesLib: null, capability: cap };
  }

  // Circuit breaker: prevent infinite retries when Places API is disabled, denied, or exhausted
  if (
    lastLoadedKey === trimmedKey &&
    (currentPlacesState.status === 'disabled_api' ||
      currentPlacesState.status === 'permission_denied' ||
      currentPlacesState.status === 'quota_error')
  ) {
    return { ok: false, placesLib: null, capability: currentPlacesState };
  }

  const mapsBundle = await loadGoogleMapsApi(trimmedKey);
  if (!mapsBundle.ok || !mapsBundle.gmaps) {
    const mappedStatus: GooglePlacesCapabilityStatus =
      mapsBundle.status === 'quota_error'
        ? 'quota_error'
        : mapsBundle.status === 'auth_error'
          ? 'permission_denied'
          : 'unavailable';
    const cap: GooglePlacesCapabilityState = {
      status: mappedStatus,
      photosSupported: false,
      message: mapsBundle.message,
      checkedAtIso: new Date().toISOString(),
    };
    notifyPlacesListeners(cap);
    return { ok: false, placesLib: null, capability: cap };
  }

  if (cachedPlacesLib && lastLoadedKey === trimmedKey && currentPlacesState.status === 'ready') {
    return { ok: true, placesLib: cachedPlacesLib, capability: currentPlacesState };
  }

  const gmaps = mapsBundle.gmaps;
  let resolvedPlaces: Partial<GooglePlacesLibraryLike> | null = gmaps.places ?? null;

  if (typeof gmaps.importLibrary === 'function') {
    try {
      resolvedPlaces = (await gmaps.importLibrary('places')) as Partial<GooglePlacesLibraryLike>;
    } catch (err) {
      const cap = reportGooglePlacesRuntimeError(err);
      return { ok: false, placesLib: null, capability: cap };
    }
  }

  const hasModernPlaces =
    Boolean(resolvedPlaces?.Place) &&
    typeof resolvedPlaces?.Place?.searchByText === 'function' &&
    typeof resolvedPlaces?.Place?.searchNearby === 'function';

  if (!hasModernPlaces || !resolvedPlaces?.Place) {
    const cap: GooglePlacesCapabilityState = {
      status: 'disabled_api',
      photosSupported: false,
      message:
        'Modern Google Places API (New) library (`Place.searchByText` / `searchNearby`) is unavailable for this key or browser session.',
      checkedAtIso: new Date().toISOString(),
    };
    notifyPlacesListeners(cap);
    return { ok: false, placesLib: null, capability: cap };
  }

  cachedPlacesLib = resolvedPlaces as GooglePlacesLibraryLike;
  const cap: GooglePlacesCapabilityState = {
    status: 'ready',
    photosSupported: true,
    message: 'Google Places API (New) library initialized and ready for bounded community discovery.',
    checkedAtIso: new Date().toISOString(),
  };
  notifyPlacesListeners(cap);
  return { ok: true, placesLib: cachedPlacesLib, capability: cap };
}

/**
 * Loads the modern Maps JS Routes library (`google.maps.importLibrary('routes')`)
 * for pedestrian walking routes (`Route.computeRoutes`), with circuit-breaker latching.
 */
export async function loadGoogleRoutesLibrary(apiKey: string): Promise<{
  ok: boolean;
  routesLib: GoogleRoutesLibraryLike | null;
  capability: GoogleRoutesCapabilityState;
}> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey || !isValidGoogleMapsApiKey(trimmedKey)) {
    const cap: GoogleRoutesCapabilityState = {
      status: trimmedKey ? 'permission_denied' : 'unconfigured',
      message: trimmedKey
        ? 'Google Maps API key format is invalid; Google Routes client fallback is disabled.'
        : 'Optional VITE_GOOGLE_MAPS_API_KEY is not configured.',
      checkedAtIso: new Date().toISOString(),
    };
    notifyRoutesListeners(cap);
    return { ok: false, routesLib: null, capability: cap };
  }

  if (
    lastLoadedKey === trimmedKey &&
    (currentRoutesState.status === 'disabled_api' ||
      currentRoutesState.status === 'permission_denied' ||
      currentRoutesState.status === 'quota_error')
  ) {
    return { ok: false, routesLib: null, capability: currentRoutesState };
  }

  const mapsBundle = await loadGoogleMapsApi(trimmedKey);
  if (!mapsBundle.ok || !mapsBundle.gmaps) {
    const mappedStatus: GoogleRoutesCapabilityStatus =
      mapsBundle.status === 'quota_error'
        ? 'quota_error'
        : mapsBundle.status === 'auth_error'
          ? 'permission_denied'
          : 'unavailable';
    const cap: GoogleRoutesCapabilityState = {
      status: mappedStatus,
      message: mapsBundle.message,
      checkedAtIso: new Date().toISOString(),
    };
    notifyRoutesListeners(cap);
    return { ok: false, routesLib: null, capability: cap };
  }

  if (cachedRoutesLib && lastLoadedKey === trimmedKey && currentRoutesState.status === 'ready') {
    return { ok: true, routesLib: cachedRoutesLib, capability: currentRoutesState };
  }

  const gmaps = mapsBundle.gmaps;
  let resolvedRoutes: Partial<GoogleRoutesLibraryLike> | null = gmaps.routes ?? null;

  if (typeof gmaps.importLibrary === 'function') {
    try {
      resolvedRoutes = (await gmaps.importLibrary('routes')) as Partial<GoogleRoutesLibraryLike>;
    } catch (err) {
      const cap = reportGoogleRoutesRuntimeError(err);
      return { ok: false, routesLib: null, capability: cap };
    }
  }

  const hasModernRoutes =
    Boolean(resolvedRoutes?.Route) &&
    typeof resolvedRoutes?.Route?.computeRoutes === 'function';

  if (!hasModernRoutes || !resolvedRoutes?.Route) {
    const cap: GoogleRoutesCapabilityState = {
      status: 'disabled_api',
      message:
        'Maps JS Routes library (`Route.computeRoutes`) is unavailable for this key or browser session.',
      checkedAtIso: new Date().toISOString(),
    };
    notifyRoutesListeners(cap);
    return { ok: false, routesLib: null, capability: cap };
  }

  cachedRoutesLib = resolvedRoutes as GoogleRoutesLibraryLike;
  const cap: GoogleRoutesCapabilityState = {
    status: 'ready',
    message: 'Google Maps Routes library initialized and ready for pedestrian community routing.',
    checkedAtIso: new Date().toISOString(),
  };
  notifyRoutesListeners(cap);
  return { ok: true, routesLib: cachedRoutesLib, capability: cap };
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
 * Probes Google Places library & live Places API (New) readiness for System Health checks.
 * Optionally performs a zero-noise bounded verification when requested.
 */
export async function probeGooglePlacesAvailability(
  apiKey: string,
  options?: { verifyLiveSearch?: boolean; center?: { lat: number; lng: number } },
): Promise<GooglePlacesCapabilityState> {
  const { ok, placesLib, capability } = await loadGooglePlacesLibrary(apiKey);
  if (!ok || !placesLib) {
    return capability;
  }

  if (!options?.verifyLiveSearch) {
    return capability;
  }

  const center = options.center ?? { lat: 5.1072, lng: 6.1355 };
  try {
    await placesLib.Place.searchByText({
      textQuery: 'University of Africa',
      fields: ['id', 'displayName', 'location'],
      maxResultCount: 1,
      locationRestriction: {
        north: center.lat + 0.03,
        south: center.lat - 0.03,
        east: center.lng + 0.03,
        west: center.lng - 0.03,
      },
      internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
    });

    const verified: GooglePlacesCapabilityState = {
      status: 'ready',
      photosSupported: true,
      message: 'Google Places API (New) verified live with bounded place search.',
      checkedAtIso: new Date().toISOString(),
    };
    notifyPlacesListeners(verified);
    return verified;
  } catch (err) {
    return reportGooglePlacesRuntimeError(err);
  }
}

/**
 * Probes Google Routes library readiness for System Health diagnostics without triggering paid route calls.
 */
export async function probeGoogleRoutesAvailability(
  apiKey: string,
): Promise<GoogleRoutesCapabilityState> {
  const { capability } = await loadGoogleRoutesLibrary(apiKey);
  return capability;
}

/**
 * Resets internal loader state cleanly for isolated unit/integration tests.
 */
export function resetGoogleMapsLoaderForTests() {
  inFlightPromise = null;
  cachedReadyBundle = null;
  cachedPlacesLib = null;
  cachedRoutesLib = null;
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
  currentPlacesState = {
    status: 'unknown',
    photosSupported: false,
    message: 'Google Places capability has not been checked yet.',
    checkedAtIso: null,
  };
  currentRoutesState = {
    status: 'unknown',
    message: 'Google Routes capability has not been checked yet.',
    checkedAtIso: null,
  };
}
