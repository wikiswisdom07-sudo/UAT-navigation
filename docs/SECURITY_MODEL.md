# Security Model & Privacy Architecture

## 1. Authentication & Role-Based Access Control
- Public self-registration is disabled in Supabase Auth; administrators are provisioned manually and authorized via `public.admin_memberships`.
- **Roles:**
  - `campus_mapper`: Can create/edit draft locations, record GPS surveys, upload draft photos, and create draft graph nodes/edges. Cannot publish locations or verify/publish the public navigation graph.
  - `reviewer`: Can verify locations, review/approve field surveys, manage route closures, publish photos, and execute `publish_campus_navigation_graph()`.
  - `super_admin`: Full administrative, settings, and role-management authority.
- Supports **TOTP Two-Factor Authentication (MFA)** in `/admin-nav/settings`.

## 2. Row Level Security (RLS) Isolation
- **Public (`anon`):** Can read **only** `published` + `verified` campus locations, entrances, published photos (`campus-photos-published`), published/verified/open `navigation_nodes` and `navigation_edges`, active `route_closures`, and `map_revisions`.
- **Zero Public Exposure of Field Logs:** `survey_sessions`, `survey_track_points`, `survey_checkpoints`, `survey_segments`, `audit_logs`, and `campus-photos-draft` have **zero** anonymous read policies.
- **No Service-Role Secrets in Client:** Only `VITE_SUPABASE_PUBLISHABLE_KEY` is used client-side; `service_role` keys are never included.

## 3. Media, PWA & Client Privacy
- **EXIF Stripping:** `validateAndStripExifImage` re-encodes uploaded/camera photos onto an HTML `<canvas>` before upload so embedded smartphone GPS/device EXIF tags are stripped.
- **PWA Caching Boundaries:** Service worker rules cache static app assets, fonts, and public published photos only—never caching `/admin-nav`, `/rest/v1/`, `/auth/v1/`, or private `campus-photos-draft` signed URLs.
- **Temporary Local Recovery Buffer:** Unsynced GPS points are buffered in `localStorage` only while offline/recording and cleared automatically once synced or finalized.
