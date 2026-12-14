# GIS Data Collection Methodology — UAT Navigate

## 1. Independent Primary Field Data Principle
UAT Navigate does not scrape, copy, or infer campus facility coordinates or walkway lines from external map tiles. All spatial records published to students, staff, and visitors at the University of Africa, Toru-Orua (UAT) are collected directly on site by authorized campus mappers using smartphone GPS receivers and physical inspection.

## 2. Coordinate Reference System & Storage Format
- **Spatial Reference:** WGS84 Geographic Coordinates (`EPSG:4326`).
- **Database Storage:** PostGIS `geometry(Point, 4326)` and `geometry(LineString, 4326)` columns alongside explicit numeric `latitude` and `longitude` columns synchronized via database triggers (`0006_phase3_functions_rls_and_audit.sql`).
- **GeoJSON Ordering:** GeoJSON payloads strictly follow RFC 7946 `[longitude, latitude]` coordinate pairs, enforced by `lineStringGeoJsonFromCoords()` in `src/lib/geospatial/geometry.ts`.

## 3. Data Provenance & Auditability
Every captured facility and walkway retains:
- `collection_method` (`field_gps_survey`, `manual_verified_entry`, etc.)
- `survey_accuracy_meters` and `coordinate_provenance`
- Raw unmodified `survey_track_points` and `raw_geojson` preserved separately from `processed_geojson`
- Full `audit_logs` attribution linked to the authenticated administrator.

## 4. Academic & Operational Workflow
1. Capture building footprints/entrances using stationary multi-sample averaging (`Capture Location`).
2. Walk connecting campus footpaths/walkways with continuous GPS tracking (`Start Recording`).
3. Inspect tracks in `/admin-nav/field-mapping/review/:id`, exclude signal outliers, and snap endpoints to entrance/junction nodes.
4. Promote verified segments to the campus navigation graph and publish a versioned `map_revisions` snapshot.
