import { APP_ENV_CONFIG } from '../../config/env';
import {
  computeEnclosingCircle,
  computePolygonBounds,
  haversineDistanceMeters,
  isCommunityDiscoveryOperational,
  isPointInsidePolygon,
  isValidCoordinatePair,
  validateBoundaryPolygonGeoJson,
  type BoundaryCoverageRecordLike,
} from '../geospatial/polygonCoverage';
import type { PublicLocationRecord } from '../services/campusDataService';
import type { Database } from '../supabase/schema.types';
import {
  getGooglePlacesCapabilityState,
  loadGooglePlacesLibrary,
  markGooglePlacesPhotosUnsupported,
  reportGooglePlacesRuntimeError,
  type GooglePlaceInstanceLike,
  type GooglePlacesCapabilityState,
} from './googleMapsLoader';

export type CommunityPlaceCurationRow =
  Database['public']['Tables']['community_place_curations']['Row'];

export type AroundCampusCategoryKey =
  | 'all'
  | 'educational'
  | 'university_facilities'
  | 'student_accommodation'
  | 'shops'
  | 'food'
  | 'healthcare'
  | 'pharmacy'
  | 'religious'
  | 'transport'
  | 'landmarks';

export interface AroundCampusCategorySpec {
  key: AroundCampusCategoryKey;
  label: string;
  shortLabel: string;
  includedPrimaryTypes: string[];
  defaultTextQuery: string;
}

export const AROUND_CAMPUS_CATEGORIES: readonly AroundCampusCategorySpec[] = [
  {
    key: 'all',
    label: 'All Community Places',
    shortLabel: 'All',
    includedPrimaryTypes: [
      'university',
      'school',
      'lodging',
      'supermarket',
      'restaurant',
      'hospital',
      'pharmacy',
      'church',
      'mosque',
      'bus_station',
      'point_of_interest',
    ],
    defaultTextQuery: 'Toru-Orua',
  },
  {
    key: 'educational',
    label: 'Educational institutions',
    shortLabel: 'Education',
    includedPrimaryTypes: ['school', 'primary_school', 'secondary_school', 'university', 'library'],
    defaultTextQuery: 'school',
  },
  {
    key: 'university_facilities',
    label: 'University facilities',
    shortLabel: 'Uni Facilities',
    includedPrimaryTypes: ['university', 'library', 'auditorium', 'community_center'],
    defaultTextQuery: 'university facility',
  },
  {
    key: 'student_accommodation',
    label: 'Student accommodation',
    shortLabel: 'Accommodation',
    includedPrimaryTypes: ['lodging', 'guest_house', 'hostel', 'apartment_building'],
    defaultTextQuery: 'lodge hostel accommodation',
  },
  {
    key: 'shops',
    label: 'Shops and supermarkets',
    shortLabel: 'Shops',
    includedPrimaryTypes: ['supermarket', 'grocery_store', 'convenience_store', 'store', 'shopping_mall'],
    defaultTextQuery: 'supermarket shop',
  },
  {
    key: 'food',
    label: 'Food and restaurants',
    shortLabel: 'Food',
    includedPrimaryTypes: ['restaurant', 'cafe', 'fast_food_restaurant', 'bakery'],
    defaultTextQuery: 'restaurant food',
  },
  {
    key: 'healthcare',
    label: 'Healthcare facilities',
    shortLabel: 'Healthcare',
    includedPrimaryTypes: ['hospital', 'medical_clinic', 'doctor', 'medical_lab'],
    defaultTextQuery: 'hospital clinic health',
  },
  {
    key: 'pharmacy',
    label: 'Pharmacies',
    shortLabel: 'Pharmacies',
    includedPrimaryTypes: ['pharmacy', 'drugstore'],
    defaultTextQuery: 'pharmacy chemist',
  },
  {
    key: 'religious',
    label: 'Religious establishments',
    shortLabel: 'Religious',
    includedPrimaryTypes: ['church', 'mosque', 'place_of_worship'],
    defaultTextQuery: 'church mosque worship',
  },
  {
    key: 'transport',
    label: 'Transport locations',
    shortLabel: 'Transport',
    includedPrimaryTypes: ['bus_station', 'bus_stop', 'transit_station', 'taxi_stand', 'parking'],
    defaultTextQuery: 'bus stop motor park transport',
  },
  {
    key: 'landmarks',
    label: 'Other relevant public landmarks',
    shortLabel: 'Landmarks',
    includedPrimaryTypes: ['point_of_interest', 'bank', 'atm', 'post_office', 'park', 'civic_structure'],
    defaultTextQuery: 'landmark bank plaza',
  },
] as const;

