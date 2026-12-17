import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { APP_ENV_CONFIG } from '../../config/env';
import {
  getDiagnosticTestObjectPath,
  STORAGE_BUCKETS,
} from '../../config/storage';
import {
  getGoogleMapsLoaderState,
  getGooglePlacesCapabilityState,
  getGoogleRoutesCapabilityState,
  probeGoogleMapsAvailability,
  probeGooglePlacesAvailability,
  probeGoogleRoutesAvailability,
  type GooglePlacesCapabilityState,
  type GoogleRoutesCapabilityState,
} from '../map/googleMapsLoader';
import { mapSupabaseError } from './errorMapper';
import type { Database } from './schema.types';

const supabaseUrl = APP_ENV_CONFIG.supabase.url;
const supabasePublishableKey = APP_ENV_CONFIG.supabase.publishableKey;

export const isSupabaseConfigured: boolean = APP_ENV_CONFIG.supabase.isConfigured;

export const SUPABASE_CONFIG_STATUS = {
  hasUrl: APP_ENV_CONFIG.supabase.hasValidUrl,
  hasPublishableKey: APP_ENV_CONFIG.supabase.hasValidKey,
  isConfigured: isSupabaseConfigured,
  usingLegacyAnonKeyFallback: APP_ENV_CONFIG.supabase.usingLegacyAnonKeyFallback,
  keyConflictWarning: APP_ENV_CONFIG.supabase.keyConflictWarning,
  hostLabel: APP_ENV_CONFIG.supabase.hostLabel,
  googleMapsConfigured: APP_ENV_CONFIG.googleMaps.isConfigured,
  appEnv: APP_ENV_CONFIG.appEnv,
} as const;

let cachedClient: SupabaseClient<Database> | null = null;

/**
 * Returns the browser-safe Supabase client using the public Publishable Key.
 * Returns null cleanly when environment variables have not been configured yet.
 */
export function getSupabaseClient(): SupabaseClient<Database> | null {
  if (!isSupabaseConfigured) {
    return null;
  }

  if (!cachedClient) {
    cachedClient = createClient<Database>(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }

  return cachedClient;
}

export type HealthCheckStatus =
  | 'Connected'
  | 'Permission denied'
  | 'Configuration missing'
  | 'Operation failed'
  | 'Not tested';

export type SystemHealthStatus =
  | 'Operational'
  | 'Not configured'
  | 'Requires attention'
  | 'Failed'
  | 'Not tested';

export type SystemHealthCheckId =
  | 'supabase_connection'
  | 'admin_authentication'
  | 'database_read_access'
  | 'authorized_database_write'
  | 'storage_upload_cleanup'
  | 'published_photo_access'
  | 'google_maps_configuration'
  | 'google_maps_script_init'
  | 'google_maps_layers'
  | 'google_places_capability'
  | 'google_routes_capability'
  | 'openstreetmap_fallback'
  | 'browser_gps_availability'
  | 'geolocation_permissions'
  | 'internet_connectivity'
  | 'navigation_graph_integrity';

export interface SystemHealthCheckItem {
  id: SystemHealthCheckId;
  label: string;
  subtitle: string;
  status: SystemHealthStatus;
  message: string;
}

export interface SubsystemHealthCheck {
  status: HealthCheckStatus;
  message: string;
}

export interface SupabaseDiagnosticsResult {
  checkedAtIso: string;
  configValid: boolean;
  hostLabel: string | null;
  usingLegacyKeyFallback: boolean;
  keyConflictWarning: string | null;
  googleMapsConfigured: boolean;
  databaseReachable: boolean;
  databaseMessage: string;
  hasActiveSession: boolean;
  sessionAal: string | null;
  membershipFound: boolean;
  membershipActive: boolean | null;
  membershipRole: string | null;
  membershipMessage: string;
  subsystems: {
    database: SubsystemHealthCheck;
    authMembership: SubsystemHealthCheck;
    publicCatalogRead: SubsystemHealthCheck;
    adminRead: SubsystemHealthCheck;
    draftBucket: SubsystemHealthCheck;
    publishedBucket: SubsystemHealthCheck;
  };
  detailedChecks: SystemHealthCheckItem[];
}

export interface StorageSelfTestResult {
  checkedAtIso: string;
  status: HealthCheckStatus;
  bucket: string;
  message: string;
  cleanupCompleted: boolean;
}

export interface DiagnosticsOptions {
  probeGoogleMaps?: boolean;
  probeGooglePlaces?: boolean;
  probeGoogleRoutes?: boolean;
  probeOpenStreetMap?: boolean;
  latestStorageSelfTest?: StorageSelfTestResult | null;
}

// 1x1 transparent PNG bytes (valid image header and payload for Storage MIME validation)
const TINY_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48,
  0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00,
  0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78,
  0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

function classifyErrorStatus(err: unknown): HealthCheckStatus {
  const mapped = mapSupabaseError(err, 'run system health check', { isStorage: true });
  if (mapped.category === 'config') return 'Configuration missing';
  if (mapped.category === 'permission' || mapped.category === 'auth') {
    return 'Permission denied';
  }
  return 'Operation failed';
}

function mapLegacyToSystemStatus(status: HealthCheckStatus): SystemHealthStatus {
  switch (status) {
    case 'Connected':
      return 'Operational';
    case 'Configuration missing':
      return 'Not configured';
    case 'Permission denied':
      return 'Requires attention';
    case 'Operation failed':
      return 'Failed';
    default:
      return 'Not tested';
  }
}

async function checkGeolocationDiagnostics(): Promise<{
  gpsAvailability: SystemHealthCheckItem;
  gpsPermissions: SystemHealthCheckItem;
}> {
  const hasGeoApi = typeof navigator !== 'undefined' && 'geolocation' in navigator;
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === '[::1]');
  const isSecure =
    typeof window === 'undefined' ? true : Boolean(window.isSecureContext) || isLocalHost;

  let gpsAvailability: SystemHealthCheckItem;
  if (!hasGeoApi) {
    gpsAvailability = {
      id: 'browser_gps_availability',
      label: 'Browser GPS Availability',
      subtitle: 'Device Geolocation API',
      status: 'Failed',
      message: 'Geolocation API is not available in this browser or test environment.',
    };
  } else if (!isSecure) {
    gpsAvailability = {
      id: 'browser_gps_availability',
      label: 'Browser GPS Availability',
      subtitle: 'HTTPS / Secure Context',
      status: 'Requires attention',
      message: 'Browser GPS requires HTTPS (or localhost). Open the deployed HTTPS site on mobile.',
    };
  } else {
    gpsAvailability = {
      id: 'browser_gps_availability',
      label: 'Browser GPS Availability',
      subtitle: 'Device Geolocation API',
      status: 'Operational',
      message: 'High-accuracy browser Geolocation API is available in a secure context.',
    };
  }

  let gpsPermissions: SystemHealthCheckItem;
  if (!hasGeoApi) {
    gpsPermissions = {
      id: 'geolocation_permissions',
      label: 'Geolocation Permissions',
      subtitle: 'Browser permission state',
      status: 'Requires attention',
      message: 'Cannot verify location permission until running in a GPS-capable browser.',
    };
  } else if (
    typeof navigator !== 'undefined' &&
    navigator.permissions &&
    typeof navigator.permissions.query === 'function'
  ) {
    try {
      const permStatus = await navigator.permissions.query({
        name: 'geolocation' as PermissionName,
      });
      if (permStatus.state === 'granted') {
        gpsPermissions = {
          id: 'geolocation_permissions',
          label: 'Geolocation Permissions',
          subtitle: 'Browser permission state',
          status: 'Operational',
          message: 'Location access permission is granted for this site.',
        };
      } else if (permStatus.state === 'denied') {
        gpsPermissions = {
          id: 'geolocation_permissions',
          label: 'Geolocation Permissions',
          subtitle: 'Browser permission state',
          status: 'Failed',
          message: 'Location permission is blocked. Enable Location access in browser site settings.',
        };
      } else {
        gpsPermissions = {
          id: 'geolocation_permissions',
          label: 'Geolocation Permissions',
          subtitle: 'Browser permission state',
          status: 'Requires attention',
          message: 'Location permission is set to prompt; grant access when starting GPS mapping.',
        };
      }
    } catch {
      gpsPermissions = {
        id: 'geolocation_permissions',
        label: 'Geolocation Permissions',
        subtitle: 'Browser permission state',
        status: 'Requires attention',
        message: 'Could not query permission state automatically; test live GPS acquisition in Field Mapping.',
      };
    }
  } else {
    gpsPermissions = {
      id: 'geolocation_permissions',
      label: 'Geolocation Permissions',
      subtitle: 'Browser permission state',
      status: 'Requires attention',
      message: 'Browser Permissions API is unavailable; verify location access by starting a GPS check.',
    };
  }

  return { gpsAvailability, gpsPermissions };
}

