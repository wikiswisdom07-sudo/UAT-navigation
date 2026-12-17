import {
  inferImageContentTypeFromPath,
  isValidStorageBucket,
  normalizeSafeStoragePath,
  SIGNED_DRAFT_URL_TTL_SECONDS,
  STORAGE_BUCKETS,
} from '../../config/storage';
import {
  buildUniquePhotoPath,
  buildUniqueSiteMediaPath,
  validateAndStripExifImage,
} from '../media/imageProcessor';
import { getSupabaseClient } from '../supabase/client';
import { mapSupabaseError } from '../supabase/errorMapper';
import type {
  AdminRole,
  Database,
  DataCollectionMethod,
  EntranceAccessType,
  PhotoType,
  PublicationStatus,
  VerificationStatus,
} from '../supabase/schema.types';

export type AuditLogRow = Database['public']['Tables']['audit_logs']['Row'];
export type AdminMembershipRow = Database['public']['Tables']['admin_memberships']['Row'];
export type SiteMediaAssetRow = Database['public']['Tables']['site_media_assets']['Row'];
type CampusRow = Database['public']['Tables']['campuses']['Row'];
type FacultyRow = Database['public']['Tables']['faculties']['Row'];
type DepartmentRow = Database['public']['Tables']['departments']['Row'];
type CategoryRow = Database['public']['Tables']['location_categories']['Row'];
type LocationRow = Database['public']['Tables']['campus_locations']['Row'];
type EntranceRow = Database['public']['Tables']['location_entrances']['Row'];
type PhotoRow = Database['public']['Tables']['location_photos']['Row'];
type AppSettingsRow = Database['public']['Tables']['application_settings']['Row'];

export interface AdminDashboardSnapshot {
  publishedLocations: number;
  draftLocations: number;
  awaitingReviewLocations: number;
  activeFaculties: number;
  activeDepartments: number;
  uploadedPhotos: number;
  recentLocations: LocationRow[];
  recentLogs: AuditLogRow[];
}

function requireClient() {
  const client = getSupabaseClient();
  if (!client) {
    throw mapSupabaseError(
      new Error('Supabase is not configured.'),
      'connect to Supabase',
    );
  }
  return client;
}

function isStorageNotFoundError(err: { message?: string; statusCode?: string | number }): boolean {
  const msg = (err.message ?? '').toLowerCase();
  const code = String(err.statusCode ?? '');
  return code === '404' || msg.includes('not found') || msg.includes('not_found');
}

async function resolveAdminPreviewUrl(
  storageBucket: string,
  storagePath: string,
): Promise<string | null> {
  const supabase = requireClient();
  if (!isValidStorageBucket(storageBucket)) {
    return null;
  }
  try {
    const safePath = normalizeSafeStoragePath(storagePath);
    if (storageBucket === STORAGE_BUCKETS.PUBLISHED) {
      const { data } = supabase.storage
        .from(STORAGE_BUCKETS.PUBLISHED)
        .getPublicUrl(safePath);
      return data.publicUrl ?? null;
    }
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKETS.DRAFT)
      .createSignedUrl(safePath, SIGNED_DRAFT_URL_TTL_SECONDS);
    if (error) {
      return null;
    }
    return data?.signedUrl ?? null;
  } catch {
    return null;
  }
}