export interface EphemeralPlacePhoto {
  uri: string;
  attributions: Array<{
    displayName: string;
    uri: string | null;
  }>;
}

export interface CommunityGooglePlaceCandidate {
  placeId: string;
  name: string;
  formattedAddress: string | null;
  latitude: number;
  longitude: number;
  primaryType: string | null;
  primaryTypeLabel: string | null;
  types: string[];
  aroundCategory: AroundCampusCategoryKey;
  googleMapsUri: string | null;
  businessStatus: string | null;
  attributions: Array<{ provider: string; providerUri: string | null }>;
  photos: EphemeralPlacePhoto[];
  insideApprovedBoundary: boolean;
  sourceLabel:
    | 'Google Maps — Community Location'
    | 'UAT Navigate — Verified Community Location';
  curation: CommunityPlaceCurationRow | null;
}

export interface CommunityAutocompletePrediction {
  placeId: string;
  primaryText: string;
  secondaryText: string | null;
  fullText: string;
  toPlace: () => GooglePlaceInstanceLike;
}

export interface CommunitySearchOptions {
  apiKey?: string;
  boundary: BoundaryCoverageRecordLike | null | undefined;
  globalDiscoveryEnabled?: boolean;
  curations?: CommunityPlaceCurationRow[];
  campusLocations?: PublicLocationRecord[];
  maxResults?: number;
  allowOutsidePreview?: boolean; // Strictly for Admin boundary verification preview ONLY
}

export interface CommunitySearchResponse<T> {
  ok: boolean;
  items: T[];
  excludedOutsideCount: number;
  excludedDuplicateCount: number;
  capability: GooglePlacesCapabilityState;
  blockedReason: string | null;
}

const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

const BASIC_SEARCH_FIELDS = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'primaryType',
  'primaryTypeDisplayName',
  'types',
  'googleMapsURI',
  'businessStatus',
  'attributions',
];

const DETAIL_FIELDS_WITH_PHOTOS = [
  ...BASIC_SEARCH_FIELDS,
  'photos',
];

function readLatLng(loc: GooglePlaceInstanceLike['location']): { lat: number; lng: number } | null {
  if (!loc) return null;
  const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
  const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
  if (!isValidCoordinatePair(lat, lng)) return null;
  return { lat, lng };
}

export function mapGoogleTypesToAroundCategory(
  primaryType?: string | null,
  types?: string[] | null,
): AroundCampusCategoryKey {
  const allTypes = new Set(
    [primaryType ?? '', ...(types ?? [])]
      .map((t) => t.toLowerCase().trim())
      .filter(Boolean),
  );

  for (const cat of AROUND_CAMPUS_CATEGORIES) {
    if (cat.key === 'all') continue;
    if (cat.includedPrimaryTypes.some((t) => allTypes.has(t))) {
      return cat.key;
    }
  }
  return 'landmarks';
}

function extractEphemeralPhotos(
  place: GooglePlaceInstanceLike,
  photosAllowed: boolean,
): EphemeralPlacePhoto[] {
  if (!photosAllowed || !Array.isArray(place.photos)) return [];
  const results: EphemeralPlacePhoto[] = [];
  for (const photo of place.photos.slice(0, 3)) {
    if (typeof photo.getURI !== 'function') continue;
    try {
      const uri = photo.getURI({ maxWidth: 640 });
      if (!uri) continue;
      const attributions = Array.isArray(photo.authorAttributions)
        ? photo.authorAttributions
            .filter((a) => Boolean(a?.displayName))
            .map((a) => ({
              displayName: String(a.displayName),
              uri: a.uri ?? null,
            }))
        : [];
      results.push({ uri, attributions });
    } catch {
      // Ignore individual photo URI failure
    }
  }
  return results;
}

