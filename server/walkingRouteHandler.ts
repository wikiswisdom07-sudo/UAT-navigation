export interface ServerLatLng {
  lat: number;
  lng: number;
}

export interface WalkingRouteStepPayload {
  instruction: string;
  maneuver: string;
  distanceMeters: number;
  durationSeconds: number;
  startLat: number | null;
  startLng: number | null;
  endLat: number | null;
  endLng: number | null;
}

export type WalkingRouteErrorCode =
  | 'method_not_allowed'
  | 'invalid_request'
  | 'unsupported_travel_mode'
  | 'rate_limited'
  | 'server_key_missing'
  | 'api_disabled'
  | 'permission_denied'
  | 'quota_exceeded'
  | 'no_route_found'
  | 'upstream_unavailable';

export interface WalkingRouteSuccessResponse {
  ok: true;
  provider: 'google_routes_rest_v2';
  travelMode: 'WALK';
  distanceMeters: number;
  durationSeconds: number;
  encodedPolyline: string;
  warnings: string[];
  steps: WalkingRouteStepPayload[];
  deduplicated?: boolean;
}

export interface WalkingRouteErrorResponse {
  ok: false;
  code: WalkingRouteErrorCode;
  message: string;
  retryable: boolean;
  clientSdkFallbackAllowed?: boolean;
}

export type WalkingRouteApiResponse =
  | WalkingRouteSuccessResponse
  | WalkingRouteErrorResponse;

interface RateLimitBucket {
  count: number;
  resetAtMs: number;
}

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 24;
const COALESCE_TTL_MS = 20_000;
const MAX_COALESCE_ENTRIES = 64;
const MAX_WALKING_SANITY_DISTANCE_METERS = 100_000;

const ipBuckets = new Map<string, RateLimitBucket>();
const inFlightRequests = new Map<string, Promise<{ status: number; body: WalkingRouteApiResponse }>>();
const recentSuccessCoalesce = new Map<
  string,
  { expiresAtMs: number; body: WalkingRouteSuccessResponse }
>();

function isValidWgs84(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6) return false;
  return true;
}

function approxMeters(a: ServerLatLng, b: ServerLatLng): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function parseGoogleDurationSeconds(durationStr: unknown): number {
  if (typeof durationStr !== 'string') return 0;
  const match = durationStr.trim().match(/^(\d+(?:\.\d+)?)s$/i);
  if (!match) return 0;
  return Math.max(0, Math.round(Number(match[1])));
}

function sanitizePublicErrorMessage(raw: string): string {
  // Never echo keys, tokens, or raw internal credentials back to browser clients
  return raw.replace(/AIza[0-9A-Za-z\-_]{10,}/g, '[REDACTED_KEY]');
}

function classifyUpstreamGoogleRoutesError(
  httpStatus: number,
  rawBody: string,
): { status: number; body: WalkingRouteErrorResponse } {
  const lower = rawBody.toLowerCase();

  if (
    httpStatus === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    return {
      status: 429,
      body: {
        ok: false,
        code: 'quota_exceeded',
        retryable: false,
        message:
          'Google walking route quota or rate limit was reached. Automatic retries are paused; campus-only routes remain available.',
      },
    };
  }

  if (
    lower.includes('has not been used') ||
    lower.includes('is disabled') ||
    lower.includes('routes.googleapis.com') ||
    lower.includes('service_disabled')
  ) {
    return {
      status: 403,
      body: {
        ok: false,
        code: 'api_disabled',
        retryable: false,
        message:
          'Google Routes API is not enabled on the configured Google Cloud project. Verified UAT campus paths remain available.',
      },
    };
  }

  if (
    httpStatus === 401 ||
    httpStatus === 403 ||
    lower.includes('permission_denied') ||
    lower.includes('api key not valid') ||
    lower.includes('referer') ||
    lower.includes('billing')
  ) {
    return {
      status: 403,
      body: {
        ok: false,
        code: 'permission_denied',
        retryable: false,
        message:
          'Google Routes API rejected authorization or billing for the server API key.',
      },
    };
  }

  if (
    httpStatus === 404 ||
    lower.includes('not_found') ||
    lower.includes('zero_results')
  ) {
    return {
      status: 404,
      body: {
        ok: false,
        code: 'no_route_found',
        retryable: false,
        message:
          'No walkable Google route was found between the selected gateway and community place.',
      },
    };
  }

  if (httpStatus === 400 || lower.includes('invalid_argument')) {
    return {
      status: 400,
      body: {
        ok: false,
        code: 'invalid_request',
        retryable: false,
        message: sanitizePublicErrorMessage(
          'Google Routes API rejected the walking route request parameters.',
        ),
      },
    };
  }

  return {
    status: 502,
    body: {
      ok: false,
      code: 'upstream_unavailable',
      retryable: false,
      message:
        'Google walking route service is temporarily unavailable. Verified UAT campus walking directions remain operational.',
    },
  };
}

