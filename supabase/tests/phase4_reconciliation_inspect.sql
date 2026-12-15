-- UAT Navigate — Phase 4 & 4.2 Read-Only Database Reconciliation & Privilege Inspection
-- Safe to run in Supabase SQL Editor. Performs SELECT queries only and never modifies records.

-- 1. Required Extensions
SELECT extname, extversion
FROM pg_extension
WHERE extname IN ('postgis', 'pgcrypto');

-- 2. Schema USAGE Privileges for Supabase Data API Roles
SELECT
  has_schema_privilege('anon', 'public', 'USAGE') AS anon_public_schema_usage,
  has_schema_privilege('authenticated', 'public', 'USAGE') AS authenticated_public_schema_usage;

-- 3. Expected Public Tables, RLS Status & Least-Privilege API Grants (All 19 Tables)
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
  (t.tablename IS NOT NULL) AS table_exists,
  COALESCE(t.rowsecurity, false) AS rls_enabled,
  has_table_privilege('anon', 'public.' || e.table_name, 'SELECT') AS anon_select,
  has_table_privilege('anon', 'public.' || e.table_name, 'INSERT') AS anon_insert,
  has_table_privilege('anon', 'public.' || e.table_name, 'UPDATE') AS anon_update,
  has_table_privilege('anon', 'public.' || e.table_name, 'DELETE') AS anon_delete,
  has_table_privilege('authenticated', 'public.' || e.table_name, 'SELECT') AS auth_select,
  has_table_privilege('authenticated', 'public.' || e.table_name, 'INSERT') AS auth_insert,
  has_table_privilege('authenticated', 'public.' || e.table_name, 'UPDATE') AS auth_update,
  has_table_privilege('authenticated', 'public.' || e.table_name, 'DELETE') AS auth_delete
FROM expected_tables e
LEFT JOIN pg_tables t
  ON t.schemaname = 'public'
 AND t.tablename = e.table_name
ORDER BY e.table_name;

-- 4. Security & RPC Function Execution Privileges + Security Definer Audit
SELECT
  p.proname AS function_name,
  p.prosecdef AS is_security_definer,
  p.proconfig AS function_config,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'is_active_admin',
    'current_admin_role',
    'has_admin_role',
    'publish_campus_navigation_graph',
    'record_audit_log',
    'protect_admin_membership_self_edit'
  )
ORDER BY p.proname;

-- 5. Phase 3 Settings & Campuses Seed Integrity
SELECT
  id,
  public_app_name,
  verified_map_center_lat,
  verified_map_center_lng,
  default_zoom,
  enabled_map_providers,
  gps_preferred_max_meters,
  gps_caution_max_meters,
  walking_speed_mps,
  network_match_tolerance_meters,
  arrival_radius_meters
FROM public.application_settings;

SELECT id, university_name, name, publication_status, center_lat, center_lng
FROM public.campuses;

-- 6. Storage Buckets & Policy Count Check
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id IN ('campus-photos-draft', 'campus-photos-published')
ORDER BY id;

SELECT schemaname, tablename, policyname, cmd, roles
FROM pg_policies
WHERE schemaname IN ('public', 'storage')
ORDER BY schemaname, tablename, policyname;

-- 7. Super Administrator Verification for wikistech07@gmail.com
SELECT
  u.id AS auth_user_id,
  u.email AS auth_email,
  u.email_confirmed_at,
  m.id AS membership_id,
  m.role,
  m.is_active,
  m.created_at AS membership_created_at
FROM auth.users u
LEFT JOIN public.admin_memberships m
  ON m.user_id = u.id
WHERE lower(u.email) = 'wikistech07@gmail.com';
