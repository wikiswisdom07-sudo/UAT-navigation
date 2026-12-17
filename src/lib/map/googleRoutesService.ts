import { APP_ENV_CONFIG } from '../../config/env';
import type { LatLngPoint } from '../geospatial/geometry';
import { isValidCoordinatePair } from '../geospatial/polygonCoverage';
import {
  classifyGoogleRoutesError,
  getGoogleRoutesCapabilityState,
  loadGoogleRoutesLibrary,
  reportGoogleRoutesRuntimeError,
  type GoogleRoutesCapabilityState,
} from './googleMapsLoader';

export interface GoogleWalkingRouteStep {
  instruction: string;
  maneuver: string;
  distanceMeters: number;
  durationSeconds: number;
  coordinate: LatLngPoint;
}

export interface GoogleWalkingRouteRequest {
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  bypassDedupe?: boolean;
}

export interface GoogleWalkingRouteResult {
  ok: boolean;
  provider: 'google_routes_rest_v2' | 'google_maps_js_routes' | 'none';
  errorCode?:
    | 'unconfigured'
    | 'invalid_request'
    | 'api_disabled'
    | 'permission_denied'
    | 'quota_exceeded'
    | 'no_route_found'
    | 'unavailable';
  blockedReason: string | null;
  distanceMeters: number;
  durationSeconds: number;
  polyline: LatLngPoint[];
  warnings: string[];
  betaPedestrianNotice: string;
  attributionText: string;
  steps: GoogleWalkingRouteStep[];
  capability: GoogleRoutesCapabilityState;
}

export const GOOGLE_WALKING_BETA_NOTICE =
  'Walking directions are provided as a pedestrian guide via Google Maps — use sidewalks and marked crossings where available.';

export const GOOGLE_ROUTES_ATTRIBUTION_TEXT =
  'Off-campus walking route & directions © Google Maps';

interface CoalesceEntry {
  expiresAtMs: number;
  result: GoogleWalkingRouteResult;
}

const CLIENT_COALESCE_TTL_MS = 18_000;
const inFlightRouteCalls = new Map<string, Promise<GoogleWalkingRouteResult>>();
const shortCoalesceMap = new Map<string, CoalesceEntry>();

/**
 * Decodes a standard Google Encoded Polyline string (1e5 fixed-point) into WGS84 LatLngPoint[].
 */
