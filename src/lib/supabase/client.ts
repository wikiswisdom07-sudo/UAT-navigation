import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { APP_ENV_CONFIG } from '../../config/env';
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
}

/**
 * Runs a read-only, non-secret diagnostic check against Supabase reachability,
 * current auth session, and current admin_memberships authorization.
 * Never logs or exposes keys, tokens, or session credentials.
 */
export async function runSupabaseConnectionDiagnostics(): Promise<SupabaseDiagnosticsResult> {
  const checkedAtIso = new Date().toISOString();
  const client = getSupabaseClient();

  if (!client || !isSupabaseConfigured) {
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
    };
  }

  let databaseReachable = false;
  let databaseMessage = 'Not checked';
  try {
    const { error } = await client
      .from('application_settings')
      .select('id')
      .eq('id', 1)
      .maybeSingle();
    if (error) {
      databaseMessage = `Query error${error.code ? ` (${error.code})` : ''}: ${error.message}`;
    } else {
      databaseReachable = true;
      databaseMessage = 'Connected to Supabase PostgreSQL REST API.';
    }
  } catch (err) {
    databaseMessage =
      err instanceof Error ? err.message : 'Network error reaching Supabase.';
  }

  let hasActiveSession = false;
  let sessionAal: string | null = null;
  let membershipFound = false;
  let membershipActive: boolean | null = null;
  let membershipRole: string | null = null;
  let membershipMessage = 'No active sign-in session.';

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
        membershipMessage = `Membership lookup error${memberErr.code ? ` (${memberErr.code})` : ''}: ${memberErr.message}`;
      } else if (!memberRow) {
        membershipMessage = 'Signed in, but no admin_memberships record matches this user.';
      } else {
        membershipFound = true;
        membershipActive = memberRow.is_active;
        membershipRole = memberRow.role;
        membershipMessage = memberRow.is_active
          ? `Active administrator membership (${memberRow.role}).`
          : `Membership (${memberRow.role}) is currently suspended (is_active = false).`;
      }
    }
  } catch (err) {
    membershipMessage =
      err instanceof Error ? err.message : 'Could not verify session diagnostics.';
  }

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
  };
}