export async function fetchAdminDashboardSnapshot(): Promise<AdminDashboardSnapshot> {
  const supabase = requireClient();

  const [
    publishedRes,
    draftRes,
    reviewRes,
    facultiesRes,
    departmentsRes,
    photosRes,
    recentLocRes,
    recentLogsRes,
  ] = await Promise.all([
    supabase
      .from('campus_locations')
      .select('id', { count: 'exact', head: true })
      .eq('publication_status', 'published'),
    supabase
      .from('campus_locations')
      .select('id', { count: 'exact', head: true })
      .eq('publication_status', 'draft'),
    supabase
      .from('campus_locations')
      .select('id', { count: 'exact', head: true })
      .in('verification_status', ['pending_review', 'unverified'])
      .neq('publication_status', 'archived'),
    supabase
      .from('faculties')
      .select('id', { count: 'exact', head: true })
      .neq('publication_status', 'archived'),
    supabase
      .from('departments')
      .select('id', { count: 'exact', head: true })
      .neq('publication_status', 'archived'),
    supabase
      .from('location_photos')
      .select('id', { count: 'exact', head: true })
      .neq('publication_status', 'archived'),
    supabase
      .from('campus_locations')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(6),
    supabase
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(8),
  ]);

  const firstError =
    publishedRes.error ||
    draftRes.error ||
    reviewRes.error ||
    facultiesRes.error ||
    departmentsRes.error ||
    photosRes.error ||
    recentLocRes.error ||
    recentLogsRes.error;

  if (firstError) {
    throw mapSupabaseError(firstError, 'load admin dashboard counts');
  }

  return {
    publishedLocations: publishedRes.count ?? 0,
    draftLocations: draftRes.count ?? 0,
    awaitingReviewLocations: reviewRes.count ?? 0,
    activeFaculties: facultiesRes.count ?? 0,
    activeDepartments: departmentsRes.count ?? 0,
    uploadedPhotos: photosRes.count ?? 0,
    recentLocations: recentLocRes.data ?? [],
    recentLogs: recentLogsRes.data ?? [],
  };
}

export async function fetchAdminReferenceData(): Promise<{
  campuses: CampusRow[];
  faculties: FacultyRow[];
  departments: DepartmentRow[];
  categories: CategoryRow[];
  locations: LocationRow[];
}> {
  const supabase = requireClient();

  const [campusesRes, facultiesRes, departmentsRes, categoriesRes, locationsRes] =
    await Promise.all([
      supabase.from('campuses').select('*').order('name', { ascending: true }),
      supabase.from('faculties').select('*').order('name', { ascending: true }),
      supabase.from('departments').select('*').order('name', { ascending: true }),
      supabase
        .from('location_categories')
        .select('*')
        .order('display_order', { ascending: true }),
      supabase.from('campus_locations').select('*').order('updated_at', { ascending: false }),
    ]);

  const firstError =
    campusesRes.error ||
    facultiesRes.error ||
    departmentsRes.error ||
    categoriesRes.error ||
    locationsRes.error;

  if (firstError) {
    throw mapSupabaseError(firstError, 'load campus reference data');
  }

  return {
    campuses: campusesRes.data ?? [],
    faculties: facultiesRes.data ?? [],
    departments: departmentsRes.data ?? [],
    categories: categoriesRes.data ?? [],
    locations: locationsRes.data ?? [],
  };
}

export async function fetchGpsPolicySettingsAdmin(): Promise<AppSettingsRow | null> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('application_settings')
    .select('*')
    .eq('id', 1)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error, 'load GPS field mapping settings');
  }
  return data ?? null;
}

export async function fetchLocationByIdAdmin(id: string): Promise<{
  location: LocationRow | null;
  entrances: EntranceRow[];
  photos: Array<PhotoRow & { previewUrl: string | null }>;
}> {
  const supabase = requireClient();

  const [locRes, entrancesRes, photosRes] = await Promise.all([
    supabase.from('campus_locations').select('*').eq('id', id).maybeSingle(),
    supabase
      .from('location_entrances')
      .select('*')
      .eq('location_id', id)
      .order('entrance_name', { ascending: true }),
    supabase
      .from('location_photos')
      .select('*')
      .eq('location_id', id)
      .order('is_primary', { ascending: false })
      .order('display_order', { ascending: true }),
  ]);

  const firstError = locRes.error || entrancesRes.error || photosRes.error;
  if (firstError) {
    throw mapSupabaseError(firstError, 'load location details');
  }

  const photos = await Promise.all(
    (photosRes.data ?? []).map(async (photo) => ({
      ...photo,
      previewUrl: await resolveAdminPreviewUrl(photo.storage_bucket, photo.storage_path),
    })),
  );

  return {
    location: locRes.data ?? null,
    entrances: entrancesRes.data ?? [],
    photos,
  };
}

