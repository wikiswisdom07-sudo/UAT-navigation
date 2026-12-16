-- UAT Navigate — Phase 8A Live Database & RLS Verification Script
-- Run in Supabase SQL Editor after applying migrations/0011_phase8a_coverage_and_community_places.sql.
-- This script only inspects schema, triggers, policies, and grants cleanly without destroying live data.

-- 1. Confirm Phase 8A tables, enums, and columns exist
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('coverage_boundaries', 'community_place_curations')
ORDER BY table_name;

SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'campus_locations'
  AND column_name IN ('coverage_scope', 'google_place_id')
ORDER BY column_name;

-- 2. Confirm RLS is enabled on Phase 8A tables
SELECT schemaname, tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('coverage_boundaries', 'community_place_curations')
ORDER BY tablename;

-- 3. Confirm RLS policies exist for anon & admin least privilege
SELECT tablename, policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('coverage_boundaries', 'community_place_curations')
ORDER BY tablename, policyname;

-- 4. Confirm PostGIS validation & lifecycle RPCs are registered
SELECT p.proname, p.prosecdef, pg_get_function_identity_arguments(p.oid) AS args
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'sync_coverage_boundary_geography_and_guard',
    'publish_coverage_boundary',
    'restore_last_valid_coverage_boundary'
  )
ORDER BY p.proname;

-- 5. Confirm zero unapproved published community boundaries accidentally expose discovery
SELECT
  id,
  area_scope,
  boundary_name,
  status,
  is_discovery_enabled,
  is_official_admin_boundary,
  version_number,
  verified_at,
  published_at
FROM public.coverage_boundaries
ORDER BY area_scope, version_number DESC;
