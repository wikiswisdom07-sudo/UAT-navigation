import { Compass, Navigation2 } from 'lucide-react';
import { degreesToCardinalDirection } from '../../lib/geospatial/compass';
import { useDeviceCompass } from '../../lib/hooks/useDeviceCompass';

interface DigitalCompassCardProps {
  gpsCourseDegrees?: number | null;
  compact?: boolean;
  followHeading?: boolean;
  onToggleFollowHeading?: () => void;
  onResetNorth?: () => void;
}

export function DigitalCompassCard({
  gpsCourseDegrees = null,
  compact = false,
  followHeading = false,
  onToggleFollowHeading,
  onResetNorth,
}: DigitalCompassCardProps) {
  const {
    headingDegrees,
    isAbsolute,
    permissionState,
    statusNote,
    requestCompassPermission,
  } = useDeviceCompass(true);

  const effectiveHeading =
    headingDegrees !== null ? headingDegrees : gpsCourseDegrees;
  const headingSource =
    headingDegrees !== null
      ? isAbsolute
        ? 'Device Compass (Magnetic North)'
        : 'Device Orientation (Relative)'
      : gpsCourseDegrees !== null
        ? 'GPS Travel Course'
        : 'Heading Unavailable';

  const cardinal =
    effectiveHeading !== null
      ? degreesToCardinalDirection(effectiveHeading)
      : null;

  return (
    <div
      className={`rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white ${
        compact ? 'p-3' : 'p-4'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-[#DCE5DF] bg-[#F3F7F4]">
            <span className="absolute top-0.5 text-[9px] font-bold text-[#ED2637]">
              N
            </span>
            {effectiveHeading !== null ? (
              <Navigation2
                className="h-5 w-5 text-[#205A3E] transition-transform duration-150"
                style={{ transform: `rotate(${Math.round(effectiveHeading)}deg)` }}
                aria-hidden="true"
              />
            ) : (
              <Compass className="h-5 w-5 text-[#61736B]" aria-hidden="true" />
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <span className="text-base font-bold text-[#17231E] tabular-nums">
                {cardinal ? `${Math.round(cardinal.degrees)}° ${cardinal.shortLabel}` : '—'}
              </span>
              {cardinal ? (
                <span className="text-xs font-medium text-[#39865F]">
                  {cardinal.fullLabel}
                </span>
              ) : null}
            </div>
            <p className="text-[11px] font-medium text-[#43554D] truncate">
              {headingSource}
            </p>
            <p className="text-[11px] text-[#61736B] leading-snug">{statusNote}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {permissionState === 'prompt' ? (
            <button
              type="button"
              onClick={() => void requestCompassPermission()}
              className="min-h-[44px] shrink-0 rounded-[var(--radius-control)] bg-[#205A3E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#184730] cursor-pointer"
            >
              Enable Compass
            </button>
          ) : null}
          {onToggleFollowHeading ? (
            <button
              type="button"
              onClick={onToggleFollowHeading}
              aria-pressed={followHeading}
              className={`min-h-[44px] shrink-0 rounded-[var(--radius-control)] border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                followHeading
                  ? 'border-[#205A3E] bg-[#205A3E] text-white'
                  : 'border-[#DCE5DF] bg-[#F8FAF9] text-[#17231E] hover:bg-[#EDF3EF]'
              }`}
            >
              {followHeading ? 'Following You' : 'Follow Heading'}
            </button>
          ) : null}
          {onResetNorth && followHeading ? (
            <button
              type="button"
              onClick={onResetNorth}
              className="min-h-[44px] shrink-0 rounded-[var(--radius-control)] border border-[#DCE5DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
            >
              North-Up
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
