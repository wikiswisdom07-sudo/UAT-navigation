-- UAT Navigate — Migration 0003: Non-Recursive Security Helpers, Triggers, RLS & Authoritative Audit Logs

-- 1. Timestamp & PostGIS Geometry Sync Triggers
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_campus_geography()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'public, extensions'
AS $$
BEGIN
  IF NEW.center_lat IS NOT NULL AND NEW.center_lng IS NOT NULL THEN
    NEW.center_location := extensions.ST_SetSRID(
      extensions.ST_MakePoint(NEW.center_lng, NEW.center_lat),
      4326
    )::extensions.geography;
  ELSE
    NEW.center_location := NULL;
  END IF;

  IF NEW.boundary_geojson IS NOT NULL THEN
    NEW.boundary_geom := extensions.ST_SetSRID(
      extensions.ST_GeomFromGeoJSON(NEW.boundary_geojson::text),
      4326
    )::extensions.geography;
  ELSE
    NEW.boundary_geom := NULL;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_location_geography_and_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'public, extensions'
AS $$
BEGIN
  IF NEW.latitude IS NOT NULL AND NEW.longitude IS NOT NULL THEN
    NEW.location_point := extensions.ST_SetSRID(
      extensions.ST_MakePoint(NEW.longitude, NEW.latitude),
      4326
    )::extensions.geography;
  ELSE
    NEW.location_point := NULL;
  END IF;

  IF NEW.footprint_geojson IS NOT NULL THEN
    NEW.footprint_geom := extensions.ST_SetSRID(
      extensions.ST_GeomFromGeoJSON(NEW.footprint_geojson::text),
      4326
    )::extensions.geography;
  ELSE
    NEW.footprint_geom := NULL;
  END IF;

  -- Enforce publication integrity: location cannot be published without verification and valid coordinate or parent building
  IF NEW.publication_status = 'published' THEN
    IF NEW.verification_status <> 'verified' THEN
      RAISE EXCEPTION 'Location must be verified before publication.';
    END IF;
    IF (NEW.latitude IS NULL OR NEW.longitude IS NULL) AND NEW.parent_location_id IS NULL THEN
      RAISE EXCEPTION 'Location must have verified coordinates or reference a parent building before publication.';
    END IF;
  END IF;

  IF NEW.verification_status = 'verified' AND NEW.last_verified_at IS NULL THEN
    NEW.last_verified_at := now();
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_entrance_geography()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'public, extensions'
AS $$
BEGIN
  NEW.entrance_point := extensions.ST_SetSRID(
    extensions.ST_MakePoint(NEW.longitude, NEW.latitude),
    4326
  )::extensions.geography;
  RETURN NEW;
END;
$$;

-- Apply updated_at triggers
CREATE TRIGGER trg_campuses_updated_at BEFORE UPDATE ON public.campuses FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_faculties_updated_at BEFORE UPDATE ON public.faculties FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_departments_updated_at BEFORE UPDATE ON public.departments FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_categories_updated_at BEFORE UPDATE ON public.location_categories FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_locations_updated_at BEFORE UPDATE ON public.campus_locations FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_entrances_updated_at BEFORE UPDATE ON public.location_entrances FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_photos_updated_at BEFORE UPDATE ON public.location_photos FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_memberships_updated_at BEFORE UPDATE ON public.admin_memberships FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER trg_settings_updated_at BEFORE UPDATE ON public.application_settings FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Apply spatial triggers
CREATE TRIGGER trg_campuses_geog BEFORE INSERT OR UPDATE ON public.campuses FOR EACH ROW EXECUTE FUNCTION public.sync_campus_geography();
CREATE TRIGGER trg_locations_geog_guard BEFORE INSERT OR UPDATE ON public.campus_locations FOR EACH ROW EXECUTE FUNCTION public.sync_location_geography_and_guard();
CREATE TRIGGER trg_entrances_geog BEFORE INSERT OR UPDATE ON public.location_entrances FOR EACH ROW EXECUTE FUNCTION public.sync_entrance_geography();

-- 2. Non-Recursive Database-Backed Admin Authorization Helpers
-- Reads admin_memberships via SECURITY DEFINER so RLS policies on admin_memberships never recurse.
CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_memberships m
    WHERE m.user_id = auth.uid()
      AND m.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.current_admin_role()
