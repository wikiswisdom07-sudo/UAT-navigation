-- UAT Navigate — Migration 0011: Phase 8A Geographical Coverage Boundaries & Google Places Community Curation
-- Additive, transactional, and idempotent.
-- Preserves all existing Auth users, admin_memberships, faculties, departments, locations, photos, surveys, and navigation records.
-- Does NOT store scraped Google photos, reviews, ratings, opening hours, or copyrighted Google geometry.

BEGIN;

-- 1. Phase 8A Enums (Additive, safe if already present)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'coverage_area_scope') THEN
    CREATE TYPE public.coverage_area_scope AS ENUM ('campus', 'community');
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'boundary_lifecycle_status') THEN
    CREATE TYPE public.boundary_lifecycle_status AS ENUM ('draft', 'verified', 'published', 'archived');
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'community_curation_status') THEN
    CREATE TYPE public.community_curation_status AS ENUM ('none', 'featured', 'hidden');
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'community_accuracy_flag') THEN
    CREATE TYPE public.community_accuracy_flag AS ENUM ('none', 'inaccurate', 'outdated', 'outside_boundary', 'closed');
  END IF;
END
$$;

-- 2. Extend campus_locations cleanly with coverage_scope ('campus' vs 'community') and optional google_place_id link
ALTER TABLE public.campus_locations
  ADD COLUMN IF NOT EXISTS coverage_scope public.coverage_area_scope NOT NULL DEFAULT 'campus';

ALTER TABLE public.campus_locations
  ADD COLUMN IF NOT EXISTS google_place_id text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_campus_locations_google_place_id_unique
  ON public.campus_locations (campus_id, google_place_id)
  WHERE google_place_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_campus_locations_coverage_scope
  ON public.campus_locations (campus_id, coverage_scope);

-- 3. Extend application_settings with explicit community discovery toggle (safe default: true; still requires valid published community boundary)
ALTER TABLE public.application_settings
  ADD COLUMN IF NOT EXISTS community_discovery_enabled boolean NOT NULL DEFAULT true;

-- 4. Versioned Coverage Boundaries Table (UAT Campus primary area + Toru-Orua Community operational area)
CREATE TABLE IF NOT EXISTS public.coverage_boundaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id uuid NOT NULL REFERENCES public.campuses(id) ON DELETE CASCADE,
  area_scope public.coverage_area_scope NOT NULL,
  boundary_name text NOT NULL,
  description text,
  is_official_admin_boundary boolean NOT NULL DEFAULT false,
  boundary_geojson jsonb NOT NULL,
  boundary_geom extensions.geography(Polygon, 4326),
  status public.boundary_lifecycle_status NOT NULL DEFAULT 'draft',
  is_discovery_enabled boolean NOT NULL DEFAULT false,
  version_number integer NOT NULL DEFAULT 1 CHECK (version_number >= 1),
  verification_notes text,
  verified_by uuid REFERENCES auth.users(id),
  verified_at timestamptz,
  published_by uuid REFERENCES auth.users(id),
  published_at timestamptz,
  created_by uuid REFERENCES auth.users(id),
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT coverage_boundaries_community_not_official_chk CHECK (
    area_scope <> 'community' OR is_official_admin_boundary = false
  )
);

-- Only one published boundary per (campus_id, area_scope) at any time; prior published snapshots remain archived for instant rollback
CREATE UNIQUE INDEX IF NOT EXISTS idx_coverage_boundaries_one_published_per_scope
  ON public.coverage_boundaries (campus_id, area_scope)
  WHERE status = 'published';

CREATE INDEX IF NOT EXISTS idx_coverage_boundaries_scope_status
  ON public.coverage_boundaries (campus_id, area_scope, status, version_number DESC);

CREATE INDEX IF NOT EXISTS idx_coverage_boundaries_geom_gist
  ON public.coverage_boundaries USING GIST (boundary_geom);

-- 5. PostGIS Validation & Lifecycle Guard Trigger for coverage_boundaries
CREATE OR REPLACE FUNCTION public.sync_coverage_boundary_geography_and_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'public, extensions'
AS $$
DECLARE
  v_raw_geom_json text;
  v_geom extensions.geometry;
  v_area_sq_meters double precision;
