/**
 * Strictly validates internal redirect targets for the Administrator Portal.
 * Blocks open redirects, protocol-relative URLs, external hosts, script URLs,
 * login loops, and stray public-landing hash fragments such as #places.
 */
export function sanitizeAdminRedirectPath(
  rawPath: string | null | undefined,
  fallback = '/admin-nav',
): string {
  if (!rawPath || typeof rawPath !== 'string') {
    return fallback;
  }

  const trimmed = rawPath.trim();
  if (!trimmed) {
    return fallback;
  }

  // Strip any fragment identifier (e.g. #places) before validating path
  const hashIndex = trimmed.indexOf('#');
  const withoutHash = hashIndex >= 0 ? trimmed.slice(0, hashIndex) : trimmed;

  // Must be a single-slash internal root-relative path with no control chars or backslashes
  if (
    !withoutHash.startsWith('/') ||
    withoutHash.startsWith('//') ||
    withoutHash.includes('\\') ||
    /[\r\n\0]/.test(withoutHash)
  ) {
    return fallback;
  }

  // Parse relative to an inert dummy origin to verify it stays strictly on same origin
  try {
    const parsed = new URL(withoutHash, 'https://uat-navigate.local');
    if (parsed.origin !== 'https://uat-navigate.local') {
      return fallback;
    }

    const pathname = parsed.pathname;
    if (pathname !== '/admin-nav' && !pathname.startsWith('/admin-nav/')) {
      return fallback;
    }

    if (pathname === '/admin-nav/login' || pathname.startsWith('/admin-nav/login/')) {
      return fallback;
    }

    return `${pathname}${parsed.search}`;
  } catch {
    return fallback;
  }
}

export function detectRecoveryIntentInUrl(urlLike?: {
  hash?: string;
  search?: string;
}): boolean {
  const hash =
    urlLike?.hash ?? (typeof window !== 'undefined' ? window.location.hash : '');
  const search =
    urlLike?.search ?? (typeof window !== 'undefined' ? window.location.search : '');

  if (hash) {
    const cleanHash = hash.startsWith('#') ? hash.slice(1) : hash;
    const hashParams = new URLSearchParams(cleanHash);
    if (hashParams.get('type') === 'recovery') {
      return true;
    }
  }

  if (search) {
    const cleanSearch = search.startsWith('?') ? search.slice(1) : search;
    const searchParams = new URLSearchParams(cleanSearch);
    if (searchParams.get('type') === 'recovery') {
      return true;
    }
  }

  return false;
}