export interface UpsertLocationInput {
  id?: string;
  campus_id: string;
  category_id: string;
  faculty_id: string | null;
  department_id: string | null;
  parent_location_id: string | null;
  name: string;
  slug: string;
  alt_names: string[];
  description: string | null;
  latitude: number | null;
  longitude: number | null;
  floor_info: string | null;
  room_number: string | null;
  entrance_instructions: string | null;
  accessibility_notes: string | null;
  opening_hours: string | null;
  public_contact: string | null;
  survey_accuracy_meters: number | null;
  collection_method: DataCollectionMethod | null;
  coordinate_provenance: string | null;
  verification_status: VerificationStatus;
  verification_notes: string | null;
  publication_status: PublicationStatus;
}

export async function saveLocationAdmin(
  input: UpsertLocationInput,
  actorUserId: string,
): Promise<LocationRow> {
  const supabase = requireClient();

  if (input.id) {
    const { id, ...fields } = input;
    const { data, error } = await supabase
      .from('campus_locations')
      .update({
        ...fields,
        updated_by: actorUserId,
      })
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      throw mapSupabaseError(error, 'update campus location');
    }
    return data;
  }

  const { id: _unusedId, ...insertFields } = input;
  const { data, error } = await supabase
    .from('campus_locations')
    .insert({
      ...insertFields,
      created_by: actorUserId,
      updated_by: actorUserId,
    })
    .select('*')
    .single();

  if (error) {
    throw mapSupabaseError(error, 'create campus location');
  }
  return data;
}

export async function addEntranceAdmin(input: {
  location_id: string;
  entrance_name: string;
  latitude: number;
  longitude: number;
  description: string | null;
  accessibility_info: string | null;
  access_type: EntranceAccessType;
  verification_status: VerificationStatus;
}): Promise<EntranceRow> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('location_entrances')
    .insert(input)
    .select('*')
    .single();
  if (error) {
    throw mapSupabaseError(error, 'add building entrance');
  }
  return data;
}

export async function updateEntranceStatusAdmin(
  entranceId: string,
  verification_status: VerificationStatus,
  access_type: EntranceAccessType,
): Promise<void> {
  const supabase = requireClient();
  const { error } = await supabase
    .from('location_entrances')
    .update({ verification_status, access_type })
    .eq('id', entranceId);
  if (error) {
    throw mapSupabaseError(error, 'update entrance verification status');
  }
}

export async function uploadCampusPhotoAdmin(params: {
  file: File;
  locationId: string;
  caption: string;
  altText: string;
  photoType: PhotoType;
  photographerOrSource: string;
  usageAuthorization: string;
  uploadedBy: string;
}): Promise<PhotoRow> {
  const supabase = requireClient();
  const processed = await validateAndStripExifImage(params.file);
  const storagePath = buildUniquePhotoPath(params.locationId, processed.extension);
  const bucket = STORAGE_BUCKETS.DRAFT;

  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(storagePath, processed.blob, {
      contentType: processed.mimeType,
      upsert: false,
    });

  if (uploadError) {
    throw mapSupabaseError(uploadError, 'upload photograph to draft storage', {
      isStorage: true,
    });
  }

  const { data: photoRow, error: insertError } = await supabase
    .from('location_photos')
    .insert({
      location_id: params.locationId,
      storage_bucket: bucket,
      storage_path: storagePath,
      caption: params.caption.trim() || null,
      alt_text: params.altText.trim(),
      photo_type: params.photoType,
      photographer_or_source: params.photographerOrSource.trim() || null,
      usage_authorization: params.usageAuthorization.trim() || null,
      publication_status: 'draft',
      uploaded_by: params.uploadedBy,
    })
    .select('*')
    .single();

  if (insertError) {
    // Cleanup orphaned storage file on metadata insert failure
    try {
      await supabase.storage.from(bucket).remove([storagePath]);
    } catch {
      // Best-effort cleanup
    }
    throw mapSupabaseError(insertError, 'save photograph database record');
  }

  return photoRow;
}