function normalizeCandidate(
  place: GooglePlaceInstanceLike,
  boundaryGeoJson: unknown,
  curationsByPlaceId: Map<string, CommunityPlaceCurationRow>,
  photosAllowed: boolean,
): CommunityGooglePlaceCandidate | null {
  const placeId = typeof place.id === 'string' ? place.id.trim() : '';
  const name = typeof place.displayName === 'string' ? place.displayName.trim() : '';
  const coords = readLatLng(place.location);
  if (!placeId || !name || !coords) {
    return null;
  }

  const insideApprovedBoundary = isPointInsidePolygon(
    coords.lat,
    coords.lng,
    boundaryGeoJson,
  );
  const curation = curationsByPlaceId.get(placeId) ?? null;

  return {
    placeId,
    name,
    formattedAddress: place.formattedAddress ?? null,
    latitude: coords.lat,
    longitude: coords.lng,
    primaryType: place.primaryType ?? null,
    primaryTypeLabel: place.primaryTypeDisplayName ?? null,
    types: Array.isArray(place.types) ? place.types : [],
    aroundCategory: mapGoogleTypesToAroundCategory(place.primaryType, place.types),
    googleMapsUri: place.googleMapsURI ?? null,
    businessStatus: place.businessStatus ?? null,
    attributions: Array.isArray(place.attributions)
      ? place.attributions
          .filter((a) => Boolean(a?.provider))
          .map((a) => ({
            provider: String(a.provider),
            providerUri: a.providerURI ?? null,
          }))
      : [],
    photos: extractEphemeralPhotos(place, photosAllowed),
    insideApprovedBoundary,
    sourceLabel: curation?.is_verified_by_uat
      ? 'UAT Navigate — Verified Community Location'
      : 'Google Maps — Community Location',
    curation,
  };
}

export function normalizePlaceNameForDedup(name: string): string {
  return name
    .toLowerCase()
    .replace(/university of africa/g, 'uat')
    .replace(/\b(the|at|of|toru|orua|toru-orua|campus|building|block)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function namesLikelyMatch(a: string, b: string): boolean {
  const na = normalizePlaceNameForDedup(a);
  const nb = normalizePlaceNameForDedup(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 4 && nb.length >= 4 && (na.includes(nb) || nb.includes(na))) {
    return true;
  }
  const tokensA = new Set(na.split(' ').filter(Boolean));
  const tokensB = new Set(nb.split(' ').filter(Boolean));
  let overlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) overlap += 1;
  }
  const unionSize = new Set([...tokensA, ...tokensB]).size;
  return unionSize > 0 && overlap / unionSize >= 0.7;
}

/**
 * Deduplicates Google Places candidates against verified UAT campus/community records.
 * Verified UAT records ALWAYS take precedence over duplicate Google records.
 */
export function isDuplicateOfCampusRecord(
  candidate: CommunityGooglePlaceCandidate,
  campusLocations: PublicLocationRecord[],
): PublicLocationRecord | null {
  if (candidate.curation?.duplicate_campus_location_id) {
    const explicit = campusLocations.find(
      (loc) => loc.id === candidate.curation?.duplicate_campus_location_id,
    );
    if (explicit) return explicit;
  }

  for (const loc of campusLocations) {
    if (loc.google_place_id && loc.google_place_id === candidate.placeId) {
      return loc;
    }
    if (loc.latitude === null || loc.longitude === null) continue;
    const distance = haversineDistanceMeters(
      { lat: candidate.latitude, lng: candidate.longitude },
      { lat: loc.latitude, lng: loc.longitude },
    );
    if (distance <= 35 && namesLikelyMatch(candidate.name, loc.name)) {
      return loc;
    }
    if (distance <= 120 && namesLikelyMatch(candidate.name, loc.name)) {
      return loc;
    }
  }

  return null;
}