export function decodeGooglePolyline(encoded: string): LatLngPoint[] {
  if (!encoded || typeof encoded !== 'string') return [];

  const points: LatLngPoint[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;

    do {
      if (index >= encoded.length) return points;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    const dLat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;

    do {
      if (index >= encoded.length) return points;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    const dLng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    const latitude = Number((lat * 1e-5).toFixed(6));
    const longitude = Number((lng * 1e-5).toFixed(6));
    if (isValidCoordinatePair(latitude, longitude)) {
      points.push({ latitude, longitude });
    }
  }

  return points;
}

export function resetGoogleRoutesClientStateForTests(): void {
  inFlightRouteCalls.clear();
  shortCoalesceMap.clear();
}

function buildErrorResult(params: {
  errorCode: NonNullable<GoogleWalkingRouteResult['errorCode']>;
  blockedReason: string;
  capability?: GoogleRoutesCapabilityState;
}): GoogleWalkingRouteResult {
  return {
    ok: false,
    provider: 'none',
    errorCode: params.errorCode,
    blockedReason: params.blockedReason,
    distanceMeters: 0,
    durationSeconds: 0,
    polyline: [],
    warnings: [],
    betaPedestrianNotice: GOOGLE_WALKING_BETA_NOTICE,
    attributionText: GOOGLE_ROUTES_ATTRIBUTION_TEXT,
    steps: [],
    capability: params.capability ?? getGoogleRoutesCapabilityState(),
  };
}

function readCoordFn(val: (() => number) | number | undefined): number | null {
  if (typeof val === 'function') {
    const n = val();
    return Number.isFinite(n) ? n : null;
  }
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

async function computeViaServerProxy(
  req: GoogleWalkingRouteRequest,
  fetchImpl: typeof fetch,
): Promise<{ tryJsFallback: boolean; result: GoogleWalkingRouteResult | null }> {
  try {
    const response = await fetchImpl('/api/routes/walking', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        origin: { lat: req.originLat, lng: req.originLng },
        destination: { lat: req.destLat, lng: req.destLng },
        travelMode: 'WALK',
        languageCode: 'en',
      }),
    });

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      // e.g. static preview SPA returning HTML 404 for /api/* -> fallback to Maps JS SDK
      return { tryJsFallback: true, result: null };
    }

    const payload = (await response.json()) as {
      ok?: boolean;
      code?: string;
      message?: string;
      clientSdkFallbackAllowed?: boolean;
      distanceMeters?: number;
      durationSeconds?: number;
      encodedPolyline?: string;
      warnings?: string[];
      steps?: Array<{
        instruction?: string;
        maneuver?: string;
        distanceMeters?: number;
        durationSeconds?: number;
        startLat?: number | null;
        startLng?: number | null;
      }>;
    };

    if (payload.ok && payload.encodedPolyline) {
      const polyline = decodeGooglePolyline(payload.encodedPolyline);
      if (polyline.length < 2) {
        return {
          tryJsFallback: false,
          result: buildErrorResult({
            errorCode: 'no_route_found',
            blockedReason: 'Google walking route geometry contained insufficient points.',
          }),
        };
      }

      const steps: GoogleWalkingRouteStep[] = (payload.steps ?? []).map((s, idx) => ({
        instruction: s.instruction?.trim() || 'Continue along pedestrian route',
        maneuver: s.maneuver ?? 'MANEUVER_UNSPECIFIED',
        distanceMeters: Math.max(0, Math.round(Number(s.distanceMeters ?? 0))),
        durationSeconds: Math.max(0, Math.round(Number(s.durationSeconds ?? 0))),
        coordinate:
          typeof s.startLat === 'number' &&
          typeof s.startLng === 'number' &&
          isValidCoordinatePair(s.startLat, s.startLng)
            ? { latitude: s.startLat, longitude: s.startLng }
            : polyline[Math.min(idx, polyline.length - 1)],
      }));

      return {
        tryJsFallback: false,
        result: {
          ok: true,
          provider: 'google_routes_rest_v2',
          blockedReason: null,
          distanceMeters: Math.max(0, Math.round(Number(payload.distanceMeters ?? 0))),
          durationSeconds: Math.max(0, Math.round(Number(payload.durationSeconds ?? 0))),
          polyline,
          warnings: Array.isArray(payload.warnings) ? payload.warnings : [],
          betaPedestrianNotice: GOOGLE_WALKING_BETA_NOTICE,
          attributionText: GOOGLE_ROUTES_ATTRIBUTION_TEXT,
          steps,
          capability: {
            status: 'ready',
            message: 'Google Walking Routes ready via secured server endpoint.',
            checkedAtIso: new Date().toISOString(),
          },
        },
      };
    }

    if (payload.clientSdkFallbackAllowed || response.status === 404 && !payload.code) {
      return { tryJsFallback: true, result: null };
    }

    if (payload.code === 'api_disabled') {
      return {
        tryJsFallback: false,
        result: buildErrorResult({
          errorCode: 'api_disabled',
          blockedReason:
            payload.message ?? 'Google Routes API is disabled on the cloud project.',
          capability: {
            status: 'disabled_api',
            message: payload.message ?? 'Google Routes API disabled.',
            checkedAtIso: new Date().toISOString(),
          },
        }),
      };
    }

    if (payload.code === 'permission_denied') {
      return {
        tryJsFallback: false,
        result: buildErrorResult({
          errorCode: 'permission_denied',
          blockedReason:
            payload.message ?? 'Google Routes API rejected the configured credentials.',
          capability: {
            status: 'permission_denied',
            message: payload.message ?? 'Google Routes permission denied.',
            checkedAtIso: new Date().toISOString(),
          },
        }),
      };
    }

    if (payload.code === 'quota_exceeded' || payload.code === 'rate_limited') {
      return {
        tryJsFallback: false,
        result: buildErrorResult({
          errorCode: 'quota_exceeded',
          blockedReason:
            payload.message ?? 'Google walking route quota or rate limit was reached.',
          capability: {
            status: 'quota_error',
            message: payload.message ?? 'Google Routes quota reached.',
            checkedAtIso: new Date().toISOString(),
          },
        }),
      };
    }

    if (payload.code === 'no_route_found') {
      return {
        tryJsFallback: false,
        result: buildErrorResult({
          errorCode: 'no_route_found',
          blockedReason:
            payload.message ?? 'No Google pedestrian walking route was found between these points.',
        }),
      };
    }

    return {
      tryJsFallback: payload.code === 'server_key_missing',
      result: buildErrorResult({
        errorCode: 'unavailable',
        blockedReason:
          payload.message ?? 'Google walking directions service is currently unavailable.',
      }),
    };
  } catch {
    // Proxy endpoint unreachable (e.g. pure static preview) -> allow Maps JS SDK fallback if configured
    return { tryJsFallback: true, result: null };
  }
}

