-- UAT Navigate — Migration 0006: Phase 3 PostGIS Triggers, Graph Integrity, RLS & Audit Policies

-- 1. Spatial Sync & Geospatial Integrity Triggers
CREATE OR REPLACE FUNCTION public.sync_survey_point_geography()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'public, extensions'
AS $$
BEGIN
  NEW.point_geom := extensions.ST_SetSRID(
    extensions.ST_MakePoint(NEW.longitude, NEW.latitude),
    4326
  )::extensions.geography;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_survey_segment_geography()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'public, extensions'
AS $$
DECLARE
  v_geom extensions.geometry;
BEGIN
  v_geom := extensions.ST_SetSRID(
    extensions.ST_GeomFromGeoJSON(NEW.processed_geojson::text),
    4326
  );

  IF extensions.GeometryType(v_geom) <> 'LINESTRING' OR extensions.ST_NPoints(v_geom) < 2 THEN
    RAISE EXCEPTION 'processed_geojson must be a valid GeoJSON LineString with at least 2 points.';
  END IF;

  NEW.path_geom := v_geom::extensions.geography;
  IF NEW.distance_meters IS NULL OR NEW.distance_meters = 0 THEN
    NEW.distance_meters := ROUND(extensions.ST_Length(NEW.path_geom)::numeric, 2);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_nav_node_geography_and_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'public, extensions'
AS $$
DECLARE
  v_loc_pub public.publication_status;
  v_loc_ver public.verification_status;
BEGIN
  NEW.node_geom := extensions.ST_SetSRID(
    extensions.ST_MakePoint(NEW.longitude, NEW.latitude),
    4326
  )::extensions.geography;

  IF NEW.publication_status = 'published' THEN
    IF NEW.verification_status <> 'verified' THEN
      RAISE EXCEPTION 'Navigation node must be verified before publication.';
    END IF;

    IF NEW.location_id IS NOT NULL THEN
      SELECT publication_status, verification_status
      INTO v_loc_pub, v_loc_ver
      FROM public.campus_locations
      WHERE id = NEW.location_id;

      IF v_loc_pub <> 'published' OR v_loc_ver <> 'verified' THEN
        RAISE EXCEPTION 'Navigation node linked to an unpublished or unverified location cannot be published.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_nav_edge_geography_and_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'public, extensions'
AS $$
DECLARE
  v_geom extensions.geometry;
  v_start_pt extensions.geography;
  v_end_pt extensions.geography;
  v_from_node public.navigation_nodes%ROWTYPE;
  v_to_node public.navigation_nodes%ROWTYPE;
  v_calc_distance numeric(10, 2);
BEGIN
  v_geom := extensions.ST_SetSRID(
    extensions.ST_GeomFromGeoJSON(NEW.path_geojson::text),
    4326
  );

  IF extensions.GeometryType(v_geom) <> 'LINESTRING' OR extensions.ST_NPoints(v_geom) < 2 THEN
    RAISE EXCEPTION 'path_geojson must be a valid GeoJSON LineString with at least 2 coordinates.';
  END IF;

  NEW.path_geom := v_geom::extensions.geography;
  v_calc_distance := ROUND(extensions.ST_Length(NEW.path_geom)::numeric, 2);

  IF v_calc_distance <= 0 THEN
    RAISE EXCEPTION 'Navigation edge geodesic distance must be greater than 0 metres.';
  END IF;

  NEW.distance_meters := v_calc_distance;
  IF NEW.estimated_cost_seconds IS NULL OR NEW.estimated_cost_seconds <= 0 THEN
    NEW.estimated_cost_seconds := ROUND((v_calc_distance / 1.35)::numeric, 2);
  END IF;

  SELECT * INTO v_from_node FROM public.navigation_nodes WHERE id = NEW.from_node_id;
  SELECT * INTO v_to_node FROM public.navigation_nodes WHERE id = NEW.to_node_id;

  IF v_from_node.id IS NULL OR v_to_node.id IS NULL THEN
    RAISE EXCEPTION 'Navigation edge endpoints must reference valid navigation nodes.';
  END IF;

  IF v_from_node.campus_id <> NEW.campus_id OR v_to_node.campus_id <> NEW.campus_id THEN
    RAISE EXCEPTION 'Navigation edge endpoints must belong to the same campus.';
  END IF;

  v_start_pt := extensions.ST_StartPoint(v_geom)::extensions.geography;
  v_end_pt := extensions.ST_EndPoint(v_geom)::extensions.geography;

  -- Enforce endpoint snapping within 25 metres of connected nodes
  IF extensions.ST_Distance(v_start_pt, v_from_node.node_geom) > 25.0
     OR extensions.ST_Distance(v_end_pt, v_to_node.node_geom) > 25.0 THEN
    RAISE EXCEPTION 'Navigation edge endpoints must snap within 25 metres of their from/to navigation nodes.';
  END IF;

  IF NEW.publication_status = 'published' THEN
    IF NEW.verification_status <> 'verified' THEN
      RAISE EXCEPTION 'Navigation edge must be verified before publication.';
    END IF;
    IF v_from_node.publication_status <> 'published' OR v_from_node.verification_status <> 'verified'
       OR v_to_node.publication_status <> 'published' OR v_to_node.verification_status <> 'verified' THEN
      RAISE EXCEPTION 'Cannot publish a navigation edge connected to unpublished or unverified nodes.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Apply updated_at & spatial triggers
