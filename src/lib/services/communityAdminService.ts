import {
  isPointInsidePolygon,
  isValidCoordinatePair,
  validateBoundaryPolygonGeoJson,
} from '../geospatial/polygonCoverage';
import { getSupabaseClient, isSupabaseConfigured } from '../supabase/client';
import { mapSupabaseError } from '../supabase/errorMapper';
import type {
  CommunityAccuracyFlag,
  CommunityCurationStatus,
  CoverageAreaScope,
  Database,
  Json,
} from '../supabase/schema.types';
import { slugify } from '../validation/locationValidation';
import { fetchSettingsAndCampusAdmin } from './adminDataService';

export type CoverageBoundaryRow =
  Database['public']['Tables']['coverage_boundaries']['Row'];
export type CommunityPlaceCurationRow =
  Database['public']['Tables']['community_place_curations']['Row'];

export interface AdminCommunityBundle {
  configured: boolean;
  campusId: string | null;
  boundaries: CoverageBoundaryRow[];
  curations: CommunityPlaceCurationRow[];
  communityDiscoverySettingEnabled: boolean;
  error: string | null;
}

export interface ServiceMutationResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

export async function fetchAdminCommunityBundle(): Promise<AdminCommunityBundle> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured || !supabase) {
    return {
      configured: false,
      campusId: null,
      boundaries: [],
      curations: [],
      communityDiscoverySettingEnabled: false,
      error: null,
    };
  }

  try {
    const overview = await fetchSettingsAndCampusAdmin();
    const campusId = overview.campus?.id ?? null;

    const [boundariesRes, curationsRes] = await Promise.all([
      supabase
        .from('coverage_boundaries')
        .select('*')
        .order('area_scope', { ascending: true })
        .order('version_number', { ascending: false }),
      supabase
        .from('community_place_curations')
        .select('*')
        .order('updated_at', { ascending: false }),
    ]);

    const firstErr = boundariesRes.error || curationsRes.error;
    if (firstErr) {
      return {
        configured: true,
        campusId,
        boundaries: [],
        curations: [],
        communityDiscoverySettingEnabled:
          overview.settings?.community_discovery_enabled ?? true,
        error: mapSupabaseError(firstErr, 'load coverage boundaries and community curations')
          .userMessage,
      };
    }

    return {
      configured: true,
      campusId,
      boundaries: boundariesRes.data ?? [],
      curations: curationsRes.data ?? [],
      communityDiscoverySettingEnabled:
        overview.settings?.community_discovery_enabled ?? true,
      error: null,
    };
  } catch (err) {
    return {
      configured: true,
      campusId: null,
      boundaries: [],
      curations: [],
      communityDiscoverySettingEnabled: false,
      error: mapSupabaseError(err, 'load community coverage data').userMessage,
    };
  }
}

export async function saveCoverageBoundaryDraft(params: {
  campusId: string;
  areaScope: CoverageAreaScope;
  boundaryName: string;
  description?: string | null;
  boundaryGeoJson: unknown;
  existingDraftId?: string | null;
  existingBoundaries?: CoverageBoundaryRow[];
}): Promise<ServiceMutationResult<CoverageBoundaryRow>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ok: false, error: 'Supabase is not configured.' };
  }

  const trimmedName = params.boundaryName.trim();
  if (!trimmedName) {
    return { ok: false, error: 'Provide a descriptive boundary name before saving.' };
  }

  const validation = validateBoundaryPolygonGeoJson(params.boundaryGeoJson);
  if (!validation.valid || !validation.normalizedPolygon) {
    return {
      ok: false,
      error:
        validation.errors[0] ??
        'Boundary geometry is invalid. Ensure the polygon ring is closed and non-intersecting.',
    };
  }

  try {
    const { data: userData } = await supabase.auth.getUser();
    const actorId = userData.user?.id ?? null;

    if (params.existingDraftId) {
      const { data, error } = await supabase
        .from('coverage_boundaries')
        .update({
          boundary_name: trimmedName,
          description: params.description?.trim() || null,
          boundary_geojson: validation.normalizedPolygon as unknown as Json,
          is_official_admin_boundary: false,
          status: 'draft',
          is_discovery_enabled: false,
          updated_by: actorId,
        })
        .eq('id', params.existingDraftId)
        .select('*')
        .single();

      if (error) {
        return {
          ok: false,
          error: mapSupabaseError(error, 'update coverage boundary draft').userMessage,
        };
      }
      return { ok: true, data };
    }

    const maxVersion = (params.existingBoundaries ?? [])
      .filter((b) => b.area_scope === params.areaScope)
      .reduce((max, b) => Math.max(max, b.version_number), 0);

    const { data, error } = await supabase
      .from('coverage_boundaries')
      .insert({
        campus_id: params.campusId,
        area_scope: params.areaScope,
        boundary_name: trimmedName,
        description: params.description?.trim() || null,
        is_official_admin_boundary: false,
        boundary_geojson: validation.normalizedPolygon as unknown as Json,
        status: 'draft',
        is_discovery_enabled: false,
        version_number: maxVersion + 1,
        created_by: actorId,
        updated_by: actorId,
      })
      .select('*')
      .single();

    if (error) {
      return {
        ok: false,
        error: mapSupabaseError(error, 'save coverage boundary draft').userMessage,
      };
    }
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: mapSupabaseError(err, 'save coverage boundary draft').userMessage,
    };
  }
}

