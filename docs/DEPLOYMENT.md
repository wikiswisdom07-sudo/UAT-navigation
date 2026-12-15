# Deployment Guide (Supabase + Vercel)

## 1. Supabase Provisioning
1. Create a production Supabase project in a nearby low-latency region.
2. Execute SQL migrations `0001` through `0008` sequentially via Supabase CLI (`supabase db push`) or the SQL Editor.
3. Confirm PostGIS (`postgis` extension) is active and Storage buckets (`campus-photos-draft`, `campus-photos-published`) exist from `0004` + `0007`.
4. Turn **OFF** public email sign-ups in Supabase Auth and provision your initial `super_admin` in `public.admin_memberships`.
5. Configure Auth **Site URL** (`https://your-domain.vercel.app`) and **Redirect URLs** (`https://your-domain.vercel.app/admin-nav/login`, `https://your-domain.vercel.app/admin-nav/login?type=recovery`) to match your Vercel domain.

## 2. Vercel Frontend & PWA Deployment
1. Connect the repository to Vercel (`npm run build`, output directory `dist`).
2. Add environment variables in Vercel Project Settings:
   - `VITE_APP_NAME` (e.g., `UAT Navigate`)
   - `VITE_APP_ENV` (`production`)
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - Optional: `VITE_GOOGLE_MAPS_API_KEY` (with strict HTTP referrer restrictions).
3. Verify `vercel.json` SPA rewrites serve `/index.html` cleanly for `/map`, `/explore`, `/location/:slug`, and `/admin-nav/*` while keeping HTTPS enforced (mandatory for Geolocation API, DeviceOrientation, Wake Lock, and PWA Service Worker registration).

## 3. Pre-Launch Checklist
- [ ] Run `npm test && npm run lint && npm run build` with zero errors.
- [ ] Run `supabase/tests/phase4_reconciliation_inspect.sql` and `supabase/tests/rls_verification_tests.sql` in Supabase SQL Editor.
- [ ] Sign in at `/admin-nav/login`, run **Test Live Connection** inside `/admin-nav/settings`, and configure verified Toru-Orua campus center coordinates.
- [ ] Upload and publish verified UAT landing showcase photographs via `/admin-nav/media` → **Landing Page & Showcase Media** (or fallback `src/config/campusMedia.ts`).
- [ ] Verify PWA installability and offline `Campus-Only` map mode over HTTPS on mobile.
