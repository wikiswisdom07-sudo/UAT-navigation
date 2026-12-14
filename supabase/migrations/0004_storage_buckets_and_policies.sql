-- UAT Navigate — Migration 0004: Secure Supabase Storage Buckets & Policies
-- Separates private draft photographs from published campus photographs.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'campus-photos-draft',
    'campus-photos-draft',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'campus-photos-published',
    'campus-photos-published',
    true,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  )
ON CONFLICT (id) DO UPDATE SET
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Draft bucket: strictly restricted to active admins (no public listing or download)
CREATE POLICY draft_photos_admin_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'campus-photos-draft' AND public.is_active_admin());

CREATE POLICY draft_photos_admin_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'campus-photos-draft'
    AND public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[])
  );

CREATE POLICY draft_photos_admin_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'campus-photos-draft'
    AND public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[])
  );

CREATE POLICY draft_photos_admin_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'campus-photos-draft'
    AND public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[])
  );

-- Published bucket: public read ONLY when linked to a published photo on a published location; admin write only for reviewers/super_admin
CREATE POLICY published_photos_public_read ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'campus-photos-published'
    AND EXISTS (
      SELECT 1
      FROM public.location_photos p
      JOIN public.campus_locations l ON l.id = p.location_id
      WHERE p.storage_bucket = 'campus-photos-published'
        AND p.storage_path = storage.objects.name
        AND p.publication_status = 'published'
        AND l.publication_status = 'published'
        AND l.verification_status = 'verified'
    )
  );

CREATE POLICY published_photos_admin_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'campus-photos-published'
    AND public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
  );

CREATE POLICY published_photos_admin_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'campus-photos-published'
    AND public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
  );
