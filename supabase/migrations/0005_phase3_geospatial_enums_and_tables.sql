-- UAT Navigate — Migration 0005: Phase 3 Geospatial Survey, Navigation Graph & Closure Tables
-- Exclusive Backend: Supabase PostgreSQL + PostGIS (SRID 4326)
-- GeoJSON & PostGIS coordinate order: (longitude, latitude)

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'survey_session_status') THEN
    CREATE TYPE public.survey_session_status AS ENUM (
      'draft',
      'recording',
      'paused',
      'completed',
      'awaiting_review',
      'verified',
      'archived'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'gps_quality_class') THEN
    CREATE TYPE public.gps_quality_class AS ENUM (
      'preferred',
      'caution',
      'poor',
      'rejected'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'checkpoint_type') THEN
    CREATE TYPE public.checkpoint_type AS ENUM (
      'building_entrance',
      'facility_stop',
      'road_junction',
      'pedestrian_intersection',
      'path_crossing',
      'stairs',
      'ramp',
      'gate',
      'bridge_crossing',
      'accessibility_obstruction',
      'temporary_closure',
      'landmark'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'navigation_node_type') THEN
    CREATE TYPE public.navigation_node_type AS ENUM (
      'building_entrance',
      'junction',
      'intersection',
      'gate',
      'landmark',
      'crossing'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'path_surface_type') THEN
    CREATE TYPE public.path_surface_type AS ENUM (
      'paved',
      'interlock',
      'concrete',
      'unpaved_earth',
      'gravel',
      'covered_walkway',
      'stairs',
      'ramp',
      'unknown'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'edge_directionality') THEN
    CREATE TYPE public.edge_directionality AS ENUM (
      'bidirectional',
      'forward_only'
    );
  END IF;
END
$$;

-- Extend application_settings with configurable field-survey & navigation parameters
ALTER TABLE public.application_settings
  ADD COLUMN IF NOT EXISTS gps_preferred_max_meters numeric(5, 2) NOT NULL DEFAULT 10.00 CHECK (gps_preferred_max_meters >= 1 AND gps_preferred_max_meters <= 100),
  ADD COLUMN IF NOT EXISTS gps_caution_max_meters numeric(5, 2) NOT NULL DEFAULT 25.00 CHECK (gps_caution_max_meters >= 5 AND gps_caution_max_meters <= 200),
  ADD COLUMN IF NOT EXISTS walking_speed_mps numeric(4, 2) NOT NULL DEFAULT 1.35 CHECK (walking_speed_mps >= 0.4 AND walking_speed_mps <= 3.0),
  ADD COLUMN IF NOT EXISTS network_match_tolerance_meters numeric(5, 2) NOT NULL DEFAULT 35.00 CHECK (network_match_tolerance_meters >= 5 AND network_match_tolerance_meters <= 150),
  ADD COLUMN IF NOT EXISTS arrival_radius_meters numeric(5, 2) NOT NULL DEFAULT 18.00 CHECK (arrival_radius_meters >= 5 AND arrival_radius_meters <= 60);