function postFilterAndSortCandidates(
  rawPlaces: GooglePlaceInstanceLike[],
  options: CommunitySearchOptions,
  photosAllowed: boolean,
): {
  items: CommunityGooglePlaceCandidate[];
  excludedOutsideCount: number;
  excludedDuplicateCount: number;
} {
  const curations = options.curations ?? [];
  const curationsByPlaceId = new Map(curations.map((c) => [c.google_place_id, c]));
  const campusLocations = options.campusLocations ?? [];
  const boundaryGeoJson = options.boundary?.boundary_geojson ?? null;

  let excludedOutsideCount = 0;
  let excludedDuplicateCount = 0;
  const seenPlaceIds = new Set<string>();
  const accepted: CommunityGooglePlaceCandidate[] = [];

  for (const raw of rawPlaces) {
    const candidate = normalizeCandidate(raw, boundaryGeoJson, curationsByPlaceId, photosAllowed);
    if (!candidate) continue;
    if (seenPlaceIds.has(candidate.placeId)) continue;
    seenPlaceIds.add(candidate.placeId);

    if (!candidate.insideApprovedBoundary && !options.allowOutsidePreview) {
      excludedOutsideCount += 1;
      continue;
    }

    if (!options.allowOutsidePreview && candidate.curation?.curation_status === 'hidden') {
      continue;
    }

    if (!options.allowOutsidePreview && isDuplicateOfCampusRecord(candidate, campusLocations)) {
      excludedDuplicateCount += 1;
      continue;
    }

    accepted.push(candidate);
  }

  accepted.sort((a, b) => {
    const aFeatured = a.curation?.curation_status === 'featured' ? 0 : 1;
    const bFeatured = b.curation?.curation_status === 'featured' ? 0 : 1;
    if (aFeatured !== bFeatured) return aFeatured - bFeatured;
    const aVerified = a.curation?.is_verified_by_uat ? 0 : 1;
    const bVerified = b.curation?.is_verified_by_uat ? 0 : 1;
    if (aVerified !== bVerified) return aVerified - bVerified;
    return a.name.localeCompare(b.name);
  });

  return {
    items: accepted,
    excludedOutsideCount,
    excludedDuplicateCount,
  };
}

function checkCoveragePrerequisite(
  options: CommunitySearchOptions,
): {
  allowed: boolean;
  blockedReason: string | null;
  bounds: { north: number; south: number; east: number; west: number } | null;
  circle: { center: { lat: number; lng: number }; radiusMeters: number } | null;
} {
  if (!options.allowOutsidePreview) {
    if (
      !isCommunityDiscoveryOperational(
        options.boundary,
        options.globalDiscoveryEnabled ?? true,
      )
    ) {
      return {
        allowed: false,
        blockedReason:
          'Community discovery is currently disabled until a verified Toru-Orua operational boundary is published by an administrator.',
        bounds: null,
        circle: null,
      };
    }
  }

  const parsed = validateBoundaryPolygonGeoJson(options.boundary?.boundary_geojson);
  if (!parsed.valid || !parsed.normalizedPolygon) {
    return {
      allowed: false,
      blockedReason:
        'No valid Toru-Orua community coverage polygon is configured. Draw and validate a closed non-intersecting polygon first.',
      bounds: null,
      circle: null,
    };
  }

  return {
    allowed: true,
    blockedReason: null,
    bounds: computePolygonBounds(parsed.normalizedPolygon),
    circle: computeEnclosingCircle(parsed.normalizedPolygon),
  };
}

/**
 * Creates a fresh Places Autocomplete session token when Places is available.
 */
export async function createPlacesSessionToken(
  apiKey = APP_ENV_CONFIG.googleMaps.apiKey,
): Promise<unknown | null> {
  const { ok, placesLib } = await loadGooglePlacesLibrary(apiKey);
  if (!ok || !placesLib?.AutocompleteSessionToken) return null;
  try {
    return new placesLib.AutocompleteSessionToken();
  } catch {
    return null;
  }
}