CREATE TRIGGER trg_survey_sessions_updated_at BEFORE UPDATE ON public.survey_sessions FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_survey_checkpoints_updated_at BEFORE UPDATE ON public.survey_checkpoints FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_survey_segments_updated_at BEFORE UPDATE ON public.survey_segments FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_nav_nodes_updated_at BEFORE UPDATE ON public.navigation_nodes FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_nav_edges_updated_at BEFORE UPDATE ON public.navigation_edges FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_route_closures_updated_at BEFORE UPDATE ON public.route_closures FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE TRIGGER trg_track_points_geog BEFORE INSERT OR UPDATE ON public.survey_track_points FOR EACH ROW EXECUTE FUNCTION public.sync_survey_point_geography();
CREATE TRIGGER trg_checkpoints_geog BEFORE INSERT OR UPDATE ON public.survey_checkpoints FOR EACH ROW EXECUTE FUNCTION public.sync_survey_point_geography();
CREATE TRIGGER trg_segments_geog BEFORE INSERT OR UPDATE ON public.survey_segments FOR EACH ROW EXECUTE FUNCTION public.sync_survey_segment_geography();
CREATE TRIGGER trg_nav_nodes_geog_guard BEFORE INSERT OR UPDATE ON public.navigation_nodes FOR EACH ROW EXECUTE FUNCTION public.sync_nav_node_geography_and_guard();
CREATE TRIGGER trg_nav_edges_geog_guard BEFORE INSERT OR UPDATE ON public.navigation_edges FOR EACH ROW EXECUTE FUNCTION public.sync_nav_edge_geography_and_guard();

-- Audit log triggers on Phase 3 tables
CREATE TRIGGER audit_survey_sessions AFTER INSERT OR UPDATE OR DELETE ON public.survey_sessions FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER audit_survey_checkpoints AFTER INSERT OR UPDATE OR DELETE ON public.survey_checkpoints FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER audit_survey_segments AFTER INSERT OR UPDATE OR DELETE ON public.survey_segments FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER audit_nav_nodes AFTER INSERT OR UPDATE OR DELETE ON public.navigation_nodes FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER audit_nav_edges AFTER INSERT OR UPDATE OR DELETE ON public.navigation_edges FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER audit_route_closures AFTER INSERT OR UPDATE OR DELETE ON public.route_closures FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER audit_map_revisions AFTER INSERT ON public.map_revisions FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();

-- 2. Transactional Graph Publication Function (Reviewer / Super Admin Only)
CREATE OR REPLACE FUNCTION public.publish_campus_navigation_graph(
  p_campus_id uuid,
  p_revision_label text,
  p_summary text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_revision_id uuid;
  v_node_count integer;
  v_edge_count integer;
BEGIN
  IF NOT public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[]) THEN
    RAISE EXCEPTION 'Only Reviewers or Super Administrators may publish the campus navigation graph.';
  END IF;

  -- Publish verified nodes first
  UPDATE public.navigation_nodes
  SET publication_status = 'published'
  WHERE campus_id = p_campus_id
    AND verification_status = 'verified'
    AND publication_status = 'draft';

  -- Publish verified edges whose endpoints are now verified & published
  UPDATE public.navigation_edges e
  SET publication_status = 'published'
  FROM public.navigation_nodes fn, public.navigation_nodes tn
  WHERE e.campus_id = p_campus_id
    AND e.from_node_id = fn.id
    AND e.to_node_id = tn.id
    AND e.verification_status = 'verified'
    AND e.publication_status = 'draft'
    AND fn.publication_status = 'published'
    AND tn.publication_status = 'published';

  SELECT count(*) INTO v_node_count
  FROM public.navigation_nodes
  WHERE campus_id = p_campus_id AND publication_status = 'published';

  SELECT count(*) INTO v_edge_count
  FROM public.navigation_edges
  WHERE campus_id = p_campus_id AND publication_status = 'published' AND is_closed = false;

  INSERT INTO public.map_revisions (
    campus_id,
    revision_label,
    summary,
    entity_scope,
    snapshot_meta,
    published_by
  )
  VALUES (
    p_campus_id,
    p_revision_label,
    p_summary,
    'navigation_graph',
    jsonb_build_object(
      'published_nodes', v_node_count,
      'published_open_edges', v_edge_count
    ),
    auth.uid()
  )
  RETURNING id INTO v_revision_id;

  RETURN v_revision_id;
END;
$$;

REVOKE ALL ON FUNCTION public.publish_campus_navigation_graph(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.publish_campus_navigation_graph(uuid, text, text) TO authenticated;

-- 3. Enable RLS on all Phase 3 Tables
ALTER TABLE public.survey_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.survey_track_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.survey_checkpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.survey_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.navigation_nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.navigation_edges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.route_closures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.map_revisions ENABLE ROW LEVEL SECURITY;

-- Raw Survey Data: Strictly Administrator Only (Zero Public Read)
CREATE POLICY survey_sessions_admin_select ON public.survey_sessions
  FOR SELECT TO authenticated
  USING (public.is_active_admin());

CREATE POLICY survey_sessions_admin_insert ON public.survey_sessions
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[])
    AND administrator_id = auth.uid()
  );

