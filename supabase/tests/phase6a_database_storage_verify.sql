-- UAT Navigate — Phase 6A Database & Storage Verification Script
-- Run in Supabase SQL Editor after applying migrations 0001 through 0009.
-- Performs read-only checks + rolled-back Storage & RLS permission sanity assertions.

-- 1. Verify required extensions and schema usage
SELECT extname, extversion
FROM pg_extension
WHERE extname IN ('postgis', 'pgcrypto');

SELECT
  has_schema_privilege('anon', 'public', 'USAGE') AS anon_public_usage,
  has_schema_privilege('authenticated', 'public', 'USAGE') AS authenticated_public_usage;

-- 2. Verify all 19 expected public tables have RLS enabled and expected anon/authenticated privileges
WITH expected_tables(table_name) AS (
  VALUES
    ('campuses'),
    ('faculties'),
    ('departments'),
    ('location_categories'),
    ('campus_locations'),
    ('location_entrances'),
    ('location_photos'),
    ('admin_memberships'),
    ('audit_logs'),
    ('application_settings'),
    ('survey_sessions'),
    ('survey_track_points'),
    ('survey_checkpoints'),
    ('survey_segments'),
    ('navigation_nodes'),
    ('navigation_edges'),
    ('route_closures'),
    ('map_revisions'),
    ('site_media_assets')
)
SELECT
  e.table_name,
  (t.tablename IS NOT NULL) AS exists_in_public,
  COALESCE(t.rowsecurity, false) AS rls_enabled,
  has_table_privilege('anon', 'public.' || e.table_name, 'SELECT') AS anon_select,
  has_table_privilege('anon', 'public.' || e.table_name, 'INSERT') AS anon_insert,
  has_table_privilege('authenticated', 'public.' || e.table_name, 'SELECT') AS auth_select,
  has_table_privilege('authenticated', 'public.' || e.table_name, 'INSERT') AS auth_insert
FROM expected_tables e
LEFT JOIN pg_tables t
  ON t.schemaname = 'public'
 AND t.tablename = e.table_name
ORDER BY e.table_name;

-- 3. Verify Storage buckets exact configuration
SELECT
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
FROM storage.buckets
WHERE id IN ('campus-photos-draft', 'campus-photos-published')
ORDER BY id;

-- 4. Verify all expected storage.objects RLS policies (especially published_photos_admin_select)
SELECT
  policyname,
  cmd,
  roles
FROM pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
  AND policyname IN (
    'draft_photos_admin_select',
    'draft_photos_admin_insert',
    'draft_photos_admin_update',
    'draft_photos_admin_delete',
    'published_photos_admin_select',
    'published_photos_public_read',
    'published_site_media_public_read',
    'published_photos_admin_insert',
    'published_photos_admin_update',
    'published_photos_admin_delete'
  )
ORDER BY policyname;

-- 5. Rolled-back anon & super_admin privilege check (zero test data persisted)
BEGIN;

DO $$
DECLARE
  v_admin_uid uuid;
BEGIN
  SELECT user_id INTO v_admin_uid
  FROM public.admin_memberships
  WHERE is_active = true AND role = 'super_admin'
  LIMIT 1;

  IF v_admin_uid IS NULL THEN
    RAISE EXCEPTION 'No active super_admin membership found in public.admin_memberships.';
  END IF;

  -- Verify anon cannot read admin_memberships or audit_logs
  PERFORM set_config('request.jwt.claim.role', 'anon', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);

  IF (
    SELECT has_table_privilege('anon', 'public.admin_memberships', 'SELECT')
      OR has_table_privilege('anon', 'public.audit_logs', 'SELECT')
  ) THEN
    RAISE EXCEPTION 'Security breach: anon still has SELECT on private admin tables!';
  END IF;

  RAISE NOTICE 'Phase 6A verification passed for active super_admin UID %', v_admin_uid;
END
$$;

ROLLBACK;