export async function verifyCoverageBoundary(
  boundaryId: string,
  verificationNotes?: string | null,
): Promise<ServiceMutationResult<CoverageBoundaryRow>> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };

  try {
    const { data: userData } = await supabase.auth.getUser();
    const actorId = userData.user?.id ?? null;

    const { data: existing, error: fetchErr } = await supabase
      .from('coverage_boundaries')
      .select('*')
      .eq('id', boundaryId)
      .single();
    if (fetchErr || !existing) {
      return {
        ok: false,
        error: mapSupabaseError(
          fetchErr ?? new Error('Boundary not found.'),
          'load boundary for verification',
        ).userMessage,
      };
    }

    const validation = validateBoundaryPolygonGeoJson(existing.boundary_geojson);
    if (!validation.valid) {
      return {
        ok: false,
        error:
          validation.errors[0] ?? 'Cannot verify a malformed or self-intersecting polygon.',
      };
    }

    const { data, error } = await supabase
      .from('coverage_boundaries')
      .update({
        status: existing.status === 'published' ? 'published' : 'verified',
        verification_notes: verificationNotes?.trim() || null,
        verified_by: actorId,
        verified_at: new Date().toISOString(),
        updated_by: actorId,
      })
      .eq('id', boundaryId)
      .select('*')
      .single();

    if (error) {
      return {
        ok: false,
        error: mapSupabaseError(error, 'verify coverage boundary').userMessage,
      };
    }
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: mapSupabaseError(err, 'verify coverage boundary').userMessage,
    };
  }
}

export async function publishCoverageBoundary(
  boundaryId: string,
  enableDiscovery = true,
): Promise<ServiceMutationResult<CoverageBoundaryRow>> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };

  try {
    const { data, error } = await supabase.rpc('publish_coverage_boundary', {
      p_boundary_id: boundaryId,
      p_enable_discovery: enableDiscovery,
    });
    if (error) {
      return {
        ok: false,
        error: mapSupabaseError(error, 'publish coverage boundary').userMessage,
      };
    }
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: mapSupabaseError(err, 'publish coverage boundary').userMessage,
    };
  }
}

export async function disableCommunityDiscoveryForCampus(
  campusId: string,
): Promise<ServiceMutationResult> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };

  try {
    const { data: userData } = await supabase.auth.getUser();
    const actorId = userData.user?.id ?? null;

    const { error } = await supabase
      .from('coverage_boundaries')
      .update({
        is_discovery_enabled: false,
        updated_by: actorId,
      })
      .eq('campus_id', campusId)
      .eq('area_scope', 'community')
      .eq('status', 'published');

    if (error) {
      return {
        ok: false,
        error: mapSupabaseError(error, 'disable community discovery').userMessage,
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: mapSupabaseError(err, 'disable community discovery').userMessage,
    };
  }
}

export async function restoreLastValidCoverageBoundary(
  campusId: string,
  areaScope: CoverageAreaScope,
): Promise<ServiceMutationResult<CoverageBoundaryRow>> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };

  try {
    const { data, error } = await supabase.rpc(
      'restore_last_valid_coverage_boundary',
      {
        p_campus_id: campusId,
        p_area_scope: areaScope,
      },
    );
    if (error) {
      return {
        ok: false,
        error: mapSupabaseError(error, 'restore previous valid boundary').userMessage,
      };
    }
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: mapSupabaseError(err, 'restore previous valid boundary').userMessage,
    };
  }
}

