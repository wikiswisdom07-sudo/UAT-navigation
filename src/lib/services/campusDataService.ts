import { normalizeSafeStoragePath, STORAGE_BUCKETS } from '../../config/storage';
import { isCommunityDiscoveryOperational } from '../geospatial/polygonCoverage';
import {
  mapRawEdgeRowToGraphEdge,
  type GraphEdge,
  type GraphNode,
} from '../routing/dijkstraRouter';
import { getSupabaseClient, isSupabaseConfigured } from '../supabase/client';
import { mapSupabaseError } from '../supabase/errorMapper';
import type { Database } from '../supabase/schema.types';

export type CampusRow = Database['public']['Tables']['campuses']['Row'];
export type CategoryRow = Database['public']['Tables']['location_categories']['Row'];
export type FacultyRow = Database['public']['Tables']['faculties']['Row'];
export type DepartmentRow = Database['public']['Tables']['departments']['Row'];
export type LocationRow = Database['public']['Tables']['campus_locations']['Row'];
export type EntranceRow = Database['public']['Tables']['location_entrances']['Row'];
export type PhotoRow = Database['public']['Tables']['location_photos']['Row'];
export type AppSettingsRow = Database['public']['Tables']['application_settings']['Row'];
export type PublicRouteClosureRow = Database['public']['Tables']['route_closures']['Row'];
export type SiteMediaAssetRow = Database['public']['Tables']['site_media_assets']['Row'];
export type CoverageBoundaryRow =
  Database['public']['Tables']['coverage_boundaries']['Row'];
export type CommunityPlaceCurationRow =
  Database['public']['Tables']['community_place_curations']['Row'];
export type CampusGatewayRow =
  Database['public']['Tables']['campus_gateways']['Row'];

export interface PublicSiteMediaRecord extends SiteMediaAssetRow {
  publicUrl: string;
}

export function filterActiveClosures(
  closures: PublicRouteClosureRow[],
  referenceNowMs = Date.now(),
): PublicRouteClosureRow[] {
  return closures.filter((c) => {
    if (!c.is_active) return false;
    const startsMs = Date.parse(c.starts_at);
    if (Number.isFinite(startsMs) && startsMs > referenceNowMs) {
      return false;
    }
    if (c.ends_at) {
      const endsMs = Date.parse(c.ends_at);
      if (Number.isFinite(endsMs) && endsMs <= referenceNowMs) {
        return false;
      }
    }
    return true;
  });
}

export interface PublicLocationRecord extends LocationRow {
  category_name: string;
  category_slug: string;
  faculty_name: string | null;
  department_name: string | null;
  parent_location_name: string | null;
  primary_photo_url: string | null;
  primary_photo_alt: string | null;
}

export interface PublicDirectoryBundle {
  configured: boolean;
  campus: CampusRow | null;
  settings: AppSettingsRow | null;
  categories: CategoryRow[];
  faculties: FacultyRow[];
  departments: DepartmentRow[];
  locations: PublicLocationRecord[];
  campusBoundary: CoverageBoundaryRow | null;
  communityBoundary: CoverageBoundaryRow | null;
  communityCurations: CommunityPlaceCurationRow[];
  communityDiscoveryOperational: boolean;
  error: string | null;
}

export interface PublicLocationDetailBundle {
  configured: boolean;
  location: PublicLocationRecord | null;
  entrances: EntranceRow[];
  photos: Array<PhotoRow & { publicUrl: string }>;
  subLocations: PublicLocationRecord[];
  error: string | null;
}

export interface PublicNavigationGraphBundle {
  configured: boolean;
  nodes: GraphNode[];
  edges: GraphEdge[];
  entrances: EntranceRow[];
  gateways?: CampusGatewayRow[];
  activeClosures: PublicRouteClosureRow[];
  activeClosedEdgeIds: Set<string>;
  error: string | null;
}

function isMissingPhase8aSchemaError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = (err.code ?? '').toUpperCase();
  const msg = (err.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('coverage_boundaries') ||
    msg.includes('community_place_curations') ||
    msg.includes('campus_gateways')
  );
}

/**
 * Only resolves public URLs for objects in `campus-photos-published`.
 * Never exposes `campus-photos-draft` URLs on the public side.
 */
