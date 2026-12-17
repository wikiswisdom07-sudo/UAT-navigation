import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Accessibility,
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Copy,
  Crosshair,
  DoorOpen,
  ExternalLink,
  Footprints,
  Globe,
  HelpCircle,
  Info,
  List,
  MapPin,
  Navigation,
  Phone,
  Search,
  Share2,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { DigitalCompassCard } from '../../components/field/DigitalCompassCard';
import { Header } from '../../components/layout/Header';
import {
  CampusMapProviderCanvas,
  type MapProviderMode,
} from '../../components/map/CampusMapProviderCanvas';
import type { MapMarkerItem, MapPolylineItem } from '../../components/map/LeafletMapCanvas';
import { GuidedTourDialog } from '../../components/onboarding/GuidedTourDialog';
import { APP_ENV_CONFIG } from '../../config/env';
import { createGpsPolicyFromSettings } from '../../lib/geospatial/gpsQuality';
import {
  COMMUNITY_BOUNDARY_DISCLAIMER,
  isPointInsidePolygon,
  isValidCoordinatePair,
} from '../../lib/geospatial/polygonCoverage';
import { useGeolocationTracker } from '../../lib/hooks/useGeolocationTracker';
import { getGooglePlacesCapabilityState } from '../../lib/map/googleMapsLoader';
import {
  AROUND_CAMPUS_CATEGORIES,
  autocompleteCommunityPlaces,
  createPlacesSessionToken,
  discoverNearbyCommunityPlaces,
  fetchCommunityPlaceDetails,
  searchCommunityPlacesByText,
  type AroundCampusCategoryKey,
  type CommunityAutocompletePrediction,
  type CommunityGooglePlaceCandidate,
} from '../../lib/map/googlePlacesService';
import {
  getMarkerVisualSpec,
  isNearbyExternalLocation,
} from '../../lib/map/markerStyles';
import {
  hasCompletedTour,
  markTourCompleted,
  PUBLIC_TOUR_STORAGE_KEY,
  PUBLIC_VISITOR_TOUR_STEPS,
} from '../../lib/onboarding/tourSteps';
import {
  computeHybridWalkingRoute,
  evaluateHybridLiveNavigationProgress,
  type HybridCalculatedRouteResult,
  type HybridRouteEndpoint,
} from '../../lib/routing/hybridRouter';
import {
  fetchPublicDirectory,
  fetchPublicNavigationGraph,
  type PublicDirectoryBundle,
  type PublicLocationRecord,
  type PublicNavigationGraphBundle,
} from '../../lib/services/campusDataService';

type MapPanelMode = 'none' | 'preview' | 'directions' | 'list';
type SearchScopeMode = 'all' | 'campus' | 'around';

function getUatLocationSourceLabel(loc: PublicLocationRecord): string {
  if (loc.coverage_scope === 'community') {
    return 'UAT Navigate — Verified Community Location';
  }
  return 'UAT Navigate — Verified Campus Location';
}

function formatWalkingTimeEstimate(seconds: number): string {
  if (seconds <= 0) return '< 1 min walk';
  const mins = Math.max(1, Math.round(seconds / 60));
  return `~${mins} min walk`;
}

function rankSearchMatch(loc: PublicLocationRecord, rawQuery: string): number {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return 0;
  const name = loc.name.toLowerCase();
  if (name === q) return 100;
  if (name.startsWith(q)) return 85;
  if (name.includes(q)) return 70;
  if (loc.alt_names.some((alt) => alt.toLowerCase().includes(q))) return 60;
  if (
    (loc.department_name?.toLowerCase().includes(q) ?? false) ||
    (loc.faculty_name?.toLowerCase().includes(q) ?? false)
  ) {
    return 45;
  }
  if (loc.category_name.toLowerCase().includes(q)) return 35;
  if (loc.description?.toLowerCase().includes(q)) return 20;
  return 0;
}