export async function publishCampusPhotoAdmin(photo: PhotoRow): Promise<void> {
  const supabase = requireClient();
  const safePath = normalizeSafeStoragePath(photo.storage_path);

  if (photo.storage_bucket === STORAGE_BUCKETS.PUBLISHED) {
    const { error } = await supabase
      .from('location_photos')
      .update({ publication_status: 'published' })
      .eq('id', photo.id);
    if (error) {
      throw mapSupabaseError(error, 'publish location photograph');
    }
    return;
  }

  const { data: fileBlob, error: downloadError } = await supabase.storage
    .from(photo.storage_bucket)
    .download(safePath);

  if (downloadError || !fileBlob) {
    throw mapSupabaseError(
      downloadError ?? new Error('Could not retrieve draft image file.'),
      'download draft photograph for publishing',
      { isStorage: true },
    );
  }

  const contentType = inferImageContentTypeFromPath(safePath, fileBlob.type);

  const { error: pubUploadErr } = await supabase.storage
    .from(STORAGE_BUCKETS.PUBLISHED)
    .upload(safePath, fileBlob, {
      contentType,
      upsert: false,
    });

  if (pubUploadErr) {
    const msg = (pubUploadErr.message ?? '').toLowerCase();
    const alreadyExists = msg.includes('already exists') || String((pubUploadErr as { statusCode?: unknown }).statusCode ?? '') === '409';
    if (!alreadyExists) {
      throw mapSupabaseError(pubUploadErr, 'copy photograph to published bucket', {
        isStorage: true,
      });
    }
  }

  const { error: updateErr } = await supabase
    .from('location_photos')
    .update({
      storage_bucket: STORAGE_BUCKETS.PUBLISHED,
      publication_status: 'published',
    })
    .eq('id', photo.id);

  if (updateErr) {
    try {
      await supabase.storage.from(STORAGE_BUCKETS.PUBLISHED).remove([safePath]);
    } catch {
      // Best-effort rollback of published copy while keeping draft intact
    }
    throw mapSupabaseError(updateErr, 'update photograph status to published');
  }

  try {
    await supabase.storage.from(STORAGE_BUCKETS.DRAFT).remove([safePath]);
  } catch {
    // Non-fatal: live DB record and published image are already in place
  }
}

export async function setPrimaryPhotoAdmin(
  locationId: string,
  photoId: string,
): Promise<void> {
  const supabase = requireClient();
  const { data: prevPrimary, error: prevError } = await supabase
    .from('location_photos')
    .select('id')
    .eq('location_id', locationId)
    .eq('is_primary', true)
    .neq('publication_status', 'archived')
    .maybeSingle();

  if (prevError) {
    throw mapSupabaseError(prevError, 'check existing primary photograph');
  }

  if (prevPrimary?.id && prevPrimary.id !== photoId) {
    const { error: clearError } = await supabase
      .from('location_photos')
      .update({ is_primary: false })
      .eq('id', prevPrimary.id);

    if (clearError) {
      throw mapSupabaseError(clearError, 'clear previous primary photograph');
    }
  }

  const { error: setError } = await supabase
    .from('location_photos')
    .update({ is_primary: true })
    .eq('id', photoId);

  if (setError) {
    if (prevPrimary?.id && prevPrimary.id !== photoId) {
      try {
        await supabase
          .from('location_photos')
          .update({ is_primary: true })
          .eq('id', prevPrimary.id);
      } catch {
        // Best-effort restore
      }
    }
    throw mapSupabaseError(setError, 'set primary photograph');
  }
}

export async function deletePhotoAdmin(photo: PhotoRow): Promise<void> {
  const supabase = requireClient();
  const { error: dbError } = await supabase
    .from('location_photos')
    .delete()
    .eq('id', photo.id);

  if (dbError) {
    throw mapSupabaseError(dbError, 'delete photograph database record');
  }

  if (isValidStorageBucket(photo.storage_bucket)) {
    const safePath = normalizeSafeStoragePath(photo.storage_path);
    const { error: removeError } = await supabase.storage
      .from(photo.storage_bucket)
      .remove([safePath]);
    if (removeError && !isStorageNotFoundError(removeError)) {
      throw mapSupabaseError(removeError, 'remove photograph file from storage', {
        isStorage: true,
      });
    }
  }
}