export function resolvePublishedPhotoUrl(storageBucket: string, storagePath: string): string | null {
  const supabase = getSupabaseClient();
  if (!supabase || storageBucket !== STORAGE_BUCKETS.PUBLISHED) {
    return null;
  }
  try {
    const safePath = normalizeSafeStoragePath(storagePath);
    const { data } = supabase.storage.from(STORAGE_BUCKETS.PUBLISHED).getPublicUrl(safePath);
    return data.publicUrl ?? null;
  } catch {
    return null;
  }
}

export async function fetchPublicDirectory(): Promise<PublicDirectoryBundle> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured || !supabase) {
    return {
      configured: false,
      campus: null,
      settings: null,
      categories: [],
      faculties: [],
      departments: [],
      locations: [],
      campusBoundary: null,
      communityBoundary: null,
      communityCurations: [],
      communityDiscoveryOperational: false,
      error: null,
    };
  }

  try {
    const [
      campusRes,
      settingsRes,
      categoriesRes,
      facultiesRes,
      departmentsRes,
      locationsRes,
      photosRes,
      boundariesRes,
      curationsRes,
    ] = await Promise.all([
      supabase
        .from('campuses')
        .select('*')
        .eq('publication_status', 'published')
        .limit(1)
        .maybeSingle(),
      supabase.from('application_settings').select('*').eq('id', 1).maybeSingle(),
      supabase
        .from('location_categories')
        .select('*')
        .eq('is_active', true)
        .order('display_order', { ascending: true }),
      supabase
        .from('faculties')
        .select('*')
        .eq('publication_status', 'published')
        .order('name', { ascending: true }),
      supabase
        .from('departments')
        .select('*')
        .eq('publication_status', 'published')
        .order('name', { ascending: true }),
      supabase
        .from('campus_locations')
        .select('*')
        .eq('publication_status', 'published')
        .eq('verification_status', 'verified')
        .order('name', { ascending: true }),
      supabase
        .from('location_photos')
        .select('*')
        .eq('publication_status', 'published')
        .eq('storage_bucket', STORAGE_BUCKETS.PUBLISHED)
        .order('is_primary', { ascending: false })
        .order('display_order', { ascending: true }),
      supabase
        .from('coverage_boundaries')
        .select('*')
        .eq('status', 'published'),
      supabase.from('community_place_curations').select('*'),
    ]);

    const firstError =
      campusRes.error ||
      settingsRes.error ||
      categoriesRes.error ||
      facultiesRes.error ||
      departmentsRes.error ||
      locationsRes.error ||
      photosRes.error;

    if (firstError) {
      const mapped = mapSupabaseError(firstError, 'load public campus directory');
      return {
        configured: true,
        campus: null,
        settings: null,
        categories: [],
        faculties: [],
        departments: [],
        locations: [],
        campusBoundary: null,
        communityBoundary: null,
        communityCurations: [],
        communityDiscoveryOperational: false,
        error: mapped.userMessage,
      };
    }

    const categories = categoriesRes.data ?? [];
    const faculties = facultiesRes.data ?? [];
    const departments = departmentsRes.data ?? [];
    const rawLocations = locationsRes.data ?? [];
    const photos = photosRes.data ?? [];

    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    const facultyMap = new Map(faculties.map((f) => [f.id, f]));
    const deptMap = new Map(departments.map((d) => [d.id, d]));
    const locNameMap = new Map(rawLocations.map((l) => [l.id, l.name]));

    const primaryPhotoByLocation = new Map<string, PhotoRow>();
    for (const photo of photos) {
      if (!primaryPhotoByLocation.has(photo.location_id) || photo.is_primary) {
        primaryPhotoByLocation.set(photo.location_id, photo);
      }
    }

    const locations: PublicLocationRecord[] = rawLocations.map((loc) => {
      const cat = categoryMap.get(loc.category_id);
      const fac = loc.faculty_id ? facultyMap.get(loc.faculty_id) : undefined;
      const dept = loc.department_id ? deptMap.get(loc.department_id) : undefined;
      const photo = primaryPhotoByLocation.get(loc.id);

      return {
        ...loc,
        coverage_scope: loc.coverage_scope ?? 'campus',
        google_place_id: loc.google_place_id ?? null,
        category_name: cat?.name ?? 'Campus Facility',
        category_slug: cat?.slug ?? 'other-facilities',
        faculty_name: fac?.name ?? null,
        department_name: dept?.name ?? null,
        parent_location_name: loc.parent_location_id
          ? (locNameMap.get(loc.parent_location_id) ?? null)
          : null,
        primary_photo_url: photo
          ? resolvePublishedPhotoUrl(photo.storage_bucket, photo.storage_path)
          : null,
        primary_photo_alt: photo?.alt_text ?? null,
      };
    });

    // Optional Phase 8A tables degrade gracefully if migration 0011 hasn't been applied yet
    const boundaries = !boundariesRes.error || isMissingPhase8aSchemaError(boundariesRes.error)
      ? (boundariesRes.data ?? [])
      : [];
    const curations = !curationsRes.error || isMissingPhase8aSchemaError(curationsRes.error)
      ? (curationsRes.data ?? [])
      : [];

    const campusBoundary =
      boundaries.find((b) => b.area_scope === 'campus' && b.status === 'published') ?? null;
    const communityBoundary =
      boundaries.find((b) => b.area_scope === 'community' && b.status === 'published') ?? null;
    const globalDiscoverySetting =
      settingsRes.data?.community_discovery_enabled !== false;

    const communityDiscoveryOperational = isCommunityDiscoveryOperational(
      communityBoundary,
      globalDiscoverySetting,
    );

    return {
      configured: true,
      campus: campusRes.data ?? null,
      settings: settingsRes.data ?? null,
      categories,
      faculties,
      departments,
      locations,
      campusBoundary,
      communityBoundary,
      communityCurations: curations,
      communityDiscoveryOperational,
      error: null,
    };
  } catch (err) {
    return {
      configured: true,
      campus: null,
      settings: null,
      categories: [],
      faculties: [],
      departments: [],
      locations: [],
      campusBoundary: null,
      communityBoundary: null,
      communityCurations: [],
      communityDiscoveryOperational: false,
      error: mapSupabaseError(err, 'load public campus directory').userMessage,
    };
  }
}

