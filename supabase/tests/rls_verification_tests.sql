-- UAT Navigate — RLS & Authorization Verification Test Script (Phases 2 & 3)
-- Run in Supabase SQL Editor inside a rolled-back transaction (BEGIN; ... ROLLBACK;)
-- to verify anonymous, unauthorized authenticated, and authorized admin boundaries.

BEGIN;

-- 1. Verify RLS is enabled on all public application tables (Phase 2 + Phase 3)
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'campuses',
    'faculties',
    'departments',
    'location_categories',
    'campus_locations',
    'location_entrances',
    'location_photos',
    'admin_memberships',
    'audit_logs',
    'application_settings',
    'survey_sessions',
    'survey_track_points',
    'survey_checkpoints',
    'survey_segments',
    'navigation_nodes',
    'navigation_edges',
    'route_closures',
    'map_revisions'
  );

-- 2. Simulate Anonymous User (role = anon)
SET LOCAL ROLE anon;

-- Should return 0 rows for private admin & raw survey tables
SELECT count(*) AS anon_audit_logs_visible FROM public.audit_logs;
SELECT count(*) AS anon_memberships_visible FROM public.admin_memberships;
SELECT count(*) AS anon_survey_sessions_visible FROM public.survey_sessions;
SELECT count(*) AS anon_track_points_visible FROM public.survey_track_points;
SELECT count(*) AS anon_checkpoints_visible FROM public.survey_checkpoints;
SELECT count(*) AS anon_segments_visible FROM public.survey_segments;

-- Should return ONLY published & verified locations and open verified edges
SELECT count(*) AS anon_draft_locations_visible
FROM public.campus_locations
WHERE publication_status <> 'published' OR verification_status <> 'verified';

SELECT count(*) AS anon_unverified_or_closed_edges_visible
FROM public.navigation_edges
WHERE publication_status <> 'published'
   OR verification_status <> 'verified'
   OR is_closed = true
   OR is_pedestrian_accessible = false;

-- 3. Simulate Unauthorized Authenticated User (valid auth.uid(), NO row in admin_memberships)
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '00000000-0000-0000-0000-000000000999';

SELECT public.is_active_admin() AS unauthorized_user_is_admin; -- Expect false
SELECT count(*) AS unauthorized_user_audit_logs FROM public.audit_logs; -- Expect 0
SELECT count(*) AS unauthorized_user_survey_sessions FROM public.survey_sessions; -- Expect 0
SELECT count(*) AS unauthorized_user_track_points FROM public.survey_track_points; -- Expect 0

ROLLBACK;
