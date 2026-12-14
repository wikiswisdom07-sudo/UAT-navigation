# Pedestrian Navigation Graph Architecture

## 1. Graph Model
UAT Navigate models campus walkability as a geospatial topological graph stored in PostgreSQL/PostGIS (`0005_phase3_geospatial_enums_and_tables.sql`):
- **Nodes (`navigation_nodes`):** Building entrances (`entrance`), walkway intersections (`junction`), campus gates (`gate`), building anchor points (`building_centroid`), crossings (`crossing`), and staircases/ramps (`stairs`). Each node stores `location_id`, `entrance_id`, `is_step_free`, `verification_status`, and `publication_status`.
- **Edges (`navigation_edges`):** Verified pedestrian walkway polylines (`path_geojson` + PostGIS `path_geom`) linking `from_node_id` to `to_node_id`, storing `distance_meters` (automatically computed from `ST_Length(path_geom::geography)`), `directionality` (`bidirectional` or `forward_only`), `surface_type`, `is_step_free`, `is_covered`, `is_pedestrian_accessible`, and `is_closed`.

## 2. Integrity Guards Enforced at Database Level
In `0006_phase3_functions_rls_and_audit.sql`:
- **25-Metre Endpoint Snap Guard:** Edges cannot reference start/end geometry points more than 25 m away from their linked `from_node_id` and `to_node_id` coordinates, preventing disconnected "floating" paths.
- **Node Verification Guard:** Published edges require both endpoint nodes to be `verified` and `published`.
- **Atomic Release (`publish_campus_navigation_graph`):** Reviewer/Super Admin publication promotes verified draft nodes/edges together and logs an immutable `map_revisions` snapshot.

## 3. Temporary Route Closures (`route_closures`)
Flooded walkways, construction zones, or restricted passages can be closed temporarily in `/admin-nav/routes` without deleting underlying geometry, and reopened later with one click.