BEGIN
  IF NEW.boundary_geojson IS NULL THEN
    RAISE EXCEPTION 'boundary_geojson is required.';
  END IF;

  -- Accept either GeoJSON Polygon or Feature wrapping a Polygon
  IF jsonb_typeof(NEW.boundary_geojson) = 'object' AND (NEW.boundary_geojson ->> 'type') = 'Feature' THEN
    v_raw_geom_json := (NEW.boundary_geojson -> 'geometry')::text;
  ELSE
    v_raw_geom_json := NEW.boundary_geojson::text;
  END IF;

  IF v_raw_geom_json IS NULL OR v_raw_geom_json = 'null' THEN
    RAISE EXCEPTION 'boundary_geojson must contain a valid GeoJSON Polygon.';
  END IF;

  v_geom := extensions.ST_SetSRID(
    extensions.ST_GeomFromGeoJSON(v_raw_geom_json),
    4326
  );

  IF v_geom IS NULL OR extensions.GeometryType(v_geom) <> 'POLYGON' THEN
    RAISE EXCEPTION 'boundary_geojson must be a GeoJSON Polygon.';
  END IF;

  IF NOT extensions.ST_IsValid(v_geom) THEN
    RAISE EXCEPTION 'Boundary polygon is invalid or self-intersecting (%).', extensions.ST_IsValidReason(v_geom);
  END IF;

  IF extensions.ST_NPoints(v_geom) < 4 THEN
    RAISE EXCEPTION 'Boundary polygon must have at least 3 distinct vertices (4 ring points).';
  END IF;

  v_area_sq_meters := extensions.ST_Area(v_geom::extensions.geography);
  IF v_area_sq_meters < 100.0 THEN
    RAISE EXCEPTION 'Boundary polygon encloses less than 100 square metres and cannot be saved.';
  END IF;

  NEW.boundary_geom := v_geom::extensions.geography;

  IF NEW.status IN ('verified', 'published') AND NEW.verified_at IS NULL THEN
    NEW.verified_at := now();
    IF NEW.verified_by IS NULL THEN
      NEW.verified_by := auth.uid();
    END IF;
  END IF;

  IF NEW.status = 'published' THEN
    IF NEW.verified_at IS NULL THEN
      RAISE EXCEPTION 'Coverage boundary must be verified before publication.';
    END IF;
    IF NEW.published_at IS NULL THEN
      NEW.published_at := now();
    END IF;
    IF NEW.published_by IS NULL THEN
      NEW.published_by := auth.uid();
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_coverage_boundaries_updated_at ON public.coverage_boundaries;
CREATE TRIGGER trg_coverage_boundaries_updated_at
  BEFORE UPDATE ON public.coverage_boundaries
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_coverage_boundaries_geog_guard ON public.coverage_boundaries;
CREATE TRIGGER trg_coverage_boundaries_geog_guard
  BEFORE INSERT OR UPDATE ON public.coverage_boundaries
  FOR EACH ROW EXECUTE FUNCTION public.sync_coverage_boundary_geography_and_guard();

DROP TRIGGER IF EXISTS audit_coverage_boundaries ON public.coverage_boundaries;
CREATE TRIGGER audit_coverage_boundaries
  AFTER INSERT OR UPDATE OR DELETE ON public.coverage_boundaries
  FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();

-- Seed UAT Campus primary coverage boundary row from existing campuses.boundary_geojson if available & valid (non-destructive)
INSERT INTO public.coverage_boundaries (
  campus_id,
  area_scope,
  boundary_name,
  description,
  is_official_admin_boundary,
  boundary_geojson,
  status,
  is_discovery_enabled,
  version_number,
  verified_at,
  published_at
)
SELECT
  c.id,
  'campus'::public.coverage_area_scope,
  c.name || ' Primary Boundary',
  'Primary campus boundary synced from campus record.',
  false,
  c.boundary_geojson,
  'published'::public.boundary_lifecycle_status,
  true,
  1,
  now(),
  now()
FROM public.campuses c
WHERE c.boundary_geojson IS NOT NULL
  AND extensions.GeometryType(extensions.ST_GeomFromGeoJSON(c.boundary_geojson::text)) = 'POLYGON'
  AND extensions.ST_IsValid(extensions.ST_GeomFromGeoJSON(c.boundary_geojson::text))
  AND extensions.ST_Area(extensions.ST_GeomFromGeoJSON(c.boundary_geojson::text)::extensions.geography) >= 100.0
  AND NOT EXISTS (
    SELECT 1 FROM public.coverage_boundaries cb
    WHERE cb.campus_id = c.id AND cb.area_scope = 'campus'
  );