async function computeViaMapsJsSdk(
  req: GoogleWalkingRouteRequest,
  apiKey: string,
): Promise<GoogleWalkingRouteResult> {
  const { ok, routesLib, capability } = await loadGoogleRoutesLibrary(apiKey);
  if (!ok || !routesLib) {
    const code: GoogleWalkingRouteResult['errorCode'] =
      capability.status === 'quota_error'
        ? 'quota_exceeded'
        : capability.status === 'disabled_api'
          ? 'api_disabled'
          : capability.status === 'permission_denied'
            ? 'permission_denied'
            : capability.status === 'unconfigured'
              ? 'unconfigured'
              : 'unavailable';

    return buildErrorResult({
      errorCode: code,
      blockedReason: capability.message,
      capability,
    });
  }

  try {
    const response = await routesLib.Route.computeRoutes({
      origin: { lat: req.originLat, lng: req.originLng },
      destination: { lat: req.destLat, lng: req.destLng },
      travelMode: 'WALKING',
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
      internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
    });

    const route = response?.routes?.[0];
    if (!route) {
      return buildErrorResult({
        errorCode: 'no_route_found',
        blockedReason: 'No Google pedestrian walking route was found between these locations.',
      });
    }

    const polyline: LatLngPoint[] = (route.path ?? [])
      .map((pt) => {
        const lat = readCoordFn(pt.lat);
        const lng = readCoordFn(pt.lng);
        return lat !== null && lng !== null && isValidCoordinatePair(lat, lng)
          ? { latitude: lat, longitude: lng }
          : null;
      })
      .filter((pt): pt is LatLngPoint => pt !== null);

    if (polyline.length < 2) {
      return buildErrorResult({
        errorCode: 'no_route_found',
        blockedReason: 'Google walking route returned insufficient path geometry.',
      });
    }

    const steps: GoogleWalkingRouteStep[] = [];
    for (const leg of route.legs ?? []) {
      for (const s of leg.steps ?? []) {
        const firstStepPt = s.path?.[0];
        const stepLat = readCoordFn(firstStepPt?.lat);
        const stepLng = readCoordFn(firstStepPt?.lng);
        steps.push({
          instruction: s.instructions?.trim() || 'Continue along pedestrian route',
          maneuver: s.maneuver ?? 'WALK',
          distanceMeters: Math.max(0, Math.round(Number(s.distanceMeters ?? 0))),
          durationSeconds: Math.max(
            0,
            Math.round(Number(s.durationMillis ?? s.staticDurationMillis ?? 0) / 1000),
          ),
          coordinate:
            stepLat !== null && stepLng !== null && isValidCoordinatePair(stepLat, stepLng)
              ? { latitude: stepLat, longitude: stepLng }
              : polyline[0],
        });
      }
    }

    const warnings = Array.isArray(route.warnings)
      ? route.warnings.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
      : [];

    return {
      ok: true,
      provider: 'google_maps_js_routes',
      blockedReason: null,
      distanceMeters: Math.max(0, Math.round(Number(route.distanceMeters ?? 0))),
      durationSeconds: Math.max(0, Math.round(Number(route.durationMillis ?? 0) / 1000)),
      polyline,
      warnings,
      betaPedestrianNotice: GOOGLE_WALKING_BETA_NOTICE,
      attributionText: GOOGLE_ROUTES_ATTRIBUTION_TEXT,
      steps,
      capability: {
        status: 'ready',
        message: 'Google Walking Routes ready via Maps JavaScript SDK Routes library.',
        checkedAtIso: new Date().toISOString(),
      },
    };
  } catch (err) {
    const cap = reportGoogleRoutesRuntimeError(err);
    const classified = classifyGoogleRoutesError(err);
    const errorCode: GoogleWalkingRouteResult['errorCode'] =
      classified.status === 'quota_error'
        ? 'quota_exceeded'
        : classified.status === 'disabled_api'
          ? 'api_disabled'
          : classified.status === 'permission_denied'
            ? 'permission_denied'
            : classified.status === 'invalid_request'
              ? 'invalid_request'
              : 'unavailable';

    return buildErrorResult({
      errorCode,
      blockedReason: cap.message,
      capability: cap,
    });
  }
}