export async function fetchAllPhotosAdmin(): Promise<
  Array<PhotoRow & { previewUrl: string | null; locationName: string }>
> {
  const supabase = requireClient();
  const [photosRes, locationsRes] = await Promise.all([
    supabase
      .from('location_photos')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase.from('campus_locations').select('id, name'),
  ]);

  const firstError = photosRes.error || locationsRes.error;
  if (firstError) {
    throw mapSupabaseError(firstError, 'load campus photographs');
  }

  const locMap = new Map((locationsRes.data ?? []).map((l) => [l.id, l.name]));

  return Promise.all(
    (photosRes.data ?? []).map(async (photo) => ({
      ...photo,
      previewUrl: await resolveAdminPreviewUrl(photo.storage_bucket, photo.storage_path),
      locationName: locMap.get(photo.location_id) ?? 'Unknown location',
    })),
  );
}

export async function saveFacultyAdmin(input: {
  id?: string;
  campus_id: string;
  name: string;
  abbreviation: string | null;
  description: string | null;
  publication_status: PublicationStatus;
}): Promise<void> {
  const supabase = requireClient();
  if (input.id) {
    const { id, ...rest } = input;
    const { error } = await supabase.from('faculties').update(rest).eq('id', id);
    if (error) throw mapSupabaseError(error, 'update faculty');
    return;
  }
  const { id: _id, ...rest } = input;
  const { error } = await supabase.from('faculties').insert(rest);
  if (error) throw mapSupabaseError(error, 'create faculty');
}

export async function saveDepartmentAdmin(input: {
  id?: string;
  campus_id: string;
  faculty_id: string;
  name: string;
  abbreviation: string | null;
  description: string | null;
  publication_status: PublicationStatus;
}): Promise<void> {
  const supabase = requireClient();
  if (input.id) {
    const { id, ...rest } = input;
    const { error } = await supabase.from('departments').update(rest).eq('id', id);
    if (error) throw mapSupabaseError(error, 'update department');
    return;
  }
  const { id: _id, ...rest } = input;
  const { error } = await supabase.from('departments').insert(rest);
  if (error) throw mapSupabaseError(error, 'create department');
}

export async function saveCategoryAdmin(input: {
  id?: string;
  name: string;
  slug: string;
  icon_identifier: string;
  description: string | null;
  display_order: number;
  is_active: boolean;
}): Promise<void> {
  const supabase = requireClient();
  if (input.id) {
    const { id, ...rest } = input;
    const { error } = await supabase
      .from('location_categories')
      .update(rest)
      .eq('id', id);
    if (error) throw mapSupabaseError(error, 'update location category');
    return;
  }
  const { id: _id, ...rest } = input;
  const { error } = await supabase.from('location_categories').insert(rest);
  if (error) throw mapSupabaseError(error, 'create location category');
}

export async function fetchAuditLogsAdmin(limit = 60): Promise<AuditLogRow[]> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw mapSupabaseError(error, 'load administrative audit log');
  return data ?? [];
}

export async function fetchSettingsAndCampusAdmin(): Promise<{
  settings: AppSettingsRow | null;
  campus: CampusRow | null;
  memberships: AdminMembershipRow[];
}> {
  const supabase = requireClient();
  const [settingsRes, campusRes, membershipsRes] = await Promise.all([
    supabase.from('application_settings').select('*').eq('id', 1).maybeSingle(),
    supabase.from('campuses').select('*').limit(1).maybeSingle(),
    supabase
      .from('admin_memberships')
      .select('*')
      .order('created_at', { ascending: true }),
  ]);

  const firstError =
    settingsRes.error || campusRes.error || membershipsRes.error;
  if (firstError) {
    throw mapSupabaseError(firstError, 'load portal settings and admin memberships');
  }

  return {
    settings: settingsRes.data ?? null,
    campus: campusRes.data ?? null,
    memberships: membershipsRes.data ?? [],
  };
}