-- 6. Community Place Curations Table (ToS-Compliant: stores ONLY Google place_id + admin moderation metadata)
CREATE TABLE IF NOT EXISTS public.community_place_curations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id uuid NOT NULL REFERENCES public.campuses(id) ON DELETE CASCADE,
  google_place_id text NOT NULL,
  display_label text,
  curation_status public.community_curation_status NOT NULL DEFAULT 'none',
  is_verified_by_uat boolean NOT NULL DEFAULT false,
  admin_notes text,
  accuracy_flag public.community_accuracy_flag NOT NULL DEFAULT 'none',
  flag_details text,
  duplicate_campus_location_id uuid REFERENCES public.campus_locations(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT community_place_curations_unique_place UNIQUE (campus_id, google_place_id)
);

CREATE INDEX IF NOT EXISTS idx_community_place_curations_campus_status
  ON public.community_place_curations (campus_id, curation_status, is_verified_by_uat);

DROP TRIGGER IF EXISTS trg_community_place_curations_updated_at ON public.community_place_curations;
CREATE TRIGGER trg_community_place_curations_updated_at
  BEFORE UPDATE ON public.community_place_curations
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS audit_community_place_curations ON public.community_place_curations;
CREATE TRIGGER audit_community_place_curations
  AFTER INSERT OR UPDATE OR DELETE ON public.community_place_curations
  FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();

-- 7. Transactional Boundary Lifecycle RPCs (Reviewer / Super Admin Only)
CREATE OR REPLACE FUNCTION public.publish_coverage_boundary(
  p_boundary_id uuid,
  p_enable_discovery boolean DEFAULT true
)
RETURNS public.coverage_boundaries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public, extensions'
AS $$
DECLARE
  v_target public.coverage_boundaries%ROWTYPE;
  v_result public.coverage_boundaries%ROWTYPE;
BEGIN
  IF NOT public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[]) THEN
    RAISE EXCEPTION 'Only Reviewers or Super Administrators may publish coverage boundaries.';
  END IF;

  SELECT *
  INTO v_target
  FROM public.coverage_boundaries
  WHERE id = p_boundary_id
  FOR UPDATE;

  IF v_target.id IS NULL THEN
    RAISE EXCEPTION 'Target coverage boundary does not exist.';
  END IF;

  -- Archive currently published boundary for this campus & scope (preserves instant rollback history)
  UPDATE public.coverage_boundaries
  SET
    status = 'archived',
    is_discovery_enabled = false,
    updated_by = auth.uid()
  WHERE campus_id = v_target.campus_id
    AND area_scope = v_target.area_scope
    AND status = 'published'
    AND id <> v_target.id;

  -- Publish target boundary (PostGIS trigger validates polygon integrity & verification status)
  UPDATE public.coverage_boundaries
  SET
    status = 'published',
    is_discovery_enabled = p_enable_discovery,
    verified_by = coalesce(verified_by, auth.uid()),
    verified_at = coalesce(verified_at, now()),
    published_by = auth.uid(),
    published_at = now(),
    updated_by = auth.uid()
  WHERE id = v_target.id
  RETURNING * INTO v_result;

  -- Keep campuses.boundary_geojson synced when campus primary boundary is published
  IF v_result.area_scope = 'campus' THEN
    UPDATE public.campuses
    SET boundary_geojson = v_result.boundary_geojson
    WHERE id = v_result.campus_id;
  END IF;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_last_valid_coverage_boundary(
  p_campus_id uuid,
  p_area_scope public.coverage_area_scope
)
RETURNS public.coverage_boundaries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public, extensions'
AS $$
DECLARE
  v_candidate public.coverage_boundaries%ROWTYPE;
  v_result public.coverage_boundaries%ROWTYPE;
