-- UAT Navigate — Migration 0007: Phase 4 Security Hardening & Landing Page Media Registry
-- Additive and idempotent. Does not drop existing tables or records.

-- 1. Enforce case-insensitive email uniqueness on admin_memberships when duplicates do not already exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'idx_admin_memberships_email_lower'
  ) THEN
    IF NOT EXISTS (
      SELECT lower(email)
      FROM public.admin_memberships
      GROUP BY lower(email)
      HAVING count(*) > 1
    ) THEN
      CREATE UNIQUE INDEX idx_admin_memberships_email_lower
        ON public.admin_memberships (lower(email));
    END IF;
  END IF;
END
$$;

-- 2. Harden location_photos RLS: campus_mapper cannot publish directly or modify/delete published photos
DROP POLICY IF EXISTS photos_admin_insert ON public.location_photos;
CREATE POLICY photos_admin_insert ON public.location_photos
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    OR (
      public.has_admin_role(ARRAY['campus_mapper']::public.admin_role[])
      AND publication_status <> 'published'
      AND storage_bucket = 'campus-photos-draft'
    )
  );

DROP POLICY IF EXISTS photos_admin_update ON public.location_photos;
CREATE POLICY photos_admin_update ON public.location_photos
  FOR UPDATE TO authenticated
  USING (
    public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    OR (
      public.has_admin_role(ARRAY['campus_mapper']::public.admin_role[])
      AND publication_status <> 'published'
    )
  )
  WITH CHECK (
    public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    OR (
      public.has_admin_role(ARRAY['campus_mapper']::public.admin_role[])
      AND publication_status <> 'published'
      AND storage_bucket = 'campus-photos-draft'
    )
  );

DROP POLICY IF EXISTS photos_admin_delete ON public.location_photos;
CREATE POLICY photos_admin_delete ON public.location_photos
  FOR DELETE TO authenticated
  USING (
    public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    OR (
      public.has_admin_role(ARRAY['campus_mapper']::public.admin_role[])
      AND publication_status <> 'published'
    )
  );

-- 3. Harden survey_track_points and survey_checkpoints RLS:
--    campus_mapper can only update/modify points & checkpoints on their own non-verified survey sessions.
DROP POLICY IF EXISTS track_points_admin_update ON public.survey_track_points;
CREATE POLICY track_points_admin_update ON public.survey_track_points
  FOR UPDATE TO authenticated
  USING (
    public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    OR (
      public.has_admin_role(ARRAY['campus_mapper']::public.admin_role[])
      AND EXISTS (
        SELECT 1
        FROM public.survey_sessions s
        WHERE s.id = survey_track_points.session_id
          AND s.administrator_id = auth.uid()
          AND s.review_status <> 'verified'
      )
    )
  )
  WITH CHECK (
    public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    OR (
      public.has_admin_role(ARRAY['campus_mapper']::public.admin_role[])
      AND EXISTS (
        SELECT 1
        FROM public.survey_sessions s
        WHERE s.id = survey_track_points.session_id
          AND s.administrator_id = auth.uid()
          AND s.review_status <> 'verified'
      )
    )
  );

DROP POLICY IF EXISTS checkpoints_admin_write ON public.survey_checkpoints;
CREATE POLICY checkpoints_admin_write ON public.survey_checkpoints
  FOR ALL TO authenticated
  USING (
    public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    OR (
      public.has_admin_role(ARRAY['campus_mapper']::public.admin_role[])
      AND EXISTS (
        SELECT 1
        FROM public.survey_sessions s
        WHERE s.id = survey_checkpoints.session_id
          AND s.administrator_id = auth.uid()
          AND s.review_status <> 'verified'
      )
    )
  )
  WITH CHECK (
    public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    OR (
      public.has_admin_role(ARRAY['campus_mapper']::public.admin_role[])
      AND EXISTS (
        SELECT 1
        FROM public.survey_sessions s
        WHERE s.id = survey_checkpoints.session_id
          AND s.administrator_id = auth.uid()
          AND s.review_status <> 'verified'
      )
    )
  );

-- 4. Enforce scheduled starts_at / ends_at window on public route_closures reads
DROP POLICY IF EXISTS route_closures_public_read ON public.route_closures;
CREATE POLICY route_closures_public_read ON public.route_closures
  FOR SELECT TO anon, authenticated
  USING (
    is_active = true
    AND starts_at <= now()
    AND (ends_at IS NULL OR ends_at > now())
  );