export function PublicMapPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSlug = searchParams.get('location') ?? '';
  const initialPlaceId = searchParams.get('placeId') ?? '';
  const initialLatParam = searchParams.get('lat');
  const initialLngParam = searchParams.get('lng');
  const initialDirections = searchParams.get('directions') === '1';
  const tourParam = searchParams.get('tour') === '1';

  const gps = useGeolocationTracker();

  const [bundle, setBundle] = useState<PublicDirectoryBundle | null>(null);
  const [graphBundle, setGraphBundle] = useState<PublicNavigationGraphBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [mapProviderMode, setMapProviderMode] = useState<MapProviderMode>('leaflet_osm');

  // Unified search bar state with 260ms debounce & 3-scope mode
  const [searchScope, setSearchScope] = useState<SearchScopeMode>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [aroundCategory, setAroundCategory] = useState<AroundCampusCategoryKey>('all');

  // Community Google Places discovery & autocomplete state (strictly bounded)
  const [communityResults, setCommunityResults] = useState<CommunityGooglePlaceCandidate[]>([]);
  const [communityPredictions, setCommunityPredictions] = useState<
    CommunityAutocompletePrediction[]
  >([]);
  const [communitySearchLoading, setCommunitySearchLoading] = useState(false);
  const [communitySearchNotice, setCommunitySearchNotice] = useState<string | null>(null);
  const [selectedGooglePlace, setSelectedGooglePlace] =
    useState<CommunityGooglePlaceCandidate | null>(null);
  const [urlBoundaryNotice, setUrlBoundaryNotice] = useState<string | null>(null);

  // Unobstructed map by default unless ?location=, ?placeId=, or ?directions=1 is requested
  const [selectedId, setSelectedId] = useState<string>('');
  const [panelMode, setPanelMode] = useState<MapPanelMode>(() =>
    initialDirections ? 'directions' : 'none',
  );
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false);
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [fullScreenActive, setFullScreenActive] = useState(false);

  // Simple Two-Question Hybrid Walking Directions State
  const [startChoiceType, setStartChoiceType] = useState<'gps' | 'main_gate' | 'other'>('gps');
  const [startLocationId, setStartLocationId] = useState<string>('');
  const [startGooglePlace, setStartGooglePlace] =
    useState<CommunityGooglePlaceCandidate | null>(null);
  const [startSearchQuery, setStartSearchQuery] = useState('');
  const [destinationSearchQuery, setDestinationSearchQuery] = useState('');
  const [stepFreeOnly, setStepFreeOnly] = useState(false);
  const [preferCovered, setPreferCovered] = useState(false);
  const [routeComputing, setRouteComputing] = useState(false);
  const [routeResult, setRouteResult] = useState<HybridCalculatedRouteResult | null>(null);
  const [routeStatusMessage, setRouteStatusMessage] = useState<string | null>(null);
  const [activeStartLocationId, setActiveStartLocationId] = useState<string | null>(null);

  // Live Multi-Leg Navigation Guidance
  const [navActive, setNavActive] = useState(false);
  const [followHeading, setFollowHeading] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [activeLegIndex, setActiveLegIndex] = useState(0);
  const [gatewayAnnouncement, setGatewayAnnouncement] = useState<string | null>(null);
  const [remainingDistanceMeters, setRemainingDistanceMeters] = useState<number | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [liveWarning, setLiveWarning] = useState<string | null>(null);
  const [arrived, setArrived] = useState(false);
  const [arrivalConfirmed, setArrivalConfirmed] = useState(false);

  // 6-Step Visitor Tour
  const [tourOpen, setTourOpen] = useState(() => {
    if (tourParam) return true;
    return !hasCompletedTour(PUBLIC_TOUR_STORAGE_KEY);
  });

  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const offRouteCountRef = useRef(0);
  const activeLegIndexRef = useRef(0);
  const lastRerouteAtRef = useRef(0);
  const placesRequestSeqRef = useRef(0);
  const sessionTokenRef = useRef<unknown | null>(null);

  useEffect(() => {
    if (tourParam) {
      setTourOpen(true);
    }
  }, [tourParam]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!searchDropdownOpen) return;
    const handleOutside = (ev: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(ev.target as Node)
      ) {
        setSearchDropdownOpen(false);
      }
    };
    const handleEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setSearchDropdownOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [searchDropdownOpen]);

  const handleCloseTour = () => {
    markTourCompleted(PUBLIC_TOUR_STORAGE_KEY);
    setTourOpen(false);
    if (tourParam) {
      const next = new URLSearchParams(searchParams);
      next.delete('tour');
      setSearchParams(next, { replace: true });
    }
  };

  const initialSlugRef = useRef(initialSlug);
  const initialPlaceIdRef = useRef(initialPlaceId);
  const initialLatRef = useRef(initialLatParam);
  const initialLngRef = useRef(initialLngParam);
  const initialDirectionsRef = useRef(initialDirections);

  useEffect(() => {
    let active = true;
    void Promise.all([fetchPublicDirectory(), fetchPublicNavigationGraph()]).then(
      async ([dirRes, navRes]) => {
        if (!active) return;
        setBundle(dirRes);
        setGraphBundle(navRes);
        setLoading(false);

        const slug = initialSlugRef.current;
        const placeIdParam = initialPlaceIdRef.current.trim();
        const dirs = initialDirectionsRef.current;

        // Enforce boundary validation on direct ?lat=&lng= shared URL params
        if (initialLatRef.current !== null && initialLngParam !== null && !slug && !placeIdParam) {
          const parsedLat = Number(initialLatRef.current);
          const parsedLng = Number(initialLngRef.current);
          const insideBoundary =
            isValidCoordinatePair(parsedLat, parsedLng) &&
            dirRes.communityDiscoveryOperational &&
            isPointInsidePolygon(
              parsedLat,
              parsedLng,
              dirRes.communityBoundary?.boundary_geojson,
            );
          if (!insideBoundary) {
            setUrlBoundaryNotice(
              'Shared coordinate link lies outside the approved Toru-Orua coverage boundary and was blocked.',
            );
          }
        }

        if (slug) {
          const matched = dirRes.locations.find((l) => l.slug === slug);
          if (matched) {
            setSelectedId(matched.id);
            setSelectedGooglePlace(null);
            setPanelMode(dirs ? 'directions' : 'preview');
            return;
          }
        }

        if (placeIdParam) {
          // 1. Check verified UAT location linked to this Google Place ID first
          const linkedUatLoc = dirRes.locations.find(
            (l) => l.google_place_id === placeIdParam,
          );
          if (linkedUatLoc) {
            setSelectedId(linkedUatLoc.id);
            setSelectedGooglePlace(null);
            setPanelMode(dirs ? 'directions' : 'preview');
            return;
          }

          // 2. Otherwise enforce approved Toru-Orua community boundary + Places availability
          if (!dirRes.communityDiscoveryOperational) {
            setUrlBoundaryNotice(
              'Shared Google community link cannot be opened because community discovery is currently disabled or unconfigured.',
            );
            return;
          }
          if (!APP_ENV_CONFIG.googleMaps.isConfigured) {
            setUrlBoundaryNotice(
              'Shared Google Place link requires optional Google Maps & Places API configuration.',
            );
            return;
          }

          const lookup = await fetchCommunityPlaceDetails(placeIdParam, {
            boundary: dirRes.communityBoundary,
            globalDiscoveryEnabled: dirRes.settings?.community_discovery_enabled ?? true,
            curations: dirRes.communityCurations,
            campusLocations: dirRes.locations,
          });

          if (!active) return;
          if (lookup.ok && lookup.place) {
            setSelectedGooglePlace(lookup.place);
            setSelectedId('');
            setSearchScope('around');
            setPanelMode(dirs ? 'directions' : 'preview');
          } else {
            setUrlBoundaryNotice(
              lookup.blockedReason ??
                'Shared Google Place could not be verified within the approved Toru-Orua boundary.',
            );
          }
          return;
        }

        if (dirs) {
          setPanelMode('directions');
        }
      },
    );
    return () => {
      active = false;
    };
  }, [initialLngParam]);

  const campusScopedLocations = useMemo(() => {
    if (!bundle) return [];
    return bundle.locations.filter((loc) => loc.coverage_scope !== 'community');
  }, [bundle]);

  const communityDbLocations = useMemo(() => {
    if (!bundle) return [];
    return bundle.locations.filter((loc) => loc.coverage_scope === 'community');
  }, [bundle]);

  const visibleCategories = useMemo(() => {
    if (!bundle) return [];
    const pool =
      searchScope === 'campus' ? campusScopedLocations : bundle.locations;
    const usedIds = new Set(pool.map((l) => l.category_id));
    if (usedIds.size === 0) return bundle.categories;
    return bundle.categories.filter((cat) => usedIds.has(cat.id));
  }, [bundle, searchScope, campusScopedLocations]);

  const scopedUatLocations = useMemo(() => {
    if (!bundle) return [];
    if (searchScope === 'campus') return campusScopedLocations;
    if (searchScope === 'around') return communityDbLocations;
    return bundle.locations;
  }, [bundle, searchScope, campusScopedLocations, communityDbLocations]);

  const filteredLocations = useMemo(() => {
    const q = debouncedQuery.trim();
    const base = scopedUatLocations.filter(
      (loc) => categoryFilter === 'all' || loc.category_id === categoryFilter,
    );
    if (!q) return base;
    return base
      .map((loc) => ({ loc, score: rankSearchMatch(loc, q) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.loc.name.localeCompare(b.loc.name))
      .map((item) => item.loc);
  }, [scopedUatLocations, debouncedQuery, categoryFilter]);

  const searchSuggestions = useMemo(() => {
    const q = searchInput.trim();
    if (!q) return filteredLocations.slice(0, 8);
    // Prioritize campus records first over database community records in All Places
    return scopedUatLocations
      .map((loc) => ({
        loc,
        score:
          rankSearchMatch(loc, q) +
          (searchScope === 'all' && loc.coverage_scope !== 'community' ? 15 : 0),
      }))
      .filter((item) => item.score > 15 || (searchScope !== 'all' && item.score > 0))
      .sort((a, b) => b.score - a.score || a.loc.name.localeCompare(b.loc.name))
      .slice(0, 8)
      .map((item) => item.loc);
  }, [scopedUatLocations, searchInput, filteredLocations, searchScope]);

  // Run bounded Google Places query only when needed (All Places without exact campus match, or Around Campus)
  useEffect(() => {
    const q = debouncedQuery.trim();
    if (!bundle) return;

    const shouldSkipForCampusScope = searchScope === 'campus';
    const hasExactCampusMatch =
      searchScope === 'all' &&
      q.length >= 2 &&
      campusScopedLocations.some(
        (loc) => loc.name.trim().toLowerCase() === q.toLowerCase(),
      );

    if (shouldSkipForCampusScope || q.length < 2 || hasExactCampusMatch) {
      setCommunityPredictions([]);
      if (searchScope !== 'around' || aroundCategory === 'all') {
        setCommunityResults([]);
      }
      setCommunitySearchLoading(false);
      if (searchScope === 'around' && !bundle.communityDiscoveryOperational && q.length >= 2) {
        setCommunitySearchNotice(
          'Community discovery is disabled until an administrator publishes a verified Toru-Orua coverage polygon.',
        );
      } else {
        setCommunitySearchNotice(null);
      }
      return;
    }

    if (!bundle.communityDiscoveryOperational) {
      setCommunityPredictions([]);
      setCommunityResults([]);
      setCommunitySearchLoading(false);
      setCommunitySearchNotice(
        searchScope === 'around'
          ? 'Community discovery is currently disabled until a verified Toru-Orua operational boundary is published.'
          : null,
      );
      return;
    }

    if (!APP_ENV_CONFIG.googleMaps.isConfigured) {
      setCommunityPredictions([]);
      setCommunityResults([]);
      setCommunitySearchLoading(false);
      setCommunitySearchNotice(
        searchScope === 'around'
          ? 'Google Places discovery is unavailable because optional VITE_GOOGLE_MAPS_API_KEY is not configured.'
          : null,
      );
      return;
    }

    const cap = getGooglePlacesCapabilityState();
    if (
      cap.status === 'disabled_api' ||
      cap.status === 'permission_denied' ||
      cap.status === 'quota_error'
    ) {
      setCommunityPredictions([]);
      setCommunityResults([]);
      setCommunitySearchLoading(false);
      setCommunitySearchNotice(cap.message);
      return;
    }

    const requestId = ++placesRequestSeqRef.current;
    setCommunitySearchLoading(true);
    setCommunitySearchNotice(null);

    void (async () => {
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = await createPlacesSessionToken();
      }
      if (requestId !== placesRequestSeqRef.current) return;

      const [autoRes, textRes] = await Promise.all([
        autocompleteCommunityPlaces(q, {
          boundary: bundle.communityBoundary,
          globalDiscoveryEnabled: bundle.settings?.community_discovery_enabled ?? true,
          curations: bundle.communityCurations,
          campusLocations: bundle.locations,
          sessionToken: sessionTokenRef.current,
        }),
        searchCommunityPlacesByText(q, {
          boundary: bundle.communityBoundary,
          globalDiscoveryEnabled: bundle.settings?.community_discovery_enabled ?? true,
          curations: bundle.communityCurations,
          campusLocations: bundle.locations,
          maxResults: 10,
        }),
      ]);

      if (requestId !== placesRequestSeqRef.current) return;

      setCommunitySearchLoading(false);
      if (textRes.ok) {
        setCommunityResults(textRes.items);
        setCommunityPredictions(autoRes.ok ? autoRes.items.slice(0, 5) : []);
        if (textRes.items.length === 0 && textRes.excludedOutsideCount > 0) {
          setCommunitySearchNotice(
            'Matching Google results outside the approved Toru-Orua boundary were excluded.',
          );
        }
      } else {
        setCommunityResults([]);
        setCommunityPredictions(autoRes.ok ? autoRes.items.slice(0, 5) : []);
        setCommunitySearchNotice(textRes.blockedReason ?? autoRes.blockedReason);
      }
    })();
  }, [bundle, debouncedQuery, searchScope, campusScopedLocations, aroundCategory]);

  const handleExploreAroundCategory = useCallback(
    async (nextCat: AroundCampusCategoryKey) => {
      setAroundCategory(nextCat);
      if (!bundle) return;

      if (!bundle.communityDiscoveryOperational) {
        setCommunityResults([]);
        setCommunitySearchNotice(
          'Community discovery is disabled until an administrator publishes a verified Toru-Orua operational boundary.',
        );
        return;
      }

      if (!APP_ENV_CONFIG.googleMaps.isConfigured) {
        setCommunityResults([]);
        setCommunitySearchNotice(
          'Google Places discovery requires optional VITE_GOOGLE_MAPS_API_KEY.',
        );
        return;
      }

      const requestId = ++placesRequestSeqRef.current;
      setCommunitySearchLoading(true);
      setCommunitySearchNotice(null);

      const res = await discoverNearbyCommunityPlaces(nextCat, {
        boundary: bundle.communityBoundary,
        globalDiscoveryEnabled: bundle.settings?.community_discovery_enabled ?? true,
        curations: bundle.communityCurations,
        campusLocations: bundle.locations,
        maxResults: 16,
      });

      if (requestId !== placesRequestSeqRef.current) return;
      setCommunitySearchLoading(false);

      if (res.ok) {
        setCommunityResults(res.items);
        if (res.items.length === 0) {
          setCommunitySearchNotice(
            res.excludedOutsideCount > 0
              ? 'Places found outside Toru-Orua operational boundary were excluded.'
              : 'No Google community places found in this category inside the approved Toru-Orua area.',
          );
        } else {
          setPanelMode('list');
        }
      } else {
        setCommunityResults([]);
        setCommunitySearchNotice(res.blockedReason);
      }
    },
    [bundle],
  );

  const destinationMatches = useMemo(() => {
    if (!bundle) return [];
    const q = destinationSearchQuery.trim();
    if (!q) return bundle.locations;
    return bundle.locations
      .map((loc) => ({ loc, score: rankSearchMatch(loc, q) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.loc.name.localeCompare(b.loc.name))
      .map((item) => item.loc);
  }, [bundle, destinationSearchQuery]);

  const selectedLocation: PublicLocationRecord | null = useMemo(() => {
    if (!bundle || !selectedId) return null;
    return bundle.locations.find((l) => l.id === selectedId) ?? null;
  }, [bundle, selectedId]);

  const mainGateLocation = useMemo(() => {
    if (!bundle) return null;
    return (
      bundle.locations.find((l) => l.name.toLowerCase().includes('main gate')) ?? null
    );
  }, [bundle]);

  const availableGooglePlaces = useMemo(() => {
    const map = new Map<string, CommunityGooglePlaceCandidate>();
    for (const p of communityResults) {
      if (p.insideApprovedBoundary) map.set(p.placeId, p);
    }
    if (selectedGooglePlace?.insideApprovedBoundary) {
      map.set(selectedGooglePlace.placeId, selectedGooglePlace);
    }
    if (startGooglePlace?.insideApprovedBoundary) {
      map.set(startGooglePlace.placeId, startGooglePlace);
    }
    return Array.from(map.values());
  }, [communityResults, selectedGooglePlace, startGooglePlace]);

  const startPlaceOptions = useMemo(() => {
    if (!bundle) return [];
    const q = startSearchQuery.trim();
    if (!q) return bundle.locations;
    return bundle.locations
      .map((loc) => ({ loc, score: rankSearchMatch(loc, q) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.loc.name.localeCompare(b.loc.name))
      .map((item) => item.loc);
  }, [bundle, startSearchQuery]);

  const gpsPolicy = useMemo(
    () => createGpsPolicyFromSettings(bundle?.settings ?? null),
    [bundle?.settings],
  );
  const walkingSpeedMps = gpsPolicy.walkingSpeedMps;
  const networkToleranceMeters = gpsPolicy.publicMatchToleranceMeters;
  const arrivalRadiusMeters = gpsPolicy.arrivalRadiusMeters;

  const getNodesForLocation = useCallback(
    (loc: PublicLocationRecord | null): string[] => {
      if (!loc || !graphBundle) return [];
      const direct = graphBundle.nodes
        .filter((n) => n.locationId === loc.id)
        .map((n) => n.id);
      if (direct.length > 0) return direct;
      if (loc.parent_location_id) {
        return graphBundle.nodes
          .filter((n) => n.locationId === loc.parent_location_id)
          .map((n) => n.id);
      }
      return [];
    },
    [graphBundle],
  );

  const speakInstruction = useCallback(
    (text: string) => {
      if (!voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.rate = 0.95;
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignore speech synthesis errors
      }
    },
    [voiceEnabled],
  );

  const gpsStopWatching = gps.stopWatching;
  const gpsStopWatchingRef = useRef(gpsStopWatching);
  gpsStopWatchingRef.current = gpsStopWatching;

  const stopLiveNavigation = useCallback(() => {
    gpsStopWatching();
    setNavActive(false);
    setFollowHeading(false);
    setLiveWarning(null);
    offRouteCountRef.current = 0;
    activeLegIndexRef.current = 0;
    setActiveLegIndex(0);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cleanup failures
      }
    }
  }, [gpsStopWatching]);

  const clearRoute = useCallback(() => {
    stopLiveNavigation();
    setRouteResult(null);
    setRouteStatusMessage(null);
    setActiveStartLocationId(null);
    setGatewayAnnouncement(null);
    setArrived(false);
    setArrivalConfirmed(false);
    setRemainingDistanceMeters(null);
    setRemainingSeconds(null);
  }, [stopLiveNavigation]);

  const computeRoute = useCallback(
    async (explicitGps?: { latitude: number; longitude: number; accuracyMeters: number }) => {
      if (!graphBundle) {
        setRouteStatusMessage('Navigation network is still loading. Please try again.');
        return;
      }

      const targetGoogle = selectedGooglePlace;
      const targetLoc = !targetGoogle ? (selectedLocation ?? bundle?.locations[0] ?? null) : null;

      if (!targetGoogle && !targetLoc) {
        setRouteStatusMessage('Select a destination campus or community place first.');
        return;
      }

      if (!targetGoogle && !selectedLocation && targetLoc) {
        setSelectedId(targetLoc.id);
      }

      setRouteComputing(true);
      setRouteStatusMessage(null);
      setGatewayAnnouncement(null);
      setArrived(false);
      setArrivalConfirmed(false);
      offRouteCountRef.current = 0;
      activeLegIndexRef.current = 0;
      setActiveLegIndex(0);

      let originEndpoint: HybridRouteEndpoint | null = null;
      let resolvedStartLocId: string | null = null;

      if (startChoiceType === 'gps') {
        try {
          const reading =
            explicitGps ??
            gps.currentReading ??
            (typeof gps.acquireInitialFix === 'function'
              ? await gps.acquireInitialFix({
                  targetAccuracyMeters: Math.min(networkToleranceMeters, 20),
                  cautionMaxMeters: gpsPolicy.publicMatchMaxAccuracyMeters,
                  settleWaitMs: 1200,
                })
              : await gps.captureSingleReading(true));
          originEndpoint = {
            kind: 'gps',
            label: 'Your current location',
            latitude: reading.latitude,
            longitude: reading.longitude,
            accuracyMeters: reading.accuracyMeters,
          };
        } catch {
          setRouteComputing(false);
          setRouteResult(null);
          setActiveStartLocationId(null);
          setRouteStatusMessage(
            'Could not pinpoint your GPS location yet. Move outdoors or choose Main Gate or Another Place.',
          );
          return;
        }
      } else if (startChoiceType === 'main_gate') {
        if (
          !mainGateLocation ||
          mainGateLocation.latitude === null ||
          mainGateLocation.longitude === null
        ) {
          setRouteComputing(false);
          setRouteResult(null);
          setActiveStartLocationId(null);
          setRouteStatusMessage('Main Gate location coordinates have not been verified yet.');
          return;
        }
        resolvedStartLocId = mainGateLocation.id;
        originEndpoint = {
          kind:
            mainGateLocation.coverage_scope === 'community'
              ? 'verified_community_location'
              : 'campus_location',
          label: mainGateLocation.name,
          latitude: mainGateLocation.latitude,
          longitude: mainGateLocation.longitude,
          locationId: mainGateLocation.id,
          nodeIds: getNodesForLocation(mainGateLocation),
        };
      } else if (startGooglePlace) {
        originEndpoint = {
          kind: 'google_place',
          placeId: startGooglePlace.placeId,
          label: startGooglePlace.name,
          latitude: startGooglePlace.latitude,
          longitude: startGooglePlace.longitude,
          formattedAddress: startGooglePlace.formattedAddress,
        };
      } else {
        const startLoc = bundle?.locations.find((l) => l.id === startLocationId) ?? null;
        if (!startLoc || startLoc.latitude === null || startLoc.longitude === null) {
          setRouteComputing(false);
          setRouteResult(null);
          setActiveStartLocationId(null);
          setRouteStatusMessage('Choose a valid starting building, gate, or community place.');
          return;
        }
        resolvedStartLocId = startLoc.id;
        originEndpoint = {
          kind:
            startLoc.coverage_scope === 'community'
              ? 'verified_community_location'
              : 'campus_location',
          label: startLoc.name,
          latitude: startLoc.latitude,
          longitude: startLoc.longitude,
          locationId: startLoc.id,
          nodeIds: getNodesForLocation(startLoc),
        };
      }

      const destEndpoint: HybridRouteEndpoint = targetGoogle
        ? {
            kind: 'google_place',
            placeId: targetGoogle.placeId,
            label: targetGoogle.name,
            latitude: targetGoogle.latitude,
            longitude: targetGoogle.longitude,
            formattedAddress: targetGoogle.formattedAddress,
          }
        : {
            kind:
              targetLoc!.coverage_scope === 'community'
                ? 'verified_community_location'
                : 'campus_location',
            label: targetLoc!.name,
            latitude: targetLoc!.latitude ?? 0,
            longitude: targetLoc!.longitude ?? 0,
            locationId: targetLoc!.id,
            nodeIds: getNodesForLocation(targetLoc),
          };

      const calculated = await computeHybridWalkingRoute({
        origin: originEndpoint,
        destination: destEndpoint,
        nodes: graphBundle.nodes,
        edges: graphBundle.edges,
        gateways: graphBundle.gateways ?? [],
        locations: bundle?.locations,
        entrances: graphBundle.entrances,
        communityBoundaryGeoJson: bundle?.communityDiscoveryOperational
          ? bundle.communityBoundary?.boundary_geojson ?? null
          : null,
        communityRoutingEnabled: bundle?.settings?.community_discovery_enabled ?? true,
        options: {
          stepFreeOnly,
          preferCovered,
          walkingSpeedMps,
          activeClosedEdgeIds: graphBundle.activeClosedEdgeIds,
        },
      });

      setRouteComputing(false);
      setRouteResult(calculated);

      if (!calculated.found) {
        setActiveStartLocationId(null);
        setRouteStatusMessage(
          calculated.reason ?? 'A walking route to this place is currently unavailable.',
        );
      } else {
        setActiveStartLocationId(resolvedStartLocId);
        setRemainingDistanceMeters(calculated.totalDistanceMeters);
        setRemainingSeconds(calculated.estimatedWalkingSeconds);
        if (
          calculated.requiresGoogleBasemap &&
          !mapProviderMode.startsWith('google_') &&
          APP_ENV_CONFIG.googleMaps.isConfigured
        ) {
          setMapProviderMode('google_roadmap');
        }
      }
    },
    [
      selectedGooglePlace,
      selectedLocation,
      bundle,
      graphBundle,
      getNodesForLocation,
      startChoiceType,
      mainGateLocation,
      startGooglePlace,
      startLocationId,
      gps,
      networkToleranceMeters,
      gpsPolicy.publicMatchMaxAccuracyMeters,
      stepFreeOnly,
      preferCovered,
      walkingSpeedMps,
      mapProviderMode,
    ],
  );

  const startLiveNavigation = () => {
    if (!routeResult || !routeResult.found) return;
    setNavActive(true);
    setArrived(false);
    setArrivalConfirmed(false);
    offRouteCountRef.current = 0;
    activeLegIndexRef.current = 0;
    setActiveLegIndex(0);
    setGatewayAnnouncement(null);

    if (routeResult.instructions[0]) {
      speakInstruction(routeResult.instructions[0].text);
    }

    const activeDestinationName =
      selectedGooglePlace?.name ?? selectedLocation?.name ?? 'your destination';

    gps.startWatching((reading) => {
      const progress = evaluateHybridLiveNavigationProgress({
        userPosition: { latitude: reading.latitude, longitude: reading.longitude },
        accuracyMeters: reading.accuracyMeters,
        route: routeResult,
        activeLegIndex: activeLegIndexRef.current,
        consecutiveOffRouteCount: offRouteCountRef.current,
        lastRerouteTimestampMs: lastRerouteAtRef.current,
        arrivalRadiusMeters,
        arrivalMaxAccuracyMeters: gpsPolicy.arrivalMaxAccuracyMeters,
      });

      offRouteCountRef.current = progress.nextOffRouteCount;
      if (progress.activeLegIndex !== activeLegIndexRef.current) {
        activeLegIndexRef.current = progress.activeLegIndex;
        setActiveLegIndex(progress.activeLegIndex);
      }

      if (progress.gatewayTransitionAnnounced && progress.announcement) {
        setGatewayAnnouncement(progress.announcement);
        speakInstruction(progress.announcement);
      }

      setRemainingDistanceMeters(progress.remainingDistanceMeters);
      setRemainingSeconds(progress.remainingSeconds);
      setLiveWarning(progress.progressWarning);

      if (progress.arrivedAtDestination) {
        setArrived(true);
        stopLiveNavigation();
        speakInstruction(`You have arrived at ${activeDestinationName}.`);
        return;
      }

      if (progress.shouldTriggerReroute) {
        lastRerouteAtRef.current = Date.now();
        setLiveWarning('You stepped off the walkway. Updating your route...');
        void computeRoute({
          latitude: reading.latitude,
          longitude: reading.longitude,
          accuracyMeters: reading.accuracyMeters,
        });
      }
    });
  };

  useEffect(() => {
    return () => {
      gpsStopWatchingRef.current();
    };
  }, []);

  const handleSelectLocation = useCallback(
    (locId: string, nextMode: MapPanelMode = 'preview') => {
      if (locId.startsWith('gplace:')) {
        const placeId = locId.slice('gplace:'.length);
        const found = communityResults.find((p) => p.placeId === placeId) ?? null;
        if (found) {
          setSelectedId('');
          setSelectedGooglePlace(found);
          setPanelMode('preview');
          setSearchDropdownOpen(false);
          setDetailsExpanded(false);
          setMobileSheetExpanded(false);
          setShareFeedback(null);
          clearRoute();
          setSearchParams({ placeId: found.placeId }, { replace: true });
        }
        return;
      }

      setSelectedGooglePlace(null);
      setSelectedId(locId);
      setPanelMode(nextMode);
      setSearchDropdownOpen(false);
      setDetailsExpanded(false);
      setMobileSheetExpanded(false);
      setShareFeedback(null);
      clearRoute();
      const loc = bundle?.locations.find((l) => l.id === locId);
      if (loc) {
        setSearchParams({ location: loc.slug }, { replace: true });
      }
    },
    [bundle, clearRoute, communityResults, setSearchParams],
  );

  const handleSelectCommunityPrediction = useCallback(
    async (prediction: CommunityAutocompletePrediction) => {
      if (!bundle) return;
      setSearchDropdownOpen(false);
      setCommunitySearchLoading(true);
      const tokenUsed = prediction.toPlace();
      const res = await fetchCommunityPlaceDetails(tokenUsed, {
        boundary: bundle.communityBoundary,
        globalDiscoveryEnabled: bundle.settings?.community_discovery_enabled ?? true,
        curations: bundle.communityCurations,
        campusLocations: bundle.locations,
      });
      setCommunitySearchLoading(false);
      sessionTokenRef.current = await createPlacesSessionToken();

      if (res.ok && res.place) {
        setSelectedId('');
        setSelectedGooglePlace(res.place);
        setCommunityResults((prev) =>
          prev.some((p) => p.placeId === res.place!.placeId) ? prev : [res.place!, ...prev],
        );
        setPanelMode('preview');
        setSearchParams({ placeId: res.place.placeId }, { replace: true });
      } else {
        setCommunitySearchNotice(
          res.blockedReason ??
            'Selected Google Place lies outside the approved Toru-Orua boundary.',
        );
      }
    },
    [bundle, setSearchParams],
  );

  const handleSelectGoogleCandidate = useCallback(
    async (candidate: CommunityGooglePlaceCandidate) => {
      if (!bundle) return;
      setSelectedId('');
      setSelectedGooglePlace(candidate);
      setPanelMode('preview');
      setSearchDropdownOpen(false);
      setDetailsExpanded(false);
      setMobileSheetExpanded(false);
      setShareFeedback(null);
      clearRoute();
      setSearchParams({ placeId: candidate.placeId }, { replace: true });

      // Enrich with ephemeral photo + author attribution on demand if supported
      const enriched = await fetchCommunityPlaceDetails(candidate.placeId, {
        boundary: bundle.communityBoundary,
        globalDiscoveryEnabled: bundle.settings?.community_discovery_enabled ?? true,
        curations: bundle.communityCurations,
        campusLocations: bundle.locations,
      });
      if (enriched.ok && enriched.place) {
        setSelectedGooglePlace(enriched.place);
      }
    },
    [bundle, clearRoute, setSearchParams],
  );

  const handleClosePanel = () => {
    setPanelMode('none');
    setMobileSheetExpanded(false);
    setDetailsExpanded(false);
    if (!routeResult?.found) {
      setSelectedId('');
      setSelectedGooglePlace(null);
      setSearchParams({}, { replace: true });
    }
  };

  const handleOpenDirections = (locOverride?: PublicLocationRecord | null) => {
    if (locOverride) {
      setSelectedGooglePlace(null);
      setSelectedId(locOverride.id);
      setSearchParams({ location: locOverride.slug, directions: '1' }, { replace: true });
    } else if (!selectedId && !selectedGooglePlace && bundle && bundle.locations.length > 0) {
      setSelectedId(bundle.locations[0].id);
    }
    setSearchDropdownOpen(false);
    setPanelMode('directions');
    setMobileSheetExpanded(true);
  };

  const handleOpenDirectionsForGooglePlace = (place: CommunityGooglePlaceCandidate) => {
    setSelectedId('');
    setSelectedGooglePlace(place);
    setSearchDropdownOpen(false);
    setPanelMode('directions');
    setMobileSheetExpanded(true);
    setSearchParams({ placeId: place.placeId, directions: '1' }, { replace: true });
  };

  const handleSelectDirectionDestination = (value: string) => {
    if (!value) {
      setSelectedId('');
      setSelectedGooglePlace(null);
      clearRoute();
      return;
    }
    if (value.startsWith('gplace:')) {
      const placeId = value.slice('gplace:'.length);
      const found = availableGooglePlaces.find((p) => p.placeId === placeId) ?? null;
      if (found) {
        setSelectedId('');
        setSelectedGooglePlace(found);
        clearRoute();
      }
      return;
    }
    handleSelectLocation(value, 'directions');
  };

  const handleSelectDirectionOrigin = (value: string) => {
    if (!value) {
      setStartLocationId('');
      setStartGooglePlace(null);
      return;
    }
    if (value.startsWith('gplace:')) {
      const placeId = value.slice('gplace:'.length);
      const found = availableGooglePlaces.find((p) => p.placeId === placeId) ?? null;
      setStartGooglePlace(found);
      setStartLocationId('');
      return;
    }
    setStartGooglePlace(null);
    setStartLocationId(value);
  };

  const handleSwapEndpoints = () => {
    if (startChoiceType === 'gps') {
      setRouteStatusMessage(
        'Choose Main Gate or Another Place as your starting point to swap start and destination.',
      );
      return;
    }

    const oldStartLocId =
      startChoiceType === 'main_gate' ? mainGateLocation?.id ?? '' : startLocationId;
    const oldStartGoogle = startChoiceType === 'other' ? startGooglePlace : null;

    const oldDestLocId = selectedLocation?.id ?? '';
    const oldDestGoogle = selectedGooglePlace;

    if ((!oldStartLocId && !oldStartGoogle) || (!oldDestLocId && !oldDestGoogle)) {
      setRouteStatusMessage('Select both a starting place and destination to swap.');
      return;
    }

    setStartChoiceType('other');
    if (oldDestGoogle) {
      setStartGooglePlace(oldDestGoogle);
      setStartLocationId('');
    } else {
      setStartGooglePlace(null);
      setStartLocationId(oldDestLocId);
    }

    if (oldStartGoogle) {
      setSelectedGooglePlace(oldStartGoogle);
      setSelectedId('');
    } else {
      setSelectedGooglePlace(null);
      setSelectedId(oldStartLocId);
    }

    clearRoute();
  };

  const copyTextToClipboard = async (url: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(url);
        return true;
      }
    } catch {
      // Fallback below
    }
    return false;
  };

  const handleCopyLocationLink = async (loc: PublicLocationRecord) => {
    const shareUrl = `${window.location.origin}/location/${loc.slug}`;
    const copied = await copyTextToClipboard(shareUrl);
    setShareFeedback(copied ? 'Link copied!' : shareUrl);
    window.setTimeout(() => setShareFeedback(null), 2600);
  };

  const handleShareLocation = async (loc: PublicLocationRecord) => {
    const shareUrl = `${window.location.origin}/location/${loc.slug}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${loc.name} — UAT Navigate`,
          text: `View ${loc.name} on the University of Africa, Toru-Orua campus map.`,
          url: shareUrl,
        });
        return;
      } catch {
        // User canceled or native share blocked -> fallback to clipboard copy
      }
    }
    await handleCopyLocationLink(loc);
  };

  const isGoogleMapBasemapActive = mapProviderMode.startsWith('google_');

  const markers: MapMarkerItem[] = useMemo(() => {
    const baseMarkers: MapMarkerItem[] = filteredLocations
      .filter((loc) => loc.latitude !== null && loc.longitude !== null)
      .map((loc) => {
        const isDest = selectedLocation?.id === loc.id;
        const isStart =
          Boolean(routeResult?.found) &&
          activeStartLocationId === loc.id &&
          !isDest;

        return {
          id: loc.id,
          name: loc.name,
          subtitle: loc.category_name,
          latitude: loc.latitude as number,
          longitude: loc.longitude as number,
          isSelected: isDest,
          categoryName: loc.category_name,
          categorySlug: loc.category_slug,
          routeRole: isDest && routeResult?.found ? 'destination' : isStart ? 'start' : undefined,
          isNearby:
            loc.coverage_scope === 'community' ||
            isNearbyExternalLocation({
              categoryName: loc.category_name,
              categorySlug: loc.category_slug,
              description: loc.description,
            }),
          sourceProvider: 'uat',
          footprintGeoJson: loc.footprint_geojson,
        };
      });

    const activeRouteMarkers: MapMarkerItem[] = [...baseMarkers];

    if (routeResult?.found && routeResult.gateway) {
      activeRouteMarkers.push({
        id: 'active-route-gateway',
        name: routeResult.gateway.name,
        subtitle: 'Campus Gateway Transition',
        latitude: routeResult.gateway.latitude,
        longitude: routeResult.gateway.longitude,
        kind: 'gateway',
        isSelected: true,
        sourceProvider: 'uat',
      });
    }

    // Licensing guard: ONLY overlay Google Places markers onto Google basemaps
    if (!isGoogleMapBasemapActive || (searchScope === 'campus' && !routeResult?.found)) {
      return activeRouteMarkers;
    }

    const googleMarkers: MapMarkerItem[] = communityResults
      .filter((place) => place.insideApprovedBoundary)
      .map((place) => ({
        id: `gplace:${place.placeId}`,
        name: place.name,
        subtitle: place.primaryTypeLabel ?? 'Community Place',
        latitude: place.latitude,
        longitude: place.longitude,
        isSelected: selectedGooglePlace?.placeId === place.placeId,
        routeRole:
          routeResult?.found && selectedGooglePlace?.placeId === place.placeId
            ? 'destination'
            : routeResult?.found && startGooglePlace?.placeId === place.placeId
              ? 'start'
              : undefined,
        categoryName: place.primaryTypeLabel ?? 'Landmark',
        categorySlug: place.aroundCategory,
        isNearby: true,
        sourceProvider: 'google_places',
      }));

    if (
      selectedGooglePlace &&
      selectedGooglePlace.insideApprovedBoundary &&
      !googleMarkers.some((m) => m.id === `gplace:${selectedGooglePlace.placeId}`)
    ) {
      googleMarkers.push({
        id: `gplace:${selectedGooglePlace.placeId}`,
        name: selectedGooglePlace.name,
        subtitle: selectedGooglePlace.primaryTypeLabel ?? 'Community Place',
        latitude: selectedGooglePlace.latitude,
        longitude: selectedGooglePlace.longitude,
        isSelected: true,
        routeRole: routeResult?.found ? 'destination' : undefined,
        categoryName: selectedGooglePlace.primaryTypeLabel ?? 'Landmark',
        categorySlug: selectedGooglePlace.aroundCategory,
        isNearby: true,
        sourceProvider: 'google_places',
      });
    }

    if (
      startGooglePlace &&
      startGooglePlace.insideApprovedBoundary &&
      !googleMarkers.some((m) => m.id === `gplace:${startGooglePlace.placeId}`)
    ) {
      googleMarkers.push({
        id: `gplace:${startGooglePlace.placeId}`,
        name: startGooglePlace.name,
        subtitle: startGooglePlace.primaryTypeLabel ?? 'Community Place',
        latitude: startGooglePlace.latitude,
        longitude: startGooglePlace.longitude,
        isSelected: false,
        routeRole: routeResult?.found ? 'start' : undefined,
        categoryName: startGooglePlace.primaryTypeLabel ?? 'Landmark',
        categorySlug: startGooglePlace.aroundCategory,
        isNearby: true,
        sourceProvider: 'google_places',
      });
    }

    return [...activeRouteMarkers, ...googleMarkers];
  }, [
    filteredLocations,
    selectedLocation,
    routeResult,
    activeStartLocationId,
    isGoogleMapBasemapActive,
    searchScope,
    communityResults,
    selectedGooglePlace,
    startGooglePlace,
  ]);

  const polylines: MapPolylineItem[] = useMemo(() => {
    const lines: MapPolylineItem[] = [];
    if (graphBundle) {
      for (const e of graphBundle.edges) {
        if (graphBundle.activeClosedEdgeIds.has(e.id) || e.isClosed) continue;
        lines.push({
          id: `network-${e.id}`,
          coords: e.pathCoords,
          color: '#39865F',
          weight: 2.5,
          opacity: 0.35,
          sourceProvider: 'uat',
        });
      }
    }

    if (routeResult?.found) {
      if (routeResult.campusPolyline.length >= 2) {
        lines.push({
          id: 'hybrid-campus-leg',
          coords: routeResult.campusPolyline,
          color: '#205A3E',
          weight: 6,
          opacity: 0.96,
          label: 'Verified UAT campus route',
          sourceProvider: 'uat',
        });
      }

      const gatewayLeg = routeResult.legs.find((l) => l.kind === 'gateway_transition');
      if (gatewayLeg && gatewayLeg.polyline.length >= 2) {
        lines.push({
          id: 'hybrid-gateway-transition',
          coords: gatewayLeg.polyline,
          color: '#B45309',
          weight: 4.5,
          dashed: true,
          opacity: 0.92,
          label: routeResult.gateway?.name ?? 'Campus gateway transition',
          sourceProvider: 'uat',
        });
      }

      if (routeResult.communityPolyline.length >= 2) {
        lines.push({
          id: 'hybrid-community-google-leg',
          coords: routeResult.communityPolyline,
          color: '#1D4ED8',
          weight: 5.5,
          dashed: true,
          opacity: 0.95,
          label: 'Toru-Orua walking leg (Google Maps)',
          sourceProvider: 'google_routes',
        });
      }
    }

    return lines;
  }, [graphBundle, routeResult]);

  const verifiedCenter = useMemo(() => {
    if (
      bundle?.campus?.center_lat !== null &&
      bundle?.campus?.center_lat !== undefined &&
      bundle?.campus?.center_lng !== null &&
      bundle?.campus?.center_lng !== undefined
    ) {
      return {
        lat: bundle.campus.center_lat,
        lng: bundle.campus.center_lng,
      };
    }
    if (
      bundle?.settings?.verified_map_center_lat !== null &&
      bundle?.settings?.verified_map_center_lat !== undefined &&
      bundle?.settings?.verified_map_center_lng !== null &&
      bundle?.settings?.verified_map_center_lng !== undefined
    ) {
      return {
        lat: bundle.settings.verified_map_center_lat,
        lng: bundle.settings.verified_map_center_lng,
      };
    }
    return null;
  }, [bundle]);

  const isSelectedNearby = selectedLocation
    ? isNearbyExternalLocation({
        categoryName: selectedLocation.category_name,
        categorySlug: selectedLocation.category_slug,
        description: selectedLocation.description,
      })
    : false;

  const isTypingDebouncePending = searchInput !== debouncedQuery;

  const renderPanelContent = () => {
    if (panelMode === 'directions') {
      return (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#DCE5DF] pb-3">
            <div>
              <h2 className="text-base font-bold text-[#17231E]">Walking Directions</h2>
              <p className="text-xs text-[#43554D]">
                Verified UAT campus paths in Toru-Orua
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {routeResult ? (
                <button
                  type="button"
                  onClick={clearRoute}
                  className="rounded-lg border border-[#DCE5DF] px-2.5 py-1 text-xs font-semibold text-[#43554D] hover:bg-[#F3F7F4] cursor-pointer"
                >
                  Clear Route
                </button>
              ) : null}
              <button
                type="button"
                onClick={handleClosePanel}
                aria-label="Close directions panel"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#43554D] hover:bg-[#F3F7F4] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Question 1: Where are you? */}
          <div data-tour-target="public-where-are-you" className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[#17231E]">1. Where are you?</p>
              <button
                type="button"
                onClick={handleSwapEndpoints}
                aria-label="Swap start and destination"
                title="Swap start and destination"
                className="inline-flex items-center gap-1 rounded-md border border-[#DCE5DF] px-2 py-1 text-[11px] font-semibold text-[#205A3E] hover:bg-[#F3F7F4] cursor-pointer"
              >
                <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                <span>Swap</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setStartChoiceType('gps')}
                className={`min-h-[38px] rounded-[var(--radius-control)] border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  startChoiceType === 'gps'
                    ? 'border-[#205A3E] bg-[#205A3E] text-white'
                    : 'border-[#C3D2C8] bg-white text-[#17231E]'
                }`}
              >
                Use My Current Location
              </button>

              {mainGateLocation ? (
                <button
                  type="button"
                  onClick={() => setStartChoiceType('main_gate')}
                  className={`min-h-[38px] rounded-[var(--radius-control)] border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    startChoiceType === 'main_gate'
                      ? 'border-[#205A3E] bg-[#205A3E] text-white'
                      : 'border-[#C3D2C8] bg-white text-[#17231E]'
                  }`}
                >
                  Main Gate
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => setStartChoiceType('other')}
                className={`min-h-[38px] rounded-[var(--radius-control)] border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  startChoiceType === 'other'
                    ? 'border-[#205A3E] bg-[#205A3E] text-white'
                    : 'border-[#C3D2C8] bg-white text-[#17231E]'
                }`}
              >
                Another Place
              </button>
            </div>

            {startChoiceType === 'other' ? (
              <div className="space-y-1.5 pt-1">
                <input
                  type="search"
                  value={startSearchQuery}
                  onChange={(e) => setStartSearchQuery(e.target.value)}
                  placeholder="Search starting building or gate..."
                  aria-label="Search starting campus place"
                  className="min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
                <select
                  value={
                    startGooglePlace
                      ? `gplace:${startGooglePlace.placeId}`
                      : startLocationId
                  }
                  onChange={(e) => handleSelectDirectionOrigin(e.target.value)}
                  aria-label="Choose starting place"
                  className="min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm bg-white"
                >
                  <option value="">Choose starting place...</option>
                  <optgroup label="Verified UAT Campus & Community">
                    {startPlaceOptions.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </optgroup>
                  {availableGooglePlaces.length > 0 ? (
                    <optgroup label="Toru-Orua Community (Google)">
                      {availableGooglePlaces.map((p) => (
                        <option key={`gplace:${p.placeId}`} value={`gplace:${p.placeId}`}>
                          {p.name}
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                </select>
              </div>
            ) : null}
          </div>

          {/* Question 2: Where are you going? */}
          <div data-tour-target="public-where-going" className="space-y-2">
            <label
              htmlFor="public-destination-search"
              className="block text-xs font-bold text-[#17231E]"
            >
              2. Where are you going?
            </label>
            {selectedGooglePlace ? (
              <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[#1D4ED8]/30 bg-blue-50/70 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-[#17231E] truncate">
                    {selectedGooglePlace.name}
                  </p>
                  <p className="text-[11px] text-[#1D4ED8] truncate">
                    {selectedGooglePlace.sourceLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleSelectDirectionDestination('')}
                  className="text-[11px] font-semibold text-[#43554D] hover:underline cursor-pointer shrink-0"
                >
                  Change
                </button>
              </div>
            ) : null}
            <input
              id="public-destination-search"
              type="search"
              value={destinationSearchQuery}
              onChange={(e) => setDestinationSearchQuery(e.target.value)}
              placeholder="Filter destination places..."
              className="min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm text-[#17231E]"
            />
            <select
              aria-label="Choose destination place"
              value={
                selectedGooglePlace
                  ? `gplace:${selectedGooglePlace.placeId}`
                  : selectedLocation?.id ?? ''
              }
              onChange={(e) => handleSelectDirectionDestination(e.target.value)}
              className="min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm text-[#17231E]"
            >
              <option value="">Select destination...</option>
              <optgroup label="Verified UAT Campus & Community">
                {destinationMatches.length === 0 ? (
                  <option value="" disabled>
                    No matching campus places
                  </option>
                ) : (
                  destinationMatches.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                      {loc.department_name ? ` — ${loc.department_name}` : ''}
                    </option>
                  ))
                )}
              </optgroup>
              {availableGooglePlaces.length > 0 ? (
                <optgroup label="Toru-Orua Community Places (Google)">
                  {availableGooglePlaces.map((p) => (
                    <option key={`gplace:${p.placeId}`} value={`gplace:${p.placeId}`}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
          </div>

          <div className="flex flex-wrap gap-4 text-xs">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={stepFreeOnly}
                onChange={(e) => setStepFreeOnly(e.target.checked)}
              />
              <span>Step-free only</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={preferCovered}
                onChange={(e) => setPreferCovered(e.target.checked)}
              />
              <span>Prefer covered paths</span>
            </label>
          </div>

          <button
            type="button"
            data-tour-target="public-directions-action"
            disabled={
              routeComputing ||
              (!selectedLocation &&
                !selectedGooglePlace &&
                (bundle?.locations.length ?? 0) === 0)
            }
            onClick={() => void computeRoute()}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[#205A3E] px-4 text-sm font-semibold text-white hover:bg-[#184730] disabled:opacity-50 cursor-pointer"
          >
            <Navigation className="h-4 w-4" aria-hidden="true" />
            <span>{routeComputing ? 'Calculating Route...' : 'Get Walking Directions'}</span>
          </button>

          {routeStatusMessage ? (
            <div
              role="status"
              className="space-y-2 rounded-[var(--radius-control)] border border-amber-300 bg-amber-50 p-3 text-xs text-[#17231E]"
            >
              <p>{routeStatusMessage}</p>
              {startChoiceType === 'gps' ? (
                <div className="flex flex-wrap gap-1.5">
                  {mainGateLocation ? (
                    <button
                      type="button"
                      onClick={() => {
                        setStartChoiceType('main_gate');
                        setRouteStatusMessage(null);
                      }}
                      className="min-h-[34px] rounded-md border border-[#205A3E] bg-white px-2.5 text-[11px] font-semibold text-[#205A3E] cursor-pointer"
                    >
                      Start at Main Gate
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      setStartChoiceType('other');
                      setRouteStatusMessage(null);
                    }}
                    className="min-h-[34px] rounded-md border border-[#C3D2C8] bg-white px-2.5 text-[11px] font-semibold text-[#17231E] cursor-pointer"
                  >
                    Choose Another Place
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {routeResult?.found ? (
            <div className="space-y-3 border-t border-[#DCE5DF] pt-3">
              <div className="flex items-center justify-between text-sm">
                <span className="font-bold text-[#17231E] tabular-nums">
                  {Math.round(routeResult.totalDistanceMeters)} m
                </span>
                <span className="text-[#39865F] font-semibold">
                  {formatWalkingTimeEstimate(routeResult.estimatedWalkingSeconds)}
                </span>
              </div>

              {routeResult.requiresGoogleBasemap ? (
                <p className="rounded-lg border border-[#DCE5DF] bg-[#F3F7F4] px-2.5 py-2 text-xs font-medium text-[#17231E]">
                  {routeResult.journeySummary}
                </p>
              ) : null}

              {routeResult.requiresGoogleBasemap && !isGoogleMapBasemapActive ? (
                <div
                  role="status"
                  className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
                >
                  <p>
                    Off-campus walking geometry (&copy; Google Maps) is hidden while viewing
                    OpenStreetMap or Campus Only mode. Switch to Google Maps to display the
                    Toru-Orua walking leg.
                  </p>
                  {APP_ENV_CONFIG.googleMaps.isConfigured ? (
                    <button
                      type="button"
                      onClick={() => setMapProviderMode('google_roadmap')}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-3 text-xs font-semibold text-white hover:bg-[#184730] cursor-pointer"
                    >
                      <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Switch to Google Maps</span>
                    </button>
                  ) : null}
                </div>
              ) : null}

              {routeResult.gateway ? (
                <div className="flex items-center gap-2.5 rounded-xl border border-[#B45309]/30 bg-amber-50/70 p-2.5 text-xs">
                  {routeResult.gateway.photoUrl ? (
                    <img
                      src={routeResult.gateway.photoUrl}
                      alt={routeResult.gateway.name}
                      className="h-10 w-10 rounded-lg object-cover shrink-0 border border-[#DCE5DF]"
                    />
                  ) : (
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#B45309] text-white">
                      <DoorOpen className="h-4 w-4" aria-hidden="true" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="font-bold text-[#17231E] truncate">
                      Gateway: {routeResult.gateway.name}
                    </p>
                    <p className="text-[11px] text-[#43554D]">
                      {routeResult.gateway.isStepFree
                        ? 'Step-free campus access'
                        : 'Pedestrian gate passage'}
                      {routeResult.gateway.notes ? ` · ${routeResult.gateway.notes}` : ''}
                    </p>
                  </div>
                </div>
              ) : null}

              {!navActive ? (
                <button
                  type="button"
                  onClick={startLiveNavigation}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#205A3E] bg-[#E6EFE9] px-4 text-xs font-semibold text-[#205A3E] hover:bg-[#DCEAE1] cursor-pointer"
                >
                  <Footprints className="h-4 w-4" aria-hidden="true" />
                  <span>Start Navigation</span>
                </button>
              ) : null}

              <ol className="max-h-52 space-y-1.5 overflow-y-auto pr-1 text-xs">
                {routeResult.instructions.map((step) => (
                  <li
                    key={step.stepNumber}
                    className={`rounded-lg px-2.5 py-2 text-[#17231E] border ${
                      step.legKind === 'google_walking'
                        ? 'border-blue-100 bg-blue-50/50'
                        : step.legKind === 'gateway_transition'
                          ? 'border-amber-200 bg-amber-50/60'
                          : 'border-transparent bg-[#F3F7F4]'
                    }`}
                  >
                    <span
                      className={`font-semibold ${
                        step.legKind === 'google_walking'
                          ? 'text-[#1D4ED8]'
                          : step.legKind === 'gateway_transition'
                            ? 'text-[#B45309]'
                            : 'text-[#205A3E]'
                      }`}
                    >
                      {step.stepNumber}.
                    </span>{' '}
                    {step.text}{' '}
                    {step.distanceMeters > 0 ? (
                      <span className="text-[#61736B] tabular-nums">
                        ({step.distanceMeters} m)
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>

              {routeResult.warnings.length > 0 || routeResult.accessibilityNotice ? (
                <div className="space-y-1.5 rounded-xl border border-[#DCE5DF] bg-[#F3F7F4] p-2.5 text-[11px] text-[#43554D]">
                  {routeResult.warnings.map((w, i) => (
                    <p key={i} className="flex items-start gap-1.5">
                      <Info className="h-3.5 w-3.5 text-[#1D4ED8] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{w}</span>
                    </p>
                  ))}
                  {routeResult.accessibilityNotice ? (
                    <p className="flex items-start gap-1.5">
                      <Accessibility className="h-3.5 w-3.5 text-[#43554D] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{routeResult.accessibilityNotice}</span>
                    </p>
                  ) : null}
                  {routeResult.attributionText ? (
                    <p className="font-medium text-[#61736B]">
                      {routeResult.attributionText}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {navActive || arrived ? (
            <div className="space-y-3 border-t border-[#DCE5DF] pt-3">
              <div className="rounded-xl border border-[#205A3E] bg-[#F3F7F4] p-3.5">
                {arrived ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2 text-[#205A3E]">
                      <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                      <h3 className="text-sm font-bold">
                        Arrived at{' '}
                        {selectedGooglePlace?.name ??
                          selectedLocation?.name ??
                          'your destination'}
                      </h3>
                    </div>
                    {selectedLocation?.primary_photo_url ? (
                      <img
                        src={selectedLocation.primary_photo_url}
                        alt={selectedLocation.primary_photo_alt ?? selectedLocation.name}
                        className="aspect-[16/9] w-full rounded-lg object-cover border border-[#DCE5DF]"
                      />
                    ) : null}
                    {selectedLocation?.entrance_instructions ? (
                      <p className="text-xs text-[#17231E]">
                        <strong>Entrance:</strong> {selectedLocation.entrance_instructions}
                      </p>
                    ) : selectedGooglePlace?.formattedAddress ? (
                      <p className="text-xs text-[#17231E]">
                        <strong>Address:</strong> {selectedGooglePlace.formattedAddress}
                      </p>
                    ) : null}
                    {!arrivalConfirmed ? (
                      <button
                        type="button"
                        onClick={() => setArrivalConfirmed(true)}
                        className="min-h-[40px] rounded-[var(--radius-control)] bg-[#205A3E] px-4 text-xs font-semibold text-white cursor-pointer"
                      >
                        Confirm Arrival
                      </button>
                    ) : (
                      <p className="text-xs font-semibold text-[#39865F]">
                        Arrival confirmed.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#205A3E]">
                        <Footprints className="h-4 w-4" aria-hidden="true" />
                        <span>
                          Walking to{' '}
                          {selectedGooglePlace?.name ??
                            selectedLocation?.name ??
                            'destination'}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setVoiceEnabled((v) => !v)}
                        className="inline-flex items-center gap-1 rounded border border-[#DCE5DF] bg-white px-2 py-1 text-[11px] font-medium text-[#43554D] cursor-pointer"
                      >
                        {voiceEnabled ? (
                          <Volume2 className="h-3.5 w-3.5 text-[#205A3E]" />
                        ) : (
                          <VolumeX className="h-3.5 w-3.5" />
                        )}
                        <span>{voiceEnabled ? 'Voice On' : 'Voice Off'}</span>
                      </button>
                    </div>

                    {routeResult && routeResult.legs.length > 1 ? (
                      <p className="text-[11px] font-semibold text-[#43554D]">
                        Leg {activeLegIndex + 1} of {routeResult.legs.length}:{' '}
                        {routeResult.legs[activeLegIndex]?.label}
                      </p>
                    ) : null}

                    {gatewayAnnouncement ? (
                      <div
                        role="status"
                        className="rounded-md border border-[#39865F]/40 bg-[#E6EFE9] px-2.5 py-1.5 text-xs font-semibold text-[#205A3E]"
                      >
                        {gatewayAnnouncement}
                      </div>
                    ) : null}

                    <p className="text-base font-bold tabular-nums text-[#17231E]">
                      {remainingDistanceMeters !== null
                        ? `${Math.round(remainingDistanceMeters)} m remaining`
                        : ''}{' '}
                      {remainingSeconds !== null ? (
                        <span className="text-xs font-medium text-[#43554D]">
                          · {formatWalkingTimeEstimate(remainingSeconds)}
                        </span>
                      ) : null}
                    </p>

                    {liveWarning ? (
                      <p className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
                        {liveWarning}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void gps.captureSingleReading(true)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs font-semibold text-[#17231E] cursor-pointer"
                      >
                        <Crosshair className="h-3.5 w-3.5 text-[#205A3E]" />
                        <span>Re-centre</span>
                      </button>
                      <button
                        type="button"
                        onClick={stopLiveNavigation}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-control)] bg-[#ED2637] px-3 text-xs font-semibold text-white cursor-pointer"
                      >
                        <Square className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Stop Navigation</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <DigitalCompassCard
                gpsCourseDegrees={gps.currentReading?.headingDegrees ?? null}
                followHeading={followHeading}
                onToggleFollowHeading={() => setFollowHeading((v) => !v)}
                onResetNorth={() => setFollowHeading(false)}
              />
            </div>
          ) : null}
        </div>
      );
    }

    if (panelMode === 'list') {
      const totalItems =
        filteredLocations.length +
        (searchScope === 'campus' ? 0 : communityResults.length);
      return (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-[#DCE5DF] pb-2.5">
            <div>
              <h2 className="text-base font-bold text-[#17231E]">
                {searchScope === 'around'
                  ? `Around Campus (${totalItems})`
                  : searchScope === 'campus'
                    ? `On UAT Campus (${filteredLocations.length})`
                    : `Places & Community (${totalItems})`}
              </h2>
              <p className="text-xs text-[#43554D]">
                {searchScope === 'around'
                  ? 'Toru-Orua community directory inside approved coverage area'
                  : 'Verified UAT places appear first in results'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleClosePanel}
              aria-label="Close places list"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#43554D] hover:bg-[#F3F7F4] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {!isGoogleMapBasemapActive &&
          searchScope !== 'campus' &&
          communityResults.length > 0 ? (
            <div className="rounded-xl border border-[#DCE5DF] bg-[#F3F7F4] p-3 text-xs text-[#43554D] space-y-2">
              <p>
                Google Maps community markers are kept off OpenStreetMap and Campus Only layers to follow Google Maps Platform display rules.
              </p>
              {APP_ENV_CONFIG.googleMaps.isConfigured ? (
                <button
                  type="button"
                  onClick={() => setMapProviderMode('google_roadmap')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-3 text-xs font-semibold text-white hover:bg-[#184730] cursor-pointer"
                >
                  <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Switch to Google Maps</span>
                </button>
              ) : null}
            </div>
          ) : null}

          {totalItems === 0 ? (
            <div className="rounded-xl border border-[#DCE5DF] bg-[#F3F7F4] p-4 text-xs text-[#43554D]">
              {communitySearchNotice ??
                'No published places matched your current scope or filter.'}
            </div>
          ) : (
            <ul className="space-y-1.5">
              {filteredLocations.map((loc) => {
                const active = selectedLocation?.id === loc.id;
                return (
                  <li key={loc.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectLocation(loc.id, 'preview')}
                      className={`flex w-full min-h-[48px] items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[#205A3E] bg-[#E6EFE9]/70'
                          : 'border-[#DCE5DF] bg-white hover:bg-[#F3F7F4]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {loc.primary_photo_url ? (
                          <img
                            src={loc.primary_photo_url}
                            alt=""
                            className="h-10 w-10 rounded-lg object-cover shrink-0 border border-[#DCE5DF]"
                          />
                        ) : (
                          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#F3F7F4] text-[#205A3E] shrink-0">
                            <MapPin className="h-4 w-4" aria-hidden="true" />
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#17231E]">
                            {loc.name}
                          </p>
                          <p className="truncate text-[11px] text-[#39865F] font-medium">
                            {getUatLocationSourceLabel(loc)}
                          </p>
                          <p className="truncate text-[11px] text-[#43554D]">
                            {loc.category_name}
                            {loc.department_name ? ` · ${loc.department_name}` : ''}
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] font-medium text-[#39865F] shrink-0">
                        {loc.latitude !== null ? 'Mapped' : 'Indoor'}
                      </span>
                    </button>
                  </li>
                );
              })}

              {searchScope !== 'campus' &&
                communityResults.map((place) => {
                  const active = selectedGooglePlace?.placeId === place.placeId;
                  return (
                    <li key={place.placeId}>
                      <button
                        type="button"
                        onClick={() => void handleSelectGoogleCandidate(place)}
                        className={`flex w-full min-h-[48px] items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#1D4ED8] bg-blue-50/60'
                            : 'border-[#DCE5DF] bg-white hover:bg-[#F3F7F4]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-[#1D4ED8] shrink-0">
                            <Globe className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-[#17231E]">
                              {place.name}
                            </p>
                            <p className="truncate text-[11px] font-medium text-[#1D4ED8]">
                              {place.sourceLabel}
                            </p>
                            {place.formattedAddress ? (
                              <p className="truncate text-[11px] text-[#43554D]">
                                {place.formattedAddress}
                              </p>
                            ) : null}
                          </div>
                        </div>
                        <span className="text-[11px] font-medium text-[#43554D] shrink-0">
                          Community
                        </span>
                      </button>
                    </li>
                  );
                })}
            </ul>
          )}
        </div>
      );
    }

    // Google Places Community Preview Card
    if (panelMode === 'preview' && selectedGooglePlace) {
      const firstPhoto = selectedGooglePlace.photos[0] ?? null;
      const hasFlag =
        selectedGooglePlace.curation?.accuracy_flag &&
        selectedGooglePlace.curation.accuracy_flag !== 'none';

      return (
        <div data-tour-target="public-google-place-card" className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#1D4ED8]">
                {selectedGooglePlace.sourceLabel}
              </p>
              <h2 className="mt-0.5 text-lg font-bold text-[#17231E] leading-snug">
                {selectedGooglePlace.name}
              </h2>
              {selectedGooglePlace.primaryTypeLabel ? (
                <p className="mt-0.5 text-xs text-[#43554D]">
                  {selectedGooglePlace.primaryTypeLabel} · Toru-Orua Community Area
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={handleClosePanel}
              aria-label="Close community place preview"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#43554D] hover:bg-[#F3F7F4] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {!isGoogleMapBasemapActive ? (
            <div className="rounded-xl border border-[#DCE5DF] bg-[#F3F7F4] p-3 text-xs text-[#43554D] space-y-2">
              <p>
                Switch to a Google Maps view to see this Google Places pin plotted on the map (restricted Google Places pins are not overlaid on OpenStreetMap).
              </p>
              {APP_ENV_CONFIG.googleMaps.isConfigured ? (
                <button
                  type="button"
                  onClick={() => setMapProviderMode('google_roadmap')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-3 text-xs font-semibold text-white hover:bg-[#184730] cursor-pointer"
                >
                  <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Switch to Google Maps</span>
                </button>
              ) : null}
            </div>
          ) : null}

          {firstPhoto ? (
            <figure className="overflow-hidden rounded-xl border border-[#DCE5DF]">
              <img
                src={firstPhoto.uri}
                alt={selectedGooglePlace.name}
                className="aspect-[16/9] w-full object-cover"
              />
              {firstPhoto.attributions.length > 0 ? (
                <figcaption className="bg-[#F3F7F4] px-3 py-1.5 text-[11px] text-[#43554D]">
                  Photo attribution:{' '}
                  {firstPhoto.attributions.map((attr, idx) => (
                    <span key={`${attr.displayName}-${idx}`}>
                      {idx > 0 ? ', ' : ''}
                      {attr.uri ? (
                        <a
                          href={attr.uri}
                          target="_blank"
                          rel="noreferrer"
                          className="underline text-[#205A3E]"
                        >
                          {attr.displayName}
                        </a>
                      ) : (
                        attr.displayName
                      )}
                    </span>
                  ))}
                </figcaption>
              ) : null}
            </figure>
          ) : null}

          {selectedGooglePlace.formattedAddress ? (
            <p className="text-xs text-[#43554D]">
              <strong>Address:</strong> {selectedGooglePlace.formattedAddress}
            </p>
          ) : null}

          {selectedGooglePlace.curation?.admin_notes ? (
            <div className="rounded-xl border border-[#DCE5DF] bg-[#F3F7F4] p-3 text-xs text-[#17231E]">
              <p className="font-semibold text-[#205A3E]">UAT Administrator Note</p>
              <p className="mt-0.5 text-[#43554D]">
                {selectedGooglePlace.curation.admin_notes}
              </p>
            </div>
          ) : null}

          {hasFlag ? (
            <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  Community Notice ({selectedGooglePlace.curation?.accuracy_flag})
                </p>
                {selectedGooglePlace.curation?.flag_details ? (
                  <p className="mt-0.5">{selectedGooglePlace.curation.flag_details}</p>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleOpenDirectionsForGooglePlace(selectedGooglePlace)}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-3 text-xs font-semibold text-white hover:bg-[#184730] cursor-pointer"
            >
              <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Directions</span>
            </button>

            {selectedGooglePlace.googleMapsUri ? (
              <a
                href={selectedGooglePlace.googleMapsUri}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4]"
              >
                <ExternalLink className="h-3.5 w-3.5 text-[#205A3E]" aria-hidden="true" />
                <span>Open in Google Maps</span>
              </a>
            ) : null}

            <button
              type="button"
              onClick={() => {
                const url = `${window.location.origin}/map?placeId=${encodeURIComponent(selectedGooglePlace.placeId)}`;
                void copyTextToClipboard(url).then((ok) => {
                  setShareFeedback(ok ? 'Copied' : url);
                  window.setTimeout(() => setShareFeedback(null), 2400);
                });
              }}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
            >
              {shareFeedback ? (
                <Check className="h-3.5 w-3.5 text-[#205A3E]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[#205A3E]" aria-hidden="true" />
              )}
              <span>{shareFeedback ? 'Copied' : 'Copy Link'}</span>
            </button>
          </div>

          <p className="text-[11px] text-[#61736B]">
            Place details &copy; Google Maps · {COMMUNITY_BOUNDARY_DISCLAIMER}
          </p>
        </div>
      );
    }

    // Selected Location Preview Card (Map-First Detail Sheet)
    if (panelMode === 'preview' && selectedLocation) {
      const spec = getMarkerVisualSpec(
        selectedLocation.category_name,
        selectedLocation.category_slug,
      );

      return (
        <div data-tour-target="public-place-card" className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#39865F]">
                {getUatLocationSourceLabel(selectedLocation)}
              </p>
              <p className="text-xs text-[#43554D] mt-0.5">
                {selectedLocation.category_name}
                {' · '}
                {selectedLocation.coverage_scope === 'community' || isSelectedNearby
                  ? 'Toru-Orua Community Area'
                  : 'On UAT Campus'}
              </p>
              <h2 className="mt-0.5 text-lg font-bold text-[#17231E] leading-snug">
                {selectedLocation.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={handleClosePanel}
              aria-label="Close place preview"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#43554D] hover:bg-[#F3F7F4] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {selectedLocation.primary_photo_url ? (
            <img
              src={selectedLocation.primary_photo_url}
              alt={selectedLocation.primary_photo_alt ?? selectedLocation.name}
              className="aspect-[16/9] w-full rounded-xl object-cover border border-[#DCE5DF]"
            />
          ) : (
            <div className="flex items-center gap-3 rounded-xl border border-[#DCE5DF] bg-[#F3F7F4] p-3">
              <span
                className="flex h-10 w-10 items-center justify-center rounded-full text-white shrink-0"
                style={{ backgroundColor: spec.color }}
              >
                <MapPin className="h-5 w-5" aria-hidden="true" />
              </span>
              <p className="text-xs text-[#43554D]">
                Verified {selectedLocation.category_name.toLowerCase()} record · No building photograph uploaded yet.
              </p>
            </div>
          )}

          {selectedLocation.faculty_name || selectedLocation.department_name ? (
            <p className="text-xs font-medium text-[#43554D]">
              {[selectedLocation.faculty_name, selectedLocation.department_name]
                .filter(Boolean)
                .join(' · ')}
            </p>
          ) : null}

          {selectedLocation.parent_location_name ? (
            <p className="text-xs text-[#43554D]">
              Inside <strong>{selectedLocation.parent_location_name}</strong>
              {selectedLocation.floor_info ? ` · ${selectedLocation.floor_info}` : ''}
              {selectedLocation.room_number ? ` · Room ${selectedLocation.room_number}` : ''}
            </p>
          ) : null}

          {selectedLocation.entrance_instructions ? (
            <p className="text-xs text-[#17231E]">
              <strong>Entrance:</strong> {selectedLocation.entrance_instructions}
            </p>
          ) : null}

          {/* Primary Place Actions Row */}
          <div className="grid grid-cols-3 gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleOpenDirections(selectedLocation)}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-3 text-xs font-semibold text-white hover:bg-[#184730] cursor-pointer"
            >
              <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Directions</span>
            </button>

            <button
              type="button"
              onClick={() => void handleShareLocation(selectedLocation)}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-2.5 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5 text-[#205A3E]" aria-hidden="true" />
              <span>Share</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyLocationLink(selectedLocation)}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-2.5 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
            >
              {shareFeedback ? (
                <Check className="h-3.5 w-3.5 text-[#205A3E]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[#205A3E]" aria-hidden="true" />
              )}
              <span>{shareFeedback ? 'Copied' : 'Copy Link'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE5DF] pt-2.5">
            <button
              type="button"
              onClick={() => setDetailsExpanded((prev) => !prev)}
              className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-[#205A3E] hover:underline cursor-pointer"
            >
              <span>{detailsExpanded ? 'Hide Details' : 'More Details'}</span>
              {detailsExpanded ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>

            <Link
              to={`/location/${selectedLocation.slug}`}
              className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-[#205A3E] hover:underline"
            >
              <span>Full Place Page</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {detailsExpanded ? (
            <div className="space-y-2.5 border-t border-[#DCE5DF] pt-2.5 text-xs text-[#43554D]">
              {selectedLocation.description ? (
                <p className="leading-relaxed text-[#17231E]">
                  {selectedLocation.description}
                </p>
              ) : null}

              {selectedLocation.accessibility_notes ? (
                <div className="flex items-start gap-2">
                  <Accessibility className="mt-0.5 h-3.5 w-3.5 text-[#39865F] shrink-0" />
                  <span>{selectedLocation.accessibility_notes}</span>
                </div>
              ) : null}

              {selectedLocation.opening_hours ? (
                <div className="flex items-start gap-2">
                  <Clock className="mt-0.5 h-3.5 w-3.5 text-[#39865F] shrink-0" />
                  <span>{selectedLocation.opening_hours}</span>
                </div>
              ) : null}

              {selectedLocation.public_contact ? (
                <div className="flex items-start gap-2">
                  <Phone className="mt-0.5 h-3.5 w-3.5 text-[#39865F] shrink-0" />
                  <span>{selectedLocation.public_contact}</span>
                </div>
              ) : null}

              {selectedLocation.latitude !== null && selectedLocation.longitude !== null ? (
                <p className="text-[11px] text-[#61736B] tabular-nums">
                  GPS: {selectedLocation.latitude.toFixed(6)}, {selectedLocation.longitude.toFixed(6)}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      );
    }

    return null;
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#F3F7F4] text-[#17231E]">
      {!fullScreenActive ? <Header /> : null}

      <main
        className={
          fullScreenActive
            ? 'fixed inset-0 z-50 w-full h-[100dvh] overflow-hidden bg-[#F3F7F4]'
            : 'relative flex-1 w-full h-[calc(100dvh-4rem)] min-h-[540px] overflow-hidden bg-[#F3F7F4]'
        }
      >
        {/* Full-Viewport Interactive Campus Map */}
        <CampusMapProviderCanvas
          verifiedCenter={verifiedCenter}
          defaultZoom={bundle?.settings?.default_zoom ?? 16}
          markers={markers}
          polylines={polylines}
          campusBoundaryGeoJson={
            bundle?.campusBoundary?.boundary_geojson ?? bundle?.campus?.boundary_geojson ?? null
          }
          communityBoundaryGeoJson={
            bundle?.communityDiscoveryOperational
              ? bundle?.communityBoundary?.boundary_geojson ?? null
              : null
          }
          providerMode={mapProviderMode}
          onProviderModeChange={setMapProviderMode}
          userLocation={
            gps.currentReading
              ? {
                  latitude: gps.currentReading.latitude,
                  longitude: gps.currentReading.longitude,
                  accuracyMeters: gps.currentReading.accuracyMeters,
                  headingDegrees: gps.currentReading.headingDegrees,
                }
              : null
          }
          fitCoords={
            routeResult?.found
              ? isGoogleMapBasemapActive
                ? routeResult.combinedPolyline
                : routeResult.campusPolyline.length >= 2
                  ? routeResult.campusPolyline
                  : routeResult.combinedPolyline
              : null
          }
          onSelectMarker={(id) => handleSelectLocation(id, 'preview')}
          onCenterOnUser={() => void gps.captureSingleReading(true)}
          enabledProviders={bundle?.settings?.enabled_map_providers ?? ['leaflet_osm']}
          heightClassName={fullScreenActive ? 'h-[100dvh]' : 'h-[calc(100dvh-4rem)] min-h-[540px]'}
          fullScreenActive={fullScreenActive}
          onToggleFullScreen={() => setFullScreenActive((prev) => !prev)}
          controlsBottomOffsetClassName={
            panelMode !== 'none' ? 'bottom-[44dvh] md:bottom-4' : 'bottom-4'
          }
          followHeading={followHeading}
          onToggleFollowHeading={() => setFollowHeading((v) => !v)}
        />

        {/* Floating Upper-Left Unified Search Bar + Scope Selector + Category Strip */}
        <div className="pointer-events-none absolute top-3 inset-x-3 z-30 flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
          <div className="pointer-events-auto flex flex-col gap-2 min-w-0 max-w-full">
            <div className="flex flex-col gap-2 md:flex-row md:items-start md:gap-2.5">
              {/* Search Box + Scope Switcher + Ranked Dropdown */}
              <div ref={searchContainerRef} className="relative w-full md:w-[392px] shrink-0">
                <div
                  data-tour-target="public-search-box"
                  className="flex min-h-[48px] items-center gap-1.5 rounded-2xl border border-[#DCE5DF] bg-white px-2.5 shadow-[var(--shadow-elevated)]"
                >
                  <Search
                    className="ml-1 h-4 w-4 text-[#43554D] shrink-0"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchInput}
                    onFocus={() => setSearchDropdownOpen(true)}
                    onChange={(e) => {
                      setSearchInput(e.target.value);
                      setSearchDropdownOpen(true);
                    }}
                    placeholder={
                      searchScope === 'campus'
                        ? 'Search UAT campus buildings & offices'
                        : searchScope === 'around'
                          ? 'Search Toru-Orua around campus'
                          : 'Search UAT campus & Toru-Orua'
                    }
                    aria-label="Search UAT campus and Toru-Orua community"
                    className="min-w-0 flex-1 bg-transparent py-2.5 text-sm text-[#17231E] placeholder:text-[#61736B] focus:outline-none"
                  />
                  {searchInput ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchInput('');
                        setDebouncedQuery('');
                        setCommunityPredictions([]);
                        setCommunityResults([]);
                      }}
                      aria-label="Clear search"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[#43554D] hover:bg-[#F3F7F4] cursor-pointer"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : null}

                  <span className="h-5 w-px bg-[#DCE5DF]" aria-hidden="true" />

                  <button
                    type="button"
                    data-tour-target="public-directions-btn"
                    onClick={() => handleOpenDirections(selectedLocation)}
                    aria-label="Open walking directions"
                    title="Walking directions"
                    className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                      panelMode === 'directions'
                        ? 'bg-[#205A3E] text-white'
                        : 'text-[#205A3E] hover:bg-[#E6EFE9]'
                    }`}
                  >
                    <Navigation className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setPanelMode((prev) => (prev === 'list' ? 'none' : 'list'))
                    }
                    aria-label="Browse campus places list"
                    title="Browse campus places list"
                    className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                      panelMode === 'list'
                        ? 'bg-[#205A3E] text-white'
                        : 'text-[#43554D] hover:bg-[#F3F7F4]'
                    }`}
                  >
                    <List className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {/* 3-Scope Functional Segmented Tabs */}
                <div
                  role="tablist"
                  aria-label="Search scope"
                  className="mt-1.5 inline-flex w-full rounded-xl border border-[#DCE5DF] bg-white/95 p-1 shadow-sm backdrop-blur"
                >
                  {(
                    [
                      { id: 'all', label: 'All Places' },
                      { id: 'campus', label: 'On Campus' },
                      { id: 'around', label: 'Around Campus' },
                    ] as const
                  ).map((scope) => {
                    const active = searchScope === scope.id;
                    return (
                      <button
                        key={scope.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setSearchScope(scope.id);
                          setCategoryFilter('all');
                          if (scope.id === 'campus') {
                            setSelectedGooglePlace(null);
                          }
                        }}
                        className={`flex-1 min-h-[34px] rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-[#205A3E] text-white'
                            : 'text-[#43554D] hover:bg-[#F3F7F4] hover:text-[#17231E]'
                        }`}
                      >
                        {scope.label}
                      </button>
                    );
                  })}
                </div>

                {/* Ranked Unified Search Results Dropdown */}
                {searchDropdownOpen &&
                (searchInput.trim().length > 0 ||
                  isTypingDebouncePending ||
                  communitySearchLoading) ? (
                  <div
                    role="listbox"
                    aria-label="Campus and community search suggestions"
                    className="mt-1.5 max-h-[340px] overflow-y-auto rounded-2xl border border-[#DCE5DF] bg-white p-1.5 shadow-[var(--shadow-elevated)]"
                  >
                    {isTypingDebouncePending ? (
                      <p className="px-3 py-2.5 text-xs text-[#61736B]">
                        Searching UAT directory...
                      </p>
                    ) : null}

                    {!isTypingDebouncePending && searchSuggestions.length > 0 ? (
                      <div className="mb-1">
                        <p className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-[#205A3E]">
                          Verified UAT Directory
                        </p>
                        {searchSuggestions.map((loc) => (
                          <button
                            key={loc.id}
                            type="button"
                            onClick={() => handleSelectLocation(loc.id, 'preview')}
                            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-[#F3F7F4] cursor-pointer"
                          >
                            {loc.primary_photo_url ? (
                              <img
                                src={loc.primary_photo_url}
                                alt=""
                                className="h-9 w-9 rounded-lg object-cover shrink-0 border border-[#DCE5DF]"
                              />
                            ) : (
                              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#E6EFE9] text-[#205A3E] shrink-0">
                                <Building2 className="h-4 w-4" aria-hidden="true" />
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-[#17231E]">
                                {loc.name}
                              </p>
                              <p className="truncate text-[11px] text-[#39865F] font-medium">
                                {getUatLocationSourceLabel(loc)}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    ) : null}

                    {searchScope !== 'campus' && communitySearchLoading ? (
                      <p className="px-3 py-2 text-xs text-[#61736B]">
                        Checking bounded Toru-Orua community places...
                      </p>
                    ) : null}

                    {searchScope !== 'campus' && communityPredictions.length > 0 ? (
                      <div className="border-t border-[#DCE5DF] pt-1 mt-1">
                        <p className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-[#1D4ED8]">
                          Google Suggestions · Toru-Orua Area
                        </p>
                        {communityPredictions.map((pred) => (
                          <button
                            key={pred.placeId}
                            type="button"
                            onClick={() => void handleSelectCommunityPrediction(pred)}
                            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-[#F3F7F4] cursor-pointer"
                          >
                            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-[#1D4ED8] shrink-0">
                              <Globe className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-[#17231E]">
                                {pred.primaryText}
                              </p>
                              {pred.secondaryText ? (
                                <p className="truncate text-[11px] text-[#43554D]">
                                  {pred.secondaryText}
                                </p>
                              ) : null}
                            </div>
                          </button>
                        ))}
                      </div>
                    ) : null}

                    {searchScope !== 'campus' && communityResults.length > 0 ? (
                      <div className="border-t border-[#DCE5DF] pt-1 mt-1">
                        <p className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-[#1D4ED8]">
                          Toru-Orua Community Places
                        </p>
                        {communityResults.slice(0, 6).map((place) => (
                          <button
                            key={place.placeId}
                            type="button"
                            onClick={() => void handleSelectGoogleCandidate(place)}
                            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-[#F3F7F4] cursor-pointer"
                          >
                            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-[#1D4ED8] shrink-0">
                              <MapPin className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-[#17231E]">
                                {place.name}
                              </p>
                              <p className="truncate text-[11px] text-[#1D4ED8]">
                                {place.sourceLabel}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    ) : null}

                    {!isTypingDebouncePending &&
                    !communitySearchLoading &&
                    searchSuggestions.length === 0 &&
                    communityResults.length === 0 &&
                    communityPredictions.length === 0 ? (
                      <p className="px-3 py-2.5 text-xs text-[#43554D]">
                        {communitySearchNotice ??
                          `No published places matched "${searchInput}" inside UAT Campus or approved Toru-Orua coverage.`}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {/* Horizontally Scrollable Category Strip (Campus Categories OR Around Campus 10 Categories) */}
              {searchScope === 'around' ? (
                <div
                  data-tour-target="public-around-category-strip"
                  role="region"
                  aria-label="Explore Toru-Orua community categories"
                  className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 max-w-full"
                >
                  {AROUND_CAMPUS_CATEGORIES.map((cat) => {
                    const active = aroundCategory === cat.key;
                    return (
                      <button
                        key={cat.key}
                        type="button"
                        onClick={() => void handleExploreAroundCategory(cat.key)}
                        aria-pressed={active}
                        title={cat.label}
                        className={`shrink-0 min-h-[38px] rounded-xl border px-3 text-xs font-semibold shadow-sm transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                            : 'border-[#DCE5DF] bg-white/95 text-[#17231E] hover:bg-[#F3F7F4]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              ) : visibleCategories.length > 0 ? (
                <div
                  data-tour-target="public-category-strip"
                  role="region"
                  aria-label="Filter campus map by category"
                  className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 max-w-full"
                >
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('all')}
                    aria-pressed={categoryFilter === 'all'}
                    className={`shrink-0 min-h-[38px] rounded-xl border px-3 text-xs font-semibold shadow-sm transition-colors whitespace-nowrap cursor-pointer ${
                      categoryFilter === 'all'
                        ? 'border-[#205A3E] bg-[#205A3E] text-white'
                        : 'border-[#DCE5DF] bg-white/95 text-[#17231E] hover:bg-[#F3F7F4]'
                    }`}
                  >
                    All Categories
                  </button>
                  {visibleCategories.map((cat) => {
                    const active = categoryFilter === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategoryFilter(active ? 'all' : cat.id)}
                        aria-pressed={active}
                        className={`shrink-0 min-h-[38px] rounded-xl border px-3 text-xs font-semibold shadow-sm transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'border-[#205A3E] bg-[#205A3E] text-white'
                            : 'border-[#DCE5DF] bg-white/95 text-[#17231E] hover:bg-[#F3F7F4]'
                        }`}
                      >
                        {cat.name}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </div>

          {/* Right: Compact Map Tour */}
          <div className="pointer-events-auto hidden sm:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTourOpen(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#DCE5DF] bg-white/95 px-3 text-xs font-semibold text-[#205A3E] shadow-sm hover:bg-[#E6EFE9] cursor-pointer"
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Map Tour</span>
            </button>
          </div>
        </div>

        {/* Non-blocking status toast for URL boundary rejection, Places pause, or Supabase status */}
        {urlBoundaryNotice ||
        (searchScope === 'around' && communitySearchNotice) ||
        (!loading && bundle && (!bundle.configured || bundle.error)) ? (
          <div
            role="status"
            className="pointer-events-auto absolute top-32 md:top-24 left-1/2 z-20 -translate-x-1/2 max-w-md rounded-xl border border-[#DCE5DF] bg-white/95 px-4 py-2.5 text-xs text-[#43554D] shadow-md backdrop-blur flex items-center gap-2"
          >
            <Compass className="h-4 w-4 text-[#39865F] shrink-0" aria-hidden="true" />
            <span className="flex-1">
              {urlBoundaryNotice ??
                (searchScope === 'around' && communitySearchNotice
                  ? communitySearchNotice
                  : bundle?.error
                    ? `Could not load campus places: ${bundle.error}`
                    : 'Supabase connection pending — displaying base campus map view.')}
            </span>
            {urlBoundaryNotice ? (
              <button
                type="button"
                onClick={() => setUrlBoundaryNotice(null)}
                aria-label="Dismiss boundary notice"
                className="rounded p-0.5 text-[#43554D] hover:bg-[#F3F7F4] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ) : null}

        {/* Unified Responsive Panel: Mobile Bottom Sheet (Peek/Expanded) & Desktop Left Drawer */}
        {panelMode !== 'none' ? (
          <aside
            aria-label="Campus place and route panel"
            className={`absolute inset-x-0 bottom-0 z-30 flex flex-col rounded-t-2xl border-t border-[#DCE5DF] bg-white shadow-[0_-10px_30px_rgba(23,35,30,0.16)] transition-[max-height] duration-200 ${
              mobileSheetExpanded ? 'max-h-[78dvh]' : 'max-h-[42dvh]'
            } md:inset-x-auto md:bottom-auto md:top-[74px] md:left-3 md:w-[372px] md:max-h-[calc(100%-6.25rem)] md:rounded-2xl md:border md:shadow-[var(--shadow-elevated)]`}
          >
            <div className="flex items-center justify-between border-b border-[#DCE5DF] px-4 py-2 shrink-0 md:hidden">
              <button
                type="button"
                onClick={() => setMobileSheetExpanded((prev) => !prev)}
                className="flex flex-1 items-center justify-center gap-1.5 py-1 text-xs font-semibold text-[#43554D] cursor-pointer"
                aria-label={mobileSheetExpanded ? 'Collapse bottom sheet' : 'Expand bottom sheet'}
              >
                <span className="h-1 w-9 rounded-full bg-[#C3D2C8]" aria-hidden="true" />
                <span>{mobileSheetExpanded ? 'Minimize' : 'Expand'}</span>
              </button>
              <button
                type="button"
                onClick={handleClosePanel}
                aria-label="Close bottom sheet"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#43554D]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] md:pb-4">
              {renderPanelContent()}
            </div>
          </aside>
        ) : null}
      </main>

      <GuidedTourDialog
        open={tourOpen}
        steps={PUBLIC_VISITOR_TOUR_STEPS}
        tourLabel="Campus Map Tour"
        onClose={handleCloseTour}
        onComplete={handleCloseTour}
      />
    </div>
  );
}
