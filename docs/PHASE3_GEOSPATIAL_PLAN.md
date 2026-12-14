# UAT Navigate — Phase 3 Geospatial & Routing Integration Plan

This document specifies how Phase 3 capabilities (field walking GPS recorder, pedestrian path network, and shortest-path routing) integrate with the Phase 2 Supabase PostgreSQL + PostGIS schema without breaking existing tables or published records.

---

## 1. Compatibility with Phase 2 Tables

Phase 2 provides the foundational spatial entities in WGS84 (`SRID 4326`):

- `public.campuses`: Campus boundary polygon (`boundary_geom`), verified center (`center_location`).
- `public.campus_locations`: Facility points (`location_point`), building footprints (`footprint_geom`), indoor hierarchy (`parent_location_id`, `floor_info`, `room_number`), and publication workflow (`verification_status`, `publication_status`).
- `public.location_entrances`: Verified entry points (`entrance_point`, `access_type`) anchored via `location_id REFERENCES public.campus_locations(id)`.

Phase 3 links directly to `campuses.id`, `campus_locations.id`, and `location_entrances.id` rather than duplicating building names or coordinates.

---

## 2. Planned Phase 3 Tables

### A. Field Survey & GPS Track Recording (`/admin-nav/field-mapping`)
- `survey_sessions`: Tracks surveyor `recorded_by`, `campus_id`, device info, start/end timestamps, and review status (`draft`, `pending_review`, `approved`, `rejected`).
- `gps_track_points`: Ordered `(session_id, sequence_number, latitude, longitude, point_geom, accuracy_meters, speed_mps, recorded_at)` points collected during walking surveys.
- `survey_checkpoints`: Tagged waypoints along a walk (`location_id`, `entrance_id`, `checkpoint_type`, `notes`) used to snap paths to real building entrances.

### B. Pedestrian Routing Graph (`/admin-nav/routes`)
- `navigation_nodes`: Intersections, footpath bends, and entrance anchor nodes (`node_geom`, optional `location_id`, optional `entrance_id`, `is_accessible`).
- `navigation_edges`: Directed or bidirectional walkable path segments `(from_node_id, to_node_id, path_geom, distance_meters, surface_type, is_covered, is_step_free, slope_grade, publication_status)`.
- `path_closures`: Time-bounded or maintenance closures `(edge_id, reason, starts_at, ends_at, is_active)` checked during route calculation.
- `route_verifications`: Reviewer sign-off records confirming that generated pedestrian paths were walked and verified in Toru-Orua.
- `map_revisions`: Versioned snapshots/changelogs of published campus geometry updates.

---

## 3. Routing Engine & Entrance Snapping Strategy

1. When a user navigates to a building (`campus_locations`), the routing engine resolves the nearest verified `public` record in `location_entrances` (falling back to `campus_locations.location_point` or `parent_location_id` entrance if indoor).
2. Shortest-path calculation (Dijkstra / A*) runs over `published` `navigation_edges` excluding active `path_closures`, optionally preferring `is_step_free = true` edges for accessibility mode.
3. No unverified draft edges or restricted entrances are exposed to public visitors through RLS.
