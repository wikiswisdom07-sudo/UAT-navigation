import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './schema.types';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const supabasePublishableKey =
  (
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
    import.meta.env.VITE_SUPABASE_ANON_KEY ??
    ''
  ).trim();

function isValidHttpUrl(value: string): boolean {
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

function isConfiguredKey(value: string): boolean {
  return (
    Boolean(value) &&
    !value.includes('your-public-supabase-publishable-key') &&
    !value.includes('your-public-supabase-anon-key')
  );
}

export const isSupabaseConfigured: boolean =
  isValidHttpUrl(supabaseUrl) && isConfiguredKey(supabasePublishableKey);

export const SUPABASE_CONFIG_STATUS = {
  hasUrl: isValidHttpUrl(supabaseUrl),
  hasPublishableKey: isConfiguredKey(supabasePublishableKey),
  isConfigured: isSupabaseConfigured,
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