async function checkOpenStreetMapFallback(
  probeLive: boolean,
  isOnline: boolean,
): Promise<SystemHealthCheckItem> {
  if (!isOnline) {
    return {
      id: 'openstreetmap_fallback',
      label: 'OpenStreetMap Fallback',
      subtitle: 'Leaflet OSM + Campus Only offline canvas',
      status: 'Requires attention',
      message: 'Device is offline. OpenStreetMap tiles are paused; Campus Only vector view stays available.',
    };
  }

  if (probeLive && typeof fetch === 'function') {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 3500) : null;
    try {
      await fetch('https://tile.openstreetmap.org/0/0/0.png', {
        method: 'GET',
        mode: 'no-cors',
        signal: controller?.signal,
      });
      return {
        id: 'openstreetmap_fallback',
        label: 'OpenStreetMap Fallback',
        subtitle: 'Leaflet OSM + Campus Only offline canvas',
        status: 'Operational',
        message: 'OpenStreetMap tile endpoint responded; offline Campus Only view also remains ready.',
      };
    } catch {
      return {
        id: 'openstreetmap_fallback',
        label: 'OpenStreetMap Fallback',
        subtitle: 'Leaflet OSM + Campus Only offline canvas',
        status: 'Requires attention',
        message: 'Could not reach OpenStreetMap tiles directly; Campus Only view remains operational.',
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  return {
    id: 'openstreetmap_fallback',
    label: 'OpenStreetMap Fallback',
    subtitle: 'Leaflet OSM + Campus Only offline canvas',
    status: 'Operational',
    message: 'Leaflet OpenStreetMap fallback and offline Campus Only mode are ready.',
  };
}

function buildGoogleMapsDiagnosticsChecks(params: {
  enabledProviders: string[];
  probeResult: Awaited<ReturnType<typeof probeGoogleMapsAvailability>> | null;
  placesProbeResult: GooglePlacesCapabilityState | null;
  routesProbeResult: GoogleRoutesCapabilityState | null;
}): {
  configCheck: SystemHealthCheckItem;
  scriptCheck: SystemHealthCheckItem;
  layersCheck: SystemHealthCheckItem;
  placesCheck: SystemHealthCheckItem;
  routesCheck: SystemHealthCheckItem;
} {
  const { isConfigured, hasRawKey } = APP_ENV_CONFIG.googleMaps;
  const runtimeState = getGoogleMapsLoaderState();

  const configCheck: SystemHealthCheckItem = isConfigured
    ? {
        id: 'google_maps_configuration',
        label: 'Google Maps Configuration',
        subtitle: 'Optional VITE_GOOGLE_MAPS_API_KEY',
        status: 'Operational',
        message:
          'Google Maps browser key is configured (value hidden for security). HTTP referrer and API restrictions should be enforced in Google Cloud.',
      }
    : hasRawKey
      ? {
          id: 'google_maps_configuration',
          label: 'Google Maps Configuration',
          subtitle: 'Optional VITE_GOOGLE_MAPS_API_KEY',
          status: 'Requires attention',
          message:
            'Configured Google Maps key format is invalid (e.g., whitespace or short placeholder). Google layers remain disabled safely.',
        }
      : {
          id: 'google_maps_configuration',
          label: 'Google Maps Configuration',
          subtitle: 'Optional VITE_GOOGLE_MAPS_API_KEY',
          status: 'Not configured',
          message:
            'Optional Google Maps API key is not set. Standard OpenStreetMap and Campus Only modes remain active.',
        };

  let scriptCheck: SystemHealthCheckItem;
  if (!isConfigured) {
    scriptCheck = {
      id: 'google_maps_script_init',
      label: 'Google Maps Script Initialization',
      subtitle: 'Maps JavaScript API lazy SDK loader',
      status: 'Not configured',
      message: 'Skipped script injection because VITE_GOOGLE_MAPS_API_KEY is not configured.',
    };
  } else {
    const activeStatus = params.probeResult
      ? params.probeResult.status
      : runtimeState.status;
    const detailMsg = params.probeResult?.message ?? runtimeState.message;

    if (activeStatus === 'ready') {
      scriptCheck = {
        id: 'google_maps_script_init',
        label: 'Google Maps Script Initialization',
        subtitle: 'Maps JavaScript API lazy SDK loader',
        status: 'Operational',
        message:
          detailMsg ??
          'Google Maps JavaScript API loaded and initialized cleanly without authorization errors.',
      };
    } else if (activeStatus === 'auth_error' || activeStatus === 'quota_error') {
      scriptCheck = {
        id: 'google_maps_script_init',
        label: 'Google Maps Script Initialization',
        subtitle: 'Maps JavaScript API lazy SDK loader',
        status: 'Requires attention',
        message:
          detailMsg ??
          'Google Maps key was rejected (check HTTP referrers, billing account, Maps JS API enablement, or quota limits).',
      };
    } else if (activeStatus === 'network_error' || activeStatus === 'load_error') {
      scriptCheck = {
        id: 'google_maps_script_init',
        label: 'Google Maps Script Initialization',
        subtitle: 'Maps JavaScript API lazy SDK loader',
        status: 'Failed',
        message:
          detailMsg ??
          'Google Maps script failed to load. Public maps remain available on OpenStreetMap.',
      };
    } else {
      scriptCheck = {
        id: 'google_maps_script_init',
        label: 'Google Maps Script Initialization',
        subtitle: 'Maps JavaScript API lazy SDK loader',
        status: 'Requires attention',
        message:
          'Google Maps script has not yet initialized. Click "Test Connection" to run a live SDK probe or open a Google map layer.',
      };
    }
  }

  const googleProviders = params.enabledProviders.filter((p) => p.startsWith('google_'));
  let layersCheck: SystemHealthCheckItem;
  if (!isConfigured) {
    layersCheck = {
      id: 'google_maps_layers',
      label: 'Google Maps Layer Availability',
      subtitle: 'Roadmap, Satellite, Hybrid & Terrain',
      status: 'Not configured',
      message:
        'Google Roadmap, Satellite, Hybrid, and Terrain views stay safely disabled until VITE_GOOGLE_MAPS_API_KEY is configured.',
    };
  } else if (scriptCheck.status === 'Requires attention' || scriptCheck.status === 'Failed') {
    layersCheck = {
      id: 'google_maps_layers',
      label: 'Google Maps Layer Availability',
      subtitle: 'Roadmap, Satellite, Hybrid & Terrain',
      status: scriptCheck.status,
      message:
        'Google layers are automatically falling back to OpenStreetMap until Maps API authorization succeeds.',
    };
  } else if (googleProviders.length === 0) {
    layersCheck = {
      id: 'google_maps_layers',
      label: 'Google Maps Layer Availability',
      subtitle: 'Roadmap, Satellite, Hybrid & Terrain',
      status: 'Requires attention',
      message:
        'API key is configured, but no Google map layers are enabled under Portal Settings.',
    };
  } else if (scriptCheck.status === 'Operational') {
    layersCheck = {
      id: 'google_maps_layers',
      label: 'Google Maps Layer Availability',
      subtitle: 'Roadmap, Satellite, Hybrid & Terrain',
      status: 'Operational',
      message: `${googleProviders.length} Google map layer(s) enabled (${googleProviders.join(', ')}) and verified ready.`,
    };
  } else {
    layersCheck = {
      id: 'google_maps_layers',
      label: 'Google Maps Layer Availability',
      subtitle: 'Roadmap, Satellite, Hybrid & Terrain',
      status: 'Requires attention',
      message: `${googleProviders.length} Google map layer(s) enabled in settings; awaiting live script initialization check.`,
    };
  }

  const activePlacesState = params.placesProbeResult ?? getGooglePlacesCapabilityState();
  let placesCheck: SystemHealthCheckItem;
  if (!isConfigured) {
    placesCheck = {
      id: 'google_places_capability',
      label: 'Google Places Discovery (Optional)',
      subtitle: 'Places API (New) Toru-Orua community search',
      status: 'Not configured',
      message:
        'Optional VITE_GOOGLE_MAPS_API_KEY is unset. Verified UAT campus search and OpenStreetMap navigation remain unaffected.',
    };
  } else if (activePlacesState.status === 'ready') {
    placesCheck = {
      id: 'google_places_capability',
      label: 'Google Places Discovery (Optional)',
      subtitle: 'Places API (New) Toru-Orua community search',
      status: 'Operational',
      message: activePlacesState.message,
    };
  } else if (
    activePlacesState.status === 'disabled_api' ||
    activePlacesState.status === 'permission_denied' ||
    activePlacesState.status === 'quota_error'
  ) {
    placesCheck = {
      id: 'google_places_capability',
      label: 'Google Places Discovery (Optional)',
      subtitle: 'Places API (New) Toru-Orua community search',
      status: 'Requires attention',
      message: activePlacesState.message,
    };
  } else if (activePlacesState.status === 'unavailable') {
    placesCheck = {
      id: 'google_places_capability',
      label: 'Google Places Discovery (Optional)',
      subtitle: 'Places API (New) Toru-Orua community search',
      status: 'Failed',
      message: activePlacesState.message,
    };
  } else {
    placesCheck = {
      id: 'google_places_capability',
      label: 'Google Places Discovery (Optional)',
      subtitle: 'Places API (New) Toru-Orua community search',
      status: 'Not tested',
      message:
        'Places API (New) has not been probed yet. Click "Test Connection" to verify community discovery availability.',
    };
  }

  const activeRoutesState = params.routesProbeResult ?? getGoogleRoutesCapabilityState();
  let routesCheck: SystemHealthCheckItem;
  if (!isConfigured) {
    routesCheck = {
      id: 'google_routes_capability',
      label: 'Google Walking Routes (Optional)',
      subtitle: 'Toru-Orua off-campus pedestrian routing',
      status: 'Not configured',
      message:
        'Optional VITE_GOOGLE_MAPS_API_KEY is unset. Verified UAT campus Dijkstra routing remains operational.',
    };
  } else if (activeRoutesState.status === 'ready') {
    routesCheck = {
      id: 'google_routes_capability',
      label: 'Google Walking Routes (Optional)',
      subtitle: 'Toru-Orua off-campus pedestrian routing',
      status: 'Operational',
      message: activeRoutesState.message,
    };
  } else if (
    activeRoutesState.status === 'disabled_api' ||
    activeRoutesState.status === 'permission_denied' ||
    activeRoutesState.status === 'quota_error'
  ) {
    routesCheck = {
      id: 'google_routes_capability',
      label: 'Google Walking Routes (Optional)',
      subtitle: 'Toru-Orua off-campus pedestrian routing',
      status: 'Requires attention',
      message: activeRoutesState.message,
    };
  } else if (activeRoutesState.status === 'unavailable') {
    routesCheck = {
      id: 'google_routes_capability',
      label: 'Google Walking Routes (Optional)',
      subtitle: 'Toru-Orua off-campus pedestrian routing',
      status: 'Failed',
      message: activeRoutesState.message,
    };
  } else {
    routesCheck = {
      id: 'google_routes_capability',
      label: 'Google Walking Routes (Optional)',
      subtitle: 'Toru-Orua off-campus pedestrian routing',
      status: 'Not tested',
      message:
        'Google Walking Routes library has not been probed yet. Click "Test Connection" to verify community routing availability.',
    };
  }

  return { configCheck, scriptCheck, layersCheck, placesCheck, routesCheck };
}

/**
 * Runs a non-secret diagnostic check across Supabase reachability, auth & roles,
 * Storage buckets, Google Maps SDK readiness, OSM/GPS/browser capabilities, and
 * campus navigation graph integrity. Never logs or exposes keys, tokens, or credentials.
 */
export async function runSupabaseConnectionDiagnostics(
  options?: DiagnosticsOptions,
): Promise<SupabaseDiagnosticsResult> {
  const checkedAtIso = new Date().toISOString();
  const client = getSupabaseClient();
  const isOnline =
    typeof navigator === 'undefined' || navigator.onLine !== false;

  const { gpsAvailability, gpsPermissions } = await checkGeolocationDiagnostics();

  if (!client || !isSupabaseConfigured) {
    const missingCheck: SubsystemHealthCheck = {
      status: 'Configuration missing',
      message: 'Missing or invalid VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY.',
    };
    const [osmCheck, googleChecks] = await Promise.all([
      checkOpenStreetMapFallback(Boolean(options?.probeOpenStreetMap), isOnline),
      Promise.resolve(
        buildGoogleMapsDiagnosticsChecks({
          enabledProviders: ['leaflet_osm', 'campus_only'],
          probeResult: null,
          placesProbeResult: null,
          routesProbeResult: null,
        }),
      ),
    ]);

    const detailedChecks: SystemHealthCheckItem[] = [
      {
        id: 'supabase_connection',
        label: 'Supabase Connection',
        subtitle: 'Backend REST & PostgreSQL API',
        status: 'Not configured',
        message: 'Supabase environment variables are missing or invalid.',
      },
      {
        id: 'admin_authentication',
        label: 'Administrator Authentication',
        subtitle: 'Auth session & admin_memberships',
        status: 'Not configured',
        message: 'Configure Supabase before signing in as an administrator.',
      },
      {
        id: 'database_read_access',
        label: 'Database Read Access',
        subtitle: 'Public catalog & portal settings',
        status: 'Not configured',
        message: 'Configure Supabase to verify database reads.',
      },
      {
        id: 'authorized_database_write',
        label: 'Authorized Database Write Access',
        subtitle: 'Role-gated write capability',
        status: 'Not configured',
        message: 'Configure Supabase and sign in to verify write permissions.',
      },
      {
        id: 'storage_upload_cleanup',
        label: 'Storage Upload and Cleanup',
        subtitle: 'Draft bucket upload, sign & delete self-test',
        status: 'Not tested',
        message: 'Configure Supabase and click "Test Storage Upload" to verify storage.',
      },
      {
        id: 'published_photo_access',
        label: 'Published Photograph Accessibility',
        subtitle: 'Public bucket campus-photos-published',
        status: 'Not configured',
        message: 'Configure Supabase to check published photograph accessibility.',
      },
      googleChecks.configCheck,
      googleChecks.scriptCheck,
      googleChecks.layersCheck,
      googleChecks.placesCheck,
      googleChecks.routesCheck,
      osmCheck,
      gpsAvailability,
      gpsPermissions,
      {
        id: 'internet_connectivity',
        label: 'Internet Connectivity',
        subtitle: 'Browser network reachability',
        status: isOnline ? 'Operational' : 'Failed',
        message: isOnline
          ? 'Browser reports an active network connection.'
          : 'Browser reports offline mode.',
      },
      {
        id: 'navigation_graph_integrity',
        label: 'Navigation Graph Integrity',
        subtitle: 'Walkway nodes, edges & topology',
        status: 'Not configured',
        message: 'Configure Supabase to inspect campus navigation graph topology.',
      },
    ];

    return {
      checkedAtIso,
      configValid: false,
      hostLabel: SUPABASE_CONFIG_STATUS.hostLabel,
      usingLegacyKeyFallback: SUPABASE_CONFIG_STATUS.usingLegacyAnonKeyFallback,
      keyConflictWarning: SUPABASE_CONFIG_STATUS.keyConflictWarning,
      googleMapsConfigured: SUPABASE_CONFIG_STATUS.googleMapsConfigured,
      databaseReachable: false,
      databaseMessage:
        'Missing or invalid VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY.',
      hasActiveSession: false,
      sessionAal: null,
      membershipFound: false,
      membershipActive: null,
      membershipRole: null,
      membershipMessage: 'Not signed in.',
      subsystems: {
        database: missingCheck,
        authMembership: missingCheck,
        publicCatalogRead: missingCheck,
        adminRead: missingCheck,
        draftBucket: missingCheck,
        publishedBucket: missingCheck,
      },
      detailedChecks,
    };
  }

  let databaseReachable = false;
  let databaseMessage = 'Failed';
  let databaseCheck: SubsystemHealthCheck = { status: 'Not tested', message: 'Not tested' };
  let publicCatalogCheck: SubsystemHealthCheck = { status: 'Not tested', message: 'Not tested' };
  let enabledProviders: string[] = ['leaflet_osm', 'campus_only'];
  let graphIntegrityCheck: SystemHealthCheckItem = {
    id: 'navigation_graph_integrity',
    label: 'Navigation Graph Integrity',
    subtitle: 'Walkway nodes, edges & topology',
    status: 'Failed',
    message: 'Could not query navigation graph tables.',
  };

  try {
    const [settingsRes, categoriesRes, nodesRes, edgesRes] = await Promise.all([
      client
        .from('application_settings')
        .select('id, enabled_map_providers')
        .eq('id', 1)
        .maybeSingle(),
      client.from('location_categories').select('id').limit(1),
      client.from('navigation_nodes').select('id'),
      client
        .from('navigation_edges')
        .select('id, from_node_id, to_node_id, distance_meters, publication_status, is_closed'),
    ]);

    if (settingsRes.error) {
      const mapped = mapSupabaseError(settingsRes.error, 'read application settings');
      databaseMessage = mapped.userMessage;
      databaseCheck = {
        status: classifyErrorStatus(settingsRes.error),
        message: mapped.userMessage,
      };
    } else {
      databaseReachable = true;
      databaseMessage = 'Connected to Supabase PostgreSQL REST API.';
      databaseCheck = { status: 'Connected', message: databaseMessage };
      const maybeProviders = (settingsRes.data as { enabled_map_providers?: unknown } | null)
        ?.enabled_map_providers;
      if (Array.isArray(maybeProviders) && maybeProviders.length > 0) {
        enabledProviders = maybeProviders.map((item) => String(item));
      }
    }

    if (categoriesRes.error) {
      const mappedCat = mapSupabaseError(categoriesRes.error, 'read public catalog');
      publicCatalogCheck = {
        status: classifyErrorStatus(categoriesRes.error),
        message: mappedCat.userMessage,
      };
    } else {
      publicCatalogCheck = {
        status: 'Connected',
        message: 'Public catalog tables are readable.',
      };
    }

    if (nodesRes.error || edgesRes.error) {
      const err = nodesRes.error ?? edgesRes.error;
      graphIntegrityCheck = {
        id: 'navigation_graph_integrity',
        label: 'Navigation Graph Integrity',
        subtitle: 'Walkway nodes, edges & topology',
        status: 'Failed',
        message: mapSupabaseError(err, 'inspect navigation graph').userMessage,
      };
    } else {
      const nodes = (nodesRes.data ?? []) as Array<{ id: string }>;
      const edges = (edgesRes.data ?? []) as Array<{
        id: string;
        from_node_id?: string;
        to_node_id?: string;
        distance_meters?: number;
        publication_status?: string;
        is_closed?: boolean;
      }>;
      const nodeIds = new Set(nodes.map((n) => n.id));
      const invalidEdges = edges.filter(
        (e) =>
          (e.distance_meters !== undefined && e.distance_meters <= 0) ||
          (e.from_node_id !== undefined && !nodeIds.has(e.from_node_id)) ||
          (e.to_node_id !== undefined && !nodeIds.has(e.to_node_id)),
      );
      if (edges.length === 0) {
        graphIntegrityCheck = {
          id: 'navigation_graph_integrity',
          label: 'Navigation Graph Integrity',
          subtitle: 'Walkway nodes, edges & topology',
          status: 'Requires attention',
          message: `${nodes.length} node(s) loaded, but 0 walkway edges are published/recorded yet.`,
        };
      } else if (invalidEdges.length > 0) {
        graphIntegrityCheck = {
          id: 'navigation_graph_integrity',
          label: 'Navigation Graph Integrity',
          subtitle: 'Walkway nodes, edges & topology',
          status: 'Requires attention',
          message: `Found ${invalidEdges.length} walkway edge(s) referencing missing nodes or zero length out of ${edges.length} edge(s).`,
        };
      } else {
        graphIntegrityCheck = {
          id: 'navigation_graph_integrity',
          label: 'Navigation Graph Integrity',
          subtitle: 'Walkway nodes, edges & topology',
          status: 'Operational',
          message: `Verified ${nodes.length} node(s) and ${edges.length} connected walkway edge(s).`,
        };
      }
    }
  } catch (err) {
    const mapped = mapSupabaseError(err, 'reach Supabase database');
    databaseMessage = mapped.userMessage;
    databaseCheck = { status: classifyErrorStatus(err), message: mapped.userMessage };
    publicCatalogCheck = { status: 'Operation failed', message: mapped.userMessage };
  }

  let hasActiveSession = false;
  let sessionAal: string | null = null;
  let membershipFound = false;
  let membershipActive: boolean | null = null;
  let membershipRole: string | null = null;
  let membershipMessage = 'No active sign-in session.';
  let authMembershipCheck: SubsystemHealthCheck = {
    status: 'Not tested',
    message: 'Sign in as an administrator to verify membership.',
  };
  let adminReadCheck: SubsystemHealthCheck = {
    status: 'Not tested',
    message: 'Requires active administrator session.',
  };
  let draftBucketCheck: SubsystemHealthCheck = {
    status: 'Not tested',
    message: 'Requires active administrator session.',
  };
  let publishedBucketCheck: SubsystemHealthCheck = {
    status: 'Not tested',
    message: 'Not checked.',
  };
  let writeCapabilityCheck: SystemHealthCheckItem = {
    id: 'authorized_database_write',
    label: 'Authorized Database Write Access',
    subtitle: 'Role-gated write capability',
    status: 'Requires attention',
    message: 'Sign in as an active administrator to verify database write permissions.',
  };
  let publishedPhotoAccessCheck: SystemHealthCheckItem = {
    id: 'published_photo_access',
    label: 'Published Photograph Accessibility',
    subtitle: 'Public bucket campus-photos-published',
    status: 'Requires attention',
    message: 'Published photo accessibility not yet verified.',
  };

  try {
    const { data: sessionData } = await client.auth.getSession();
    const activeSession = sessionData.session;
    if (activeSession?.user) {
      hasActiveSession = true;
      const { data: aal } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
      sessionAal = aal?.currentLevel ?? 'aal1';

      const { data: memberRow, error: memberErr } = await client
        .from('admin_memberships')
        .select('role, is_active')
        .eq('user_id', activeSession.user.id)
        .maybeSingle();

      if (memberErr) {
        const mapped = mapSupabaseError(memberErr, 'verify admin membership');
        membershipMessage = mapped.userMessage;
        authMembershipCheck = {
          status: classifyErrorStatus(memberErr),
          message: mapped.userMessage,
        };
      } else if (!memberRow) {
        membershipMessage = 'Signed in, but no admin_memberships record matches this user.';
        authMembershipCheck = {
          status: 'Permission denied',
          message: membershipMessage,
        };
      } else {
        membershipFound = true;
        membershipActive = memberRow.is_active;
        membershipRole = memberRow.role;
        membershipMessage = memberRow.is_active
          ? `Active administrator membership (${memberRow.role}).`
          : `Membership (${memberRow.role}) is currently suspended (is_active = false).`;
        authMembershipCheck = memberRow.is_active
          ? { status: 'Connected', message: membershipMessage }
          : { status: 'Permission denied', message: membershipMessage };
      }

      if (membershipFound && membershipActive) {
        const [auditRes, draftListRes, publishedListRes, pubPhotoRes, writeCapRes] =
          await Promise.all([
            client.from('audit_logs').select('id').limit(1),
            client.storage.from(STORAGE_BUCKETS.DRAFT).list('', { limit: 1 }),
            client.storage.from(STORAGE_BUCKETS.PUBLISHED).list('', { limit: 1 }),
            client
              .from('location_photos')
              .select('storage_bucket, storage_path')
              .eq('publication_status', 'published')
              .limit(1)
              .maybeSingle(),
            typeof client.rpc === 'function'
              ? client.rpc('verify_admin_write_capability')
              : Promise.resolve({ data: null, error: { code: '42883', message: 'RPC mocked' } }),
          ]);

        if (auditRes.error) {
          const mappedAudit = mapSupabaseError(auditRes.error, 'read admin tables');
          adminReadCheck = {
            status: classifyErrorStatus(auditRes.error),
            message: mappedAudit.userMessage,
          };
        } else {
          adminReadCheck = {
            status: 'Connected',
            message: 'Admin tables and audit log are readable.',
          };
        }

        if (draftListRes.error) {
          const mappedDraft = mapSupabaseError(
            draftListRes.error,
            'list draft storage bucket',
            { isStorage: true },
          );
          draftBucketCheck = {
            status: classifyErrorStatus(draftListRes.error),
            message: mappedDraft.userMessage,
          };
        } else {
          draftBucketCheck = {
            status: 'Connected',
            message: `Private bucket "${STORAGE_BUCKETS.DRAFT}" is accessible.`,
          };
        }

        if (publishedListRes.error) {
          const mappedPub = mapSupabaseError(
            publishedListRes.error,
            'list published storage bucket',
            { isStorage: true },
          );
          publishedBucketCheck = {
            status: classifyErrorStatus(publishedListRes.error),
            message: mappedPub.userMessage,
          };
          publishedPhotoAccessCheck = {
            id: 'published_photo_access',
            label: 'Published Photograph Accessibility',
            subtitle: 'Public bucket campus-photos-published',
            status: mapLegacyToSystemStatus(publishedBucketCheck.status),
            message: mappedPub.userMessage,
          };
        } else {
          publishedBucketCheck = {
            status: 'Connected',
            message: `Public bucket "${STORAGE_BUCKETS.PUBLISHED}" is accessible to admin APIs.`,
          };
          let urlHint = `Public bucket "${STORAGE_BUCKETS.PUBLISHED}" is reachable.`;
          const pubRow = pubPhotoRes.data as
            | { storage_bucket?: string; storage_path?: string }
            | null;
          const bucketRef = client.storage.from(STORAGE_BUCKETS.PUBLISHED);
          if (
            pubRow?.storage_path &&
            typeof (bucketRef as { getPublicUrl?: unknown }).getPublicUrl === 'function'
          ) {
            const { data: pubUrlData } = bucketRef.getPublicUrl(pubRow.storage_path);
            if (pubUrlData?.publicUrl) {
              urlHint = `Public bucket "${STORAGE_BUCKETS.PUBLISHED}" is reachable and generating public photo URLs.`;
            }
          }
          publishedPhotoAccessCheck = {
            id: 'published_photo_access',
            label: 'Published Photograph Accessibility',
            subtitle: 'Public bucket campus-photos-published',
            status: 'Operational',
            message: urlHint,
          };
        }

        const rpcCap = writeCapRes?.data as
          | { authorized?: boolean; role?: string; can_write_survey?: boolean; can_publish?: boolean }
          | null;
        if (!writeCapRes?.error && rpcCap) {
          writeCapabilityCheck = rpcCap.can_write_survey
            ? {
                id: 'authorized_database_write',
                label: 'Authorized Database Write Access',
                subtitle: 'Role-gated write capability',
                status: 'Operational',
                message: `Verified active ${rpcCap.role ?? membershipRole} write authorization${rpcCap.can_publish ? ' (including publication)' : ' (mapper draft/survey scope)'}.`,
              }
            : {
                id: 'authorized_database_write',
                label: 'Authorized Database Write Access',
                subtitle: 'Role-gated write capability',
                status: 'Requires attention',
                message: 'Signed-in account does not hold write privileges.',
              };
        } else {
          const canWriteByRole =
            membershipRole === 'super_admin' ||
            membershipRole === 'reviewer' ||
            membershipRole === 'campus_mapper';
          writeCapabilityCheck = canWriteByRole
            ? {
                id: 'authorized_database_write',
                label: 'Authorized Database Write Access',
                subtitle: 'Role-gated write capability',
                status: 'Operational',
                message: `Active ${membershipRole} membership grants authorized survey/catalog write scope.`,
              }
            : {
                id: 'authorized_database_write',
                label: 'Authorized Database Write Access',
                subtitle: 'Role-gated write capability',
                status: 'Requires attention',
                message: 'Administrator role could not be confirmed for writes.',
              };
        }
      }
    } else {
      const { error: pubListErr } = await client.storage
        .from(STORAGE_BUCKETS.PUBLISHED)
        .list('', { limit: 1 });
      if (pubListErr) {
        const msg = mapSupabaseError(pubListErr, 'check published bucket', {
          isStorage: true,
        }).userMessage;
        publishedBucketCheck = {
          status: classifyErrorStatus(pubListErr),
          message: msg,
        };
        publishedPhotoAccessCheck = {
          id: 'published_photo_access',
          label: 'Published Photograph Accessibility',
          subtitle: 'Public bucket campus-photos-published',
          status: mapLegacyToSystemStatus(publishedBucketCheck.status),
          message: msg,
        };
      } else {
        publishedBucketCheck = {
          status: 'Connected',
          message: `Public bucket "${STORAGE_BUCKETS.PUBLISHED}" responded.`,
        };
        publishedPhotoAccessCheck = {
          id: 'published_photo_access',
          label: 'Published Photograph Accessibility',
          subtitle: 'Public bucket campus-photos-published',
          status: 'Operational',
          message: `Public bucket "${STORAGE_BUCKETS.PUBLISHED}" responded cleanly.`,
        };
      }
    }
  } catch (err) {
    const mapped = mapSupabaseError(err, 'verify session diagnostics');
    membershipMessage = mapped.userMessage;
    authMembershipCheck = { status: classifyErrorStatus(err), message: mapped.userMessage };
  }

  const probeResult =
    options?.probeGoogleMaps && APP_ENV_CONFIG.googleMaps.isConfigured
      ? await probeGoogleMapsAvailability(APP_ENV_CONFIG.googleMaps.apiKey)
      : null;

  const placesProbeResult =
    (options?.probeGooglePlaces || options?.probeGoogleMaps) &&
    APP_ENV_CONFIG.googleMaps.isConfigured
      ? await probeGooglePlacesAvailability(APP_ENV_CONFIG.googleMaps.apiKey, {
          verifyLiveSearch: Boolean(options?.probeGooglePlaces),
        })
      : null;

  const routesProbeResult =
    (options?.probeGoogleRoutes || options?.probeGoogleMaps) &&
    APP_ENV_CONFIG.googleMaps.isConfigured
      ? await probeGoogleRoutesAvailability(APP_ENV_CONFIG.googleMaps.apiKey)
      : null;

  const [osmCheck, googleChecks] = await Promise.all([
    checkOpenStreetMapFallback(Boolean(options?.probeOpenStreetMap), isOnline),
    Promise.resolve(
      buildGoogleMapsDiagnosticsChecks({
        enabledProviders,
        probeResult,
        placesProbeResult,
        routesProbeResult,
      }),
    ),
  ]);

  const storageSelfTest = options?.latestStorageSelfTest ?? null;
  const storageCheck: SystemHealthCheckItem = storageSelfTest
    ? {
        id: 'storage_upload_cleanup',
        label: 'Storage Upload and Cleanup',
        subtitle: `Self-test in ${STORAGE_BUCKETS.DRAFT}`,
        status: mapLegacyToSystemStatus(storageSelfTest.status),
        message: storageSelfTest.message,
      }
    : draftBucketCheck.status !== 'Connected' && draftBucketCheck.status !== 'Not tested'
      ? {
          id: 'storage_upload_cleanup',
          label: 'Storage Upload and Cleanup',
          subtitle: `Self-test in ${STORAGE_BUCKETS.DRAFT}`,
          status: mapLegacyToSystemStatus(draftBucketCheck.status),
          message: draftBucketCheck.message,
        }
      : {
          id: 'storage_upload_cleanup',
          label: 'Storage Upload and Cleanup',
          subtitle: `Self-test in ${STORAGE_BUCKETS.DRAFT}`,
          status: 'Not tested',
          message:
            'Click "Test Storage Upload" to verify uploading, signed preview URL generation, and temporary file cleanup in campus-photos-draft.',
        };

  const detailedChecks: SystemHealthCheckItem[] = [
    {
      id: 'supabase_connection',
      label: 'Supabase Connection',
      subtitle: SUPABASE_CONFIG_STATUS.hostLabel
        ? `Host: ${SUPABASE_CONFIG_STATUS.hostLabel}`
        : 'Backend REST & PostgreSQL API',
      status: databaseReachable ? 'Operational' : mapLegacyToSystemStatus(databaseCheck.status),
      message: databaseMessage,
    },
    {
      id: 'admin_authentication',
      label: 'Administrator Authentication',
      subtitle: hasActiveSession
        ? `Session: Active (${sessionAal ?? 'aal1'})`
        : 'Session: None',
      status:
        membershipFound && membershipActive
          ? 'Operational'
          : hasActiveSession && authMembershipCheck.status === 'Operation failed'
            ? 'Failed'
            : 'Requires attention',
      message: membershipMessage,
    },
    {
      id: 'database_read_access',
      label: 'Database Read Access',
      subtitle: 'Public catalog & protected admin read checks',
      status:
        publicCatalogCheck.status === 'Connected' &&
        (adminReadCheck.status === 'Connected' || !hasActiveSession)
          ? 'Operational'
          : mapLegacyToSystemStatus(
              adminReadCheck.status !== 'Not tested'
                ? adminReadCheck.status
                : publicCatalogCheck.status,
            ),
      message:
        adminReadCheck.status === 'Connected'
          ? 'Public catalog and protected administrator tables are readable.'
          : publicCatalogCheck.message,
    },
    writeCapabilityCheck,
    storageCheck,
    publishedPhotoAccessCheck,
    googleChecks.configCheck,
    googleChecks.scriptCheck,
    googleChecks.layersCheck,
    googleChecks.placesCheck,
    googleChecks.routesCheck,
    osmCheck,
    gpsAvailability,
    gpsPermissions,
    {
      id: 'internet_connectivity',
      label: 'Internet Connectivity',
      subtitle: 'Browser network & backend reachability',
      status: !isOnline
        ? 'Failed'
        : databaseReachable
          ? 'Operational'
          : 'Requires attention',
      message: !isOnline
        ? 'Device reports offline status. Saved survey tracks remain safely buffered locally.'
        : databaseReachable
          ? 'Online and communicating with Supabase endpoints.'
          : 'Browser reports online, but Supabase endpoint could not be reached.',
    },
    graphIntegrityCheck,
  ];

  return {
    checkedAtIso,
    configValid: true,
    hostLabel: SUPABASE_CONFIG_STATUS.hostLabel,
    usingLegacyKeyFallback: SUPABASE_CONFIG_STATUS.usingLegacyAnonKeyFallback,
    keyConflictWarning: SUPABASE_CONFIG_STATUS.keyConflictWarning,
    googleMapsConfigured: SUPABASE_CONFIG_STATUS.googleMapsConfigured,
    databaseReachable,
    databaseMessage,
    hasActiveSession,
    sessionAal,
    membershipFound,
    membershipActive,
    membershipRole,
    membershipMessage,
    subsystems: {
      database: databaseCheck,
      authMembership: authMembershipCheck,
      publicCatalogRead: publicCatalogCheck,
      adminRead: adminReadCheck,
      draftBucket: draftBucketCheck,
      publishedBucket: publishedBucketCheck,
    },
    detailedChecks,
  };
}

/**
 * Safely verifies end-to-end Storage upload, signed URL generation, and deletion
 * using a tiny temporary PNG in `campus-photos-draft`, cleaning up immediately.
 */
export async function runStorageUploadSelfTest(): Promise<StorageSelfTestResult> {
  const checkedAtIso = new Date().toISOString();
  const bucket = STORAGE_BUCKETS.DRAFT;
  const client = getSupabaseClient();

  if (!client || !isSupabaseConfigured) {
    return {
      checkedAtIso,
      status: 'Configuration missing',
      bucket,
      message: 'Supabase environment variables are not configured.',
      cleanupCompleted: true,
    };
  }

  const { data: sessionData, error: sessionErr } = await client.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (sessionErr || !userId) {
    return {
      checkedAtIso,
      status: 'Permission denied',
      bucket,
      message: 'Sign in as an active administrator before testing Storage upload.',
      cleanupCompleted: true,
    };
  }

  const testPath = getDiagnosticTestObjectPath(userId);
  const blob = new Blob([TINY_PNG_BYTES], { type: 'image/png' });

  const { error: uploadErr } = await client.storage.from(bucket).upload(testPath, blob, {
    contentType: 'image/png',
    upsert: false,
  });

  if (uploadErr) {
    const mapped = mapSupabaseError(uploadErr, 'upload diagnostic test image', {
      isStorage: true,
    });
    return {
      checkedAtIso,
      status: classifyErrorStatus(uploadErr),
      bucket,
      message: mapped.userMessage,
      cleanupCompleted: true,
    };
  }

  let signedOk = false;
  let signedMessage = '';
  let cleanupErrorMessage: string | null = null;

  try {
    const { data: signedData, error: signErr } = await client.storage
      .from(bucket)
      .createSignedUrl(testPath, 60);
    if (signErr || !signedData?.signedUrl) {
      signedMessage = mapSupabaseError(
        signErr ?? new Error('Signed URL was not returned.'),
        'create signed URL for diagnostic image',
        { isStorage: true },
      ).userMessage;
    } else {
      signedOk = true;
    }
  } finally {
    const { error: removeErr } = await client.storage.from(bucket).remove([testPath]);
    if (removeErr) {
      cleanupErrorMessage = mapSupabaseError(removeErr, 'delete diagnostic test image', {
        isStorage: true,
      }).userMessage;
    }
  }

  if (cleanupErrorMessage) {
    return {
      checkedAtIso,
      status: 'Operation failed',
      bucket,
      message: `Test upload ${signedOk ? 'and signed URL ' : ''}succeeded, but temporary test file cleanup failed: ${cleanupErrorMessage}`,
      cleanupCompleted: false,
    };
  }

  if (!signedOk) {
    return {
      checkedAtIso,
      status: 'Operation failed',
      bucket,
      message: `Upload and cleanup succeeded, but signed preview URL check failed: ${signedMessage}`,
      cleanupCompleted: true,
    };
  }

  return {
    checkedAtIso,
    status: 'Connected',
    bucket,
    message: `Upload, signed preview URL, and temporary file cleanup succeeded cleanly in "${bucket}".`,
    cleanupCompleted: true,
  };
}