export async function updateCampusAndSettingsAdmin(params: {
  campusId: string;
  campusName: string;
  campusAddress: string | null;
  campusDescription: string | null;
  centerLat: number | null;
  centerLng: number | null;
  appName: string;
  landingTagline: string | null;
  publicContactEmail: string | null;
  defaultZoom: number;
  enabledMapProviders: string[];
  gpsPreferredMaxMeters?: number;
  gpsCautionMaxMeters?: number;
  walkingSpeedMps?: number;
  networkMatchToleranceMeters?: number;
  arrivalRadiusMeters?: number;
  communityDiscoveryEnabled?: boolean;
  actorUserId: string;
}): Promise<void> {
  const supabase = requireClient();

  const [campusRes, settingsRes] = await Promise.all([
    supabase
      .from('campuses')
      .update({
        name: params.campusName,
        address: params.campusAddress,
        description: params.campusDescription,
        center_lat: params.centerLat,
        center_lng: params.centerLng,
      })
      .eq('id', params.campusId),
    supabase
      .from('application_settings')
      .update({
        public_app_name: params.appName,
        landing_tagline: params.landingTagline,
        public_contact_email: params.publicContactEmail,
        verified_map_center_lat: params.centerLat,
        verified_map_center_lng: params.centerLng,
        default_zoom: params.defaultZoom,
        enabled_map_providers: params.enabledMapProviders,
        ...(params.gpsPreferredMaxMeters !== undefined
          ? { gps_preferred_max_meters: params.gpsPreferredMaxMeters }
          : {}),
        ...(params.gpsCautionMaxMeters !== undefined
          ? { gps_caution_max_meters: params.gpsCautionMaxMeters }
          : {}),
        ...(params.walkingSpeedMps !== undefined
          ? { walking_speed_mps: params.walkingSpeedMps }
          : {}),
        ...(params.networkMatchToleranceMeters !== undefined
          ? { network_match_tolerance_meters: params.networkMatchToleranceMeters }
          : {}),
        ...(params.arrivalRadiusMeters !== undefined
          ? { arrival_radius_meters: params.arrivalRadiusMeters }
          : {}),
        ...(params.communityDiscoveryEnabled !== undefined
          ? { community_discovery_enabled: params.communityDiscoveryEnabled }
          : {}),
        updated_by: params.actorUserId,
      })
      .eq('id', 1),
  ]);

  if (campusRes.error) throw mapSupabaseError(campusRes.error, 'update campus record');
  if (settingsRes.error) throw mapSupabaseError(settingsRes.error, 'update portal settings');
}

export async function updateMembershipRoleAdmin(
  membershipId: string,
  role: AdminRole,
  isActive: boolean,
): Promise<void> {
  const supabase = requireClient();
  const { error } = await supabase
    .from('admin_memberships')
    .update({ role, is_active: isActive })
    .eq('id', membershipId);
  if (error) throw mapSupabaseError(error, 'update administrator permissions');
}

export type SiteMediaAssetWithPreview = SiteMediaAssetRow & {
  previewUrl: string | null;
};

export async function fetchSiteMediaAssetsAdmin(): Promise<SiteMediaAssetWithPreview[]> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('site_media_assets')
    .select('*')
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    throw mapSupabaseError(error, 'load website media slots');
  }

  return Promise.all(
    (data ?? []).map(async (asset) => ({
      ...asset,
      previewUrl: await resolveAdminPreviewUrl(asset.storage_bucket, asset.storage_path),
    })),
  );
}

