import { haversineDistanceMeters } from '../geospatial/geometry';
import {
  isPointInsidePolygon,
  isValidCoordinatePair,
  validateBoundaryPolygonGeoJson,
} from '../geospatial/polygonCoverage';
import { DEFAULT_MAX_GATEWAY_GAP_METERS } from '../routing/hybridRouter';
import { getSupabaseClient, isSupabaseConfigured } from '../supabase/client';
import { mapSupabaseError } from '../supabase/errorMapper';
import type {
  GatewayKind,
  GatewayOperationalStatus,
} from '../supabase/schema.types';
import { slugify } from '../validation/locationValidation';
import { fetchAdminReferenceData } from './adminDataService';
import type {
  CampusGatewayRow,
  CoverageBoundaryRow,
  LocationRow,
} from './campusDataService';
import { fetchAdminCommunityBundle } from './communityAdminService';
import {
  fetchNavigationGraphAdmin,
  type NavigationNodeRow,
} from './fieldSurveyService';

export interface AdminGatewaysBundle {
  configured: boolean;
  campusId: string | null;
  campusCenter: { lat: number; lng: number } | null;
  gateways: CampusGatewayRow[];
  nodes: NavigationNodeRow[];
  locations: LocationRow[];
  communityBoundary: CoverageBoundaryRow | null;
  error: string | null;
}

export interface GatewayMutationResult {
  ok: boolean;
  data?: CampusGatewayRow;
  warning?: string | null;
  error?: string;
}

export function computeGatewayGapMetrics(params: {
  gatewayLat: number;
  gatewayLng: number;
  externalLat?: number | null;
  externalLng?: number | null;
  nodeLat: number;
  nodeLng: number;
}): {
  nodeToGatewayGapMeters: number;
  externalGapMeters: number;
  exceedsSafetyThreshold: boolean;
} {
  const nodeToGatewayGapMeters = Number(
    haversineDistanceMeters(
      params.nodeLat,
      params.nodeLng,
      params.gatewayLat,
      params.gatewayLng,
    ).toFixed(1),
  );
  const resolvedExtLat =
    typeof params.externalLat === 'number' && Number.isFinite(params.externalLat)
      ? params.externalLat
      : params.gatewayLat;
  const resolvedExtLng =
    typeof params.externalLng === 'number' && Number.isFinite(params.externalLng)
      ? params.externalLng
      : params.gatewayLng;
  const externalGapMeters = Number(
    haversineDistanceMeters(
      params.gatewayLat,
      params.gatewayLng,
      resolvedExtLat,
      resolvedExtLng,
    ).toFixed(1),
  );
  const exceedsSafetyThreshold =
    nodeToGatewayGapMeters > DEFAULT_MAX_GATEWAY_GAP_METERS ||
    externalGapMeters > DEFAULT_MAX_GATEWAY_GAP_METERS;

  return {
    nodeToGatewayGapMeters,
    externalGapMeters,
    exceedsSafetyThreshold,
  };
}

