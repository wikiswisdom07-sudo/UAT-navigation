import {
  buildUniquePhotoPath,
  buildUniqueSiteMediaPath,
  validateAndStripExifImage,
} from '../media/imageProcessor';
import { getSupabaseClient } from '../supabase/client';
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
    throw new Error('Supabase is not configured.');
  }
  return client;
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

  return {
    campuses: campusesRes.data ?? [],
    faculties: facultiesRes.data ?? [],
    departments: departmentsRes.data ?? [],
    categories: categoriesRes.data ?? [],
    locations: locationsRes.data ?? [],
  };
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

  const photos = await Promise.all(
    (photosRes.data ?? []).map(async (photo) => {
      if (photo.storage_bucket === 'campus-photos-published') {
        const { data } = supabase.storage
          .from('campus-photos-published')
          .getPublicUrl(photo.storage_path);
        return { ...photo, previewUrl: data.publicUrl ?? null };
      }
      const { data } = await supabase.storage
        .from('campus-photos-draft')
        .createSignedUrl(photo.storage_path, 3600);
      return { ...photo, previewUrl: data?.signedUrl ?? null };
    }),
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
      throw new Error(error.message);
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
    throw new Error(error.message);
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
    throw new Error(error.message);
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
    throw new Error(error.message);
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
  const bucket = 'campus-photos-draft';

  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(storagePath, processed.blob, {
      contentType: processed.mimeType,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Storage upload failed: ${uploadError.message}`);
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
    await supabase.storage.from(bucket).remove([storagePath]);
    throw new Error(`Photo metadata save failed: ${insertError.message}`);
  }

  return photoRow;
}

export async function publishCampusPhotoAdmin(photo: PhotoRow): Promise<void> {
  const supabase = requireClient();

  if (photo.storage_bucket === 'campus-photos-published') {
    const { error } = await supabase
      .from('location_photos')
      .update({ publication_status: 'published' })
      .eq('id', photo.id);
    if (error) throw new Error(error.message);
    return;
  }

  const { data: fileBlob, error: downloadError } = await supabase.storage
    .from(photo.storage_bucket)
    .download(photo.storage_path);

  if (downloadError || !fileBlob) {
    throw new Error(downloadError?.message ?? 'Could not retrieve draft image file.');
  }

  const { error: pubUploadErr } = await supabase.storage
    .from('campus-photos-published')
    .upload(photo.storage_path, fileBlob, {
      contentType: fileBlob.type || 'image/webp',
      upsert: true,
    });

  if (pubUploadErr) {
    throw new Error(`Failed to copy photo to published bucket: ${pubUploadErr.message}`);
  }

  const { error: updateErr } = await supabase
    .from('location_photos')
    .update({
      storage_bucket: 'campus-photos-published',
      publication_status: 'published',
    })
    .eq('id', photo.id);

  if (updateErr) {
    await supabase.storage.from('campus-photos-published').remove([photo.storage_path]);
    throw new Error(updateErr.message);
  }

  await supabase.storage.from('campus-photos-draft').remove([photo.storage_path]);
}

export async function setPrimaryPhotoAdmin(
  locationId: string,
  photoId: string,
): Promise<void> {
  const supabase = requireClient();
  const { data: prevPrimary } = await supabase
    .from('location_photos')
    .select('id')
    .eq('location_id', locationId)
    .eq('is_primary', true)
    .maybeSingle();

  const { error: clearError } = await supabase
    .from('location_photos')
    .update({ is_primary: false })
    .eq('location_id', locationId);

  if (clearError) {
    throw new Error(clearError.message);
  }

  const { error: setError } = await supabase
    .from('location_photos')
    .update({ is_primary: true })
    .eq('id', photoId);

  if (setError) {
    if (prevPrimary?.id) {
      await supabase
        .from('location_photos')
        .update({ is_primary: true })
        .eq('id', prevPrimary.id);
    }
    throw new Error(setError.message);
  }
}

export async function deletePhotoAdmin(photo: PhotoRow): Promise<void> {
  const supabase = requireClient();
  const { error: dbError } = await supabase
    .from('location_photos')
    .delete()
    .eq('id', photo.id);

  if (dbError) {
    throw new Error(dbError.message);
  }

  await supabase.storage.from(photo.storage_bucket).remove([photo.storage_path]);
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

  const locMap = new Map((locationsRes.data ?? []).map((l) => [l.id, l.name]));

  return Promise.all(
    (photosRes.data ?? []).map(async (photo) => {
      let previewUrl: string | null = null;
      if (photo.storage_bucket === 'campus-photos-published') {
        const { data } = supabase.storage
          .from('campus-photos-published')
          .getPublicUrl(photo.storage_path);
        previewUrl = data.publicUrl ?? null;
      } else {
        const { data } = await supabase.storage
          .from('campus-photos-draft')
          .createSignedUrl(photo.storage_path, 3600);
        previewUrl = data?.signedUrl ?? null;
      }
      return {
        ...photo,
        previewUrl,
        locationName: locMap.get(photo.location_id) ?? 'Unknown location',
      };
    }),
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
    if (error) throw new Error(error.message);
    return;
  }
  const { id: _id, ...rest } = input;
  const { error } = await supabase.from('faculties').insert(rest);
  if (error) throw new Error(error.message);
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
    if (error) throw new Error(error.message);
    return;
  }
  const { id: _id, ...rest } = input;
  const { error } = await supabase.from('departments').insert(rest);
  if (error) throw new Error(error.message);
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
    if (error) throw new Error(error.message);
    return;
  }
  const { id: _id, ...rest } = input;
  const { error } = await supabase.from('location_categories').insert(rest);
  if (error) throw new Error(error.message);
}

export async function fetchAuditLogsAdmin(limit = 60): Promise<AuditLogRow[]> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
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
        updated_by: params.actorUserId,
      })
      .eq('id', 1),
  ]);

  if (campusRes.error) throw new Error(campusRes.error.message);
  if (settingsRes.error) throw new Error(settingsRes.error.message);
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
  if (error) throw new Error(error.message);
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
    throw new Error(error.message);
  }

  return Promise.all(
    (data ?? []).map(async (asset) => {
      if (asset.storage_bucket === 'campus-photos-published') {
        const { data: pubData } = supabase.storage
          .from('campus-photos-published')
          .getPublicUrl(asset.storage_path);
        return { ...asset, previewUrl: pubData.publicUrl ?? null };
      }

      const { data: signedData } = await supabase.storage
        .from('campus-photos-draft')
        .createSignedUrl(asset.storage_path, 3600);
      return { ...asset, previewUrl: signedData?.signedUrl ?? null };
    }),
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
  const bucket = 'campus-photos-draft' as const;

  const { data: existing } = await supabase
    .from('site_media_assets')
    .select('*')
    .eq('slot_key', params.slotKey)
    .maybeSingle();

  const { error: uploadError } = await supabase.storage
    .from(bucket)
    .upload(storagePath, processed.blob, {
      contentType: processed.mimeType,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Storage upload failed: ${uploadError.message}`);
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
    await supabase.storage.from(bucket).remove([storagePath]);
    throw new Error(`Landing media save failed: ${dbError?.message ?? 'Unknown error'}`);
  }

  if (existing && existing.storage_path !== storagePath) {
    await supabase.storage
      .from(existing.storage_bucket)
      .remove([existing.storage_path]);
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
    throw new Error(error.message);
  }
}

