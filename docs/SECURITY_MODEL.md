# Security Model & Privacy Architecture

## 1. Authentication & Role-Based Access Control
- Public self-registration is disabled in Supabase Auth; administrators are provisioned manually and authorized via `public.admin_memberships` (enforced with a unique `user_id` and case-insensitive unique email index).
- **Roles:**
  - `campus_mapper`: Can create/edit draft locations, record GPS surveys, upload draft photos, and create draft graph nodes/edges. Cannot publish locations or verify/publish the public navigation graph.
  - `reviewer`: Can verify locations, review/approve field surveys, manage route closures, publish building and landing-page photos, and execute `publish_campus_navigation_graph()`.
  - `super_admin`: Full administrative, settings, and role-management authority.
- **Membership-Before-MFA & Recovery Security:** `AdminAuthContext` checks `admin_memberships.is_active` before issuing MFA challenges or portal access, validates `from` redirect targets via `sanitizeAdminRedirectPath` (blocking external hosts, protocol-relative URLs, script schemes, and stray public `#places` hashes), and handles `PASSWORD_RECOVERY` sessions with an in-app password update form.
- Supports **TOTP Two-Factor Authentication (MFA)** in `/admin-nav/settings`.

## 2. Row Level Security (RLS) Isolation
- **Public (`anon`):** Can read **only** `published` + `verified` campus locations, entrances, published photos (`campus-photos-published`), published/authorized `site_media_assets` (non-crest slots require published status; `universityCrest` additionally requires `is_authorized = true`), published/verified/open `navigation_nodes` and `navigation_edges`, time-windowed active `route_closures`, and `map_revisions`.
- **Zero Public Exposure of Field Logs & Suspended Admins:** `survey_sessions`, `survey_track_points`, `survey_checkpoints`, `survey_segments`, `audit_logs`, and `campus-photos-draft` have **zero** anonymous read policies, and migration `0007` enforces `is_active_admin()` across `location_photos`, `survey_track_points`, `survey_checkpoints`, and Storage bucket policies.
- **Least-Privilege Schema & Table Grants (`0008`):** `anon` holds `SELECT` only on public catalog, graph, active closures, revisions, and published site media tables with zero grants on `admin_memberships`, `audit_logs`, or `survey_*` tables. `authenticated` receives minimal per-table privileges (`SELECT` + column-scoped `UPDATE (role, is_active)` on `admin_memberships`, `SELECT`-only on `audit_logs` and `map_revisions`), and admin helper functions are restricted exclusively to `authenticated`.
- **No Service-Role Secrets in Client:** Only `VITE_SUPABASE_PUBLISHABLE_KEY` (or legacy `VITE_SUPABASE_ANON_KEY` fallback) is used client-side; `service_role` keys are never included.

## 3. Media, PWA & Client Privacy
- **EXIF Stripping:** `validateAndStripExifImage` re-encodes uploaded/camera photos onto an HTML `<canvas>` before upload so embedded smartphone GPS/device EXIF tags are stripped.
- **PWA Caching Boundaries:** Service worker rules cache static app assets, fonts, and public published photos only—explicitly bypassing navigation fallback on `/admin-nav`, `/auth/`, `/rest/`, `/storage/`, and enforcing `NetworkOnly` on `/auth/v1/`, `/rest/v1/`, private `campus-photos-draft` URLs, and external Google Maps endpoints.
- **Account-Scoped Recovery Buffer:** Unsynced GPS points are buffered in `localStorage` under administrator ownership checks (`administratorId === user.id`) and cleared automatically once synced or finalized.