export async function fetchPublicLocationBySlug(
  slug: string,
): Promise<PublicLocationDetailBundle> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured || !supabase) {
    return {
      configured: false,
      location: null,
      entrances: [],
      photos: [],
      subLocations: [],
      error: null,
    };
  }

  const directory = await fetchPublicDirectory();
  if (directory.error) {
    return {
      configured: true,
      location: null,
      entrances: [],
      photos: [],
      subLocations: [],
      error: directory.error,
    };
  }

  const target = directory.locations.find((l) => l.slug === slug) ?? null;
  if (!target) {
    return {
      configured: true,
      location: null,
      entrances: [],
      photos: [],
      subLocations: [],
      error: null,
    };
  }

  const [entrancesRes, photosRes] = await Promise.all([
    supabase
      .from('location_entrances')
      .select('*')
      .eq('location_id', target.id)
      .eq('access_type', 'public')
      .eq('verification_status', 'verified')
      .order('entrance_name', { ascending: true }),
    supabase
      .from('location_photos')
      .select('*')
      .eq('location_id', target.id)
      .eq('publication_status', 'published')
      .eq('storage_bucket', STORAGE_BUCKETS.PUBLISHED)
      .order('is_primary', { ascending: false })
      .order('display_order', { ascending: true }),
  ]);

  const childErr = entrancesRes.error || photosRes.error;
  if (childErr) {
    return {
      configured: true,
      location: target,
      entrances: entrancesRes.data ?? [],
      photos: [],
      subLocations: directory.locations.filter((item) => item.parent_location_id === target.id),
      error: mapSupabaseError(childErr, 'load location entrances and photos').userMessage,
    };
  }

  const photos = (photosRes.data ?? [])
    .map((photo) => {
      const publicUrl = resolvePublishedPhotoUrl(
        photo.storage_bucket,
        photo.storage_path,
      );
      return publicUrl ? { ...photo, publicUrl } : null;
    })
    .filter((item): item is PhotoRow & { publicUrl: string } => item !== null);

  const subLocations = directory.locations.filter(
    (item) => item.parent_location_id === target.id,
  );

  return {
    configured: true,
    location: target,
    entrances: entrancesRes.data ?? [],
    photos,
    subLocations,
    error: null,
  };
}

