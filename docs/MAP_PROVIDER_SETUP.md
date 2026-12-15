# Map Provider Setup & Basemap Modes

UAT Navigate supports multiple interchangeable basemap visualizations in `src/components/map/CampusMapProviderCanvas.tsx` while keeping Supabase/PostGIS as the single authoritative source of campus data.

## 1. Supported Basemap Modes
1. **OpenStreetMap (Default — `leaflet_osm`):** Rendered via Leaflet. Requires no API key or billing account.
2. **Campus-Only Vector Overlay (`campus_only`):** Renders UAT's verified markers, entrances, and pedestrian pathways over a clean offline grid layer so campus navigation remains functional when external tile servers are offline or blocked.
3. **Official Google Maps JS API (Optional — `google_roadmap`, `google_satellite`, `google_hybrid`):** Enabled when `VITE_GOOGLE_MAPS_API_KEY` is configured and selected in `/admin-nav/settings`.

## 2. Enabling Google Maps Safely
1. Create a Google Cloud Project with the **Maps JavaScript API** enabled.
2. Restrict the API key in Google Cloud Console:
   - **Application restrictions:** HTTP referrers (`https://your-domain.vercel.app/*`, `http://localhost:3000/*`).
   - **API restrictions:** Maps JavaScript API only.
3. Configure daily request quota limits and billing alerts to avoid unexpected charges.
4. Add `VITE_GOOGLE_MAPS_API_KEY="..."` to `.env.local` (development) or Vercel Project Environment Variables (production). When left empty (`""`) or omitted, `src/config/env.ts` automatically keeps Leaflet + OpenStreetMap and `Campus-Only` active without prompting for paid keys.
5. **Licensing Compliance:** Never scrape, mirror, or cache Google Maps tiles in the PWA service worker or database (Workbox uses `NetworkOnly` for `maps.googleapis.com` / `maps.gstatic.com`).