export async function publishSiteMediaAssetAdmin(
  asset: SiteMediaAssetRow,
): Promise<void> {
  const supabase = requireClient();

  if (asset.storage_bucket === 'campus-photos-published') {
    const { error } = await supabase
      .from('site_media_assets')
      .update({
        publication_status: 'published',
        ...(asset.slot_key === 'universityCrest' ? { is_authorized: true } : {}),
      })
      .eq('id', asset.id);
    if (error) throw new Error(error.message);
    return;
  }

  const { data: fileBlob, error: downloadError } = await supabase.storage
    .from(asset.storage_bucket)
    .download(asset.storage_path);

  if (downloadError || !fileBlob) {
    throw new Error(downloadError?.message ?? 'Could not retrieve draft media file.');
  }

  const { error: pubUploadErr } = await supabase.storage
    .from('campus-photos-published')
    .upload(asset.storage_path, fileBlob, {
      contentType: fileBlob.type || 'image/webp',
      upsert: true,
    });

  if (pubUploadErr) {
    throw new Error(`Failed to copy media to published bucket: ${pubUploadErr.message}`);
  }

  const { error: updateErr } = await supabase
    .from('site_media_assets')
    .update({
      storage_bucket: 'campus-photos-published',
      publication_status: 'published',
      ...(asset.slot_key === 'universityCrest' ? { is_authorized: true } : {}),
    })
    .eq('id', asset.id);

  if (updateErr) {
    await supabase.storage.from('campus-photos-published').remove([asset.storage_path]);
    throw new Error(updateErr.message);
  }

  await supabase.storage.from('campus-photos-draft').remove([asset.storage_path]);
}

export async function unpublishSiteMediaAssetAdmin(
  asset: SiteMediaAssetRow,
): Promise<void> {
  const supabase = requireClient();

  if (asset.storage_bucket === 'campus-photos-draft') {
    const { error } = await supabase
      .from('site_media_assets')
      .update({ publication_status: 'draft' })
      .eq('id', asset.id);
    if (error) throw new Error(error.message);
    return;
  }

  const { data: fileBlob, error: downloadError } = await supabase.storage
    .from('campus-photos-published')
    .download(asset.storage_path);

  if (downloadError || !fileBlob) {
    throw new Error(downloadError?.message ?? 'Could not download published media file.');
  }

  const { error: draftUploadErr } = await supabase.storage
    .from('campus-photos-draft')
    .upload(asset.storage_path, fileBlob, {
      contentType: fileBlob.type || 'image/webp',
      upsert: true,
    });

  if (draftUploadErr) {
    throw new Error(`Failed to move media to draft bucket: ${draftUploadErr.message}`);
  }

  const { error: updateErr } = await supabase
    .from('site_media_assets')
    .update({
      storage_bucket: 'campus-photos-draft',
      publication_status: 'draft',
    })
    .eq('id', asset.id);

  if (updateErr) {
    await supabase.storage.from('campus-photos-draft').remove([asset.storage_path]);
    throw new Error(updateErr.message);
  }

  await supabase.storage.from('campus-photos-published').remove([asset.storage_path]);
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
    throw new Error(dbError.message);
  }

  await supabase.storage.from(asset.storage_bucket).remove([asset.storage_path]);
}

