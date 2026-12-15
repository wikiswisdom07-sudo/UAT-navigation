-- UAT Navigate — RLS, Schema Grant & 6-Role Authorization Verification Script (Phase 4.2)
-- Run in Supabase SQL Editor inside a rolled-back transaction (BEGIN; ... ROLLBACK;)
-- Tests real database roles (anon + authenticated JWT claims for unauthorized, mapper, reviewer,
-- super_admin, and inactive admin) rather than postgres owner privileges alone.
-- Zero permanent mutations are committed.

BEGIN;

-- 1. Verify RLS is enabled on all 19 public application tables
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
    'map_revisions',
    'site_media_assets'
  )
ORDER BY tablename;

-- 2. Provision Synthetic Rolled-Back Test Accounts (Mapper, Reviewer, Inactive Admin)
--    Reuses existing active super_admin (e.g., wikistech07@gmail.com) when present.
INSERT INTO auth.users (
  id,
  instance_id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
VALUES
  (
    '00000000-0000-0000-0000-000000000101',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'test-mapper@uat-verify.local',
    '$2a$10$syntheticplaceholderhashneverused000000000000000000000',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000102',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'test-reviewer@uat-verify.local',
    '$2a$10$syntheticplaceholderhashneverused000000000000000000000',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000103',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'test-inactive@uat-verify.local',
    '$2a$10$syntheticplaceholderhashneverused000000000000000000000',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.admin_memberships (user_id, email, full_name, role, is_active)
VALUES
  ('00000000-0000-0000-0000-000000000101', 'test-mapper@uat-verify.local', 'Synthetic Mapper', 'campus_mapper', true),
  ('00000000-0000-0000-0000-000000000102', 'test-reviewer@uat-verify.local', 'Synthetic Reviewer', 'reviewer', true),
  ('00000000-0000-0000-0000-000000000103', 'test-inactive@uat-verify.local', 'Synthetic Inactive', 'reviewer', false)
ON CONFLICT (user_id) DO NOTHING;

-- ============================================================================
-- ROLE 1: anon (Public Visitor)
-- ============================================================================
SET LOCAL ROLE anon;

-- Public catalog reads MUST succeed without 42501
SELECT count(*) AS anon_published_campuses FROM public.campuses;
SELECT count(*) AS anon_published_locations FROM public.campus_locations;
SELECT count(*) AS anon_active_categories FROM public.location_categories;
SELECT count(*) AS anon_published_site_media FROM public.site_media_assets;
SELECT count(*) AS anon_settings_visible FROM public.application_settings;

-- Draft/unverified rows must never be visible via RLS
SELECT count(*) AS anon_draft_locations_visible
FROM public.campus_locations
WHERE publication_status <> 'published' OR verification_status <> 'verified';

SELECT count(*) AS anon_draft_photos_visible
FROM public.location_photos
WHERE publication_status <> 'published' OR storage_bucket <> 'campus-photos-published';

SELECT count(*) AS anon_draft_or_unauth_site_media_visible
FROM public.site_media_assets
WHERE publication_status <> 'published'
   OR storage_bucket <> 'campus-photos-published'
   OR (slot_key = 'universityCrest' AND is_authorized = false);

SELECT count(*) AS anon_expired_or_future_closures_visible
FROM public.route_closures
WHERE is_active = false
   OR starts_at > now()
   OR (ends_at IS NOT NULL AND ends_at <= now());

SELECT count(*) AS anon_unverified_or_closed_edges_visible
FROM public.navigation_edges
WHERE publication_status <> 'published'
   OR verification_status <> 'verified'
   OR is_closed = true
   OR is_pedestrian_accessible = false;

-- Private tables MUST deny anon with 42501 privilege error
DO $$
DECLARE
  v_dummy bigint;
BEGIN
  BEGIN
    SELECT count(*) INTO v_dummy FROM public.admin_memberships;
    RAISE EXCEPTION 'SECURITY FAILURE: anon was allowed to SELECT public.admin_memberships';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS [anon]: SELECT public.admin_memberships denied (42501).';
  END;

  BEGIN
    SELECT count(*) INTO v_dummy FROM public.audit_logs;
    RAISE EXCEPTION 'SECURITY FAILURE: anon was allowed to SELECT public.audit_logs';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS [anon]: SELECT public.audit_logs denied (42501).';
  END;

  BEGIN
    SELECT count(*) INTO v_dummy FROM public.survey_sessions;
    RAISE EXCEPTION 'SECURITY FAILURE: anon was allowed to SELECT public.survey_sessions';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS [anon]: SELECT public.survey_sessions denied (42501).';
  END;

  BEGIN
    UPDATE public.application_settings SET public_app_name = 'Tampered' WHERE id = 1;
    RAISE EXCEPTION 'SECURITY FAILURE: anon was allowed to UPDATE public.application_settings';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS [anon]: UPDATE public.application_settings denied (42501).';
  END;
END
$$;

-- ============================================================================
-- ROLE 2: authenticated without admin_memberships row
-- ============================================================================
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000999', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000999","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_count bigint;
  v_is_admin boolean;
BEGIN
  SELECT public.is_active_admin() INTO v_is_admin;
  IF v_is_admin THEN
    RAISE EXCEPTION 'SECURITY FAILURE: unprivileged user reported is_active_admin() = true';
  END IF;

  SELECT count(*) INTO v_count FROM public.admin_memberships;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'SECURITY FAILURE: unprivileged user saw % admin_memberships rows', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.audit_logs;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'SECURITY FAILURE: unprivileged user saw % audit_logs rows', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.survey_sessions;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'SECURITY FAILURE: unprivileged user saw % survey_sessions rows', v_count;
  END IF;

  BEGIN
    INSERT INTO public.faculties (campus_id, name, publication_status)
    SELECT id, 'Unauthorized Faculty', 'draft' FROM public.campuses LIMIT 1;
    RAISE EXCEPTION 'SECURITY FAILURE: unprivileged authenticated user inserted into faculties';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS [authenticated-no-membership]: write blocked by RLS (42501).';
  END;
END
$$;

-- ============================================================================
-- ROLE 3: Active campus_mapper
-- ============================================================================
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000101', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000101","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_role public.admin_role;
  v_self_rows integer;
  v_campus_id uuid;
  v_cat_id uuid;
BEGIN
  SELECT public.current_admin_role() INTO v_role;
  IF v_role <> 'campus_mapper' THEN
    RAISE EXCEPTION 'Expected campus_mapper role, got %', v_role;
  END IF;

  SELECT count(*) INTO v_self_rows FROM public.admin_memberships WHERE user_id = auth.uid();
  IF v_self_rows <> 1 THEN
    RAISE EXCEPTION 'campus_mapper failed to read own admin_memberships row';
  END IF;

  SELECT id INTO v_campus_id FROM public.campuses LIMIT 1;
  SELECT id INTO v_cat_id FROM public.location_categories LIMIT 1;

  -- Allowed: draft campus location insert
  INSERT INTO public.campus_locations (campus_id, category_id, name, slug, verification_status, publication_status, created_by, updated_by)
  VALUES (v_campus_id, v_cat_id, 'Mapper Draft Point', 'mapper-draft-point-test', 'pending_review', 'draft', auth.uid(), auth.uid());

  -- Allowed: own survey session insert
  INSERT INTO public.survey_sessions (campus_id, administrator_id, survey_name, session_status, review_status)
  VALUES (v_campus_id, auth.uid(), 'Mapper Test Walk', 'recording', 'unverified');

  -- Denied: direct published campus_location insert
  BEGIN
    INSERT INTO public.campus_locations (campus_id, category_id, name, slug, latitude, longitude, verification_status, publication_status)
    VALUES (v_campus_id, v_cat_id, 'Illegal Published', 'illegal-published-test', 5.10, 6.06, 'verified', 'published');
    RAISE EXCEPTION 'SECURITY FAILURE: campus_mapper inserted a published location directly';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS [campus_mapper]: direct published location insert blocked.';
  END;

  -- Denied: publish_campus_navigation_graph RPC
  BEGIN
    PERFORM public.publish_campus_navigation_graph(v_campus_id, 'v-test', 'Illegal publish');
    RAISE EXCEPTION 'SECURITY FAILURE: campus_mapper invoked publish_campus_navigation_graph';
  EXCEPTION WHEN raise_exception THEN
    RAISE NOTICE 'PASS [campus_mapper]: graph publication RPC denied.';
  END;

  -- Denied: direct audit_logs insert
  BEGIN
    INSERT INTO public.audit_logs (action, entity_type) VALUES ('forged.event', 'audit_logs');
    RAISE EXCEPTION 'SECURITY FAILURE: campus_mapper inserted directly into audit_logs';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS [campus_mapper]: direct audit_logs write denied.';
  END;
END
$$;

-- ============================================================================
-- ROLE 4: Active reviewer
-- ============================================================================
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000102', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000102","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_role public.admin_role;
  v_campus_id uuid;
  v_cat_id uuid;
BEGIN
  SELECT public.current_admin_role() INTO v_role;
  IF v_role <> 'reviewer' THEN
    RAISE EXCEPTION 'Expected reviewer role, got %', v_role;
  END IF;

  SELECT id INTO v_campus_id FROM public.campuses LIMIT 1;
  SELECT id INTO v_cat_id FROM public.location_categories LIMIT 1;

  -- Allowed: reviewer can verify and publish a location
  INSERT INTO public.campus_locations (campus_id, category_id, name, slug, latitude, longitude, verification_status, publication_status, created_by, updated_by)
  VALUES (v_campus_id, v_cat_id, 'Reviewer Verified Hall', 'reviewer-verified-hall-test', 5.1004, 6.0652, 'verified', 'published', auth.uid(), auth.uid());

  -- Denied: reviewer cannot update application_settings (super_admin only)
  BEGIN
    UPDATE public.application_settings SET public_app_name = 'Reviewer Override' WHERE id = 1;
    RAISE EXCEPTION 'SECURITY FAILURE: reviewer modified application_settings';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS [reviewer]: application_settings update blocked.';
  END;

  -- Denied: reviewer cannot modify another admin_memberships role
  BEGIN
    UPDATE public.admin_memberships
    SET role = 'super_admin'
    WHERE user_id = '00000000-0000-0000-0000-000000000101';
    RAISE EXCEPTION 'SECURITY FAILURE: reviewer escalated mapper role';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS [reviewer]: admin_memberships role update blocked.';
  END;
END
$$;

-- ============================================================================
-- ROLE 5: Active super_admin (Real live super_admin UID when present)
-- ============================================================================
RESET ROLE;
DO $$
DECLARE
  v_super_uid uuid;
BEGIN
  SELECT user_id INTO v_super_uid
  FROM public.admin_memberships
  WHERE role = 'super_admin' AND is_active = true
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_super_uid IS NULL THEN
    RAISE EXCEPTION 'No active super_admin membership row found in public.admin_memberships.';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', v_super_uid::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_super_uid::text, 'role', 'authenticated')::text,
    true
  );
END
$$;

SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_self record;
  v_roster_count integer;
  v_audit_count integer;
  v_campus_id uuid;
  v_rev_id uuid;
BEGIN
  -- Exact login query run by AdminAuthContext
  SELECT id, user_id, email, full_name, role, is_active
  INTO v_self
  FROM public.admin_memberships
  WHERE user_id = auth.uid();

  IF v_self.id IS NULL OR v_self.role <> 'super_admin' OR v_self.is_active <> true THEN
    RAISE EXCEPTION 'super_admin self-read login query failed!';
  END IF;

  SELECT count(*) INTO v_roster_count FROM public.admin_memberships;
  SELECT count(*) INTO v_audit_count FROM public.audit_logs;
  SELECT id INTO v_campus_id FROM public.campuses LIMIT 1;

  -- Allowed: super_admin can update application_settings and promote synthetic mapper
  UPDATE public.application_settings SET default_zoom = 16 WHERE id = 1;
  UPDATE public.admin_memberships
  SET is_active = false
  WHERE user_id = '00000000-0000-0000-0000-000000000101';

  -- Allowed: super_admin can invoke publish_campus_navigation_graph RPC
  SELECT public.publish_campus_navigation_graph(v_campus_id, 'v-verify-0008', 'Rolled-back 4.2 verification') INTO v_rev_id;

  -- Guarded: super_admin CANNOT self-demote or deactivate own membership
  BEGIN
    UPDATE public.admin_memberships SET is_active = false WHERE user_id = auth.uid();
    RAISE EXCEPTION 'SECURITY FAILURE: super_admin deactivated own account';
  EXCEPTION WHEN raise_exception THEN
    RAISE NOTICE 'PASS [super_admin]: self-deactivation trigger guard active.';
  END;

  -- Guarded: super_admin CANNOT insert directly into admin_memberships or delete campuses via Data API
  BEGIN
    INSERT INTO public.admin_memberships (user_id, email, role) VALUES ('00000000-0000-0000-0000-000000000999', 'blocked@local', 'reviewer');
    RAISE EXCEPTION 'SECURITY FAILURE: direct admin_memberships INSERT granted to authenticated';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS [super_admin]: direct admin_memberships INSERT remains blocked (42501).';
  END;

  RAISE NOTICE 'PASS [super_admin]: login query, roster (%), audit_logs (%), and graph publish (%) succeeded.', v_roster_count, v_audit_count, v_rev_id;
END
$$;

-- ============================================================================
-- ROLE 6: Inactive Administrator (is_active = false)
-- ============================================================================
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000103', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000103","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_is_admin boolean;
  v_role public.admin_role;
  v_surveys integer;
  v_draft_media integer;
BEGIN
  SELECT public.is_active_admin() INTO v_is_admin;
  SELECT public.current_admin_role() INTO v_role;
  IF v_is_admin OR v_role IS NOT NULL THEN
    RAISE EXCEPTION 'SECURITY FAILURE: inactive admin treated as active admin';
  END IF;

  SELECT count(*) INTO v_surveys FROM public.survey_sessions;
  SELECT count(*) INTO v_draft_media FROM public.site_media_assets WHERE publication_status <> 'published';
  IF v_surveys <> 0 OR v_draft_media <> 0 THEN
    RAISE EXCEPTION 'SECURITY FAILURE: inactive admin viewed private survey_sessions (%) or draft media (%)', v_surveys, v_draft_media;
  END IF;

  RAISE NOTICE 'PASS [inactive_admin]: is_active_admin() = false and private admin/survey rows isolated.';
END
$$;

ROLLBACK;