export async function fetchAdminGatewaysBundle(): Promise<AdminGatewaysBundle> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured || !supabase) {
    return {
      configured: false,
      campusId: null,
      campusCenter: null,
      gateways: [],
      nodes: [],
      locations: [],
      communityBoundary: null,
      error: null,
    };
  }

  try {
    const [refRes, graphRes, commRes, gatewaysRes] = await Promise.all([
      fetchAdminReferenceData(),
      fetchNavigationGraphAdmin(),
      fetchAdminCommunityBundle(),
      supabase
        .from('campus_gateways')
        .select('*')
        .order('name', { ascending: true }),
    ]);

    if (gatewaysRes.error) {
      return {
        configured: true,
        campusId: refRes.campuses[0]?.id ?? null,
        campusCenter:
          refRes.campuses[0]?.center_lat != null && refRes.campuses[0]?.center_lng != null
            ? {
                lat: refRes.campuses[0].center_lat,
                lng: refRes.campuses[0].center_lng,
              }
            : null,
        gateways: [],
        nodes: graphRes.nodes,
        locations: refRes.locations,
        communityBoundary:
          commRes.boundaries.find(
            (b) => b.area_scope === 'community' && b.status === 'published',
          ) ?? null,
        error: mapSupabaseError(gatewaysRes.error, 'load campus gateways').userMessage,
      };
    }

    const campus = refRes.campuses[0] ?? null;
    return {
      configured: true,
      campusId: campus?.id ?? null,
      campusCenter:
        campus && campus.center_lat !== null && campus.center_lng !== null
          ? { lat: campus.center_lat, lng: campus.center_lng }
          : null,
      gateways: gatewaysRes.data ?? [],
      nodes: graphRes.nodes,
      locations: refRes.locations,
      communityBoundary:
        commRes.boundaries.find(
          (b) => b.area_scope === 'community' && b.status === 'published',
        ) ?? null,
      error: null,
    };
  } catch (err) {
    return {
      configured: true,
      campusId: null,
      campusCenter: null,
      gateways: [],
      nodes: [],
      locations: [],
      communityBoundary: null,
      error: mapSupabaseError(err, 'load campus gateways').userMessage,
    };
  }
}

export interface SaveGatewayDraftInput {
  id?: string | null;
  campusId: string;
  name: string;
  slug?: string;
  gatewayKind: GatewayKind;
  operationalStatus: GatewayOperationalStatus;
  navigationNodeId: string;
  locationId?: string | null;
  latitude: number;
  longitude: number;
  externalAccessLat?: number | null;
  externalAccessLng?: number | null;
  isEnabled: boolean;
  isAccessible: boolean;
  isStepFree: boolean;
  photoUrl?: string | null;
  adminNotes?: string | null;
  displayOrder?: number;
  linkedNode?: NavigationNodeRow | null;
  communityBoundaryGeoJson?: unknown | null;
}

