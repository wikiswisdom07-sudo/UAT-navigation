# Map Provider Setup, Basemap Views, Licensing & Quota Protection

UAT Navigate uses an interchangeable provider-aware map canvas in `src/components/map/CampusMapProviderCanvas.tsx` (with `LeafletMapCanvas.tsx` and `GoogleMapCanvas.tsx`) while preserving Supabase/PostGIS as the single authoritative source of campus data.

## 1. Implemented Map Views (All 6 Modes)
1. **Standard Map (`leaflet_osm` — Default):** Rendered via Leaflet using OpenStreetMap tiles. Requires no API key or billing account.
2. **Campus Only (`campus_only`):** Renders UAT's verified markers, building footprints, entrances, and pedestrian pathways over a clean offline vector canvas so campus navigation remains usable even when external tile servers are offline or blocked.
3. **Google Roadmap (`google_roadmap` — Optional):** Google Maps default street map view (`mapTypeId: 'roadmap'`) via a single mounted `google.maps.Map` instance and `AdvancedMarkerElement` markers.
4. **Satellite (`google_satellite` — Optional):** Google Satellite overhead imagery (`mapTypeId: 'satellite'`), switched in-place without recreating the map instance.
5. **Hybrid (`google_hybrid` — Optional):** Google Satellite imagery with street and place labels (`mapTypeId: 'hybrid'`), switched in-place without extra paid map loads.
6. **Terrain (`google_terrain` — Optional):** Google Maps physical terrain relief (`mapTypeId: 'terrain'`). Note: Toru-Orua sits on flat Niger Delta riverine terrain, so Standard OSM, Campus Only, Google Roadmap, Satellite, or Hybrid are usually most informative on campus.

All 4 Google views share one `google.maps.Map` instance per canvas mount and switch via `map.setMapTypeId(...)` so switching between Roadmap, Satellite, Hybrid, and Terrain never triggers duplicate Dynamic Map loads or clears active routes/GPS tracking.

## 2. Optional Google Maps Configuration
- Why `VITE_GOOGLE_MAPS_API_KEY` stays optional:
  - Kept out of `.env.example` so Google AI Studio and local environments never block startup with a mandatory API key popup.
  - Injects the configured key at build time cleanly (`vite.config.ts` -> `src/config/env.ts`) without blocking offline/OSM workflows when unset or malformed.
  - Lazy loader (`src/lib/map/googleMapsLoader.ts`) injects **0 Google scripts** at page load when using OSM/Campus Only or when the key is unset, loading the Maps JS API (`v=weekly`, `loading=async`) strictly on demand when an optional Google view is selected (or probed from Admin System Health).
- Optional Map ID (`VITE_GOOGLE_MAPS_MAP_ID`):
  - Defaults to `'DEMO_MAP_ID'` so `AdvancedMarkerElement` initializes cleanly out of the box; set a custom cloud Map ID in `.env.local` or Vercel if desired.
- Setup Steps:
  1. In Google Cloud Console, enable **Maps JavaScript API** on your project with an active billing account.
  2. Restrict `VITE_GOOGLE_MAPS_API_KEY` strictly by **HTTP referrers** (e.g., `https://your-domain.vercel.app/*`, `http://localhost:3000/*`) and restrict API scope exclusively to **Maps JavaScript API**.
  3. Set daily usage quotas and Cloud Billing budget alerts before enabling widely.
  4. Set `VITE_GOOGLE_MAPS_API_KEY` in Vercel Environment Variables (or local `.env.local`, never committed) and rebuild (`npm run build`).

## 3. Graceful Degradation & Security Guarantees
- Never expose `VITE_GOOGLE_MAPS_API_KEY` in UI messages, diagnostics exports, error alerts, or logs.
- Async failures (`gm_authFailure`, `RefererNotAllowedMapError`, `ApiNotActivatedMapError`, `BillingNotEnabledMapError`, `OverQuotaMapError`, or offline script errors) automatically revert active map canvases to `Standard Map — OpenStreetMap` with a non-secret, dismissible explanation banner while preserving search selections, routes, and active field mapping sessions.
- Google Maps scripts and tiles (`maps.googleapis.com`, `maps.gstatic.com`, `khms*.googleapis.com`, `mt*.googleapis.com`, `*.ggpht.com`, `maps.google.com`) are configured as `NetworkOnly` in Workbox (`vite.config.ts`) and never cached in Service Worker storage or persisted in Supabase.
- **GIS Data Separation:** Satellite/Hybrid/Roadmap imagery is strictly a visual background reference. Location coordinates, building footprints, and pedestrian walkway edges are saved exclusively from verified device GPS tracks and PostgreSQL/PostGIS data.
