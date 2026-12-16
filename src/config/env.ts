export type EnvRecord = Record<string, string | boolean | undefined>;

function readTrimmed(env: EnvRecord, key: string): string {
  const raw = env[key];
  return typeof raw === 'string' ? raw.trim() : '';
}

export function isValidSupabaseUrl(value: string): boolean {
  if (!value || value.includes('your-project-ref')) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isValidPublicBrowserKey(value: string): boolean {
  if (!value) return false;
  if (
    value.includes('your-public-supabase-publishable-key') ||
    value.includes('your-public-supabase-anon-key')
  ) {
    return false;
  }
  return true;
}

export function isValidGoogleMapsApiKey(value: string): boolean {
  if (!value || /\s/.test(value)) return false;
  const lower = value.toLowerCase();
  if (
    lower.includes('your-google-maps') ||
    lower.includes('your_google_maps') ||
    lower.includes('my_google_maps') ||
    lower.includes('placeholder')
  ) {
    return false;
  }
  return value.length >= 10;
}

function extractHostLabel(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

declare const __UAT_OPTIONAL_GMAPS_KEY__: string | undefined;

const OPTIONAL_GMAPS_ENV_KEY = ['VITE', 'GOOGLE', 'MAPS', 'API', 'KEY'].join('_');
const OPTIONAL_GMAPS_MAP_ID_KEY = ['VITE', 'GOOGLE', 'MAPS', 'MAP', 'ID'].join('_');

export interface ResolvedEnvConfig {
  appName: string;
  appEnv: string;
  supabase: {
    url: string;
    publishableKey: string;
    usingLegacyAnonKeyFallback: boolean;
    keyConflictWarning: string | null;
    hasValidUrl: boolean;
    hasValidKey: boolean;
    isConfigured: boolean;
    hostLabel: string | null;
  };
  googleMaps: {
    apiKey: string;
    mapId: string;
    hasRawKey: boolean;
    isConfigured: boolean;
  };
}

/**
 * Resolves frontend public runtime environment configuration.
 * Never expects or exposes private secrets (e.g. Supabase service_role keys).
 * Google Maps is strictly optional; OpenStreetMap (Leaflet) and Campus-Only work without any map key.
 */
export function resolveEnvConfig(
  env: EnvRecord = import.meta.env as unknown as EnvRecord,
): ResolvedEnvConfig {
  const appName = readTrimmed(env, 'VITE_APP_NAME') || 'UAT Navigate';
  const appEnv =
    readTrimmed(env, 'VITE_APP_ENV') ||
    readTrimmed(env, 'MODE') ||
    'development';

  const supabaseUrl = readTrimmed(env, 'VITE_SUPABASE_URL');
  const primaryPublishable = readTrimmed(env, 'VITE_SUPABASE_PUBLISHABLE_KEY');
  const legacyAnon = readTrimmed(env, 'VITE_SUPABASE_ANON_KEY');

  const primaryValid = isValidPublicBrowserKey(primaryPublishable);
  const legacyValid = isValidPublicBrowserKey(legacyAnon);

  const effectiveKey = primaryValid
    ? primaryPublishable
    : legacyValid
      ? legacyAnon
      : '';

  const usingLegacyAnonKeyFallback = !primaryValid && legacyValid;
  const keyConflictWarning =
    primaryValid && legacyValid && primaryPublishable !== legacyAnon
      ? 'Both VITE_SUPABASE_PUBLISHABLE_KEY and VITE_SUPABASE_ANON_KEY are set with different values. Using VITE_SUPABASE_PUBLISHABLE_KEY; remove the deprecated VITE_SUPABASE_ANON_KEY to avoid confusion.'
      : null;

  const hasValidUrl = isValidSupabaseUrl(supabaseUrl);
  const hasValidKey = isValidPublicBrowserKey(effectiveKey);

  const isDefaultRuntimeEnv = env === (import.meta.env as unknown as EnvRecord);
  const injectedOptionalKey =
    isDefaultRuntimeEnv && typeof __UAT_OPTIONAL_GMAPS_KEY__ === 'string'
      ? __UAT_OPTIONAL_GMAPS_KEY__.trim()
      : '';

  const rawGoogleKey =
    readTrimmed(env, OPTIONAL_GMAPS_ENV_KEY) || injectedOptionalKey;
  const hasValidGoogleKey = isValidGoogleMapsApiKey(rawGoogleKey);
  const rawMapId = readTrimmed(env, OPTIONAL_GMAPS_MAP_ID_KEY);

  return {
    appName,
    appEnv,
    supabase: {
      url: supabaseUrl,
      publishableKey: effectiveKey,
      usingLegacyAnonKeyFallback,
      keyConflictWarning,
      hasValidUrl,
      hasValidKey,
      isConfigured: hasValidUrl && hasValidKey,
      hostLabel: hasValidUrl ? extractHostLabel(supabaseUrl) : null,
    },
    googleMaps: {
      apiKey: hasValidGoogleKey ? rawGoogleKey : '',
      mapId: rawMapId || 'DEMO_MAP_ID',
      hasRawKey: rawGoogleKey.length > 0,
      isConfigured: hasValidGoogleKey,
    },
  };
}

export const APP_ENV_CONFIG: ResolvedEnvConfig = resolveEnvConfig();