export async function saveGatewayDraftAdmin(
  input: SaveGatewayDraftInput,
): Promise<GatewayMutationResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ok: false, error: 'Supabase is not configured.' };
  }

  const trimmedName = input.name.trim();
  if (!trimmedName) {
    return { ok: false, error: 'Enter a clear gateway name before saving.' };
  }

  if (!input.navigationNodeId) {
    return {
      ok: false,
      error: 'Link this gateway to a verified campus navigation node.',
    };
  }

  if (!isValidCoordinatePair(input.latitude, input.longitude)) {
    return {
      ok: false,
      error: 'Gateway coordinates must be valid WGS84 latitude/longitude values.',
    };
  }

  const extLat =
    typeof input.externalAccessLat === 'number' && Number.isFinite(input.externalAccessLat)
      ? input.externalAccessLat
      : input.latitude;
  const extLng =
    typeof input.externalAccessLng === 'number' && Number.isFinite(input.externalAccessLng)
      ? input.externalAccessLng
      : input.longitude;

  if (!isValidCoordinatePair(extLat, extLng)) {
    return {
      ok: false,
      error: 'External road access coordinates must be valid WGS84 values.',
    };
  }

  let warning: string | null = null;
  if (input.linkedNode) {
    const gaps = computeGatewayGapMetrics({
      gatewayLat: input.latitude,
      gatewayLng: input.longitude,
      externalLat: extLat,
      externalLng: extLng,
      nodeLat: input.linkedNode.latitude,
      nodeLng: input.linkedNode.longitude,
    });
    if (gaps.exceedsSafetyThreshold) {
      warning = `Warning: Linked node or external access point is ${Math.max(
        gaps.nodeToGatewayGapMeters,
        gaps.externalGapMeters,
      )} m away (exceeds ${DEFAULT_MAX_GATEWAY_GAP_METERS} m limit). Adjust coordinates or pick a closer walkway node before publishing.`;
    }
  }

  if (input.communityBoundaryGeoJson) {
    const validPoly = validateBoundaryPolygonGeoJson(input.communityBoundaryGeoJson);
    if (
      validPoly.valid &&
      !isPointInsidePolygon(extLat, extLng, validPoly.normalizedPolygon)
    ) {
      warning =
        (warning ? `${warning} ` : '') +
        'External road access point currently sits outside the published Toru-Orua community polygon.';
    }
  }

  const safeSlug = slugify(input.slug?.trim() || trimmedName) || `gateway-${Date.now()}`;

  try {
    const { data: userData } = await supabase.auth.getUser();
    const actorId = userData.user?.id ?? null;

    if (input.id) {
      const { data, error } = await supabase
        .from('campus_gateways')
        .update({
          name: trimmedName,
          slug: safeSlug,
          gateway_kind: input.gatewayKind,
          operational_status: input.operationalStatus,
          node_id: input.navigationNodeId,
          location_id: input.locationId || null,
          latitude: Number(input.latitude.toFixed(6)),
          longitude: Number(input.longitude.toFixed(6)),
          external_access_lat: Number(extLat.toFixed(6)),
          external_access_lng: Number(extLng.toFixed(6)),
          is_enabled: input.isEnabled,
          is_accessible: input.isAccessible,
          is_step_free: input.isStepFree,
          photo_url: input.photoUrl?.trim() || null,
          admin_notes: input.adminNotes?.trim() || null,
          updated_by: actorId,
        })
        .eq('id', input.id)
        .select('*')
        .single();

      if (error) {
        return {
          ok: false,
          error: mapSupabaseError(error, 'update campus gateway').userMessage,
        };
      }
      return { ok: true, data, warning };
    }

    const { data, error } = await supabase
      .from('campus_gateways')
      .insert({
        campus_id: input.campusId,
        name: trimmedName,
        slug: safeSlug,
        gateway_kind: input.gatewayKind,
        operational_status: input.operationalStatus,
        node_id: input.navigationNodeId,
        location_id: input.locationId || null,
        latitude: Number(input.latitude.toFixed(6)),
        longitude: Number(input.longitude.toFixed(6)),
        external_access_lat: Number(extLat.toFixed(6)),
        external_access_lng: Number(extLng.toFixed(6)),
        is_enabled: input.isEnabled,
        is_accessible: input.isAccessible,
        is_step_free: input.isStepFree,
        photo_url: input.photoUrl?.trim() || null,
        admin_notes: input.adminNotes?.trim() || null,
        verification_status: 'unverified',
        publication_status: 'draft',
        created_by: actorId,
        updated_by: actorId,
      })
      .select('*')
      .single();

    if (error) {
      return {
        ok: false,
        error: mapSupabaseError(error, 'create campus gateway').userMessage,
      };
    }
    return { ok: true, data, warning };
  } catch (err) {
    return {
      ok: false,
      error: mapSupabaseError(err, 'save campus gateway').userMessage,
    };
  }
}

export async function verifyGatewayAdmin(
  gatewayId: string,
): Promise<GatewayMutationResult> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };

  try {
    const { data: userData } = await supabase.auth.getUser();
    const actorId = userData.user?.id ?? null;

    const { data, error } = await supabase
      .from('campus_gateways')
      .update({
        verification_status: 'verified',
        verified_by: actorId,
        verified_at: new Date().toISOString(),
        updated_by: actorId,
      })
      .eq('id', gatewayId)
      .select('*')
      .single();

    if (error) {
      return {
        ok: false,
        error: mapSupabaseError(error, 'verify campus gateway').userMessage,
      };
    }
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: mapSupabaseError(err, 'verify campus gateway').userMessage,
    };
  }
}

