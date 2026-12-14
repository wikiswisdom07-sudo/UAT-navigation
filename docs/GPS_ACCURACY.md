# GPS Accuracy, Quality Filtering & Geometry Processing

## 1. Accuracy Classification Thresholds
Configurable in `/admin-nav/settings` (`application_settings` table) with defaults in `src/lib/geospatial/gpsQuality.ts`:
- **Preferred (`<= 10 m`):** High-confidence civilian smartphone GPS fix outdoors.
- **Caution (`10–25 m`):** Usable under light tree canopy or near low buildings; marked for awareness.
- **Poor (`> 25 m`):** High uncertainty; warns the user, pauses arrival/rerouting declarations during live navigation, and avoids inflating distance unless genuine large displacement occurs.
- **Rejected:** Invalid coordinates (`(0,0)`, `NaN`, out-of-range lat/lng), negative accuracy, stale timestamps (`> 30 s`), exact duplicates, or implausible pedestrian jump speeds (`> 6.5 m/s` over `> 15 m`).

## 2. Stationary Drift Prevention
Walking tracks filter minor coordinate jitter when stationary using an adaptive movement floor (`max(2.2 m, min(5 m, accuracy * 0.25))`), while still preserving genuine turns (`>= 22°` heading change over `>= 1.2 m`).

## 3. Stationary Multi-Sample Weighted Averaging
For facility and entrance pins (`aggregateStationarySamples`), readings are weighted by inverse variance:

$$w_i = \frac{1}{\max(\text{accuracy}_i, 1)^2}$$

If non-poor readings exist, poor readings (`> 25 m`) are excluded from the weighted centroid. Reported uncertainty is preserved honestly as `max(bestAccuracy, maxSpreadMeters)`.

## 4. Signal Gap Detection & Turn-Preserving Simplification
- **Signal Gaps:** Elapsed delays `> 15 s` combined with `> 12 m` jumps set `is_gap_marker = true`, warn reviewers, and do not falsely add straight-line jump distance across unwalked areas.
- **Simplification:** `simplifyTrackPreservingTurns` applies Ramer-Douglas-Peucker simplification with a conservative `1.5 m` perpendicular tolerance so straight walkways are cleanly generalized without cutting corners through buildings.
- **Non-Destructive Separation:** Raw GPS track points remain untouched in `survey_track_points` and `survey_segments.raw_geojson`; cleaned routes are stored separately in `processed_geojson`.
