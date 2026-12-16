-- UAT Navigate — Migration 0009: Phase 6A Storage Bucket, RLS Policy & Integrity Hardening
-- Additive, transactional, and idempotent.
-- Preserves all existing Auth users, admin_memberships rows, faculties, departments, locations, photos, and surveys.
-- Repairs recurring Supabase Storage permission errors (especially missing admin SELECT on campus-photos-published)
-- and ensures consistent bucket configuration, search_path, and schema/table grants.

BEGIN;

-- 1. Reconcile canonical Supabase Storage buckets (private draft vs public published, 5 MiB limit, safe image MIME types)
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
  name = EXCLUDED.name,
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Reconcile Draft Storage Bucket Policies (Private: strictly active admins only; zero anon access)
DROP POLICY IF EXISTS draft_photos_admin_select ON storage.objects;
CREATE POLICY draft_photos_admin_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'campus-photos-draft'
    AND public.is_active_admin()
  );

DROP POLICY IF EXISTS draft_photos_admin_insert ON storage.objects;
CREATE POLICY draft_photos_admin_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'campus-photos-draft'
    AND public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[])
  );

DROP POLICY IF EXISTS draft_photos_admin_update ON storage.objects;
CREATE POLICY draft_photos_admin_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'campus-photos-draft'
    AND public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[])
  )
  WITH CHECK (
    bucket_id = 'campus-photos-draft'
    AND public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[])
  );

DROP POLICY IF EXISTS draft_photos_admin_delete ON storage.objects;
CREATE POLICY draft_photos_admin_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'campus-photos-draft'
    AND public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[])
  );

-- 3. Reconcile Published Storage Bucket Policies
--    Adds missing published_photos_admin_select so active admins can list, inspect,
--    download/unpublish, and verify published storage objects without parent-row race failures.
DROP POLICY IF EXISTS published_photos_admin_select ON storage.objects;
CREATE POLICY published_photos_admin_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'campus-photos-published'
    AND public.is_active_admin()
  );

DROP POLICY IF EXISTS published_photos_public_read ON storage.objects;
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

DROP POLICY IF EXISTS published_site_media_public_read ON storage.objects;
CREATE POLICY published_site_media_public_read ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'campus-photos-published'
    AND EXISTS (
      SELECT 1
      FROM public.site_media_assets sm
      WHERE sm.storage_bucket = 'campus-photos-published'
        AND sm.storage_path = storage.objects.name
        AND sm.publication_status = 'published'
        AND (sm.slot_key <> 'universityCrest' OR sm.is_authorized = true)
    )
  );

DROP POLICY IF EXISTS published_photos_admin_insert ON storage.objects;
CREATE POLICY published_photos_admin_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'campus-photos-published'
    AND public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
  );

DROP POLICY IF EXISTS published_photos_admin_update ON storage.objects;
CREATE POLICY published_photos_admin_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'campus-photos-published'
    AND public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
  )
  WITH CHECK (
    bucket_id = 'campus-photos-published'
    AND public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
  );

DROP POLICY IF EXISTS published_photos_admin_delete ON storage.objects;
CREATE POLICY published_photos_admin_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'campus-photos-published'
    AND public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
  );

-- 4. Ensure SECURITY DEFINER navigation graph publisher includes extensions schema in search_path
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'publish_campus_navigation_graph'
  ) THEN
    ALTER FUNCTION public.publish_campus_navigation_graph(uuid, text, text)
      SET search_path = 'public, extensions';
  END IF;
END
$$;

-- 5. Confirm least-privilege schema & function execute grants remain intact
GRANT USAGE ON SCHEMA public TO anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'extensions') THEN
    GRANT USAGE ON SCHEMA extensions TO authenticated;
  END IF;
END
$$;

REVOKE ALL ON FUNCTION public.is_active_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_admin() TO authenticated;

REVOKE ALL ON FUNCTION public.current_admin_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_admin_role() TO authenticated;

REVOKE ALL ON FUNCTION public.has_admin_role(public.admin_role[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_admin_role(public.admin_role[]) TO authenticated;

REVOKE ALL ON FUNCTION public.publish_campus_navigation_graph(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_campus_navigation_graph(uuid, text, text) TO authenticated;

COMMIT;
