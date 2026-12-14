# Field Mapping Guide for Campus Mappers

This guide explains how authorized `campus_mapper`, `reviewer`, and `super_admin` operators map buildings and pedestrian walkways on the UAT Toru-Orua campus using `/admin-nav/field-mapping`.

## 1. Before Heading Outdoors
1. Ensure mobile location services (High Accuracy GPS) are turned ON.
2. Open UAT Navigate over **HTTPS** on Chrome (Android) or Safari (iOS) and optionally install the PWA via **Install App** so the interface remains cached even in weak-signal zones.
3. Sign in at `/admin-nav/login` and navigate to **Field Mapping**.
4. Tap **Allow Wake Lock** on the survey recorder so the screen stays awake while walking.

## 2. Capturing a Building or Facility Entrance (`Capture Location`)
1. Stand directly outside the **primary public entrance** (avoid standing under thick reinforced concrete overhangs when taking fixes).
2. Open **Capture Location** and tap **Take Sample** 3 to 5 times, waiting 2–3 seconds between readings.
3. Review the computed **weighted centroid**, **spread (metres)**, and **combined uncertainty**.
4. Take/attach an exterior entrance photograph (EXIF camera/GPS tags are stripped in the browser before upload).
5. Enter the Facility Name, Category, Faculty/Department, and clear **Where to enter** instructions, then tap **Save Draft Location**.

## 3. Recording a Pedestrian Walkway Survey
1. Enter a descriptive **Survey Route / Walkway Name** (e.g., *Main Gate to Faculty of Science Walkway*) and select the starting location if applicable.
2. Tap **Start Recording** and walk along the actual center of the pedestrian walkway at a normal steady pace.
3. Use large touch buttons along the walk:
   - **Mark Junction:** Record key intersections where multiple walkways meet.
   - **Mark Stop:** Record intermediate building entrances or landmarks.
   - **Take Photograph / Add Note:** Document stairs, covered corridors, drainage crossings, or surface changes.
   - **Pause / Resume:** Pause if you step indoors or stop for a break so stationary drift does not accumulate.
4. Tap **Finish & Review** when you reach the destination entrance.

## 4. Offline & Interruption Recovery
If mobile data drops in parts of Toru-Orua, recorded points automatically persist in the browser's temporary local recovery buffer (`surveyRecoveryBuffer.ts`). When connectivity returns, tap **Sync** or open the unfinished survey banner on `/admin-nav/field-mapping` to push missing points idempotently to Supabase.
