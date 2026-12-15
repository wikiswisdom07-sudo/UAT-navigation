# Phase 5 Testing & Verification Guide

This document explains what is verified locally through automated Vitest tests versus what must be verified against your live Supabase deployment and on a physical smartphone outdoors on the Toru-Orua campus.

## 1. Local Automated Verification Commands
Run these from the project root:
- `npm test` — Runs the Vitest + React Testing Library suite (`jsdom`), covering geospatial segment building, GPS quality filtering, Dijkstra routing, photo picker behavior, landing-page upload slot flows, admin dashboard/tour, guided 7-stage mapping, and public navigation UI.
- `npm run lint` — Runs `tsc --noEmit` across the entire TypeScript codebase.
- `npm run build` — Runs the production Vite build (`vite build`).

## 2. Live Supabase Integration Checks (Manual Against Deployment)
Because automated tests run with mocked service clients locally, verify the following against your live Supabase project and Vercel deployment:
1. Sign in at `/admin-nav/login` as an active administrator (`super_admin` or `reviewer`).
2. Open `/admin-nav/media?tab=landing`, click **Upload Image** on **Homepage Hero Photo**, confirm the file picker opens immediately, upload an image, publish it, and verify it renders on `/`.
3. Open `/admin-nav/faculties` and `/admin-nav/departments`, verify mapping statuses update when linked to a place, and verify **Capture Its Location** opens Guided Campus Mapping pre-selected for that faculty/department.
4. Complete a short test walk in `/admin-nav/field-mapping/new`, mark 2 places, finish mapping, review the prepared segment in `/admin-nav/field-mapping/review/:id`, and click **Approve & Publish Campus Map** (verify `publish_campus_navigation_graph` succeeds cleanly with zero RLS/permission errors).

## 3. Physical Smartphone Field Verification (On-Campus Checklist)
Verify on an actual Android or iOS smartphone outdoors on the Toru-Orua campus:
- **Camera vs. Gallery**: Confirm **Take Photo** launches the camera while **Choose From Gallery** opens the photo library.
- **Screen Wake Lock & Backgrounding**: Confirm screen wake lock engages when supported and that backgrounding/re-opening preserves buffered points via the **Continue Your Mapping Session** banner.
- **Multi-Stop Continuous Walk**: Walk between 2–3 real buildings while marking places via **Mark This Place** without stopping the path recording.
- **Live Visitor Directions**: Test `/map` outdoors using **Use My Current Location** and **Main Gate** to verify route rendering, distance, time estimate, and arrival confirmation.