export async function fetchPublicNavigationGraph(): Promise<PublicNavigationGraphBundle> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured || !supabase) {
    return {
      configured: false,
      nodes: [],
      edges: [],
      entrances: [],
      gateways: [],
      activeClosures: [],
      activeClosedEdgeIds: new Set(),
      error: null,
    };
  }

  try {
    const [nodesRes, edgesRes, entrancesRes, closuresRes, gatewaysRes] = await Promise.all([
      supabase
        .from('navigation_nodes')
        .select('*')
        .eq('publication_status', 'published')
        .eq('verification_status', 'verified'),
      supabase
        .from('navigation_edges')
        .select('*')
        .eq('publication_status', 'published')
        .eq('verification_status', 'verified')
        .eq('is_pedestrian_accessible', true)
        .eq('is_closed', false),
      supabase
        .from('location_entrances')
        .select('*')
        .eq('access_type', 'public')
        .eq('verification_status', 'verified'),
      supabase
        .from('route_closures')
        .select('*')
        .eq('is_active', true),
      supabase
        .from('campus_gateways')
        .select('*')
        .eq('publication_status', 'published')
        .eq('verification_status', 'verified')
        .eq('is_enabled', true),
    ]);

    const firstError =
      nodesRes.error || edgesRes.error || entrancesRes.error || closuresRes.error;
    if (firstError) {
      return {
        configured: true,
        nodes: [],
        edges: [],
        entrances: [],
        gateways: [],
        activeClosures: [],
        activeClosedEdgeIds: new Set(),
        error: mapSupabaseError(firstError, 'load verified pedestrian network').userMessage,
      };
    }

    const gateways =
      !gatewaysRes.error || isMissingPhase8aSchemaError(gatewaysRes.error)
        ? (gatewaysRes.data ?? [])
        : [];

    const nodes: GraphNode[] = (nodesRes.data ?? []).map((n) => ({
      id: n.id,
      campusId: n.campus_id,
      locationId: n.location_id,
      entranceId: n.entrance_id,
      nodeType: n.node_type,
      name: n.name,
      latitude: Number(n.latitude),
      longitude: Number(n.longitude),
      isStepFree: n.is_step_free,
      verificationStatus: n.verification_status,
      publicationStatus: n.publication_status,
    }));

    const edges: GraphEdge[] = (edgesRes.data ?? []).map((e) =>
      mapRawEdgeRowToGraphEdge(e),
    );

    const activeClosures = filterActiveClosures(closuresRes.data ?? []);
    const activeClosedEdgeIds = new Set(activeClosures.map((c) => c.edge_id));

    return {
      configured: true,
      nodes,
      edges,
      entrances: entrancesRes.data ?? [],
      gateways,
      activeClosures,
      activeClosedEdgeIds,
      error: null,
    };
  } catch (err) {
    return {
      configured: true,
      nodes: [],
      edges: [],
      entrances: [],
      gateways: [],
      activeClosures: [],
      activeClosedEdgeIds: new Set(),
      error: mapSupabaseError(err, 'load verified pedestrian network').userMessage,
    };
  }
}

export async function fetchPublicSiteMedia(): Promise<PublicSiteMediaRecord[]> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured || !supabase) {
    return [];
  }

  try {
    const { data, error } = await supabase
      .from('site_media_assets')
      .select('*')
      .eq('publication_status', 'published')
      .eq('storage_bucket', STORAGE_BUCKETS.PUBLISHED)
      .order('display_order', { ascending: true });

    if (error || !data) {
      return [];
    }

    return data
      .filter((item) => item.slot_key !== 'universityCrest' || item.is_authorized)
      .map((item) => {
        const publicUrl = resolvePublishedPhotoUrl(item.storage_bucket, item.storage_path);
        return publicUrl ? { ...item, publicUrl } : null;
      })
      .filter((item): item is PublicSiteMediaRecord => item !== null);
  } catch {
    return [];
  }
}