RETURNS public.admin_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT m.role
  FROM public.admin_memberships m
  WHERE m.user_id = auth.uid()
    AND m.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.has_admin_role(allowed_roles public.admin_role[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_memberships m
    WHERE m.user_id = auth.uid()
      AND m.is_active = true
      AND m.role = ANY(allowed_roles)
  );
$$;

REVOKE ALL ON FUNCTION public.is_active_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_admin() TO authenticated, anon;

REVOKE ALL ON FUNCTION public.current_admin_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_admin_role() TO authenticated, anon;

REVOKE ALL ON FUNCTION public.has_admin_role(public.admin_role[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_admin_role(public.admin_role[]) TO authenticated;

-- Prevent self-role escalation or self-deactivation even by super_admin via accidental client updates
CREATE OR REPLACE FUNCTION public.protect_admin_membership_self_edit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.user_id = auth.uid() THEN
    IF NEW.role IS DISTINCT FROM OLD.role OR NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      RAISE EXCEPTION 'Administrators cannot modify their own role or activation status.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_protect_admin_self_edit
  BEFORE UPDATE ON public.admin_memberships
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_admin_membership_self_edit();

-- 3. Authoritative Audit Logging Triggers (Server-Side Only)
CREATE OR REPLACE FUNCTION public.record_audit_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_entity_id text;
  v_action text;
  v_details jsonb := '{}'::jsonb;
BEGIN
  IF v_actor_id IS NOT NULL THEN
    SELECT u.email INTO v_actor_email FROM auth.users u WHERE u.id = v_actor_id;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_entity_id := NEW.id::text;
    v_action := TG_TABLE_NAME || '.created';
    v_details := jsonb_build_object('op', 'INSERT');
  ELSIF TG_OP = 'UPDATE' THEN
    v_entity_id := NEW.id::text;
    v_action := TG_TABLE_NAME || '.updated';
    IF TG_TABLE_NAME = 'campus_locations' THEN
      IF OLD.publication_status IS DISTINCT FROM NEW.publication_status THEN
        v_action := 'campus_locations.publication_' || NEW.publication_status::text;
      ELSIF OLD.verification_status IS DISTINCT FROM NEW.verification_status THEN
        v_action := 'campus_locations.verification_' || NEW.verification_status::text;
      ELSIF OLD.latitude IS DISTINCT FROM NEW.latitude OR OLD.longitude IS DISTINCT FROM NEW.longitude THEN
        v_action := 'campus_locations.coordinates_updated';
      END IF;
      v_details := jsonb_build_object(
        'name', NEW.name,
        'publication_status', NEW.publication_status,
        'verification_status', NEW.verification_status
      );
    ELSIF TG_TABLE_NAME = 'admin_memberships' THEN
      IF OLD.role IS DISTINCT FROM NEW.role THEN
        v_action := 'admin_memberships.role_changed';
      END IF;
      v_details := jsonb_build_object('target_email', NEW.email, 'role', NEW.role, 'is_active', NEW.is_active);
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    v_entity_id := OLD.id::text;
    v_action := TG_TABLE_NAME || '.deleted';
    v_details := jsonb_build_object('op', 'DELETE');
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_email, action, entity_type, entity_id, details)
  VALUES (v_actor_id, v_actor_email, v_action, TG_TABLE_NAME, v_entity_id, v_details);

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER audit_campuses AFTER INSERT OR UPDATE OR DELETE ON public.campuses FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER audit_faculties AFTER INSERT OR UPDATE OR DELETE ON public.faculties FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER audit_departments AFTER INSERT OR UPDATE OR DELETE ON public.departments FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER audit_categories AFTER INSERT OR UPDATE OR DELETE ON public.location_categories FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER audit_locations AFTER INSERT OR UPDATE OR DELETE ON public.campus_locations FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER audit_entrances AFTER INSERT OR UPDATE OR DELETE ON public.location_entrances FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER audit_photos AFTER INSERT OR UPDATE OR DELETE ON public.location_photos FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER audit_memberships AFTER INSERT OR UPDATE OR DELETE ON public.admin_memberships FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();
CREATE TRIGGER audit_settings AFTER UPDATE ON public.application_settings FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();

-- 4. Enable Row Level Security on ALL Application Tables
ALTER TABLE public.campuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.faculties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.location_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campus_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.location_entrances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.location_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_settings ENABLE ROW LEVEL SECURITY;

-- Public Read Policies (Published & Verified Only)
CREATE POLICY campuses_public_read ON public.campuses
  FOR SELECT TO anon, authenticated
  USING (publication_status = 'published');

CREATE POLICY faculties_public_read ON public.faculties
  FOR SELECT TO anon, authenticated
  USING (publication_status = 'published');

CREATE POLICY departments_public_read ON public.departments
  FOR SELECT TO anon, authenticated
  USING (publication_status = 'published');

CREATE POLICY categories_public_read ON public.location_categories
  FOR SELECT TO anon, authenticated
  USING (is_active = true);

CREATE POLICY locations_public_read ON public.campus_locations
  FOR SELECT TO anon, authenticated
  USING (publication_status = 'published' AND verification_status = 'verified');

CREATE POLICY entrances_public_read ON public.location_entrances
  FOR SELECT TO anon, authenticated
  USING (
    access_type = 'public'
    AND verification_status = 'verified'
    AND EXISTS (
      SELECT 1 FROM public.campus_locations l
      WHERE l.id = location_entrances.location_id
        AND l.publication_status = 'published'
        AND l.verification_status = 'verified'
    )
  );

CREATE POLICY photos_public_read ON public.location_photos
  FOR SELECT TO anon, authenticated
  USING (
    publication_status = 'published'
    AND storage_bucket = 'campus-photos-published'
    AND EXISTS (
      SELECT 1 FROM public.campus_locations l
      WHERE l.id = location_photos.location_id
        AND l.publication_status = 'published'
        AND l.verification_status = 'verified'
    )
  );

CREATE POLICY settings_public_read ON public.application_settings
  FOR SELECT TO anon, authenticated
  USING (id = 1);

-- Admin Read Policies (Active Authorized Members Only)
CREATE POLICY campuses_admin_read ON public.campuses FOR SELECT TO authenticated USING (public.is_active_admin());
CREATE POLICY faculties_admin_read ON public.faculties FOR SELECT TO authenticated USING (public.is_active_admin());
CREATE POLICY departments_admin_read ON public.departments FOR SELECT TO authenticated USING (public.is_active_admin());
CREATE POLICY categories_admin_read ON public.location_categories FOR SELECT TO authenticated USING (public.is_active_admin());
CREATE POLICY locations_admin_read ON public.campus_locations FOR SELECT TO authenticated USING (public.is_active_admin());
CREATE POLICY entrances_admin_read ON public.location_entrances FOR SELECT TO authenticated USING (public.is_active_admin());
CREATE POLICY photos_admin_read ON public.location_photos FOR SELECT TO authenticated USING (public.is_active_admin());
CREATE POLICY audit_logs_admin_read ON public.audit_logs FOR SELECT TO authenticated USING (public.is_active_admin());

-- Admin Membership Policies (Self-read + Super Admin Manage)
CREATE POLICY memberships_self_read ON public.admin_memberships
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY memberships_super_admin_read ON public.admin_memberships
  FOR SELECT TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin']::public.admin_role[]));

CREATE POLICY memberships_super_admin_insert ON public.admin_memberships
  FOR INSERT TO authenticated
  WITH CHECK (public.has_admin_role(ARRAY['super_admin']::public.admin_role[]));

CREATE POLICY memberships_super_admin_update ON public.admin_memberships
  FOR UPDATE TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin']::public.admin_role[]))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin']::public.admin_role[]));