export async function publishGatewayAdmin(params: {
  gateway: CampusGatewayRow;
  linkedNode: NavigationNodeRow | undefined;
}): Promise<GatewayMutationResult> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };

  const { gateway, linkedNode } = params;
  if (
    !linkedNode ||
    linkedNode.verification_status !== 'verified' ||
    linkedNode.publication_status !== 'published'
  ) {
    return {
      ok: false,
      error:
        'Cannot publish gateway until its linked campus navigation node is verified and published.',
    };
  }

  const gaps = computeGatewayGapMetrics({
    gatewayLat: gateway.latitude,
    gatewayLng: gateway.longitude,
    externalLat: gateway.external_access_lat,
    externalLng: gateway.external_access_lng,
    nodeLat: linkedNode.latitude,
    nodeLng: linkedNode.longitude,
  });

  if (gaps.exceedsSafetyThreshold) {
    return {
      ok: false,
      error: `Cannot publish gateway because its connection gap (${Math.max(
        gaps.nodeToGatewayGapMeters,
        gaps.externalGapMeters,
      )} m) exceeds the verified ${DEFAULT_MAX_GATEWAY_GAP_METERS} m limit.`,
    };
  }

  try {
    const { data: userData } = await supabase.auth.getUser();
    const actorId = userData.user?.id ?? null;

    const { data, error } = await supabase
      .from('campus_gateways')
      .update({
        verification_status: 'verified',
        publication_status: 'published',
        verified_by: gateway.verified_by ?? actorId,
        verified_at: gateway.verified_at ?? new Date().toISOString(),
        published_by: actorId,
        published_at: new Date().toISOString(),
        updated_by: actorId,
      })
      .eq('id', gateway.id)
      .select('*')
      .single();

    if (error) {
      return {
        ok: false,
        error: mapSupabaseError(error, 'publish campus gateway').userMessage,
      };
    }
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: mapSupabaseError(err, 'publish campus gateway').userMessage,
    };
  }
}

export async function unpublishGatewayAdmin(
  gatewayId: string,
): Promise<GatewayMutationResult> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };

  try {
    const { data: userData } = await supabase.auth.getUser();
    const { data, error } = await supabase
      .from('campus_gateways')
      .update({
        publication_status: 'draft',
        updated_by: userData.user?.id ?? null,
      })
      .eq('id', gatewayId)
      .select('*')
      .single();

    if (error) {
      return {
        ok: false,
        error: mapSupabaseError(error, 'unpublish campus gateway').userMessage,
      };
    }
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: mapSupabaseError(err, 'unpublish campus gateway').userMessage,
    };
  }
}

export async function setGatewayOperationalStatusAdmin(params: {
  gatewayId: string;
  operationalStatus: GatewayOperationalStatus;
  isEnabled?: boolean;
}): Promise<GatewayMutationResult> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };

  try {
    const { data: userData } = await supabase.auth.getUser();
    const updates: {
      operational_status: GatewayOperationalStatus;
      is_enabled?: boolean;
      updated_by: string | null;
    } = {
      operational_status: params.operationalStatus,
      updated_by: userData.user?.id ?? null,
    };
    if (typeof params.isEnabled === 'boolean') {
      updates.is_enabled = params.isEnabled;
    }

    const { data, error } = await supabase
      .from('campus_gateways')
      .update(updates)
      .eq('id', params.gatewayId)
      .select('*')
      .single();

    if (error) {
      return {
        ok: false,
        error: mapSupabaseError(error, 'update gateway operational status').userMessage,
      };
    }
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: mapSupabaseError(err, 'update gateway operational status').userMessage,
    };
  }
}

export async function deleteGatewayDraftAdmin(
  gatewayId: string,
): Promise<GatewayMutationResult> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };

  try {
    const { error } = await supabase
      .from('campus_gateways')
      .delete()
      .eq('id', gatewayId);

    if (error) {
      return {
        ok: false,
        error: mapSupabaseError(error, 'delete campus gateway').userMessage,
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: mapSupabaseError(err, 'delete campus gateway').userMessage,
    };
  }
}
