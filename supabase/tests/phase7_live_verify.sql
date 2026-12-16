-- UAT Navigate — Phase 7 Live Supabase Verification Queries
-- Run inside the Supabase SQL Editor to verify Migrations 0001..0010 on the live project.
-- Non-destructive: read-only checks + privilege verification (never modifies or deletes campus records).

-- 1. Verify Storage buckets match expected visibility, 5 MiB size cap, and MIME allowlist
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id IN ('campus-photos-draft', 'campus-photos-published')
ORDER BY id;

-- 2. Verify Storage RLS policies exist on storage.objects
SELECT policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
ORDER BY policyname;

-- 3. Verify Phase 7 SECURITY DEFINER functions and strict search_path
SELECT
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS arguments,
  p.prosecdef AS security_definer,
  p.proconfig AS config
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'is_active_admin',
    'current_admin_role',
    'has_admin_role',
    'publish_campus_navigation_graph',
    'split_navigation_edge_at_junction',
    'verify_admin_write_capability'
  )
ORDER BY p.proname;

-- 4. Verify anon role does NOT have execute permission on admin RPCs
SELECT
  p.proname AS function_name,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'publish_campus_navigation_graph',
    'split_navigation_edge_at_junction',
    'verify_admin_write_capability'
  )
ORDER BY p.proname;

-- 5. Verify Navigation Graph Spatial Integrity & Edge-to-Node Referential Consistency
SELECT
  (SELECT count(*) FROM public.navigation_nodes) AS total_nodes,
  (SELECT count(*) FROM public.navigation_nodes WHERE publication_status = 'published') AS published_nodes,
  (SELECT count(*) FROM public.navigation_edges) AS total_edges,
  (SELECT count(*) FROM public.navigation_edges WHERE publication_status = 'published' AND is_closed = false) AS open_published_edges,
  (
    SELECT count(*)
    FROM public.navigation_edges e
    LEFT JOIN public.navigation_nodes fn ON fn.id = e.from_node_id
    LEFT JOIN public.navigation_nodes tn ON tn.id = e.to_node_id
    WHERE fn.id IS NULL OR tn.id IS NULL
  ) AS orphaned_edges,
  (
    SELECT count(*)
    FROM public.navigation_edges
    WHERE distance_meters <= 0 OR estimated_cost_seconds <= 0
  ) AS invalid_cost_edges;

-- 6. Verify Location Photos & Site Media bucket consistency
SELECT
  storage_bucket,
  publication_status,
  count(*) AS row_count
FROM public.location_photos
GROUP BY storage_bucket, publication_status
ORDER BY storage_bucket, publication_status;

SELECT
  slot_key,
  storage_bucket,
  publication_status,
  is_authorized
FROM public.site_media_assets
ORDER BY display_order, slot_key;
