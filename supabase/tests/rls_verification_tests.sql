-- UAT Navigate — RLS & Authorization Verification Test Script
-- Run in Supabase SQL Editor inside a rolled-back transaction (BEGIN; ... ROLLBACK;)
-- to verify anonymous, unauthorized authenticated, and authorized admin boundaries.

BEGIN;

-- 1. Verify RLS is enabled on all public application tables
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
    'application_settings'
  );

-- 2. Simulate Anonymous User (role = anon)
SET LOCAL ROLE anon;

-- Should return 0 rows for audit_logs and admin_memberships
SELECT count(*) AS anon_audit_logs_visible FROM public.audit_logs;
SELECT count(*) AS anon_memberships_visible FROM public.admin_memberships;

-- Should return ONLY published & verified locations
SELECT count(*) AS anon_draft_locations_visible
FROM public.campus_locations
WHERE publication_status <> 'published' OR verification_status <> 'verified';

-- Should FAIL with RLS error if anon tries to insert a location
-- INSERT INTO public.campus_locations (campus_id, category_id, name, slug) VALUES (...);

-- 3. Simulate Unauthorized Authenticated User (valid auth.uid(), NO row in admin_memberships)
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '00000000-0000-0000-0000-000000000999';

SELECT public.is_active_admin() AS unauthorized_user_is_admin; -- Expect false
SELECT count(*) AS unauthorized_user_audit_logs FROM public.audit_logs; -- Expect 0

ROLLBACK;