/**
 * Fetches bounded Google Places autocomplete suggestions inside the approved Toru-Orua bounding box.
 */
export async function autocompleteCommunityPlaces(
  input: string,
  options: CommunitySearchOptions & { sessionToken?: unknown | null },
): Promise<CommunitySearchResponse<CommunityAutocompletePrediction>> {
  const trimmed = input.trim();
  const apiKey = options.apiKey ?? APP_ENV_CONFIG.googleMaps.apiKey;

  if (trimmed.length < 2) {
    return {
      ok: true,
      items: [],
      excludedOutsideCount: 0,
      excludedDuplicateCount: 0,
      capability: getGooglePlacesCapabilityState(),
      blockedReason: null,
    };
  }

  const gate = checkCoveragePrerequisite(options);
  if (!gate.allowed || !gate.bounds) {
    return {
      ok: false,
      items: [],
      excludedOutsideCount: 0,
      excludedDuplicateCount: 0,
      capability: getGooglePlacesCapabilityState(),
      blockedReason: gate.blockedReason,
    };
  }

  const { ok, placesLib, capability } = await loadGooglePlacesLibrary(apiKey);
  if (!ok || !placesLib?.AutocompleteSuggestion) {
    return {
      ok: false,
      items: [],
      excludedOutsideCount: 0,
      excludedDuplicateCount: 0,
      capability,
      blockedReason: capability.message,
    };
  }

  try {
    const response = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
      input: trimmed,
      locationRestriction: gate.bounds,
      region: 'ng',
      language: 'en',
      ...(options.sessionToken ? { sessionToken: options.sessionToken } : {}),
      internalUsageAttributionIds: ATTRIBUTION_IDS,
    });

    const curationsByPlaceId = new Map(
      (options.curations ?? []).map((c) => [c.google_place_id, c]),
    );

    const items: CommunityAutocompletePrediction[] = [];
    for (const suggestion of response?.suggestions ?? []) {
      const pred = suggestion.placePrediction;
      if (!pred || !pred.placeId) continue;
      const curation = curationsByPlaceId.get(pred.placeId);
      if (!options.allowOutsidePreview && curation?.curation_status === 'hidden') {
        continue;
      }

      const fullText =
        typeof pred.text === 'string'
          ? pred.text
          : pred.text?.toString?.() ?? '';
      const primaryText =
        typeof pred.mainText === 'string'
          ? pred.mainText
          : pred.mainText?.text ?? fullText;
      const secondaryText =
        typeof pred.secondaryText === 'string'
          ? pred.secondaryText
          : pred.secondaryText?.text ?? null;

      if (!primaryText) continue;

      items.push({
        placeId: pred.placeId,
        primaryText,
        secondaryText,
        fullText: fullText || primaryText,
        toPlace: () => pred.toPlace(),
      });
    }

    return {
      ok: true,
      items,
      excludedOutsideCount: 0,
      excludedDuplicateCount: 0,
      capability: getGooglePlacesCapabilityState(),
      blockedReason: null,
    };
  } catch (err) {
    const nextCap = reportGooglePlacesRuntimeError(err);
    return {
      ok: false,
      items: [],
      excludedOutsideCount: 0,
      excludedDuplicateCount: 0,
      capability: nextCap,
      blockedReason: nextCap.message,
    };
  }
}

/**
 * Searches Google Places by text strictly constrained to the Toru-Orua community polygon.
 */