-- 1. Survey Sessions
CREATE TABLE IF NOT EXISTS public.survey_sessions (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  campus_id uuid NOT NULL REFERENCES public.campuses(id) ON DELETE RESTRICT,
  administrator_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  survey_name text NOT NULL CHECK (char_length(trim(survey_name)) >= 2),
  starting_location_id uuid REFERENCES public.campus_locations(id) ON DELETE SET NULL,
  session_status public.survey_session_status NOT NULL DEFAULT 'draft',
  review_status public.verification_status NOT NULL DEFAULT 'unverified',
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  recorded_distance_meters numeric(10, 2) NOT NULL DEFAULT 0 CHECK (recorded_distance_meters >= 0),
  point_count integer NOT NULL DEFAULT 0 CHECK (point_count >= 0),
  checkpoint_count integer NOT NULL DEFAULT 0 CHECK (checkpoint_count >= 0),
  gap_count integer NOT NULL DEFAULT 0 CHECK (gap_count >= 0),
  quality_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Raw GPS Track Points (private to admins; idempotent deduplication)
CREATE TABLE IF NOT EXISTS public.survey_track_points (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.survey_sessions(id) ON DELETE CASCADE,
  client_point_id text NOT NULL CHECK (char_length(trim(client_point_id)) >= 4),
  sequence_number integer NOT NULL CHECK (sequence_number >= 0),
  latitude double precision NOT NULL CHECK (latitude >= -90 AND latitude <= 90),
  longitude double precision NOT NULL CHECK (longitude >= -180 AND longitude <= 180),
  point_geom extensions.geography(Point, 4326),
  accuracy_meters numeric(7, 2) NOT NULL CHECK (accuracy_meters >= 0),
  altitude_meters double precision,
  speed_mps double precision CHECK (speed_mps IS NULL OR speed_mps >= 0),
  heading_degrees double precision CHECK (heading_degrees IS NULL OR (heading_degrees >= 0 AND heading_degrees <= 360)),
  quality_class public.gps_quality_class NOT NULL DEFAULT 'caution',
  is_excluded boolean NOT NULL DEFAULT false,
  is_gap_marker boolean NOT NULL DEFAULT false,
  flag_reason text,
  recorded_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT survey_track_points_not_null_island CHECK (NOT (latitude = 0 AND longitude = 0)),
  CONSTRAINT survey_track_points_unique_client_id UNIQUE (session_id, client_point_id),
  CONSTRAINT survey_track_points_unique_seq UNIQUE (session_id, sequence_number)
);

-- 3. Survey Checkpoints & Junctions
CREATE TABLE IF NOT EXISTS public.survey_checkpoints (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.survey_sessions(id) ON DELETE CASCADE,
  track_point_id uuid REFERENCES public.survey_track_points(id) ON DELETE SET NULL,
  location_id uuid REFERENCES public.campus_locations(id) ON DELETE SET NULL,
  entrance_id uuid REFERENCES public.location_entrances(id) ON DELETE SET NULL,
  checkpoint_type public.checkpoint_type NOT NULL,
  label text NOT NULL CHECK (char_length(trim(label)) >= 2),
  latitude double precision NOT NULL CHECK (latitude >= -90 AND latitude <= 90),
  longitude double precision NOT NULL CHECK (longitude >= -180 AND longitude <= 180),
  point_geom extensions.geography(Point, 4326),
  accuracy_meters numeric(7, 2) CHECK (accuracy_meters IS NULL OR accuracy_meters >= 0),
  notes text,
  photo_id uuid REFERENCES public.location_photos(id) ON DELETE SET NULL,
  captured_at timestamptz NOT NULL DEFAULT now(),
  verification_status public.verification_status NOT NULL DEFAULT 'unverified',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT survey_checkpoints_not_null_island CHECK (NOT (latitude = 0 AND longitude = 0))
);

-- 4. Processed Survey Segments (separates raw tracks from reviewed route segments)
CREATE TABLE IF NOT EXISTS public.survey_segments (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.survey_sessions(id) ON DELETE CASCADE,
  start_checkpoint_id uuid REFERENCES public.survey_checkpoints(id) ON DELETE SET NULL,
  end_checkpoint_id uuid REFERENCES public.survey_checkpoints(id) ON DELETE SET NULL,
  segment_name text NOT NULL CHECK (char_length(trim(segment_name)) >= 2),
  raw_geojson jsonb NOT NULL,
  processed_geojson jsonb NOT NULL,
  path_geom extensions.geography(LineString, 4326),
  distance_meters numeric(10, 2) NOT NULL DEFAULT 0 CHECK (distance_meters >= 0),
  quality_info jsonb NOT NULL DEFAULT '{}'::jsonb,
  verification_status public.verification_status NOT NULL DEFAULT 'pending_review',
  restrictions text,
  revision_number integer NOT NULL DEFAULT 1 CHECK (revision_number >= 1),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  review_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Pedestrian Navigation Graph Nodes
CREATE TABLE IF NOT EXISTS public.navigation_nodes (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  campus_id uuid NOT NULL REFERENCES public.campuses(id) ON DELETE RESTRICT,
  location_id uuid REFERENCES public.campus_locations(id) ON DELETE SET NULL,
  entrance_id uuid REFERENCES public.location_entrances(id) ON DELETE SET NULL,
  node_type public.navigation_node_type NOT NULL DEFAULT 'junction',
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  latitude double precision NOT NULL CHECK (latitude >= -90 AND latitude <= 90),
  longitude double precision NOT NULL CHECK (longitude >= -180 AND longitude <= 180),
  node_geom extensions.geography(Point, 4326),
  is_step_free boolean NOT NULL DEFAULT true,
  verification_status public.verification_status NOT NULL DEFAULT 'unverified',
  publication_status public.publication_status NOT NULL DEFAULT 'draft',
  source_checkpoint_id uuid REFERENCES public.survey_checkpoints(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT navigation_nodes_not_null_island CHECK (NOT (latitude = 0 AND longitude = 0))
);

-- 6. Pedestrian Navigation Graph Edges
CREATE TABLE IF NOT EXISTS public.navigation_edges (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  campus_id uuid NOT NULL REFERENCES public.campuses(id) ON DELETE RESTRICT,
  from_node_id uuid NOT NULL REFERENCES public.navigation_nodes(id) ON DELETE RESTRICT,
  to_node_id uuid NOT NULL REFERENCES public.navigation_nodes(id) ON DELETE RESTRICT,
  edge_name text,
  path_geojson jsonb NOT NULL,
  path_geom extensions.geography(LineString, 4326),
  distance_meters numeric(10, 2) NOT NULL CHECK (distance_meters > 0),
  estimated_cost_seconds numeric(10, 2) NOT NULL CHECK (estimated_cost_seconds > 0),
  directionality public.edge_directionality NOT NULL DEFAULT 'bidirectional',
  is_pedestrian_accessible boolean NOT NULL DEFAULT true,
  is_step_free boolean NOT NULL DEFAULT true,
  is_covered boolean NOT NULL DEFAULT false,
  surface_type public.path_surface_type NOT NULL DEFAULT 'unknown',
  is_closed boolean NOT NULL DEFAULT false,
  verification_status public.verification_status NOT NULL DEFAULT 'unverified',
  publication_status public.publication_status NOT NULL DEFAULT 'draft',
  source_segment_id uuid REFERENCES public.survey_segments(id) ON DELETE SET NULL,
  revision_number integer NOT NULL DEFAULT 1 CHECK (revision_number >= 1),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT navigation_edges_distinct_endpoints CHECK (from_node_id <> to_node_id)
);

-- 7. Temporary or Permanent Pathway Closures
CREATE TABLE IF NOT EXISTS public.route_closures (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  campus_id uuid NOT NULL REFERENCES public.campuses(id) ON DELETE RESTRICT,
  edge_id uuid NOT NULL REFERENCES public.navigation_edges(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (char_length(trim(reason)) >= 3),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT route_closures_window_check CHECK (ends_at IS NULL OR ends_at > starts_at)
);

-- 8. Versioned Map Publication Revisions
CREATE TABLE IF NOT EXISTS public.map_revisions (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  campus_id uuid NOT NULL REFERENCES public.campuses(id) ON DELETE RESTRICT,
  revision_label text NOT NULL CHECK (char_length(trim(revision_label)) >= 2),
  summary text NOT NULL,
  entity_scope text NOT NULL DEFAULT 'navigation_graph',
  snapshot_meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  published_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at timestamptz NOT NULL DEFAULT now()
);

-- Relational & Spatial Indexes
CREATE INDEX IF NOT EXISTS idx_survey_sessions_admin ON public.survey_sessions (administrator_id, session_status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_survey_sessions_campus ON public.survey_sessions (campus_id, review_status);
CREATE INDEX IF NOT EXISTS idx_track_points_session_seq ON public.survey_track_points (session_id, sequence_number);
CREATE INDEX IF NOT EXISTS idx_track_points_geog ON public.survey_track_points USING GIST (point_geom);
CREATE INDEX IF NOT EXISTS idx_survey_checkpoints_session ON public.survey_checkpoints (session_id, captured_at);
CREATE INDEX IF NOT EXISTS idx_survey_checkpoints_geog ON public.survey_checkpoints USING GIST (point_geom);
CREATE INDEX IF NOT EXISTS idx_survey_segments_session ON public.survey_segments (session_id, verification_status);
CREATE INDEX IF NOT EXISTS idx_survey_segments_geog ON public.survey_segments USING GIST (path_geom);
CREATE INDEX IF NOT EXISTS idx_nav_nodes_campus_pub ON public.navigation_nodes (campus_id, publication_status, verification_status);
CREATE INDEX IF NOT EXISTS idx_nav_nodes_location ON public.navigation_nodes (location_id, entrance_id);
CREATE INDEX IF NOT EXISTS idx_nav_nodes_geog ON public.navigation_nodes USING GIST (node_geom);
CREATE INDEX IF NOT EXISTS idx_nav_edges_campus_pub ON public.navigation_edges (campus_id, publication_status, verification_status, is_closed);
CREATE INDEX IF NOT EXISTS idx_nav_edges_nodes ON public.navigation_edges (from_node_id, to_node_id);
CREATE INDEX IF NOT EXISTS idx_nav_edges_geog ON public.navigation_edges USING GIST (path_geom);
CREATE INDEX IF NOT EXISTS idx_route_closures_active ON public.route_closures (edge_id, is_active);
CREATE INDEX IF NOT EXISTS idx_map_revisions_campus ON public.map_revisions (campus_id, published_at DESC);
