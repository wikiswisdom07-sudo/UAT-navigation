export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function buildUniqueLocationSlug(input: string): string {
  const base = slugify(input) || 'place';
  const suffix = Date.now().toString(36).slice(-4);
  return `${base}-${suffix}`;
}

export interface CoordinateValidationResult {
  valid: boolean;
  latitude: number | null;
  longitude: number | null;
  error?: string;
}

export function validateCoordinates(
  latInput: string,
  lngInput: string,
): CoordinateValidationResult {
  const latTrim = latInput.trim();
  const lngTrim = lngInput.trim();

  if (!latTrim && !lngTrim) {
    return { valid: true, latitude: null, longitude: null };
  }

  if (!latTrim || !lngTrim) {
    return {
      valid: false,
      latitude: null,
      longitude: null,
      error: 'Both latitude and longitude are required when specifying coordinates.',
    };
  }

  const lat = Number(latTrim);
  const lng = Number(lngTrim);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return {
      valid: false,
      latitude: null,
      longitude: null,
      error: 'Latitude and longitude must be valid decimal numbers.',
    };
  }

  if (lat < -90 || lat > 90) {
    return {
      valid: false,
      latitude: null,
      longitude: null,
      error: 'Latitude must be between -90 and 90 degrees.',
    };
  }

  if (lng < -180 || lng > 180) {
    return {
      valid: false,
      latitude: null,
      longitude: null,
      error: 'Longitude must be between -180 and 180 degrees.',
    };
  }

  if (lat === 0 && lng === 0) {
    return {
      valid: false,
      latitude: null,
      longitude: null,
      error: 'Coordinates (0, 0) are invalid for campus locations.',
    };
  }

  return {
    valid: true,
    latitude: Number(lat.toFixed(7)),
    longitude: Number(lng.toFixed(7)),
  };
}

export interface LocationPublishCheckInput {
  name: string;
  campusId: string;
  categoryId: string;
  latitude: number | null;
  longitude: number | null;
  parentLocationId: string | null;
  verificationStatus: string;
}

export function getPublishValidationErrors(input: LocationPublishCheckInput): string[] {
  const errors: string[] = [];

  if (!input.name.trim() || input.name.trim().length < 2) {
    errors.push('Location name must be at least 2 characters.');
  }
  if (!input.campusId) {
    errors.push('Campus selection is required.');
  }
  if (!input.categoryId) {
    errors.push('Location category is required.');
  }
  if (input.verificationStatus !== 'verified') {
    errors.push('Location verification status must be set to Verified before publication.');
  }
  const hasCoords = input.latitude !== null && input.longitude !== null;
  if (!hasCoords && !input.parentLocationId) {
    errors.push(
      'Location must have verified coordinates or reference a verified parent building.',
    );
  }

  return errors;
}