BEGIN
  IF NOT public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[]) THEN
    RAISE EXCEPTION 'Only Reviewers or Super Administrators may restore a previous coverage boundary.';
  END IF;

  SELECT *
  INTO v_candidate
  FROM public.coverage_boundaries
  WHERE campus_id = p_campus_id
    AND area_scope = p_area_scope
    AND status IN ('archived', 'verified')
    AND verified_at IS NOT NULL
    AND boundary_geom IS NOT NULL
  ORDER BY published_at DESC NULLS LAST, verified_at DESC, version_number DESC
  LIMIT 1
  FOR UPDATE;

  IF v_candidate.id IS NULL THEN
    RAISE EXCEPTION 'No previously verified or published % boundary snapshot is available to restore.', p_area_scope;
  END IF;

  UPDATE public.coverage_boundaries
  SET
    status = 'archived',
    is_discovery_enabled = false,
    updated_by = auth.uid()
  WHERE campus_id = p_campus_id
    AND area_scope = p_area_scope
    AND status = 'published'
    AND id <> v_candidate.id;

  UPDATE public.coverage_boundaries
  SET
    status = 'published',
    is_discovery_enabled = CASE WHEN p_area_scope = 'community' THEN true ELSE v_candidate.is_discovery_enabled END,
    published_by = auth.uid(),
    published_at = now(),
    updated_by = auth.uid()
  WHERE id = v_candidate.id
  RETURNING * INTO v_result;

  IF v_result.area_scope = 'campus' THEN
    UPDATE public.campuses
    SET boundary_geojson = v_result.boundary_geojson
    WHERE id = v_result.campus_id;
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.publish_coverage_boundary(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_coverage_boundary(uuid, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.restore_last_valid_coverage_boundary(uuid, public.coverage_area_scope) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_last_valid_coverage_boundary(uuid, public.coverage_area_scope) TO authenticated;

-- 8. Row Level Security & Least-Privilege Table Grants
ALTER TABLE public.coverage_boundaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_place_curations ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.coverage_boundaries TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.coverage_boundaries TO authenticated;

GRANT SELECT ON public.community_place_curations TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.community_place_curations TO authenticated;

-- Coverage Boundaries RLS Policies
DROP POLICY IF EXISTS coverage_boundaries_public_read ON public.coverage_boundaries;
CREATE POLICY coverage_boundaries_public_read ON public.coverage_boundaries
  FOR SELECT TO anon, authenticated
  USING (
    status = 'published'
    AND (
      area_scope = 'campus'
      OR (area_scope = 'community' AND is_discovery_enabled = true)
    )
  );

DROP POLICY IF EXISTS coverage_boundaries_admin_read ON public.coverage_boundaries;
CREATE POLICY coverage_boundaries_admin_read ON public.coverage_boundaries
  FOR SELECT TO authenticated
  USING (public.is_active_admin());

DROP POLICY IF EXISTS coverage_boundaries_admin_insert ON public.coverage_boundaries;
CREATE POLICY coverage_boundaries_admin_insert ON public.coverage_boundaries
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    AND status <> 'published'
  );

DROP POLICY IF EXISTS coverage_boundaries_admin_update ON public.coverage_boundaries;
CREATE POLICY coverage_boundaries_admin_update ON public.coverage_boundaries
  FOR UPDATE TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[]))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[]));

DROP POLICY IF EXISTS coverage_boundaries_admin_delete ON public.coverage_boundaries;
CREATE POLICY coverage_boundaries_admin_delete ON public.coverage_boundaries
  FOR DELETE TO authenticated
  USING (
    public.has_admin_role(ARRAY['super_admin']::public.admin_role[])
    AND status IN ('draft', 'archived')
  );

-- Community Place Curations RLS Policies
DROP POLICY IF EXISTS community_curations_public_read ON public.community_place_curations;
CREATE POLICY community_curations_public_read ON public.community_place_curations
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.coverage_boundaries cb
      WHERE cb.campus_id = community_place_curations.campus_id
        AND cb.area_scope = 'community'
        AND cb.status = 'published'
        AND cb.is_discovery_enabled = true
    )
  );

DROP POLICY IF EXISTS community_curations_admin_read ON public.community_place_curations;
CREATE POLICY community_curations_admin_read ON public.community_place_curations
  FOR SELECT TO authenticated
  USING (public.is_active_admin());

DROP POLICY IF EXISTS community_curations_admin_write ON public.community_place_curations;
CREATE POLICY community_curations_admin_write ON public.community_place_curations
  FOR ALL TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[]))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[]));

COMMIT;
