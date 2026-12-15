# UAT Navigate

**Your Campus. Your Direction.**  
*Explore UAT. Find Your Way.*

UAT Navigate is a web-based Geographic Information System (GIS) campus navigation platform for the **University of Africa, Toru-Orua (UAT)**,Sagbama, Bayelsa State, Nigeria.

> **Affiliation Notice:** UAT Navigate is an independent campus navigation prototype developed for the University of Africa, Toru-Orua community and students. It is not presented as an officially endorsed university service unless institutional approval is obtained.

---

## 1. Brand & Design Tokens

- **Primary Green:** `#39865F`
- **Deep Green:** `#205A3E`
- **Accent Red (Map markers, live GPS survey tracks & alerts):** `#ED2637`
- **Soft Background:** `#F3F7F4`
- **White:** `#FFFFFF`
- **Primary Text:** `#17231E`
- **Typography:** `Plus Jakarta Sans` (headings) and `Inter` (interface text)

---

## 2. Core Capabilities (Phases 1–3)

- **Public Campus Wayfinding (`/`, `/map`, `/explore`, `/location/:slug`)**: Interactive campus map with search across buildings, faculties, departments, categories, and alternative names; multi-entrance routing; accessibility filters (`Step-free only`, `Prefer covered paths`); live GPS turn-by-turn pedestrian navigation; optional Web Speech voice guidance; and arrival guidance.
- **Basemap Layer Flexibility**: Default OpenStreetMap (Leaflet), optional official Google Maps (`Roadmap`, `Satellite`, `Hybrid`) when `VITE_GOOGLE_MAPS_API_KEY` is configured, plus an offline-resilient **Campus-Only** vector overlay mode.
- **Progressive Web App (PWA)**: Installable on Android, iOS, and desktop with offline shell caching, safe asset caching, and in-app install/offline indicators.
- **Mobile-First GPS Field Mapping (`/admin-nav/field-mapping`)**: Live walkway survey recorder with accuracy classification, stationary multi-sample weighted building capture, digital compass integration, Wake Lock support, offline local recovery buffering, and idempotent batch syncing.
- **Survey Review & Navigation Graph (`/admin-nav/field-mapping/review/:id`, `/admin-nav/routes`)**: Side-by-side raw vs processed track comparison, outlier exclusion, endpoint trimming, node/edge editing, temporary closure management, and atomic verified graph publication (`publish_campus_navigation_graph`).

---

## 3. Environment Configuration

Copy `.env.example` to `.env.local` (for local development) and configure the same variables in Vercel:

```bash
VITE_APP_NAME="UAT Navigate"
VITE_APP_ENV="production"
VITE_SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
VITE_SUPABASE_PUBLISHABLE_KEY="YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY"
# Optional: only needed if switching basemap layers to Google Maps Roadmap/Satellite/Hybrid
VITE_GOOGLE_MAPS_API_KEY=""
```

> Legacy `VITE_SUPABASE_ANON_KEY` is still supported as a fallback when `VITE_SUPABASE_PUBLISHABLE_KEY` is unset; leaving `VITE_GOOGLE_MAPS_API_KEY` blank keeps Leaflet + OpenStreetMap + `Campus-Only` active cleanly without errors. See [docs/MAP_PROVIDER_SETUP.md](./docs/MAP_PROVIDER_SETUP.md) for Google Maps API key restrictions and quota safeguards.

---

## 4. Supabase Database, PostGIS & Admin Setup

Run all SQL migrations in exact order inside the Supabase SQL Editor or CLI:

1. `supabase/migrations/0001_enable_extensions_and_enums.sql`
2. `supabase/migrations/0002_core_tables.sql`
3. `supabase/migrations/0003_security_functions_rls_and_audit.sql`
4. `supabase/migrations/0004_storage_buckets_and_policies.sql`
5. `supabase/migrations/0005_phase3_geospatial_enums_and_tables.sql`
6. `supabase/migrations/0006_phase3_functions_rls_and_audit.sql`
7. `supabase/migrations/0007_phase4_security_and_landing_media.sql`
8. `supabase/migrations/0008_phase4_2_schema_table_grants.sql`

Additional setup:
- Disable public self-registration in Supabase Auth (`Allow new users to sign up: OFF`) and add `https://YOUR_DOMAIN/admin-nav/login?type=recovery` to Auth **Redirect URLs**.
- Create your `super_admin` user in Supabase Auth (`Auto Confirm User` enabled) and upsert their row in `public.admin_memberships`.
- Run `supabase/tests/phase4_reconciliation_inspect.sql` (read-only schema/RLS/bucket audit) and `supabase/tests/rls_verification_tests.sql` inside a rolled-back transaction to verify Row Level Security isolation.
- Sign in at `/admin-nav/login`, review the **Integration & Environment Diagnostics** card and enroll TOTP MFA in `/admin-nav/settings`, and configure verified Toru-Orua campus center coordinates and GPS/navigation thresholds.

---

## 5. Replacing Placeholder Media with Genuine UAT Photographs

- **Admin Portal Landing Media (`/admin-nav/media` → "Landing Page & Showcase Media"):** Reviewers and Super Administrators can upload, preview, set usage authorization, and publish replacement photographs directly into Supabase (`site_media_assets` + `campus-photos-published/site-media/...`) for `campusHero`, `universityCrest`, `studentsPathway`, `libraryExterior`, and `lectureBlock`—no code redeploy required.
- **Static Fallback (`public/media/` + `src/config/campusMedia.ts`):** When no published `site_media_assets` override exists for a slot, the frontend falls back to `src/config/campusMedia.ts` and clean neutral placeholders. `UNIVERSITY_CREST_CONFIG` only renders an emblem image when explicitly authorized.
- **Database-Backed Building Photographs (`/admin-nav/media` → "Location Photographs" or Field Survey Capture):** Photos are validated by file magic bytes, resized, stripped of EXIF metadata, uploaded to `campus-photos-draft`, and published to `campus-photos-published` by a `reviewer` or `super_admin`.

---

## 6. Local Development, Testing & Verification

```bash
npm install
npm run dev      # Starts Vite dev server on port 3000
npm test         # Runs Vitest unit, routing, GPS quality, security, and UI component tests
npm run lint     # Strict TypeScript type-check (tsc --noEmit)
npm run build    # Builds production bundle and PWA service worker into dist/
```

---

## 7. Documentation Index

- [docs/GIS_DATA_COLLECTION.md](./docs/GIS_DATA_COLLECTION.md)
- [docs/FIELD_MAPPING_GUIDE.md](./docs/FIELD_MAPPING_GUIDE.md)
- [docs/GPS_ACCURACY.md](./docs/GPS_ACCURACY.md)
- [docs/COMPASS_IMPLEMENTATION.md](./docs/COMPASS_IMPLEMENTATION.md)
- [docs/NAVIGATION_GRAPH.md](./docs/NAVIGATION_GRAPH.md)
- [docs/ROUTING_ALGORITHM.md](./docs/ROUTING_ALGORITHM.md)
- [docs/MAP_PROVIDER_SETUP.md](./docs/MAP_PROVIDER_SETUP.md)
- [docs/DATABASE_SCHEMA.md](./docs/DATABASE_SCHEMA.md)
- [docs/SECURITY_MODEL.md](./docs/SECURITY_MODEL.md)
- [docs/FIELD_TESTING.md](./docs/FIELD_TESTING.md)
- [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md)
- [docs/KNOWN_LIMITATIONS.md](./docs/KNOWN_LIMITATIONS.md)