function checkRateLimit(clientKey: string, nowMs: number): boolean {
  const existing = ipBuckets.get(clientKey);
  if (!existing || existing.resetAtMs <= nowMs) {
    ipBuckets.set(clientKey, {
      count: 1,
      resetAtMs: nowMs + RATE_LIMIT_WINDOW_MS,
    });
    return true;
  }
  if (existing.count >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }
  existing.count += 1;
  return true;
}

export function resetWalkingRouteHandlerStateForTests(): void {
  ipBuckets.clear();
  inFlightRequests.clear();
  recentSuccessCoalesce.clear();
}

export async function handleWalkingRouteRequest(params: {
  method: string;
  body: unknown;
  clientIp?: string;
  fetchImpl?: typeof fetch;
  serverApiKey?: string;
}): Promise<{ status: number; body: WalkingRouteApiResponse }> {
  if (params.method.toUpperCase() !== 'POST') {
    return {
      status: 405,
      body: {
        ok: false,
        code: 'method_not_allowed',
        retryable: false,
        message: 'Only POST requests are supported for /api/routes/walking.',
      },
    };
  }

  const nowMs = Date.now();
  const clientIp = (params.clientIp ?? 'anonymous').trim() || 'anonymous';
  if (!checkRateLimit(clientIp, nowMs)) {
    return {
      status: 429,
      body: {
        ok: false,
        code: 'rate_limited',
        retryable: false,
        message:
          'Too many walking route lookups from this session. Pause briefly before requesting another community route.',
      },
    };
  }

  const payload =
    params.body && typeof params.body === 'object'
      ? (params.body as Record<string, unknown>)
      : null;

  if (!payload) {
    return {
      status: 400,
      body: {
        ok: false,
        code: 'invalid_request',
        retryable: false,
        message: 'Request body must be a JSON object with origin and destination coordinates.',
      },
    };
  }

  if (
    typeof payload.travelMode === 'string' &&
    payload.travelMode.toUpperCase() !== 'WALK' &&
    payload.travelMode.toUpperCase() !== 'WALKING'
  ) {
    return {
      status: 400,
      body: {
        ok: false,
        code: 'unsupported_travel_mode',
        retryable: false,
        message: 'UAT Navigate community routing only permits pedestrian WALK mode.',
      },
    };
  }

  const originObj = payload.origin as Record<string, unknown> | undefined;
  const destObj = payload.destination as Record<string, unknown> | undefined;
  const originLat = Number(originObj?.lat);
  const originLng = Number(originObj?.lng);
  const destLat = Number(destObj?.lat);
  const destLng = Number(destObj?.lng);

  if (!isValidWgs84(originLat, originLng) || !isValidWgs84(destLat, destLng)) {
    return {
      status: 400,
      body: {
        ok: false,
        code: 'invalid_request',
        retryable: false,
        message: 'Origin and destination must be valid non-zero WGS84 coordinates.',
      },
    };
  }

  const straightMeters = approxMeters(
    { lat: originLat, lng: originLng },
    { lat: destLat, lng: destLng },
  );
  if (straightMeters > MAX_WALKING_SANITY_DISTANCE_METERS) {
    return {
      status: 400,
      body: {
        ok: false,
        code: 'invalid_request',
        retryable: false,
        message: 'Requested walking route exceeds pedestrian local distance bounds.',
      },
    };
  }

  const serverApiKey = (
    params.serverApiKey ??
    process.env.GOOGLE_MAPS_SERVER_API_KEY ??
    ''
  ).trim();

  if (!serverApiKey) {
    return {
      status: 503,
      body: {
        ok: false,
        code: 'server_key_missing',
        retryable: false,
        clientSdkFallbackAllowed: true,
        message:
          'Server-side GOOGLE_MAPS_SERVER_API_KEY is not configured; browser Maps JS fallback may handle pedestrian routing if configured.',
      },
    };
  }

  const requestKey = `${originLat.toFixed(6)},${originLng.toFixed(6)}->${destLat.toFixed(6)},${destLng.toFixed(6)}`;

  const cachedCoalesce = recentSuccessCoalesce.get(requestKey);
  if (cachedCoalesce && cachedCoalesce.expiresAtMs > nowMs) {
    return {
      status: 200,
      body: { ...cachedCoalesce.body, deduplicated: true },
    };
  }

  const existingInFlight = inFlightRequests.get(requestKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const fetcher = params.fetchImpl ?? fetch;
  const languageCode =
    typeof payload.languageCode === 'string' && /^[a-z]{2}(?:-[A-Z]{2})?$/.test(payload.languageCode)
      ? payload.languageCode
      : 'en';

  const requestPromise = (async (): Promise<{ status: number; body: WalkingRouteApiResponse }> => {
    try {
      const response = await fetcher(
        'https://routes.googleapis.com/directions/v2:computeRoutes',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': serverApiKey,
            'X-Goog-FieldMask':
              'routes.duration,routes.distanceMeters,routes.warnings,routes.polyline.encodedPolyline,routes.legs.distanceMeters,routes.legs.duration,routes.legs.steps.distanceMeters,routes.legs.steps.staticDuration,routes.legs.steps.navigationInstruction,routes.legs.steps.startLocation,routes.legs.steps.endLocation',
            'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
          },
          body: JSON.stringify({
            origin: {
              location: {
                latLng: { latitude: originLat, longitude: originLng },
              },
            },
            destination: {
              location: {
                latLng: { latitude: destLat, longitude: destLng },
              },
            },
            travelMode: 'WALK',
            units: 'METRIC',
            languageCode,
          }),
        },
      );

      if (!response.ok) {
        const rawErr = await response.text().catch(() => '');
        return classifyUpstreamGoogleRoutesError(response.status, rawErr);
      }

      const json = (await response.json()) as {
        routes?: Array<{
          distanceMeters?: number;
          duration?: string;
          warnings?: string[];
          polyline?: { encodedPolyline?: string };
          legs?: Array<{
            distanceMeters?: number;
            duration?: string;
            steps?: Array<{
              distanceMeters?: number;
              staticDuration?: string;
              navigationInstruction?: { instructions?: string; maneuver?: string };
              startLocation?: { latLng?: { latitude?: number; longitude?: number } };
              endLocation?: { latLng?: { latitude?: number; longitude?: number } };
            }>;
          }>;
        }>;
      };

      const route = json.routes?.[0];
      const encodedPolyline = route?.polyline?.encodedPolyline ?? '';
      if (!route || !encodedPolyline) {
        return {
          status: 404,
          body: {
            ok: false,
            code: 'no_route_found',
            retryable: false,
            message:
              'Google Routes API returned no walkable pedestrian path between these points.',
          },
        };
      }

      const warnings = Array.isArray(route.warnings)
        ? route.warnings.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
        : [];

      const steps: WalkingRouteStepPayload[] = [];
      for (const leg of route.legs ?? []) {
        for (const step of leg.steps ?? []) {
          const instructionText =
            step.navigationInstruction?.instructions?.trim() ||
            'Continue along pedestrian route';
          steps.push({
            instruction: instructionText,
            maneuver: step.navigationInstruction?.maneuver ?? 'MANEUVER_UNSPECIFIED',
            distanceMeters: Math.max(0, Math.round(Number(step.distanceMeters ?? 0))),
            durationSeconds: parseGoogleDurationSeconds(step.staticDuration),
            startLat:
              typeof step.startLocation?.latLng?.latitude === 'number'
                ? step.startLocation.latLng.latitude
                : null,
            startLng:
              typeof step.startLocation?.latLng?.longitude === 'number'
                ? step.startLocation.latLng.longitude
                : null,
            endLat:
              typeof step.endLocation?.latLng?.latitude === 'number'
                ? step.endLocation.latLng.latitude
                : null,
            endLng:
              typeof step.endLocation?.latLng?.longitude === 'number'
                ? step.endLocation.latLng.longitude
                : null,
          });
        }
      }

      const successBody: WalkingRouteSuccessResponse = {
        ok: true,
        provider: 'google_routes_rest_v2',
        travelMode: 'WALK',
        distanceMeters: Math.max(0, Math.round(Number(route.distanceMeters ?? straightMeters))),
        durationSeconds: parseGoogleDurationSeconds(route.duration),
        encodedPolyline,
        warnings,
        steps,
      };

      if (recentSuccessCoalesce.size >= MAX_COALESCE_ENTRIES) {
        const oldestKey = recentSuccessCoalesce.keys().next().value;
        if (oldestKey) recentSuccessCoalesce.delete(oldestKey);
      }
      recentSuccessCoalesce.set(requestKey, {
        expiresAtMs: Date.now() + COALESCE_TTL_MS,
        body: successBody,
      });

      return { status: 200, body: successBody };
    } catch {
      return {
        status: 502,
        body: {
          ok: false,
          code: 'upstream_unavailable',
          retryable: false,
          message:
            'Could not reach Google walking routes service. Verified UAT campus navigation remains available.',
        },
      };
    } finally {
      inFlightRequests.delete(requestKey);
    }
  })();

  inFlightRequests.set(requestKey, requestPromise);
  return requestPromise;
}