-- 5. Landing Page & Institutional Showcase Media Registry
CREATE TABLE IF NOT EXISTS public.site_media_assets (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  slot_key text NOT NULL UNIQUE,
  title text NOT NULL CHECK (char_length(trim(title)) >= 2),
  caption text,
  alt_text text NOT NULL CHECK (char_length(trim(alt_text)) >= 3),
  storage_bucket text NOT NULL CHECK (storage_bucket IN ('campus-photos-draft', 'campus-photos-published')),
  storage_path text NOT NULL UNIQUE,
  photographer_or_source text,
  usage_authorization text,
  is_authorized boolean NOT NULL DEFAULT false,
  display_order integer NOT NULL DEFAULT 0,
  publication_status public.photo_status NOT NULL DEFAULT 'draft',
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_site_media_pub_order
  ON public.site_media_assets (publication_status, display_order);

DROP TRIGGER IF EXISTS trg_site_media_updated_at ON public.site_media_assets;
CREATE TRIGGER trg_site_media_updated_at
  BEFORE UPDATE ON public.site_media_assets
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS audit_site_media ON public.site_media_assets;
CREATE TRIGGER audit_site_media
  AFTER INSERT OR UPDATE OR DELETE ON public.site_media_assets
  FOR EACH ROW
  EXECUTE FUNCTION public.record_audit_log();

ALTER TABLE public.site_media_assets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS site_media_public_read ON public.site_media_assets;
CREATE POLICY site_media_public_read ON public.site_media_assets
  FOR SELECT TO anon, authenticated
  USING (
    publication_status = 'published'
    AND storage_bucket = 'campus-photos-published'
    AND (slot_key <> 'universityCrest' OR is_authorized = true)
  );

DROP POLICY IF EXISTS site_media_admin_read ON public.site_media_assets;
CREATE POLICY site_media_admin_read ON public.site_media_assets
  FOR SELECT TO authenticated
  USING (public.is_active_admin());

DROP POLICY IF EXISTS site_media_admin_insert ON public.site_media_assets;
CREATE POLICY site_media_admin_insert ON public.site_media_assets
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    OR (
      public.has_admin_role(ARRAY['campus_mapper']::public.admin_role[])
      AND publication_status <> 'published'
      AND storage_bucket = 'campus-photos-draft'
      AND (slot_key <> 'universityCrest' OR is_authorized = false)
    )
  );

DROP POLICY IF EXISTS site_media_admin_update ON public.site_media_assets;
CREATE POLICY site_media_admin_update ON public.site_media_assets
  FOR UPDATE TO authenticated
  USING (
    public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    OR (
      public.has_admin_role(ARRAY['campus_mapper']::public.admin_role[])
      AND publication_status <> 'published'
    )
  )
  WITH CHECK (
    public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    OR (
      public.has_admin_role(ARRAY['campus_mapper']::public.admin_role[])
      AND publication_status <> 'published'
      AND storage_bucket = 'campus-photos-draft'
      AND (slot_key <> 'universityCrest' OR is_authorized = false)
    )
  );

DROP POLICY IF EXISTS site_media_admin_delete ON public.site_media_assets;
CREATE POLICY site_media_admin_delete ON public.site_media_assets
  FOR DELETE TO authenticated
  USING (
    public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
    OR (
      public.has_admin_role(ARRAY['campus_mapper']::public.admin_role[])
      AND publication_status <> 'published'
    )
  );

-- 6. Storage Policies for Published Site Media & Upsert Support
DROP POLICY IF EXISTS published_site_media_public_read ON storage.objects;
CREATE POLICY published_site_media_public_read ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'campus-photos-published'
    AND EXISTS (
      SELECT 1
      FROM public.site_media_assets sm
      WHERE sm.storage_bucket = 'campus-photos-published'
        AND sm.storage_path = storage.objects.name
        AND sm.publication_status = 'published'
        AND (sm.slot_key <> 'universityCrest' OR sm.is_authorized = true)
    )
  );

DROP POLICY IF EXISTS published_photos_admin_update ON storage.objects;
CREATE POLICY published_photos_admin_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'campus-photos-published'
    AND public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
  )
  WITH CHECK (
    bucket_id = 'campus-photos-published'
    AND public.has_admin_role(ARRAY['super_admin', 'reviewer']::public.admin_role[])
  );