CREATE POLICY survey_sessions_admin_update ON public.survey_sessions
  FOR UPDATE TO authenticated
  USING (
    public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    OR (
      public.has_admin_role(ARRAY['campus_mapper']::public.admin_role[])
      AND administrator_id = auth.uid()
    )
  )
  WITH CHECK (
    public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    OR (
      public.has_admin_role(ARRAY['campus_mapper']::public.admin_role[])
      AND administrator_id = auth.uid()
      AND review_status <> 'verified'
    )
  );

CREATE POLICY track_points_admin_select ON public.survey_track_points
  FOR SELECT TO authenticated
  USING (public.is_active_admin());

CREATE POLICY track_points_admin_insert ON public.survey_track_points
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[])
    AND EXISTS (
      SELECT 1 FROM public.survey_sessions s
      WHERE s.id = survey_track_points.session_id
        AND (
          s.administrator_id = auth.uid()
          OR public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
        )
    )
  );

CREATE POLICY track_points_admin_update ON public.survey_track_points
  FOR UPDATE TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'reviewer', 'campus_mapper']::public.admin_role[]))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'reviewer', 'campus_mapper']::public.admin_role[]));

CREATE POLICY checkpoints_admin_select ON public.survey_checkpoints
  FOR SELECT TO authenticated
  USING (public.is_active_admin());

CREATE POLICY checkpoints_admin_write ON public.survey_checkpoints
  FOR ALL TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]));

CREATE POLICY segments_admin_select ON public.survey_segments
  FOR SELECT TO authenticated
  USING (public.is_active_admin());

CREATE POLICY segments_admin_insert ON public.survey_segments
  FOR INSERT TO authenticated
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]));

CREATE POLICY segments_admin_update ON public.survey_segments
  FOR UPDATE TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'reviewer', 'campus_mapper']::public.admin_role[]))
  WITH CHECK (
    public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    OR (
      public.has_admin_role(ARRAY['campus_mapper']::public.admin_role[])
      AND verification_status <> 'verified'
    )
  );

-- Navigation Nodes: Public Read (Verified & Published Only), Admin Read/Write
CREATE POLICY nav_nodes_public_read ON public.navigation_nodes
  FOR SELECT TO anon, authenticated
  USING (
    publication_status = 'published'
    AND verification_status = 'verified'
  );

CREATE POLICY nav_nodes_admin_read ON public.navigation_nodes
  FOR SELECT TO authenticated
  USING (public.is_active_admin());

CREATE POLICY nav_nodes_admin_insert ON public.navigation_nodes
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[])
    AND (
      publication_status <> 'published'
      OR public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    )
  );

CREATE POLICY nav_nodes_admin_update ON public.navigation_nodes
  FOR UPDATE TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]))
  WITH CHECK (
    public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[])
    AND (
      publication_status <> 'published'
      OR public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    )
  );

-- Navigation Edges: Public Read (Verified, Published, Open, Pedestrian-Accessible, Connected to Published Nodes)
CREATE POLICY nav_edges_public_read ON public.navigation_edges
  FOR SELECT TO anon, authenticated
  USING (
    publication_status = 'published'
    AND verification_status = 'verified'
    AND is_pedestrian_accessible = true
    AND is_closed = false
    AND EXISTS (
      SELECT 1 FROM public.navigation_nodes fn
      WHERE fn.id = navigation_edges.from_node_id
        AND fn.publication_status = 'published'
        AND fn.verification_status = 'verified'
    )
    AND EXISTS (
      SELECT 1 FROM public.navigation_nodes tn
      WHERE tn.id = navigation_edges.to_node_id
        AND tn.publication_status = 'published'
        AND tn.verification_status = 'verified'
    )
  );

CREATE POLICY nav_edges_admin_read ON public.navigation_edges
  FOR SELECT TO authenticated
  USING (public.is_active_admin());

CREATE POLICY nav_edges_admin_insert ON public.navigation_edges
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[])
    AND (
      publication_status <> 'published'
      OR public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    )
  );

CREATE POLICY nav_edges_admin_update ON public.navigation_edges
  FOR UPDATE TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]))
  WITH CHECK (
    public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[])
    AND (
      publication_status <> 'published'
      OR public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    )
  );

-- Route Closures & Map Revisions
CREATE POLICY route_closures_public_read ON public.route_closures
  FOR SELECT TO anon, authenticated
  USING (is_active = true);

CREATE POLICY route_closures_admin_read ON public.route_closures
  FOR SELECT TO authenticated
  USING (public.is_active_admin());

CREATE POLICY route_closures_admin_write ON public.route_closures
  FOR ALL TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[]))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[]));

CREATE POLICY map_revisions_public_read ON public.map_revisions
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY map_revisions_admin_insert ON public.map_revisions
  FOR INSERT TO authenticated
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[]));