/**
 * Computes a pedestrian walking route for the off-campus Toru-Orua community leg via Google Routes.
 * - Uses server proxy `/api/routes/walking` first when available (server-only key).
 * - Falls back cleanly to Maps JS `Route.computeRoutes()` when browser key is configured.
 * - Enforces deduplication, no auto-retry on quota/permission/4xx errors, and zero persistent storage.
 */
export async function computeGoogleWalkingRoute(
  req: GoogleWalkingRouteRequest,
  deps?: {
    fetchImpl?: typeof fetch;
    apiKeyOverride?: string;
    preferJsSdkOnly?: boolean;
  },
): Promise<GoogleWalkingRouteResult> {
  if (
    !isValidCoordinatePair(req.originLat, req.originLng) ||
    !isValidCoordinatePair(req.destLat, req.destLng)
  ) {
    return buildErrorResult({
      errorCode: 'invalid_request',
      blockedReason: 'Origin and destination must be valid WGS84 coordinates.',
    });
  }

  const cachedState = getGoogleRoutesCapabilityState();
  if (
    cachedState.status === 'disabled_api' ||
    cachedState.status === 'permission_denied' ||
    cachedState.status === 'quota_error'
  ) {
    return buildErrorResult({
      errorCode:
        cachedState.status === 'quota_error'
          ? 'quota_exceeded'
          : cachedState.status === 'disabled_api'
            ? 'api_disabled'
            : 'permission_denied',
      blockedReason: cachedState.message,
      capability: cachedState,
    });
  }

  const dedupeKey = `${req.originLat.toFixed(6)},${req.originLng.toFixed(6)}->${req.destLat.toFixed(6)},${req.destLng.toFixed(6)}`;
  const nowMs = Date.now();

  if (!req.bypassDedupe) {
    const recent = shortCoalesceMap.get(dedupeKey);
    if (recent && recent.expiresAtMs > nowMs) {
      return recent.result;
    }
    const existing = inFlightRouteCalls.get(dedupeKey);
    if (existing) {
      return existing;
    }
  }

  const apiKey = (deps?.apiKeyOverride ?? APP_ENV_CONFIG.googleMaps.apiKey).trim();
  const fetchImpl = deps?.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);

  const execPromise = (async (): Promise<GoogleWalkingRouteResult> => {
    try {
      if (!deps?.preferJsSdkOnly && fetchImpl && typeof window !== 'undefined') {
        const proxyAttempt = await computeViaServerProxy(req, fetchImpl);
        if (!proxyAttempt.tryJsFallback && proxyAttempt.result) {
          if (proxyAttempt.result.ok) {
            shortCoalesceMap.set(dedupeKey, {
              expiresAtMs: Date.now() + CLIENT_COALESCE_TTL_MS,
              result: proxyAttempt.result,
            });
          }
          return proxyAttempt.result;
        }
      }

      if (!apiKey) {
        return buildErrorResult({
          errorCode: 'unconfigured',
          blockedReason:
            'Off-campus Google walking directions are currently unavailable (neither server Routes key nor browser Google Maps key is configured). Verified UAT campus paths remain operational.',
        });
      }

      const jsRes = await computeViaMapsJsSdk(req, apiKey);
      if (jsRes.ok) {
        shortCoalesceMap.set(dedupeKey, {
          expiresAtMs: Date.now() + CLIENT_COALESCE_TTL_MS,
          result: jsRes,
        });
      }
      return jsRes;
    } finally {
      inFlightRouteCalls.delete(dedupeKey);
    }
  })();

  inFlightRouteCalls.set(dedupeKey, execPromise);
  return execPromise;
}