export async function searchCommunityPlacesByText(
  textQuery: string,
  options: CommunitySearchOptions,
): Promise<CommunitySearchResponse<CommunityGooglePlaceCandidate>> {
  const trimmed = textQuery.trim();
  const apiKey = options.apiKey ?? APP_ENV_CONFIG.googleMaps.apiKey;

  if (trimmed.length < 2) {
    return {
      ok: true,
      items: [],
      excludedOutsideCount: 0,
      excludedDuplicateCount: 0,
      capability: getGooglePlacesCapabilityState(),
      blockedReason: null,
    };
  }

  const gate = checkCoveragePrerequisite(options);
  if (!gate.allowed || !gate.bounds) {
    return {
      ok: false,
      items: [],
      excludedOutsideCount: 0,
      excludedDuplicateCount: 0,
      capability: getGooglePlacesCapabilityState(),
      blockedReason: gate.blockedReason,
    };
  }

  const { ok, placesLib, capability } = await loadGooglePlacesLibrary(apiKey);
  if (!ok || !placesLib) {
    return {
      ok: false,
      items: [],
      excludedOutsideCount: 0,
      excludedDuplicateCount: 0,
      capability,
      blockedReason: capability.message,
    };
  }

  try {
    const response = await placesLib.Place.searchByText({
      textQuery: trimmed,
      fields: BASIC_SEARCH_FIELDS,
      locationRestriction: gate.bounds,
      maxResultCount: Math.min(20, Math.max(1, options.maxResults ?? 12)),
      region: 'ng',
      language: 'en',
      internalUsageAttributionIds: ATTRIBUTION_IDS,
    });

    const filtered = postFilterAndSortCandidates(
      response?.places ?? [],
      options,
      false,
    );

    return {
      ok: true,
      items: filtered.items,
      excludedOutsideCount: filtered.excludedOutsideCount,
      excludedDuplicateCount: filtered.excludedDuplicateCount,
      capability: getGooglePlacesCapabilityState(),
      blockedReason: null,
    };
  } catch (err) {
    const nextCap = reportGooglePlacesRuntimeError(err);
    return {
      ok: false,
      items: [],
      excludedOutsideCount: 0,
      excludedDuplicateCount: 0,
      capability: nextCap,
      blockedReason: nextCap.message,
    };
  }
}

/**
 * Discovers community establishments near campus by Around Campus category,
 * bounded by the enclosing circle of the approved Toru-Orua boundary AND post-filtered
 * point-in-polygon against the exact community polygon.
 */
export async function discoverNearbyCommunityPlaces(
  categoryKey: AroundCampusCategoryKey,
  options: CommunitySearchOptions,
): Promise<CommunitySearchResponse<CommunityGooglePlaceCandidate>> {
  const apiKey = options.apiKey ?? APP_ENV_CONFIG.googleMaps.apiKey;
  const gate = checkCoveragePrerequisite(options);
  if (!gate.allowed || !gate.circle) {
    return {
      ok: false,
      items: [],
      excludedOutsideCount: 0,
      excludedDuplicateCount: 0,
      capability: getGooglePlacesCapabilityState(),
      blockedReason: gate.blockedReason,
    };
  }

  const { ok, placesLib, capability } = await loadGooglePlacesLibrary(apiKey);
  if (!ok || !placesLib) {
    return {
      ok: false,
      items: [],
      excludedOutsideCount: 0,
      excludedDuplicateCount: 0,
      capability,
      blockedReason: capability.message,
    };
  }

  const categorySpec =
    AROUND_CAMPUS_CATEGORIES.find((c) => c.key === categoryKey) ??
    AROUND_CAMPUS_CATEGORIES[0];

  try {
    const response = await placesLib.Place.searchNearby({
      fields: BASIC_SEARCH_FIELDS,
      locationRestriction: {
        center: gate.circle.center,
        radius: gate.circle.radiusMeters,
      },
      includedPrimaryTypes: categorySpec.includedPrimaryTypes,
      maxResultCount: Math.min(20, Math.max(1, options.maxResults ?? 15)),
      language: 'en',
      regionCode: 'ng',
      internalUsageAttributionIds: ATTRIBUTION_IDS,
    });

    const filtered = postFilterAndSortCandidates(
      response?.places ?? [],
      options,
      false,
    );

    return {
      ok: true,
      items: filtered.items,
      excludedOutsideCount: filtered.excludedOutsideCount,
      excludedDuplicateCount: filtered.excludedDuplicateCount,
      capability: getGooglePlacesCapabilityState(),
      blockedReason: null,
    };
  } catch (err) {
    const nextCap = reportGooglePlacesRuntimeError(err);
    return {
      ok: false,
      items: [],
      excludedOutsideCount: 0,
      excludedDuplicateCount: 0,
      capability: nextCap,
      blockedReason: nextCap.message,
    };
  }
}