export async function uploadSiteMediaAssetAdmin(params: {
  file: File;
  slotKey: string;
  title: string;
  caption: string;
  altText: string;
  photographerOrSource: string;
  usageAuthorization: string;
  displayOrder?: number;
  uploadedBy: string;
}): Promise<SiteMediaAssetRow> {
  const supabase = requireClient();
  const processed = await validateAndStripExifImage(params.file);
  const storagePath = buildUniqueSiteMediaPath(params.slotKey, processed.extension);
  const bucket = STORAGE_BUCKETS.DRAFT;

  const { data: existing, error: existingErr } = await supabase
    .from('site_media_assets')
    .select('*')
    .eq('slot_key', params.slotKey)
    .maybeSingle();

  if (existingErr) {
    throw mapSupabaseError(existingErr, 'check existing website image slot');
  }

  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(storagePath, processed.blob, {
      contentType: processed.mimeType,
      upsert: false,
    });

  if (uploadError) {
    throw mapSupabaseError(uploadError, 'upload website image to draft storage', {
      isStorage: true,
    });
  }

  const payload = {
    slot_key: params.slotKey,
    title: params.title.trim(),
    caption: params.caption.trim() || null,
    alt_text: params.altText.trim(),
    storage_bucket: bucket,
    storage_path: storagePath,
    photographer_or_source: params.photographerOrSource.trim() || null,
    usage_authorization: params.usageAuthorization.trim() || null,
    is_authorized: false,
    display_order: params.displayOrder ?? existing?.display_order ?? 0,
    publication_status: 'draft' as const,
    uploaded_by: params.uploadedBy,
  };

  const { data: savedRow, error: dbError } = existing
    ? await supabase
        .from('site_media_assets')
        .update(payload)
        .eq('id', existing.id)
        .select('*')
        .single()
    : await supabase
        .from('site_media_assets')
        .insert(payload)
        .select('*')
        .single();

  if (dbError || !savedRow) {
    try {
      await supabase.storage.from(bucket).remove([storagePath]);
    } catch {
      // Best-effort cleanup of orphaned draft upload; previous slot asset preserved
    }
    throw mapSupabaseError(
      dbError ?? new Error('Unknown error'),
      'save website image metadata',
    );
  }

  if (
    existing &&
    existing.storage_path !== storagePath &&
    isValidStorageBucket(existing.storage_bucket)
  ) {
    try {
      await supabase.storage
        .from(existing.storage_bucket)
        .remove([normalizeSafeStoragePath(existing.storage_path)]);
    } catch {
      // Non-fatal cleanup of replaced object
    }
  }

  return savedRow;
}

export async function updateSiteMediaMetadataAdmin(params: {
  id: string;
  title: string;
  caption: string | null;
  altText: string;
  photographerOrSource: string | null;
  usageAuthorization: string | null;
  displayOrder: number;
  isAuthorized?: boolean;
}): Promise<void> {
  const supabase = requireClient();
  const { error } = await supabase
    .from('site_media_assets')
    .update({
      title: params.title.trim(),
      caption: params.caption?.trim() || null,
      alt_text: params.altText.trim(),
      photographer_or_source: params.photographerOrSource?.trim() || null,
      usage_authorization: params.usageAuthorization?.trim() || null,
      display_order: params.displayOrder,
      ...(params.isAuthorized !== undefined ? { is_authorized: params.isAuthorized } : {}),
    })
    .eq('id', params.id);

  if (error) {
    throw mapSupabaseError(error, 'update website image metadata');
  }
}

export async function publishSiteMediaAssetAdmin(
  asset: SiteMediaAssetRow,
): Promise<void> {
  const supabase = requireClient();
  const safePath = normalizeSafeStoragePath(asset.storage_path);

  if (asset.storage_bucket === STORAGE_BUCKETS.PUBLISHED) {
    const { error } = await supabase
      .from('site_media_assets')
      .update({
        publication_status: 'published',
        ...(asset.slot_key === 'universityCrest' ? { is_authorized: true } : {}),
      })
      .eq('id', asset.id);
    if (error) throw mapSupabaseError(error, 'publish website image');
    return;
  }

  const { data: fileBlob, error: downloadError } = await supabase.storage
    .from(asset.storage_bucket)
    .download(safePath);

  if (downloadError || !fileBlob) {
    throw mapSupabaseError(
      downloadError ?? new Error('Could not retrieve draft media file.'),
      'download draft website image for publishing',
      { isStorage: true },
    );
  }

  const contentType = inferImageContentTypeFromPath(safePath, fileBlob.type);

  const { error: pubUploadErr } = await supabase.storage
    .from(STORAGE_BUCKETS.PUBLISHED)
    .upload(safePath, fileBlob, {
      contentType,
      upsert: false,
    });

  if (pubUploadErr) {
    const msg = (pubUploadErr.message ?? '').toLowerCase();
    const alreadyExists = msg.includes('already exists') || String((pubUploadErr as { statusCode?: unknown }).statusCode ?? '') === '409';
    if (!alreadyExists) {
      throw mapSupabaseError(pubUploadErr, 'copy website image to published bucket', {
        isStorage: true,
      });
    }
  }

  const { error: updateErr } = await supabase
    .from('site_media_assets')
    .update({
      storage_bucket: STORAGE_BUCKETS.PUBLISHED,
      publication_status: 'published',
      ...(asset.slot_key === 'universityCrest' ? { is_authorized: true } : {}),
    })
    .eq('id', asset.id);

  if (updateErr) {
    try {
      await supabase.storage.from(STORAGE_BUCKETS.PUBLISHED).remove([safePath]);
    } catch {
      // Best-effort rollback
    }
    throw mapSupabaseError(updateErr, 'update website image status to published');
  }

  try {
    await supabase.storage.from(STORAGE_BUCKETS.DRAFT).remove([safePath]);
  } catch {
    // Non-fatal draft cleanup
  }
}

