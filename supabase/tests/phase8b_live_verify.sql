-- UAT Navigate — Phase 8B Live Supabase Verification Queries
-- Run selectively inside the Supabase SQL Editor after executing migration 0012.

-- 1. Confirm Phase 8B table, indexes, and RLS state
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('campus_gateways', 'coverage_boundaries', 'navigation_nodes', 'navigation_edges')
ORDER BY tablename;

-- 2. Confirm active RLS policies on campus_gateways
SELECT policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename = 'campus_gateways'
ORDER BY policyname;

-- 3. Verify existing Phase 8B gateways and linked published graph nodes
SELECT
  g.id,
  g.name,
  g.gateway_kind,
  g.operational_status,
  g.verification_status,
  g.publication_status,
  g.is_enabled,
  g.is_step_free,
  g.is_accessible,
  n.name AS linked_node_name,
  n.verification_status AS node_verification_status,
  n.publication_status AS node_publication_status
FROM public.campus_gateways g
LEFT JOIN public.navigation_nodes n ON n.id = g.node_id
ORDER BY g.created_at DESC;

-- 4. Confirm zero Google copyrighted route tables or geometry columns were stored
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name LIKE '%google_route%'
ORDER BY table_name;
