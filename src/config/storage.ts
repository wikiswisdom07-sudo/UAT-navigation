export const STORAGE_BUCKETS = {
  DRAFT: 'campus-photos-draft',
  PUBLISHED: 'campus-photos-published',
} as const;

export type StorageBucketName = (typeof STORAGE_BUCKETS)[keyof typeof STORAGE_BUCKETS];

export const ALL_STORAGE_BUCKETS: readonly StorageBucketName[] = [
  STORAGE_BUCKETS.DRAFT,
  STORAGE_BUCKETS.PUBLISHED,
];

export const MAX_INPUT_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB pre-compression limit
export const MAX_STORAGE_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB Supabase bucket limit
export const MAX_PROCESSED_IMAGE_DIMENSION_PX = 1600;
export const SIGNED_DRAFT_URL_TTL_SECONDS = 3600;

export const ALLOWED_STORAGE_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type AllowedStorageImageMimeType =
  (typeof ALLOWED_STORAGE_IMAGE_MIME_TYPES)[number];

export const ALLOWED_INPUT_IMAGE_MIME_TYPES = new Set<string>([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export function isValidStorageBucket(value: unknown): value is StorageBucketName {
  return value === STORAGE_BUCKETS.DRAFT || value === STORAGE_BUCKETS.PUBLISHED;
}

/**
 * Strips leading slashes, collapses extra separators, and rejects directory traversal.
 */
export function normalizeSafeStoragePath(rawPath: string): string {
  const cleaned = rawPath.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('..') || /[\0\r\n]/.test(cleaned)) {
    throw new Error('Invalid storage object path.');
  }
  return cleaned;
}

/**
 * Ensures copied or downloaded Storage blobs always carry a bucket-allowed MIME type
 * (avoiding 415/rejection when browsers or Storage return application/octet-stream).
 */
export function inferImageContentTypeFromPath(
  storagePath: string,
  candidateMime?: string | null,
): AllowedStorageImageMimeType {
  const normalized = (candidateMime ?? '').toLowerCase().split(';')[0].trim();
  if (normalized === 'image/jpg') {
    return 'image/jpeg';
  }
  if (
    normalized === 'image/jpeg' ||
    normalized === 'image/png' ||
    normalized === 'image/webp'
  ) {
    return normalized;
  }

  const lower = storagePath.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
    return 'image/jpeg';
  }
  if (lower.endsWith('.png')) {
    return 'image/png';
  }
  return 'image/webp';
}

export function getDiagnosticTestObjectPath(userId: string): string {
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'admin';
  const uniqueId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `diagnostics/${safeUser}/healthcheck-${uniqueId}.png`;
}
