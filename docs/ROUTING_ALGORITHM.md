# Pedestrian Routing & Live Navigation Algorithm

## 1. Deterministic Dijkstra Shortest-Path Engine (`src/lib/routing/dijkstraRouter.ts`)
Campus pedestrian routing runs deterministically in the browser over the verified graph loaded from Supabase (`fetchPublicNavigationGraph`), guaranteeing zero external routing API costs and instant offline resilience once loaded.

### Edge Eligibility Filtering (`isEdgeEligibleForPublicRouting`)
An edge is traversed only if:
- Both the edge and its endpoint nodes have `verification_status = 'verified'` and `publication_status = 'published'`.
- `is_pedestrian_accessible = true`, `is_closed = false`, and the edge ID is not in `activeClosedEdgeIds`.
- `distanceMeters > 0`.
- When `stepFreeOnly` is enabled, both the edge and its endpoint nodes satisfy `isStepFree = true`.

### Weighting & Multi-Entrance Selection
- Base weight equals geodesic walkway length (`distanceMeters`). When `preferCovered` is enabled, uncovered paths incur a `1.15×` preference penalty.
- `findBestRouteBetweenNodes` evaluates all verified entrance/building nodes for the origin and destination and selects the shortest connected path.
- If no connected verified path exists, the router refuses to invent a straight-line path and displays: *"No verified walking route is currently available between these locations."*

## 2. Turn-by-Turn Instructions, Network Snapping & Live Tracking
- **Turn Generation (`generateTurnByTurnInstructions`):** Computes bearing deltas between consecutive edge tangents (`computeTurnAngleDegrees`) to emit `depart`, `straight`, `slight_left`, `left`, `slight_right`, `right`, and `arrive` steps.
- **Network Matching (`matchUserPositionToNetwork`):** Projects live GPS coordinates onto nearby open walkways within `network_match_tolerance_meters` (default `35 m`), refusing unsafe matching when GPS accuracy exceeds `60 m`.
- **Off-Route Hysteresis & Arrival Guard (`evaluateLiveNavigationProgress`):** Requires at least **2 consecutive reliable GPS readings** (`accuracy <= 30 m`) beyond `30 m` off-route before rerouting, and blocks arrival confirmation whenever GPS uncertainty exceeds `25 m`.
