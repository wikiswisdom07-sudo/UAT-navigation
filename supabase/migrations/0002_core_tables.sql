-- UAT Navigate — Migration 0002: Core Relational & Geospatial Tables (SRID 4326)
-- GeoJSON & PostGIS coordinate order: (longitude, latitude)

CREATE TABLE IF NOT EXISTS public.campuses (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  university_name text NOT NULL CHECK (char_length(trim(university_name)) >= 2),
  description text,
  address text,
  center_lat double precision CHECK (center_lat IS NULL OR (center_lat >= -90 AND center_lat <= 90)),
  center_lng double precision CHECK (center_lng IS NULL OR (center_lng >= -180 AND center_lng <= 180)),
  center_location extensions.geography(Point, 4326),
  boundary_geojson jsonb,
  boundary_geom extensions.geography(Polygon, 4326),
  publication_status public.publication_status NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT campuses_center_pair_check CHECK (
    (center_lat IS NULL AND center_lng IS NULL) OR
    (center_lat IS NOT NULL AND center_lng IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS public.faculties (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  campus_id uuid NOT NULL REFERENCES public.campuses(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  abbreviation text,
  description text,
  publication_status public.publication_status NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT faculties_unique_name_per_campus UNIQUE (campus_id, name),
  CONSTRAINT faculties_id_campus_unique UNIQUE (id, campus_id)
);

CREATE TABLE IF NOT EXISTS public.departments (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  campus_id uuid NOT NULL REFERENCES public.campuses(id) ON DELETE RESTRICT,
  faculty_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  abbreviation text,
  description text,
  publication_status public.publication_status NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT departments_faculty_campus_fk
    FOREIGN KEY (faculty_id, campus_id)
    REFERENCES public.faculties(id, campus_id)
    ON DELETE RESTRICT,
  CONSTRAINT departments_unique_name_per_faculty UNIQUE (faculty_id, name)
);

CREATE TABLE IF NOT EXISTS public.location_categories (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK (char_length(trim(name)) >= 2),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  icon_identifier text NOT NULL DEFAULT 'map-pin',
  description text,
  display_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.campus_locations (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  campus_id uuid NOT NULL REFERENCES public.campuses(id) ON DELETE RESTRICT,
  category_id uuid NOT NULL REFERENCES public.location_categories(id) ON DELETE RESTRICT,
  faculty_id uuid REFERENCES public.faculties(id) ON DELETE RESTRICT,
  department_id uuid REFERENCES public.departments(id) ON DELETE RESTRICT,
  parent_location_id uuid REFERENCES public.campus_locations(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  alt_names text[] NOT NULL DEFAULT '{}',
  description text,
  latitude double precision CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
  longitude double precision CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180)),
  location_point extensions.geography(Point, 4326),
  footprint_geojson jsonb,
  footprint_geom extensions.geography(Polygon, 4326),
  floor_info text,
  room_number text,
  entrance_instructions text,
  accessibility_notes text,
  opening_hours text,
  public_contact text,
  survey_accuracy_meters numeric(6, 2) CHECK (survey_accuracy_meters IS NULL OR survey_accuracy_meters >= 0),
  collection_method public.data_collection_method,
  coordinate_provenance text,
  last_verified_at timestamptz,
  verification_status public.verification_status NOT NULL DEFAULT 'unverified',
  verification_notes text,
  publication_status public.publication_status NOT NULL DEFAULT 'draft',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT campus_locations_coord_pair_check CHECK (
    (latitude IS NULL AND longitude IS NULL) OR
    (latitude IS NOT NULL AND longitude IS NOT NULL)
  ),
  CONSTRAINT campus_locations_not_self_parent CHECK (parent_location_id IS DISTINCT FROM id)
);

CREATE TABLE IF NOT EXISTS public.location_entrances (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  location_id uuid NOT NULL REFERENCES public.campus_locations(id) ON DELETE RESTRICT,
  entrance_name text NOT NULL CHECK (char_length(trim(entrance_name)) >= 2),
  latitude double precision NOT NULL CHECK (latitude >= -90 AND latitude <= 90),
  longitude double precision NOT NULL CHECK (longitude >= -180 AND longitude <= 180),
  entrance_point extensions.geography(Point, 4326),
  description text,
  accessibility_info text,
  access_type public.entrance_access_type NOT NULL DEFAULT 'public',
  verification_status public.verification_status NOT NULL DEFAULT 'unverified',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.location_photos (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  location_id uuid NOT NULL REFERENCES public.campus_locations(id) ON DELETE RESTRICT,
  storage_bucket text NOT NULL CHECK (storage_bucket IN ('campus-photos-draft', 'campus-photos-published')),
  storage_path text NOT NULL UNIQUE,
  caption text,
  alt_text text NOT NULL CHECK (char_length(trim(alt_text)) >= 3),
  photo_type public.photo_type NOT NULL DEFAULT 'exterior',
  photographer_or_source text,
  usage_authorization text,
  display_order integer NOT NULL DEFAULT 0,
  is_primary boolean NOT NULL DEFAULT false,
  publication_status public.photo_status NOT NULL DEFAULT 'draft',
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_memberships (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text,
  role public.admin_role NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_email text,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.application_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  public_app_name text NOT NULL DEFAULT 'UAT Navigate',
  verified_map_center_lat double precision CHECK (
    verified_map_center_lat IS NULL OR (verified_map_center_lat >= -90 AND verified_map_center_lat <= 90)
  ),
  verified_map_center_lng double precision CHECK (
    verified_map_center_lng IS NULL OR (verified_map_center_lng >= -180 AND verified_map_center_lng <= 180)
  ),
  default_zoom integer NOT NULL DEFAULT 16 CHECK (default_zoom >= 1 AND default_zoom <= 22),
  enabled_map_providers text[] NOT NULL DEFAULT ARRAY['leaflet_osm'],
  public_contact_email text,
  landing_tagline text DEFAULT 'Your Campus. Your Direction.',
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_faculties_campus ON public.faculties (campus_id, publication_status);
CREATE INDEX IF NOT EXISTS idx_departments_faculty ON public.departments (faculty_id, publication_status);
CREATE INDEX IF NOT EXISTS idx_locations_campus_status ON public.campus_locations (campus_id, publication_status, verification_status);
CREATE INDEX IF NOT EXISTS idx_locations_category ON public.campus_locations (category_id);
CREATE INDEX IF NOT EXISTS idx_locations_parent ON public.campus_locations (parent_location_id);
CREATE INDEX IF NOT EXISTS idx_locations_geog ON public.campus_locations USING GIST (location_point);
CREATE INDEX IF NOT EXISTS idx_entrances_location ON public.location_entrances (location_id, access_type, verification_status);
CREATE INDEX IF NOT EXISTS idx_entrances_geog ON public.location_entrances USING GIST (entrance_point);
CREATE INDEX IF NOT EXISTS idx_photos_location ON public.location_photos (location_id, publication_status, display_order);
CREATE UNIQUE INDEX IF NOT EXISTS idx_photos_single_primary ON public.location_photos (location_id) WHERE (is_primary = true AND publication_status <> 'archived');
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs (created_at DESC);

-- Initial Campus Record (University of Africa, Toru-Orua) — coordinates intentionally NULL until verified in field
INSERT INTO public.campuses (name, slug, university_name, description, address, publication_status)
VALUES (
  'Main Campus, Toru-Orua',
  'uat-toru-orua',
  'University of Africa, Toru-Orua',
  'Main campus grounds in Toru-Orua, Sagbama Local Government Area, Bayelsa State.',
  'Toru-Orua, Sagbama LGA, Bayelsa State, Nigeria',
  'published'
)
ON CONFLICT (slug) DO NOTHING;

-- Default Singleton Settings Row
INSERT INTO public.application_settings (id, public_app_name, default_zoom, enabled_map_providers, landing_tagline)
VALUES (1, 'UAT Navigate', 16, ARRAY['leaflet_osm'], 'Your Campus. Your Direction.')
ON CONFLICT (id) DO NOTHING;

-- Configurable Default Categories
INSERT INTO public.location_categories (name, slug, icon_identifier, description, display_order)
VALUES
  ('Main gates', 'main-gates', 'door-open', 'Campus entry gates and security checkpoints.', 1),
  ('Faculties', 'faculties', 'building-2', 'Faculty complexes and academic deaneries.', 2),
  ('Departments', 'departments', 'graduation-cap', 'Academic departmental offices and units.', 3),
  ('Lecture halls', 'lecture-halls', 'presentation', 'Large tiered lecture theatres and auditoriums.', 4),
  ('Classrooms', 'classrooms', 'book-open', 'Seminar rooms and teaching classrooms.', 5),
  ('Laboratories', 'laboratories', 'flask-conical', 'Teaching and research laboratories.', 6),
  ('Administrative offices', 'administrative-offices', 'briefcase', 'Senate, registry, bursary, and administrative desks.', 7),
  ('Libraries', 'libraries', 'library', 'University libraries and reading rooms.', 8),
  ('Health facilities', 'health-facilities', 'heart-pulse', 'Campus clinics, health centres, and medical bays.', 9),
  ('Hostels', 'hostels', 'bed', 'Student residential halls and hostel blocks.', 10),
  ('Printing and photocopying services', 'printing-photocopying', 'printer', 'Approved printing and document services.', 11),
  ('Approved campus shops', 'approved-campus-shops', 'shopping-bag', 'Approved bookshops and campus convenience outlets.', 12),
  ('Cafeterias', 'cafeterias', 'utensils', 'Campus dining halls and food courts.', 13),
  ('Sports facilities and courts', 'sports-facilities', 'trophy', 'Fields, courts, and sports complexes.', 14),
  ('ICT services', 'ict-services', 'monitor', 'ICT centres, CBT halls, and computer laboratories.', 15),
  ('Student services', 'student-services', 'users', 'Student affairs, union spaces, and counselling units.', 16),
  ('Conveniences', 'conveniences', 'accessibility', 'Public campus restrooms and welfare amenities.', 17),
  ('Campus landmarks', 'campus-landmarks', 'landmark', 'Recognizable outdoor landmarks and plazas.', 18),
  ('Other facilities', 'other-facilities', 'map-pin', 'Additional campus facilities and utilities.', 19)
ON CONFLICT (slug) DO NOTHING;
