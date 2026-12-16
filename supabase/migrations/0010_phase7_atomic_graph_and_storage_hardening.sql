-- UAT Navigate — Migration 0010: Phase 7 Atomic Graph Splitting & Diagnostic Capability Verification
-- Additive, transactional, and idempotent.
-- Preserves all existing Auth users, admin_memberships, locations, photos, surveys, and navigation records.

BEGIN;

-- 1. Atomic Walkway Junction Split (Single-transaction UPDATE + INSERT with FOR UPDATE lock)
-- Ensures a junction split never leaves an orphaned half-edge, preserves route closures,
-- and relies on sync_nav_edge_geography_and_guard() to recompute PostGIS length & cost.
CREATE OR REPLACE FUNCTION public.split_navigation_edge_at_junction(
  p_existing_edge_id uuid,
  p_junction_node_id uuid,
  p_first_half_geojson jsonb,
  p_second_half_geojson jsonb,
  p_edge_name text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public, extensions'
AS $$
DECLARE
  v_edge public.navigation_edges%ROWTYPE;
  v_junction public.navigation_nodes%ROWTYPE;
  v_base_name text;
  v_second_edge_id uuid;
  v_existing_split_count integer;
BEGIN
  IF NOT public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[]) THEN
    RAISE EXCEPTION 'Only Reviewers or Super Administrators may split campus walkway segments.';
  END IF;

  SELECT *
  INTO v_edge
  FROM public.navigation_edges
  WHERE id = p_existing_edge_id
  FOR UPDATE;

  IF v_edge.id IS NULL THEN
    RAISE EXCEPTION 'Target walkway edge no longer exists or has already been modified.';
  END IF;

  SELECT *
  INTO v_junction
  FROM public.navigation_nodes
  WHERE id = p_junction_node_id;

  IF v_junction.id IS NULL THEN
    RAISE EXCEPTION 'Selected junction node does not exist.';
  END IF;

  IF v_junction.campus_id <> v_edge.campus_id THEN
    RAISE EXCEPTION 'Junction node must belong to the same campus as the walkway segment.';
  END IF;

  IF p_junction_node_id = v_edge.from_node_id OR p_junction_node_id = v_edge.to_node_id THEN
    RAISE EXCEPTION 'Walkway edge has already been split or ends at this junction node.';
  END IF;

  SELECT count(*)
  INTO v_existing_split_count
  FROM public.navigation_edges
  WHERE campus_id = v_edge.campus_id
    AND from_node_id = p_junction_node_id
    AND to_node_id = v_edge.to_node_id
    AND (
      (v_edge.source_segment_id IS NOT NULL AND source_segment_id = v_edge.source_segment_id)
      OR (edge_name IS NOT NULL AND edge_name = coalesce(nullif(trim(p_edge_name), ''), nullif(trim(v_edge.edge_name), ''), 'Campus Walkway') || ' (Part 2)')
    );

  IF v_existing_split_count > 0 THEN
    RAISE EXCEPTION 'Walkway edge has already been split at this junction; refresh the graph and try again.';
  END IF;

  v_base_name := coalesce(
    nullif(trim(p_edge_name), ''),
    nullif(trim(v_edge.edge_name), ''),
    'Campus Walkway'
  );

  -- Update existing edge as Part 1 (from_node_id -> junction).
  -- Passing estimated_cost_seconds = 0 tells sync_nav_edge_geography_and_guard() to recompute cost from PostGIS length.
  UPDATE public.navigation_edges
  SET
    to_node_id = p_junction_node_id,
    edge_name = v_base_name || ' (Part 1)',
    path_geojson = p_first_half_geojson,
    distance_meters = 0,
    estimated_cost_seconds = 0,
    revision_number = v_edge.revision_number + 1
  WHERE id = v_edge.id;

  -- Insert Part 2 (junction -> original to_node_id) in the same transaction.
  INSERT INTO public.navigation_edges (
    campus_id,
    from_node_id,
    to_node_id,
    edge_name,
    path_geojson,
    distance_meters,
    estimated_cost_seconds,
    directionality,
    is_pedestrian_accessible,
    is_step_free,
    is_covered,
    surface_type,
    is_closed,
    verification_status,
    publication_status,
    source_segment_id,
    revision_number,
    created_by
  )
  VALUES (
    v_edge.campus_id,
    p_junction_node_id,
    v_edge.to_node_id,
    v_base_name || ' (Part 2)',
    p_second_half_geojson,
    0,
    0,
    v_edge.directionality,
    v_edge.is_pedestrian_accessible,
    v_edge.is_step_free,
    v_edge.is_covered,
    v_edge.surface_type,
    v_edge.is_closed,
    v_edge.verification_status,
    v_edge.publication_status,
    v_edge.source_segment_id,
    v_edge.revision_number + 1,
    coalesce(auth.uid(), v_edge.created_by)
  )
  RETURNING id INTO v_second_edge_id;

  -- Preserve active route closures across both split halves if the original edge was closed.
  IF v_edge.is_closed THEN
    INSERT INTO public.route_closures (
      campus_id,
      edge_id,
      reason,
      starts_at,
      ends_at,
      is_active,
      created_by
    )
    SELECT
      rc.campus_id,
      v_second_edge_id,
      rc.reason,
      rc.starts_at,
      rc.ends_at,
      true,
      coalesce(auth.uid(), rc.created_by)
    FROM public.route_closures rc
    WHERE rc.edge_id = v_edge.id
      AND rc.is_active = true
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'first_edge_id', v_edge.id,
    'second_edge_id', v_second_edge_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.split_navigation_edge_at_junction(uuid, uuid, jsonb, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.split_navigation_edge_at_junction(uuid, uuid, jsonb, jsonb, text) TO authenticated;

-- 2. Non-destructive Authorized Write Capability Check for System Health Diagnostics
CREATE OR REPLACE FUNCTION public.verify_admin_write_capability()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public, extensions'
AS $$
  SELECT jsonb_build_object(
    'authorized', public.is_active_admin(),
    'role', coalesce(public.current_admin_role()::text, 'none'),
    'can_write_survey', public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]),
    'can_publish', public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
  );
$$;

REVOKE ALL ON FUNCTION public.verify_admin_write_capability() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_admin_write_capability() TO authenticated;

COMMIT;
