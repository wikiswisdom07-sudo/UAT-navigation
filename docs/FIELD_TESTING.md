# Field Testing & Verification Plan

## 1. Automated Verification (Completed in Codebase)
Run `npm test` to execute the Vitest suite (`src/tests/*.test.{ts,tsx}`):
- `gpsQuality.test.ts`: Accuracy classification, invalid/stale rejection, duplicate & drift filtering, implausible jump detection, gap flagging, stationary inverse-variance weighted averaging, turn-preserving Ramer-Douglas-Peucker simplification, and GeoJSON `[lng, lat]` ordering.
- `dijkstraRouter.test.ts`: Multi-segment shortest paths, bidirectional vs one-way traversal, unverified/draft/closed edge exclusion, step-free rerouting, multi-entrance selection, network snapping tolerances, >=2-reading off-route hysteresis, and GPS uncertainty arrival guards.
- `validationAndSecurity.test.ts`: Publish integrity guards, local recovery buffer persistence, RLS SQL policies, and admin route protection.
- `uiComponents.test.tsx`: `DigitalCompassCard`, `OfflineIndicator`, `PublicMapPage`, and `AdminFieldSurveyRecorderPage` controls.

## 2. Physical Campus Field Testing Protocol (Toru-Orua Site Validation)
Because automated `jsdom` tests cannot emulate physical Bayelsa satellite geometry, multi-path reflection, or device magnetometers, perform the following checks physically on the UAT campus before final academic defense:
1. **Multi-Device GPS Drift & Canopy Check:** Record 3–5 stationary fixes at an open gate vs under campus canopy on both an Android Chrome phone and an iOS Safari phone; verify reported spread (`spreadMeters`) and weighted accuracy.
2. **Walkway Recording & Turn Preservation:** Walk a known L-shaped pedestrian corridor (e.g., Main Gate to Library), pause mid-walk, resume, and verify `raw_geojson` vs `processed_geojson` alignment on `/admin-nav/field-mapping/review/:id`.
3. **Offline Recovery Resilience:** Enable Airplane Mode mid-survey, record 10+ points, close/reopen the tab, restore connectivity, and verify idempotent sync without duplicate `survey_track_points`.
4. **Live Pedestrian Routing & Reroute:** Navigate from Main Gate to a mapped building, deliberately take a perpendicular walkway for 35+ m, and confirm rerouting and arrival guidance activate only after sustained movement.
5. **RLS Verification Script:** Execute `supabase/tests/rls_verification_tests.sql` inside a rolled-back transaction in Supabase SQL Editor.
