export interface CardinalCompassInfo {
  degrees: number;
  shortLabel: 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';
  fullLabel: string;
}

const COMPASS_SECTORS: ReadonlyArray<{
  shortLabel: CardinalCompassInfo['shortLabel'];
  fullLabel: string;
}> = [
  { shortLabel: 'N', fullLabel: 'North' },
  { shortLabel: 'NE', fullLabel: 'Northeast' },
  { shortLabel: 'E', fullLabel: 'East' },
  { shortLabel: 'SE', fullLabel: 'Southeast' },
  { shortLabel: 'S', fullLabel: 'South' },
  { shortLabel: 'SW', fullLabel: 'Southwest' },
  { shortLabel: 'W', fullLabel: 'West' },
  { shortLabel: 'NW', fullLabel: 'Northwest' },
];

export function normalizeHeadingDegrees(degrees: number): number {
  const mod = ((degrees % 360) + 360) % 360;
  return Number(mod.toFixed(1));
}

export function degreesToCardinalDirection(degrees: number): CardinalCompassInfo {
  const normalized = normalizeHeadingDegrees(degrees);
  const index = Math.round(normalized / 45) % 8;
  const sector = COMPASS_SECTORS[index];
  return {
    degrees: normalized,
    shortLabel: sector.shortLabel,
    fullLabel: sector.fullLabel,
  };
}
