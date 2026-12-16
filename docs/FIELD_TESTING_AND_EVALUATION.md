# UAT Navigate — Physical Field Testing & GIS Evaluation Protocol

This document defines the **unexecuted** physical campus verification checklist and Computer Science GIS evaluation methodology for the **University of Africa, Toru-Orua (UAT)** campus navigation platform.

> **Important integrity notice**: No physical GPS measurements or field survey statistics are fabricated in this document. All empirical metrics below are placeholders to be recorded exclusively during actual physical walks on campus with real Android and iOS smartphones.

---

## 1. Pre-Field Device & Browser Checklist

1. **Android Chrome**:
   - Site Settings → Location → **Allow**
   - Android System Settings → Location → **Use precise location** (**ON**)
   - Battery optimization disabled/unrestricted for Chrome during long field walks if desired.
2. **iPhone Safari**:
   - Settings → Privacy & Security → Location Services → **ON**
   - Settings → Privacy & Security → Location Services → Safari Websites → **While Using the App** + **Precise Location ON**
   - On Stage 1 Readiness Check or Digital Compass Card, tap **Enable Compass** to grant iOS `DeviceOrientationEvent` permission.
3. **Authentication & Network**:
   - Sign in at `/admin-nav` using an active administrator account (`super_admin` or `reviewer` if publishing directly).
   - Confirm mobile data is active before starting; test brief offline buffering once walking.

---

## 2. Physical Campus Field Verification Scenarios

### Scenario A — Main Gate to Two Academic Buildings (End-to-End Field Walk)
1. Stand outdoors in clear sky at the **UAT Main Gate**.
2. Open `/admin-nav/field-mapping/new` and verify **Step 1 · Device Readiness Check** reports permission, GPS accuracy, compass, and network status without false red errors.
3. Tap **Get My Location** and record initial warm-up time and reported `±m` uncertainty.
4. Select or create **Main Gate**, snap a photograph via **Take Photo**, and tap **Save Place & Start Walking**.
5. Walk along the real paved pedestrian path to Building B; observe live track plotting, compass orientation, and **Follow Heading** toggle.
6. Stop at Building B's main outdoor entrance, tap **Mark This Place**, allow 2–3 stationary samples to settle, take an entrance photo, and save while walking continues.
7. Walk along the footpath to Building C, tap **More Options → Mark a Junction** at a real path fork along the way, then mark Building C and tap **Finish Mapping**.
8. On **Review Walk**, inspect:
   - Multi-stop segment breakdown (`Main Gate to Building B`, `Building B to Building C`)
   - Raw vs processed tracks
   - Any flagged GPS gap sections (confirm gap-blocked segments cannot auto-publish)
9. Tap **Approve & Publish Campus Map** and verify Stage 7 confirmation.

### Scenario B — Camera Pause, Screen Lock & Offline Buffering
1. While recording outdoors, open the device camera to snap a photo (~15–30 seconds) and return to the browser: confirm walk resumes smoothly without a false gap alert.
2. Lock the phone or switch apps for >2 minutes and walk >30 m, OR toggle Airplane Mode briefly: confirm local recovery snapshot persists across reload (`Continue Your Mapping Session`), and genuine gaps prompt **Resume Mapping / Finish Later / Record Missing Section**.

### Scenario C — Junction Splitting Into Existing Walkway Network
1. Walk a perpendicular path meeting an existing published walkway at a marked junction node (within 25 m).
2. On **Review Walk** or **Pedestrian Routes & Closures (`/admin-nav/routes`)**, preview and confirm **Split Path & Connect**; verify the edge splits cleanly into two connected edges (`Part 1` + `Part 2`) without broken routing.

### Scenario D — Public Pedestrian Navigation Verification (`/map`)
1. Open `/map` on mobile browser as a student/visitor.
2. Tap **Directions**, test both:
   - Choosing a mapped **Start** and **Destination** manually.
   - Using **Use My Current Location** outdoors near a mapped path.
3. Verify walking distance, estimated walking minutes, turn-by-turn steps, **Start Navigation**, off-route calm guidance, and destination **arrival card + entrance photo** on arrival.

---

## 3. Computer Science GIS Evaluation Methodology (To Measure In Live Trials)

| Metric | Measurement Procedure | Target / Research Question |
| --- | --- | --- |
| **Time-to-First-Useful-Fix (TTFF)** | Measure seconds from tapping **Get My Location** until warm-up resolves (`<= 15 m` or settle timeout). Compare cold start vs warm browser cache. | Quantify mobile warm-up latency under open sky vs canopy. |
| **Stationary Coordinate Repeatability (CEP50 / CEP95)** | Capture 10 independent entrance sample sets at fixed known campus landmarks (Main Gate, Library Entrance, Science Block) across 3 days. Measure horizontal dispersion in meters. | Evaluate whether outlier-filtered multi-sample median/weighted estimation reduces scatter vs single fixes. |
| **Track Fidelity vs Ground-Truth Walkways** | Export recorded raw vs processed `path_geojson` polylines and compare cross-track error against physical walkway centerlines. | Assess stationary drift suppression and spike filtering accuracy. |
| **Graph Connectivity & Shortest-Path Validity** | Test Dijkstra route selection (`distance` vs `accessible`) across all published building pairs after junction splits and simulated closures. | Confirm 0 synthetic lines across gaps and 100% detour compliance on closed edges. |
| **Public Arrival & Field Completion Usability** | Record task completion rate and step count for first-time mappers (10-step guide) and public wayfinders. | Evaluate real-world usability for non-GIS university staff and students. |