-- Admin Write Policies by Role
CREATE POLICY campuses_admin_write ON public.campuses
  FOR ALL TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin']::public.admin_role[]))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin']::public.admin_role[]));

CREATE POLICY faculties_admin_insert ON public.faculties
  FOR INSERT TO authenticated
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]));

CREATE POLICY faculties_admin_update ON public.faculties
  FOR UPDATE TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]));

CREATE POLICY departments_admin_insert ON public.departments
  FOR INSERT TO authenticated
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]));

CREATE POLICY departments_admin_update ON public.departments
  FOR UPDATE TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]));

CREATE POLICY categories_admin_manage ON public.location_categories
  FOR ALL TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[]))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[]));

-- Campus Locations: Mappers can insert/update drafts; Reviewers & Super Admins can verify & publish
CREATE POLICY locations_mapper_insert ON public.campus_locations
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[])
    AND (
      publication_status <> 'published'
      OR public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    )
  );

CREATE POLICY locations_admin_update ON public.campus_locations
  FOR UPDATE TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]))
  WITH CHECK (
    public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[])
    AND (
      publication_status <> 'published'
      OR public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    )
  );

CREATE POLICY entrances_admin_insert ON public.location_entrances
  FOR INSERT TO authenticated
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]));

CREATE POLICY entrances_admin_update ON public.location_entrances
  FOR UPDATE TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]));

CREATE POLICY photos_admin_insert ON public.location_photos
  FOR INSERT TO authenticated
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]));

CREATE POLICY photos_admin_update ON public.location_photos
  FOR UPDATE TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'campus_mapper', 'reviewer']::public.admin_role[]));

CREATE POLICY photos_admin_delete ON public.location_photos
  FOR DELETE TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'reviewer', 'campus_mapper']::public.admin_role[]));

CREATE POLICY settings_super_admin_update ON public.application_settings
  FOR UPDATE TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin']::public.admin_role[]))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin']::public.admin_role[]));