/**
 * Fetches live details (and ephemeral session photos + author attributions when supported)
 * for a single Google Place ID or Prediction `Place`, and strictly enforces boundary containment.
 * Ensures direct `?placeId=...` or shared links cannot bypass Toru-Orua boundary enforcement.
 */
export async function fetchCommunityPlaceDetails(
  target: string | GooglePlaceInstanceLike,
  options: CommunitySearchOptions,
): Promise<{
  ok: boolean;
  place: CommunityGooglePlaceCandidate | null;
  outsideBoundaryBlocked: boolean;
  capability: GooglePlacesCapabilityState;
  blockedReason: string | null;
}> {
  const apiKey = options.apiKey ?? APP_ENV_CONFIG.googleMaps.apiKey;
  const gate = checkCoveragePrerequisite(options);
  if (!gate.allowed) {
    return {
      ok: false,
      place: null,
      outsideBoundaryBlocked: false,
      capability: getGooglePlacesCapabilityState(),
      blockedReason: gate.blockedReason,
    };
  }

  const { ok, placesLib, capability } = await loadGooglePlacesLibrary(apiKey);
  if (!ok || !placesLib) {
    return {
      ok: false,
      place: null,
      outsideBoundaryBlocked: false,
      capability,
      blockedReason: capability.message,
    };
  }

  try {
    const placeObj =
      typeof target === 'string'
        ? new placesLib.Place({
            id: target.trim(),
            requestedLanguage: 'en',
            requestedRegion: 'ng',
          })
        : target;

    const tryWithPhotos = capability.photosSupported;
    try {
      if (typeof placeObj.fetchFields === 'function') {
        await placeObj.fetchFields({
          fields: tryWithPhotos ? DETAIL_FIELDS_WITH_PHOTOS : BASIC_SEARCH_FIELDS,
        });
      }
    } catch (photoErr) {
      if (tryWithPhotos) {
        // Retry once without photos if the API key tier does not permit Place Photos
        markGooglePlacesPhotosUnsupported();
        if (typeof placeObj.fetchFields === 'function') {
          await placeObj.fetchFields({ fields: BASIC_SEARCH_FIELDS });
        }
      } else {
        throw photoErr;
      }
    }

    const curationsByPlaceId = new Map(
      (options.curations ?? []).map((c) => [c.google_place_id, c]),
    );
    const candidate = normalizeCandidate(
      placeObj,
      options.boundary?.boundary_geojson,
      curationsByPlaceId,
      getGooglePlacesCapabilityState().photosSupported,
    );

    if (!candidate) {
      return {
        ok: false,
        place: null,
        outsideBoundaryBlocked: false,
        capability: getGooglePlacesCapabilityState(),
        blockedReason: 'Place details did not include valid coordinates.',
      };
    }

    if (!candidate.insideApprovedBoundary && !options.allowOutsidePreview) {
      return {
        ok: false,
        place: null,
        outsideBoundaryBlocked: true,
        capability: getGooglePlacesCapabilityState(),
        blockedReason:
          'This Google Place lies outside the approved Toru-Orua community operational boundary and is excluded from public results.',
      };
    }

    if (!options.allowOutsidePreview && candidate.curation?.curation_status === 'hidden') {
      return {
        ok: false,
        place: null,
        outsideBoundaryBlocked: false,
        capability: getGooglePlacesCapabilityState(),
        blockedReason: 'This community location has been hidden by UAT administrators.',
      };
    }

    return {
      ok: true,
      place: candidate,
      outsideBoundaryBlocked: false,
      capability: getGooglePlacesCapabilityState(),
      blockedReason: null,
    };
  } catch (err) {
    const nextCap = reportGooglePlacesRuntimeError(err);
    return {
      ok: false,
      place: null,
      outsideBoundaryBlocked: false,
      capability: nextCap,
      blockedReason: nextCap.message,
    };
  }
}
