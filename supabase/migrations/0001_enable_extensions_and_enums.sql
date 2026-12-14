-- UAT Navigate — Migration 0001: Extensions & Domain Enums
-- Exclusive Backend: Supabase PostgreSQL + PostGIS

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'publication_status') THEN
    CREATE TYPE public.publication_status AS ENUM ('draft', 'published', 'archived');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'verification_status') THEN
    CREATE TYPE public.verification_status AS ENUM (
      'unverified',
      'pending_review',
      'verified',
      'needs_correction'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'admin_role') THEN
    CREATE TYPE public.admin_role AS ENUM ('super_admin', 'campus_mapper', 'reviewer');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'entrance_access_type') THEN
    CREATE TYPE public.entrance_access_type AS ENUM ('public', 'restricted');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'data_collection_method') THEN
    CREATE TYPE public.data_collection_method AS ENUM (
      'manual_entry',
      'field_gps',
      'campus_plan',
      'parent_building_inherited'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'photo_type') THEN
    CREATE TYPE public.photo_type AS ENUM (
      'exterior',
      'entrance',
      'interior',
      'landmark',
      'signage'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'photo_status') THEN
    CREATE TYPE public.photo_status AS ENUM ('draft', 'published', 'archived');
  END IF;
END
$$;
