# UAT Navigate — Architecture & Media Configuration

## 1. Directory Structure

```text
/
├── .env.example                    # Safe environment variable template
├── vercel.json                     # SPA fallback rewrites, security headers, noindex on /admin-nav
├── index.html                      # SEO metadata, OpenGraph, JSON-LD, Google Fonts
├── metadata.json                   # Application manifest metadata
├── package.json                    # Dependencies and npm scripts
├── tsconfig.json                   # Strict TypeScript compiler configuration
├── docs/
│   ├── ARCHITECTURE.md             # System architecture and media configuration
│   └── PHASE3_GEOSPATIAL_PLAN.md   # Phase 3 field survey & pedestrian routing schema plan
├── supabase/
│   ├── migrations/
│   │   ├── 0001_enable_extensions_and_enums.sql
│   │   ├── 0002_core_tables.sql
│   │   ├── 0003_security_functions_rls_and_audit.sql
│   │   └── 0004_storage_buckets_and_policies.sql
│   └── tests/
│       └── rls_verification_tests.sql
└── src/
    ├── App.tsx                     # Multi-page React Router configuration (public + /admin-nav)
    ├── index.css                   # Tailwind v4 theme tokens (#39865F, #205A3E, #ED2637)
    ├── main.tsx                    # React DOM entry point
    ├── config/
    │   └── campusMedia.ts          # Static landing-page UAT photo slots and optional crest config
    ├── context/
    │   └── AdminAuthContext.tsx    # Supabase Auth, admin_memberships lookup, and TOTP MFA state
    ├── lib/
    │   ├── media/
    │   │   └── imageProcessor.ts   # Magic-byte check, resize, and Canvas EXIF metadata stripping
    │   ├── services/
    │   │   ├── adminDataService.ts # Admin CRUD, photo draft-to-published promotion, settings
    │   │   └── campusDataService.ts# Public read queries for published campus records
    │   ├── supabase/
    │   │   ├── client.ts           # Safe lazy Supabase browser client
    │   │   └── schema.types.ts     # Supabase PostgreSQL/PostGIS TypeScript schema
    │   └── validation/
    │       └── locationValidation.ts
    ├── components/
    │   ├── admin/                  # AdminLayout (noindex meta), RequireAdminAuth
    │   ├── layout/                 # Header, Footer
    │   ├── map/                    # LeafletMapCanvas (OSM), CampusMapProviderCanvas (OSM + optional Google)
    │   ├── sections/               # Landing page sections
    │   └── ui/                     # BrandLogo, Button, CampusPhotoFrame, Container, SectionHeader
    └── pages/
        ├── public/                 # HomePage, PublicMapPage, ExploreDirectoryPage, LocationDetailPage, AboutPage, HelpPage, PrivacyPage
        └── admin/                  # AdminLoginPage, AdminDashboardPage, AdminLocationsPage, AdminLocationFormPage,
                                    # AdminFacultiesPage, AdminDepartmentsPage, AdminCategoriesPage, AdminMapEditorPage,
                                    # AdminReviewPage, AdminMediaPage, AdminActivityPage, AdminSettingsPage, AdminPhaseThreePlaceholderPage
```

## 2. Visual Identity Tokens

- **Primary Green:** `#39865F`
- **Deep Green:** `#205A3E`
- **Accent Red:** `#ED2637` (selective use on map pins, walking routes, and active indicators)
- **Soft Background:** `#F3F7F4`
- **White:** `#FFFFFF`
- **Primary Text:** `#17231E`
- **Headings:** `Plus Jakarta Sans`
- **Interface Copy:** `Inter`

## 3. Supabase Security & Storage Model

- **Exclusive Database:** Supabase PostgreSQL + PostGIS (`SRID 4326`), Supabase Auth, and Supabase Storage.
- **Role-Based Access Control:** Stored in `public.admin_memberships` (`super_admin`, `campus_mapper`, `reviewer`) and evaluated through non-recursive `SECURITY DEFINER` SQL helpers (`is_active_admin()`, `has_admin_role()`).
- **Self-Escalation Guard:** Trigger `trg_protect_admin_self_edit` prevents any signed-in administrator from elevating their own role or reactivation state.
- **Immutable Audit Logs:** `public.audit_logs` is populated exclusively by database triggers (`record_audit_log()`); client inserts/updates/deletes are denied by RLS.
- **Image Pipeline:** Client uploads are validated via file magic bytes, resized to `<= 1600 px`, re-encoded via HTML Canvas to strip all EXIF camera/GPS metadata, uploaded to private `campus-photos-draft`, and promoted to `campus-photos-published` only upon reviewer/super-admin approval.
