export type SupabaseErrorCategory =
  | 'config'
  | 'auth'
  | 'permission'
  | 'validation'
  | 'storage'
  | 'network'
  | 'conflict'
  | 'not_found'
  | 'unknown';

interface RawErrorShape {
  message?: unknown;
  code?: unknown;
  status?: unknown;
  statusCode?: unknown;
  details?: unknown;
  hint?: unknown;
  error?: unknown;
}

function createReferenceId(): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `UAT-${rand}`;
}

/**
 * Redacts tokens, secrets, or Authorization credentials before displaying technical context.
 */
export function sanitizeTechnicalText(input: string): string {
  return input
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[JWT_REDACTED]')
    .replace(/(sb_(?:secret|publishable)_[A-Za-z0-9_-]+)/g, '[KEY_REDACTED]')
    .slice(0, 400);
}

export class AppSupabaseError extends Error {
  readonly userMessage: string;
  readonly technicalDetail: string;
  readonly code: string | null;
  readonly operation: string;
  readonly referenceId: string;
  readonly category: SupabaseErrorCategory;

  constructor(params: {
    userMessage: string;
    technicalDetail: string;
    code: string | null;
    operation: string;
    category: SupabaseErrorCategory;
    referenceId?: string;
  }) {
    super(params.userMessage);
    this.name = 'AppSupabaseError';
    this.userMessage = params.userMessage;
    this.technicalDetail = sanitizeTechnicalText(params.technicalDetail);
    this.code = params.code;
    this.operation = params.operation;
    this.category = params.category;
    this.referenceId = params.referenceId ?? createReferenceId();
  }
}

export function isAppSupabaseError(err: unknown): err is AppSupabaseError {
  return err instanceof AppSupabaseError;
}

export interface ExtractedErrorDetails {
  userMessage: string;
  technicalDetail: string | null;
  code: string | null;
  operation: string | null;
  referenceId: string | null;
  category: SupabaseErrorCategory;
}

export function extractErrorDetails(err: unknown): ExtractedErrorDetails {
  if (err instanceof AppSupabaseError) {
    return {
      userMessage: err.userMessage,
      technicalDetail: err.technicalDetail,
      code: err.code,
      operation: err.operation,
      referenceId: err.referenceId,
      category: err.category,
    };
  }

  if (err instanceof Error) {
    return {
      userMessage: err.message || 'An unexpected error occurred.',
      technicalDetail: sanitizeTechnicalText(err.message),
      code: null,
      operation: null,
      referenceId: null,
      category: 'unknown',
    };
  }

  return {
    userMessage: typeof err === 'string' && err.trim() ? err : 'An unexpected error occurred.',
    technicalDetail: typeof err === 'string' ? sanitizeTechnicalText(err) : null,
    code: null,
    operation: null,
    referenceId: null,
    category: 'unknown',
  };
}

