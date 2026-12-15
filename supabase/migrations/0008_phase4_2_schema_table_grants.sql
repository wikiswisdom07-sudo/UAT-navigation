-- UAT Navigate — Migration 0008: Phase 4.2 Least-Privilege Schema & Table Grants
-- Additive, transactional, and idempotent.
-- Preserves all existing Auth users, admin_memberships rows, data records, Storage buckets, and RLS policies.
-- Repairs PostgreSQL 42501 ("permission denied for table ...") when PostgREST evaluates table privileges before RLS.

BEGIN;

-- 1. Schema USAGE Privileges Required for Supabase Data API (PostgREST) & Column Defaults
GRANT USAGE ON SCHEMA public TO anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'extensions') THEN
    GRANT USAGE ON SCHEMA extensions TO authenticated;
  END IF;
END
$$;

-- 2. Reset Direct Table Privileges for anon & authenticated Before Applying Exact Least-Privilege Grants
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

-- 3. Public-Readable Catalog, Spatial Graph, Closures, Revisions & Published Media Tables
--    anon receives SELECT ONLY (enforced by public RLS policies).
--    authenticated receives minimal per-table SELECT/INSERT/UPDATE/DELETE matching actual app & RLS needs.

GRANT SELECT ON TABLE public.campuses TO anon;
GRANT SELECT, UPDATE ON TABLE public.campuses TO authenticated;

GRANT SELECT ON TABLE public.faculties TO anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.faculties TO authenticated;

GRANT SELECT ON TABLE public.departments TO anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.departments TO authenticated;

GRANT SELECT ON TABLE public.location_categories TO anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.location_categories TO authenticated;

GRANT SELECT ON TABLE public.campus_locations TO anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.campus_locations TO authenticated;

GRANT SELECT ON TABLE public.location_entrances TO anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.location_entrances TO authenticated;

GRANT SELECT ON TABLE public.location_photos TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.location_photos TO authenticated;

GRANT SELECT ON TABLE public.application_settings TO anon;
GRANT SELECT, UPDATE ON TABLE public.application_settings TO authenticated;

GRANT SELECT ON TABLE public.navigation_nodes TO anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.navigation_nodes TO authenticated;

GRANT SELECT ON TABLE public.navigation_edges TO anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.navigation_edges TO authenticated;

GRANT SELECT ON TABLE public.route_closures TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.route_closures TO authenticated;

-- map_revisions is append-only via SECURITY DEFINER RPC publish_campus_navigation_graph(); no direct client writes
GRANT SELECT ON TABLE public.map_revisions TO anon, authenticated;

GRANT SELECT ON TABLE public.site_media_assets TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.site_media_assets TO authenticated;

-- 4. Private Administrator, Audit & Field Survey Tables (Zero anon Access)
--    admin_memberships: SELECT repairs login self-read & super_admin roster read;
--    column-scoped UPDATE (role, is_active) supports super_admin role toggles in AdminSettingsPage
--    and remains strictly gated by memberships_super_admin_update + trg_protect_admin_self_edit.
--    INSERT and DELETE remain revoked from anon & authenticated.
GRANT SELECT, UPDATE (role, is_active) ON TABLE public.admin_memberships TO authenticated;

--    audit_logs: trigger-written via SECURITY DEFINER record_audit_log(); client gets SELECT ONLY.
GRANT SELECT ON TABLE public.audit_logs TO authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE public.survey_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.survey_track_points TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.survey_checkpoints TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.survey_segments TO authenticated;

-- 5. Sequence Safety & Helper Function Execute Hardening
--    All tables use UUID defaults (extensions.gen_random_uuid()); grant USAGE/SELECT on any future public sequences only to authenticated if needed.
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

--    Security helper functions are invoked exclusively inside authenticated RLS policies & RPCs.
REVOKE ALL ON FUNCTION public.is_active_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_admin() TO authenticated;

REVOKE ALL ON FUNCTION public.current_admin_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_admin_role() TO authenticated;

REVOKE ALL ON FUNCTION public.has_admin_role(public.admin_role[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_admin_role(public.admin_role[]) TO authenticated;

REVOKE ALL ON FUNCTION public.publish_campus_navigation_graph(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_campus_navigation_graph(uuid, text, text) TO authenticated;

COMMIT;
