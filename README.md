# UAT Navigate

**Your Campus. Your Direction.**  
*Explore UAT. Find Your Way.*

UAT Navigate is a web-based campus navigation platform for the **University of Africa, Toru-Orua (UAT)**, Bayelsa State, Nigeria.

> **Affiliation Notice:** UAT Navigate is an independent campus navigation prototype developed for the University of Africa, Toru-Orua community. It is not presented as an officially endorsed university service unless institutional approval is obtained.

---

## 1. Brand & Design Tokens

- **Primary Green:** `#39865F`
- **Deep Green:** `#205A3E`
- **Accent Red (Map markers & active highlights):** `#ED2637`
- **Soft Background:** `#F3F7F4`
- **White:** `#FFFFFF`
- **Primary Text:** `#17231E`
- **Typography:** `Plus Jakarta Sans` (headings) and `Inter` (interface text)

---

## 2. Environment Configuration

Copy `.env.example` to `.env.local` (for local development) and configure the same variables in Vercel:

```bash
VITE_SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
VITE_SUPABASE_PUBLISHABLE_KEY="YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY"
# Optional: only needed if switching basemap layers to Google Maps Roadmap/Satellite/Hybrid
VITE_GOOGLE_MAPS_API_KEY=""
```

### Google Maps API Security & Quota Notes (Optional Layer)
- OpenStreetMap via Leaflet is enabled by default and requires **no API key or billing account**.
- If you enable `VITE_GOOGLE_MAPS_API_KEY`, restrict the key in Google Cloud Console by **HTTP Referrers** (your Vercel domain + `http://localhost:3000/*`), restrict API scope to **Maps JavaScript API**, and configure daily quota caps and billing alerts. Never commit keys to git or store them in `supabase/migrations/`.

---

## 3. Supabase Database, PostGIS & Admin Setup

1. Create a Supabase project and run all SQL migrations in order via the Supabase SQL Editor or CLI:
   - `supabase/migrations/0001_enable_extensions_and_enums.sql`
   - `supabase/migrations/0002_core_tables.sql`
   - `supabase/migrations/0003_security_functions_rls_and_audit.sql`
   - `supabase/migrations/0004_storage_buckets_and_policies.sql`
2. **Disable public self-registration** in Supabase Auth (`Authentication -> Providers -> Email -> Allow new users to sign up: OFF`) so only invited administrators exist.
3. Create your first Super Administrator user in **Supabase Auth -> Users -> Add user**.
4. Grant that user `super_admin` permissions by running in the Supabase SQL Editor (using their Auth User UUID):

```sql
INSERT INTO public.admin_memberships (user_id, email, full_name, role, is_active)
VALUES (
  'REPLACE_WITH_AUTH_USER_UUID',
  'admin@example.edu.ng',
  'Campus Super Administrator',
  'super_admin',
  true
);
```

5. Optionally run `supabase/tests/rls_verification_tests.sql` inside a rolled-back transaction in the SQL Editor to confirm Row Level Security blocks unauthorized writes.
6. Sign in at `/admin-nav/login`, open **Settings** (`/admin-nav/settings`) to enroll TOTP Two-Factor Authentication and record the field-verified Toru-Orua campus center coordinates.

---

## 4. How to Replace Placeholder Images with Genuine UAT Photographs

UAT Navigate keeps two image paths strictly clean and free of fabricated photos:

### A. Static Public Landing Page Showcase Photos (`public/media/` + `src/config/campusMedia.ts`)
Used for the landing page hero and campus highlights:
1. Prepare mobile-optimized `.webp` or `.jpg` photos (recommended `1200×750 px` to `1600×1066 px`, `< 180–250 KB`, EXIF stripped).
2. Save them inside `public/media/` using the suggested names in `src/config/campusMedia.ts` (for example `public/media/uat-campus-overview.webp`, `public/media/uat-main-gate.webp`, `public/media/uat-senate-building.webp`).
3. Open `src/config/campusMedia.ts`, replace `src: null` with `src: '/media/your-file.webp'`, and update `sourceNote` with the date/source of the photo.
4. Only set `UNIVERSITY_CREST_CONFIG.authorized = true` and `src: '/media/uat-crest.png'` if formal institutional permission to use the UAT crest is obtained.

### B. Database-Backed Building Photographs via Admin Portal (`/admin-nav/media`)
Used on `/map`, `/explore`, and `/location/:slug` pages:
1. Sign in to `/admin-nav`, create or select a campus building in **Locations**, and open **Photographs** (`/admin-nav/media`) or the **Building Photographs** panel inside `/admin-nav/locations/:id`.
2. Choose a JPEG, PNG, or WebP file (or capture directly from a mobile device camera). The browser automatically validates file magic bytes, resizes large photos, strips EXIF camera/GPS metadata, and uploads to the private `campus-photos-draft` Supabase Storage bucket.
3. Click **Set Primary** and **Publish** (requires `reviewer` or `super_admin` role) to promote the photo to `campus-photos-published` so it appears on public location pages.

---

## 5. Local Development & Verification

```bash
npm install
npm run dev
```

Type-check and build:

```bash
npm run lint
npm run build
```