export function toUserErrorMessage(err: unknown, fallback = 'Operation failed.'): string {
  if (err instanceof AppSupabaseError) {
    return err.userMessage;
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  if (typeof err === 'string' && err.trim()) {
    return err;
  }
  return fallback;
}

export function mapSupabaseError(
  err: unknown,
  operation: string,
  options?: { isStorage?: boolean },
): AppSupabaseError {
  if (err instanceof AppSupabaseError) {
    return err;
  }

  const shape = (typeof err === 'object' && err !== null ? err : {}) as RawErrorShape;
  const rawMessage =
    typeof shape.message === 'string'
      ? shape.message
      : err instanceof Error
        ? err.message
        : typeof err === 'string'
          ? err
          : 'Unknown database or storage error';

  const rawCode =
    typeof shape.code === 'string'
      ? shape.code
      : typeof shape.statusCode === 'string' || typeof shape.statusCode === 'number'
        ? String(shape.statusCode)
        : typeof shape.status === 'number'
          ? String(shape.status)
          : null;

  const detailsStr = typeof shape.details === 'string' ? shape.details : '';
  const hintStr = typeof shape.hint === 'string' ? shape.hint : '';
  const combined = `${rawMessage} ${detailsStr} ${hintStr}`.trim();
  const lower = combined.toLowerCase();
  const isStorage = Boolean(options?.isStorage);

  const technicalParts = [
    `Operation: ${operation}`,
    rawCode ? `Code: ${rawCode}` : null,
    rawMessage ? `Message: ${rawMessage}` : null,
    detailsStr ? `Details: ${detailsStr}` : null,
    hintStr ? `Hint: ${hintStr}` : null,
  ].filter(Boolean);
  const technicalDetail = sanitizeTechnicalText(technicalParts.join(' | '));

  // 1. Missing configuration
  if (
    lower.includes('not configured') ||
    lower.includes('vite_supabase') ||
    lower.includes('invalid supabase')
  ) {
    return new AppSupabaseError({
      userMessage:
        'Database connection is not configured yet. Verify VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment.',
      technicalDetail,
      code: rawCode ?? 'CONFIG_MISSING',
      operation,
      category: 'config',
    });
  }

  // 2. Network / offline errors
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed') ||
    lower.includes('err_internet_disconnected') ||
    lower.includes('timeout')
  ) {
    return new AppSupabaseError({
      userMessage:
        'Network connection error while reaching Supabase. Check your internet connection and retry.',
      technicalDetail,
      code: rawCode ?? 'NETWORK_ERROR',
      operation,
      category: 'network',
    });
  }

  // 3. Storage-specific failures
  if (
    isStorage ||
    lower.includes('bucket') ||
    lower.includes('storage') ||
    lower.includes('object not found')
  ) {
    if (lower.includes('bucket not found') || (lower.includes('bucket') && lower.includes('not found'))) {
      return new AppSupabaseError({
        userMessage:
          'Supabase Storage bucket was not found. Apply migrations 0004 and 0009 in Supabase SQL Editor and re-test in Settings → Advanced → System Health.',
        technicalDetail,
        code: rawCode ?? 'BUCKET_NOT_FOUND',
        operation,
        category: 'storage',
      });
    }

    if (
      rawCode === '403' ||
      lower.includes('row-level security') ||
      lower.includes('unauthorized') ||
      lower.includes('permission denied')
    ) {
      return new AppSupabaseError({
        userMessage:
          'Permission denied by Supabase Storage policy (403). Confirm your admin membership is active and migration 0009 is applied.',
        technicalDetail,
        code: rawCode ?? '403',
        operation,
        category: 'permission',
      });
    }

    if (
      rawCode === '413' ||
      lower.includes('payload too large') ||
      lower.includes('exceeded the maximum allowed size') ||
      lower.includes('maximum allowed size')
    ) {
      return new AppSupabaseError({
        userMessage:
          'Image exceeds the 5 MB Supabase Storage bucket limit. Try a smaller or lower-resolution photo.',
        technicalDetail,
        code: rawCode ?? '413',
        operation,
        category: 'validation',
      });
    }

    if (
      rawCode === '415' ||
      lower.includes('mime type') ||
      lower.includes('not supported')
    ) {
      return new AppSupabaseError({
        userMessage:
          'Unsupported image file format for Storage bucket. Only JPEG, PNG, and WebP images are accepted.',
        technicalDetail,
        code: rawCode ?? '415',
        operation,
        category: 'validation',
      });
    }

    if (rawCode === '404' || lower.includes('object not found') || lower.includes('not_found')) {
      return new AppSupabaseError({
        userMessage:
          'The photograph file could not be found in Supabase Storage. It may have been deleted or moved.',
        technicalDetail,
        code: rawCode ?? '404',
        operation,
        category: 'not_found',
      });
    }

    if (rawCode === '409' || lower.includes('already exists')) {
      return new AppSupabaseError({
        userMessage:
          'A storage file already exists at that path. Retry to generate a fresh file path.',
        technicalDetail,
        code: rawCode ?? '409',
        operation,
        category: 'conflict',
      });
    }
  }

  // 4. Auth / JWT expiry
  if (
    rawCode === 'PGRST301' ||
    lower.includes('jwt expired') ||
    lower.includes('invalid jwt') ||
    lower.includes('not authenticated') ||
    lower.includes('session_not_found')
  ) {
    return new AppSupabaseError({
      userMessage: 'Your administrator session has expired or is not authenticated. Please sign in again.',
      technicalDetail,
      code: rawCode ?? 'AUTH_EXPIRED',
      operation,
      category: 'auth',
    });
  }

  // 5. PostgreSQL permission denied / RLS
  if (
    rawCode === '42501' ||
    lower.includes('permission denied') ||
    lower.includes('violates row-level security')
  ) {
    return new AppSupabaseError({
      userMessage: `Access blocked (permission denied, code ${rawCode ?? '42501'}) while attempting to ${operation}. Verify your administrator role and database policies (migrations 0008 and 0009).`,
      technicalDetail,
      code: rawCode ?? '42501',
      operation,
      category: 'permission',
    });
  }

  // 6. Unique constraint violations (23505)
  if (rawCode === '23505' || lower.includes('duplicate key')) {
    let specific = 'A record with these details already exists.';
    if (lower.includes('slug')) {
      specific = 'A place or category with this URL slug already exists. Use a more specific name.';
    } else if (lower.includes('idx_photos_single_primary')) {
      specific =
        'Another photograph is already marked as the main photo for this place. Refresh and try again.';
    } else if (lower.includes('survey_track_points')) {
      specific = 'A walking point sequence conflict occurred while syncing GPS track points.';
    } else if (lower.includes('email')) {
      specific = 'An account or record with this email address already exists.';
    }
    return new AppSupabaseError({
      userMessage: specific,
      technicalDetail,
      code: '23505',
      operation,
      category: 'conflict',
    });
  }

  // 7. Foreign key violations (23503)
  if (rawCode === '23503' || lower.includes('foreign key')) {
    return new AppSupabaseError({
      userMessage:
        'This action cannot complete because a linked faculty, place, category, or survey record is missing or still referenced elsewhere.',
      technicalDetail,
      code: '23503',
      operation,
      category: 'validation',
    });
  }

  // 8. Not-null / Check constraints / Bad input format
  if (rawCode === '23502' || lower.includes('null value in column')) {
    return new AppSupabaseError({
      userMessage: 'A required field is missing. Check all required inputs and try again.',
      technicalDetail,
      code: '23502',
      operation,
      category: 'validation',
    });
  }

  if (rawCode === '23514' || lower.includes('check constraint')) {
    return new AppSupabaseError({
      userMessage:
        'Submitted values did not meet database validation rules (check coordinates, name/slug format, or numeric ranges).',
      technicalDetail,
      code: '23514',
      operation,
      category: 'validation',
    });
  }

  if (rawCode === '22P02' || lower.includes('invalid input syntax')) {
    return new AppSupabaseError({
      userMessage: 'One of the submitted identifiers or numeric values has an invalid format.',
      technicalDetail,
      code: '22P02',
      operation,
      category: 'validation',
    });
  }

  // 9. Missing table / relation
  if (rawCode === '42P01' || (lower.includes('relation') && lower.includes('does not exist'))) {
    return new AppSupabaseError({
      userMessage:
        'A required database table or view is missing. Confirm all migrations (0001 through 0009) are applied in Supabase.',
      technicalDetail,
      code: '42P01',
      operation,
      category: 'config',
    });
  }

  // 10. PostgREST single/empty row error
  if (rawCode === 'PGRST116') {
    return new AppSupabaseError({
      userMessage: 'The requested record could not be found.',
      technicalDetail,
      code: 'PGRST116',
      operation,
      category: 'not_found',
    });
  }

  return new AppSupabaseError({
    userMessage: rawMessage || `Could not ${operation}.`,
    technicalDetail,
    code: rawCode,
    operation,
    category: isStorage ? 'storage' : 'unknown',
  });
}