/**
 * Upserts curation metadata for a Google Place ID.
 * Strictly ToS-compliant: stores ONLY Google Place ID, optional reference label,
 * featured/hidden status, verification flag, duplicate campus link, and admin-authored notes.
 * Never persists Google photos, ratings, reviews, or opening hours.
 */
export async function upsertCommunityPlaceCuration(params: {
  campusId: string;
  googlePlaceId: string;
  displayLabel?: string | null;
  curationStatus: CommunityCurationStatus;
  isVerifiedByUat: boolean;
  adminNotes?: string | null;
  accuracyFlag: CommunityAccuracyFlag;
  flagDetails?: string | null;
  duplicateCampusLocationId?: string | null;
}): Promise<ServiceMutationResult<CommunityPlaceCurationRow>> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };

  const placeId = params.googlePlaceId.trim();
  if (!placeId) {
    return { ok: false, error: 'Google Place ID is required.' };
  }

  try {
    const { data: userData } = await supabase.auth.getUser();
    const actorId = userData.user?.id ?? null;

    const { data, error } = await supabase
      .from('community_place_curations')
      .upsert(
        {
          campus_id: params.campusId,
          google_place_id: placeId,
          display_label: params.displayLabel?.trim() || null,
          curation_status: params.curationStatus,
          is_verified_by_uat: params.isVerifiedByUat,
          admin_notes: params.adminNotes?.trim() || null,
          accuracy_flag: params.accuracyFlag,
          flag_details: params.flagDetails?.trim() || null,
          duplicate_campus_location_id: params.duplicateCampusLocationId || null,
          updated_by: actorId,
        },
        { onConflict: 'campus_id,google_place_id' },
      )
      .select('*')
      .single();

    if (error) {
      return {
        ok: false,
        error: mapSupabaseError(error, 'save community place curation').userMessage,
      };
    }
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: mapSupabaseError(err, 'save community place curation').userMessage,
    };
  }
}

/**
 * Adds a missing community landmark/establishment manually to `campus_locations`
 * with `coverage_scope = 'community'`, enforcing coordinate sanity and approved community boundary containment.
 */
export async function createManualCommunityLocation(params: {
  campusId: string;
  categoryId: string;
  name: string;
  description?: string | null;
  latitude: number;
  longitude: number;
  publicContact?: string | null;
  openingHours?: string | null;
  googlePlaceId?: string | null;
  communityBoundaryGeoJson?: unknown;
  publishImmediately?: boolean;
}): Promise<ServiceMutationResult> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };

  const name = params.name.trim();
  if (!name) {
    return { ok: false, error: 'Community place name is required.' };
  }

  if (!isValidCoordinatePair(params.latitude, params.longitude)) {
    return { ok: false, error: 'Valid WGS84 latitude and longitude are required.' };
  }

  if (
    params.communityBoundaryGeoJson &&
    !isPointInsidePolygon(
      params.latitude,
      params.longitude,
      params.communityBoundaryGeoJson,
    )
  ) {
    return {
      ok: false,
      error:
        'Selected coordinates lie outside the approved Toru-Orua community boundary. Place the pin inside the community service polygon.',
    };
  }

  try {
    const { data: userData } = await supabase.auth.getUser();
    const actorId = userData.user?.id ?? null;
    const slug = `${slugify(name) || 'community-place'}-${Date.now().toString(36).slice(-4)}`;

    const { data, error } = await supabase
      .from('campus_locations')
      .insert({
        campus_id: params.campusId,
        category_id: params.categoryId,
        name,
        slug,
        description: params.description?.trim() || null,
        latitude: Number(params.latitude.toFixed(7)),
        longitude: Number(params.longitude.toFixed(7)),
        public_contact: params.publicContact?.trim() || null,
        opening_hours: params.openingHours?.trim() || null,
        collection_method: 'manual_entry',
        coordinate_provenance: 'Toru-Orua Community Entry (Admin Verified)',
        coverage_scope: 'community',
        google_place_id: params.googlePlaceId?.trim() || null,
        verification_status: params.publishImmediately ? 'verified' : 'pending_review',
        publication_status: params.publishImmediately ? 'published' : 'draft',
        last_verified_at: params.publishImmediately ? new Date().toISOString() : null,
        created_by: actorId,
        updated_by: actorId,
      })
      .select('id, name, slug')
      .single();

    if (error) {
      return {
        ok: false,
        error: mapSupabaseError(error, 'create community location').userMessage,
      };
    }

    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: mapSupabaseError(err, 'create community location').userMessage,
    };
  }
}
