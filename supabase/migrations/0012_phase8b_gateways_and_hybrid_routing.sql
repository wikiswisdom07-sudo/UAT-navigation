-- UAT Navigate — Migration 0012: Phase 8B Campus Gateways & Hybrid Pedestrian Navigation Readiness
-- Additive, transactional, and idempotent.
-- Preserves all existing Auth users, admin_memberships, faculties, departments, locations, photos,
-- surveys, coverage_boundaries, community_place_curations, and navigation graph records.
-- Does NOT store Google route polylines, step instructions, or travel durations in Supabase.

BEGIN;

-- 1. Phase 8B Enums (Additive, safe if already present)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'gateway_kind') THEN
    CREATE TYPE public.gateway_kind AS ENUM (
      'main_gate',
      'pedestrian_gate',
      'entrance_exit',
      'community_connector'
    );
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'gateway_operational_status') THEN
    CREATE TYPE public.gateway_operational_status AS ENUM (
      'open',
      'restricted',
      'closed',
      'maintenance'
    );
  END IF;
END
$$;

-- 2. Verified Campus Gateways & Community Connectors Table
-- Connects the verified internal UAT pedestrian graph (`navigation_nodes`) cleanly to the
-- Toru-Orua external road/pedestrian network without mutating or overwriting UAT graph edges.
CREATE TABLE IF NOT EXISTS public.campus_gateways (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id uuid NOT NULL REFERENCES public.campuses(id) ON DELETE CASCADE,
  location_id uuid REFERENCES public.campus_locations(id) ON DELETE SET NULL,
  node_id uuid NOT NULL REFERENCES public.navigation_nodes(id) ON DELETE RESTRICT,
  name text NOT NULL,
  slug text NOT NULL,
  gateway_kind public.gateway_kind NOT NULL DEFAULT 'pedestrian_gate',
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  gateway_geom extensions.geography(Point, 4326),
  external_access_lat double precision,
  external_access_lng double precision,
  external_access_geom extensions.geography(Point, 4326),
  is_step_free boolean NOT NULL DEFAULT true,
  is_accessible boolean NOT NULL DEFAULT true,
  accessibility_notes text,
  operational_status public.gateway_operational_status NOT NULL DEFAULT 'open',
  verification_status public.verification_status NOT NULL DEFAULT 'pending_review',
  publication_status public.publication_status NOT NULL DEFAULT 'draft',
  is_enabled boolean NOT NULL DEFAULT true,
  photo_url text,
  admin_notes text,
  verified_by uuid REFERENCES auth.users(id),
  verified_at timestamptz,
  published_by uuid REFERENCES auth.users(id),
  published_at timestamptz,
  created_by uuid REFERENCES auth.users(id),
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT campus_gateways_unique_slug UNIQUE (campus_id, slug),
  CONSTRAINT campus_gateways_external_pair_chk CHECK (
    (external_access_lat IS NULL AND external_access_lng IS NULL)
    OR (external_access_lat IS NOT NULL AND external_access_lng IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_campus_gateways_public_lookup
  ON public.campus_gateways (campus_id, publication_status, verification_status, is_enabled, operational_status);

CREATE INDEX IF NOT EXISTS idx_campus_gateways_node_id
  ON public.campus_gateways (node_id);

CREATE INDEX IF NOT EXISTS idx_campus_gateways_geom_gist
  ON public.campus_gateways USING GIST (gateway_geom);

-- 3. Coordinate Validation, Geography Sync & Publication Guard Trigger
CREATE OR REPLACE FUNCTION public.sync_campus_gateway_geography_and_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'public, extensions'
AS $$
DECLARE
  v_node public.navigation_nodes%ROWTYPE;
BEGIN
  IF trim(coalesce(NEW.name, '')) = '' THEN
    RAISE EXCEPTION 'Gateway name is required.';
  END IF;

  IF trim(coalesce(NEW.slug, '')) = '' THEN
    RAISE EXCEPTION 'Gateway slug is required.';
  END IF;

  IF NEW.latitude IS NULL OR NEW.longitude IS NULL
     OR NEW.latitude < -90 OR NEW.latitude > 90
     OR NEW.longitude < -180 OR NEW.longitude > 180
     OR (abs(NEW.latitude) < 1e-6 AND abs(NEW.longitude) < 1e-6) THEN
    RAISE EXCEPTION 'Gateway latitude and longitude must be valid WGS84 coordinates (and never 0, 0).';
  END IF;

  NEW.gateway_geom := extensions.ST_SetSRID(
    extensions.ST_MakePoint(NEW.longitude, NEW.latitude),
    4326
  )::extensions.geography;

  IF NEW.external_access_lat IS NOT NULL OR NEW.external_access_lng IS NOT NULL THEN
    IF NEW.external_access_lat IS NULL OR NEW.external_access_lng IS NULL
       OR NEW.external_access_lat < -90 OR NEW.external_access_lat > 90
       OR NEW.external_access_lng < -180 OR NEW.external_access_lng > 180
       OR (abs(NEW.external_access_lat) < 1e-6 AND abs(NEW.external_access_lng) < 1e-6) THEN
      RAISE EXCEPTION 'External access point coordinates must be valid WGS84 coordinates (and never 0, 0).';
    END IF;

    NEW.external_access_geom := extensions.ST_SetSRID(
      extensions.ST_MakePoint(NEW.external_access_lng, NEW.external_access_lat),
      4326
    )::extensions.geography;
  ELSE
    NEW.external_access_geom := NULL;
  END IF;

  SELECT *
  INTO v_node
  FROM public.navigation_nodes
  WHERE id = NEW.node_id;

  IF v_node.id IS NULL THEN
    RAISE EXCEPTION 'Gateway must link to an existing campus navigation node.';
  END IF;

  IF v_node.campus_id <> NEW.campus_id THEN
    RAISE EXCEPTION 'Gateway campus_id must match its linked navigation node campus_id.';
  END IF;

  IF NEW.verification_status = 'verified' AND NEW.verified_at IS NULL THEN
    NEW.verified_at := now();
    IF NEW.verified_by IS NULL THEN
      NEW.verified_by := auth.uid();
    END IF;
  END IF;

  IF NEW.publication_status = 'published' THEN
    IF NEW.verification_status <> 'verified' THEN
      RAISE EXCEPTION 'Campus gateway must be verified before it can be published.';
    END IF;
    IF v_node.verification_status <> 'verified' OR v_node.publication_status <> 'published' THEN
      RAISE EXCEPTION 'Linked pedestrian graph node must be verified and published before publishing this gateway.';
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

DROP TRIGGER IF EXISTS trg_campus_gateways_updated_at ON public.campus_gateways;
CREATE TRIGGER trg_campus_gateways_updated_at
  BEFORE UPDATE ON public.campus_gateways
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_campus_gateways_geog_guard ON public.campus_gateways;
CREATE TRIGGER trg_campus_gateways_geog_guard
  BEFORE INSERT OR UPDATE ON public.campus_gateways
  FOR EACH ROW EXECUTE FUNCTION public.sync_campus_gateway_geography_and_guard();

DROP TRIGGER IF EXISTS audit_campus_gateways ON public.campus_gateways;
CREATE TRIGGER audit_campus_gateways
  AFTER INSERT OR UPDATE OR DELETE ON public.campus_gateways
  FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();

-- 4. Row Level Security & Least-Privilege Table Grants
ALTER TABLE public.campus_gateways ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.campus_gateways TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.campus_gateways TO authenticated;

DROP POLICY IF EXISTS campus_gateways_public_read ON public.campus_gateways;
CREATE POLICY campus_gateways_public_read ON public.campus_gateways
  FOR SELECT TO anon, authenticated
  USING (
    publication_status = 'published'
    AND verification_status = 'verified'
    AND is_enabled = true
  );

DROP POLICY IF EXISTS campus_gateways_admin_read ON public.campus_gateways;
CREATE POLICY campus_gateways_admin_read ON public.campus_gateways
  FOR SELECT TO authenticated
  USING (public.is_active_admin());

DROP POLICY IF EXISTS campus_gateways_admin_insert ON public.campus_gateways;
CREATE POLICY campus_gateways_admin_insert ON public.campus_gateways
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_admin_role(ARRAY['super_admin', 'reviewer', 'campus_mapper']::public.admin_role[])
    AND publication_status <> 'published'
  );

DROP POLICY IF EXISTS campus_gateways_admin_update ON public.campus_gateways;
CREATE POLICY campus_gateways_admin_update ON public.campus_gateways
  FOR UPDATE TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (
    CASE
      WHEN publication_status = 'published' OR verification_status = 'verified'
        THEN public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
      ELSE public.has_admin_role(ARRAY['super_admin', 'reviewer', 'campus_mapper']::public.admin_role[])
    END
  );

DROP POLICY IF EXISTS campus_gateways_admin_delete ON public.campus_gateways;
CREATE POLICY campus_gateways_admin_delete ON public.campus_gateways
  FOR DELETE TO authenticated
  USING (
    public.has_admin_role(ARRAY['super_admin']::public.admin_role[])
    AND publication_status IN ('draft', 'archived')
  );

COMMIT;