export async function unpublishSiteMediaAssetAdmin(
  asset: SiteMediaAssetRow,
): Promise<void> {
  const supabase = requireClient();
  const safePath = normalizeSafeStoragePath(asset.storage_path);

  if (asset.storage_bucket === STORAGE_BUCKETS.DRAFT) {
    const { error } = await supabase
      .from('site_media_assets')
      .update({ publication_status: 'draft' })
      .eq('id', asset.id);
    if (error) throw mapSupabaseError(error, 'unpublish website image');
    return;
  }

  const { data: fileBlob, error: downloadError } = await supabase.storage
    .from(STORAGE_BUCKETS.PUBLISHED)
    .download(safePath);

  if (downloadError || !fileBlob) {
    throw mapSupabaseError(
      downloadError ?? new Error('Could not download published media file.'),
      'download published website image for unpublishing',
      { isStorage: true },
    );
  }

  const contentType = inferImageContentTypeFromPath(safePath, fileBlob.type);

  const { error: draftUploadErr } = await supabase.storage
    .from(STORAGE_BUCKETS.DRAFT)
    .upload(safePath, fileBlob, {
      contentType,
      upsert: false,
    });

  if (draftUploadErr) {
    const msg = (draftUploadErr.message ?? '').toLowerCase();
    const alreadyExists = msg.includes('already exists') || String((draftUploadErr as { statusCode?: unknown }).statusCode ?? '') === '409';
    if (!alreadyExists) {
      throw mapSupabaseError(draftUploadErr, 'move website image back to draft bucket', {
        isStorage: true,
      });
    }
  }

  const { error: updateErr } = await supabase
    .from('site_media_assets')
    .update({
      storage_bucket: STORAGE_BUCKETS.DRAFT,
      publication_status: 'draft',
    })
    .eq('id', asset.id);

  if (updateErr) {
    try {
      await supabase.storage.from(STORAGE_BUCKETS.DRAFT).remove([safePath]);
    } catch {
      // Best-effort rollback
    }
    throw mapSupabaseError(updateErr, 'update website image status to draft');
  }

  try {
    await supabase.storage.from(STORAGE_BUCKETS.PUBLISHED).remove([safePath]);
  } catch {
    // Non-fatal published cleanup
  }
}

export async function deleteSiteMediaAssetAdmin(
  asset: SiteMediaAssetRow,
): Promise<void> {
  const supabase = requireClient();
  const { error: dbError } = await supabase
    .from('site_media_assets')
    .delete()
    .eq('id', asset.id);

  if (dbError) {
    throw mapSupabaseError(dbError, 'delete website image record');
  }

  if (isValidStorageBucket(asset.storage_bucket)) {
    const safePath = normalizeSafeStoragePath(asset.storage_path);
    const { error: removeError } = await supabase.storage
      .from(asset.storage_bucket)
      .remove([safePath]);
    if (removeError && !isStorageNotFoundError(removeError)) {
      throw mapSupabaseError(removeError, 'remove website image file from storage', {
        isStorage: true,
      });
    }
  }
}

