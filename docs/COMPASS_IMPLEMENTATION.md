# Digital Compass & Heading Implementation

## 1. Browser Sensor Strategy (`src/lib/hooks/useDeviceCompass.ts`)
UAT Navigate prioritizes true/magnetic compass readings across platforms while remaining honest when orientation sensors are absent or uncalibrated:
1. **iOS Safari (`webkitCompassHeading`):** Requests explicit user-gesture permission via `DeviceOrientationEvent.requestPermission()` when tapping **Enable Compass**, then reads clockwise degrees directly from `webkitCompassHeading`.
2. **Android / Standard Browsers:** Listens to `deviceorientationabsolute` (and fallback `deviceorientation`) and converts counter-clockwise `alpha` into clockwise bearing (`(360 - alpha) mod 360`), surfacing `isAbsolute` so users know whether magnetic North or relative heading is active.
3. **Desktop / Sensor-Unavailable Fallback:** If no sensor event arrives within 3.5 seconds, `permissionState` transitions cleanly to `unavailable`, displaying GPS travel course over ground (`coords.heading`) when moving or a North-up map indicator when stationary.

## 2. Cardinal Sector Mapping (`src/lib/geospatial/compass.ts`)
`degreesToCardinalDirection(degrees)` normalizes angles to `[0, 360)` and maps 45-degree sectors cleanly (`N`, `NE`, `E`, `SE`, `S`, `SW`, `W`, `NW`).

## 3. User Interface (`src/components/field/DigitalCompassCard.tsx`)
Displays the rotating directional arrow, degree azimuth, cardinal label, sensor source (`Device Compass (Magnetic North)`, `Device Orientation (Relative)`, or `GPS Travel Course`), and calibration guidance without fabricating sensor output.
