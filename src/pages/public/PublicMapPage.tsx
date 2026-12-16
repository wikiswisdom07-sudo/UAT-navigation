import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Accessibility,
  ArrowRight,
  ArrowUpDown,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Copy,
  Crosshair,
  Footprints,
  HelpCircle,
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
import { CampusMapProviderCanvas } from '../../components/map/CampusMapProviderCanvas';
import type { MapMarkerItem, MapPolylineItem } from '../../components/map/LeafletMapCanvas';
import { GuidedTourDialog } from '../../components/onboarding/GuidedTourDialog';
import { useGeolocationTracker } from '../../lib/hooks/useGeolocationTracker';
import { createGpsPolicyFromSettings } from '../../lib/geospatial/gpsQuality';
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
  evaluateLiveNavigationProgress,
  findBestRouteBetweenNodes,
  matchUserPositionToNetwork,
  type CalculatedRouteResult,
} from '../../lib/routing/dijkstraRouter';
import {
  fetchPublicDirectory,
  fetchPublicNavigationGraph,
  type PublicDirectoryBundle,
  type PublicLocationRecord,
  type PublicNavigationGraphBundle,
} from '../../lib/services/campusDataService';

type MapPanelMode = 'none' | 'preview' | 'directions' | 'list';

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
  const initialDirections = searchParams.get('directions') === '1';
  const tourParam = searchParams.get('tour') === '1';

  const gps = useGeolocationTracker();

  const [bundle, setBundle] = useState<PublicDirectoryBundle | null>(null);
  const [graphBundle, setGraphBundle] = useState<PublicNavigationGraphBundle | null>(null);
  const [loading, setLoading] = useState(true);

  // Search bar state with 200ms debounce
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Unobstructed map by default unless ?location= or ?directions=1 is requested
  const [selectedId, setSelectedId] = useState<string>('');
  const [panelMode, setPanelMode] = useState<MapPanelMode>(() =>
    initialDirections ? 'directions' : 'none',
  );
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false);
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [fullScreenActive, setFullScreenActive] = useState(false);

  // Simple Two-Question Walking Directions State
  const [startChoiceType, setStartChoiceType] = useState<'gps' | 'main_gate' | 'other'>('gps');
  const [startLocationId, setStartLocationId] = useState<string>('');
  const [startSearchQuery, setStartSearchQuery] = useState('');
  const [destinationSearchQuery, setDestinationSearchQuery] = useState('');
  const [stepFreeOnly, setStepFreeOnly] = useState(false);
  const [preferCovered, setPreferCovered] = useState(false);
  const [routeResult, setRouteResult] = useState<CalculatedRouteResult | null>(null);
  const [routeStatusMessage, setRouteStatusMessage] = useState<string | null>(null);
  const [activeStartLocationId, setActiveStartLocationId] = useState<string | null>(null);

  // Live Navigation Guidance
  const [navActive, setNavActive] = useState(false);
  const [followHeading, setFollowHeading] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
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

  useEffect(() => {
    if (tourParam) {
      setTourOpen(true);
    }
  }, [tourParam]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput);
    }, 180);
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
  const initialDirectionsRef = useRef(initialDirections);

  useEffect(() => {
    let active = true;
    void Promise.all([fetchPublicDirectory(), fetchPublicNavigationGraph()]).then(
      ([dirRes, navRes]) => {
        if (!active) return;
        setBundle(dirRes);
        setGraphBundle(navRes);
        setLoading(false);

        const slug = initialSlugRef.current;
        const dirs = initialDirectionsRef.current;
        if (slug) {
          const matched = dirRes.locations.find((l) => l.slug === slug);
          if (matched) {
            setSelectedId(matched.id);
            setPanelMode(dirs ? 'directions' : 'preview');
            return;
          }
        }
        if (dirs) {
          setPanelMode('directions');
        }
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const visibleCategories = useMemo(() => {
    if (!bundle) return [];
    const usedIds = new Set(bundle.locations.map((l) => l.category_id));
    if (usedIds.size === 0) return bundle.categories;
    return bundle.categories.filter((cat) => usedIds.has(cat.id));
  }, [bundle]);

  const filteredLocations = useMemo(() => {
    if (!bundle) return [];
    const q = debouncedQuery.trim();
    const base = bundle.locations.filter(
      (loc) => categoryFilter === 'all' || loc.category_id === categoryFilter,
    );
    if (!q) return base;
    return base
      .map((loc) => ({ loc, score: rankSearchMatch(loc, q) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.loc.name.localeCompare(b.loc.name))
      .map((item) => item.loc);
  }, [bundle, debouncedQuery, categoryFilter]);

  const searchSuggestions = useMemo(() => {
    if (!bundle) return [];
    const q = searchInput.trim();
    if (!q) return filteredLocations.slice(0, 8);
    return bundle.locations
      .map((loc) => ({ loc, score: rankSearchMatch(loc, q) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.loc.name.localeCompare(b.loc.name))
      .slice(0, 8)
      .map((item) => item.loc);
  }, [bundle, searchInput, filteredLocations]);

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
    setArrived(false);
    setArrivalConfirmed(false);
    setRemainingDistanceMeters(null);
    setRemainingSeconds(null);
  }, [stopLiveNavigation]);

  const computeRoute = useCallback(
    async (explicitGps?: { latitude: number; longitude: number; accuracyMeters: number }) => {
      const targetLoc = selectedLocation ?? bundle?.locations[0] ?? null;
      if (!targetLoc || !graphBundle) {
        setRouteStatusMessage('Select a destination campus place first.');
        return;
      }
      if (!selectedLocation && targetLoc) {
        setSelectedId(targetLoc.id);
      }
      setRouteStatusMessage(null);
      setArrived(false);
      setArrivalConfirmed(false);
      offRouteCountRef.current = 0;

      const destNodeIds = getNodesForLocation(targetLoc);
      if (destNodeIds.length === 0) {
        setRouteResult(null);
        setActiveStartLocationId(null);
        setRouteStatusMessage('A walking route to this place has not been mapped yet.');
        return;
      }

      let candidateStartNodeIds: string[] = [];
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
          const match = matchUserPositionToNetwork(
            { latitude: reading.latitude, longitude: reading.longitude },
            reading.accuracyMeters,
            graphBundle.nodes,
            graphBundle.edges,
            networkToleranceMeters,
            gpsPolicy.publicMatchMaxAccuracyMeters,
          );
          if (!match.matched || !match.nearestNode) {
            setRouteResult(null);
            setActiveStartLocationId(null);
            setRouteStatusMessage(
              match.reason || 'A walking route from your current spot has not been mapped yet.',
            );
            return;
          }
          candidateStartNodeIds = [match.nearestNode.id];
        } catch {
          setRouteResult(null);
          setActiveStartLocationId(null);
          setRouteStatusMessage(
            'Could not pinpoint your GPS location yet. Move outdoors or choose Main Gate or Another Place.',
          );
          return;
        }
      } else if (startChoiceType === 'main_gate') {
        resolvedStartLocId = mainGateLocation?.id ?? null;
        candidateStartNodeIds = getNodesForLocation(mainGateLocation);
      } else {
        const startLoc = bundle?.locations.find((l) => l.id === startLocationId) ?? null;
        resolvedStartLocId = startLoc?.id ?? null;
        candidateStartNodeIds = getNodesForLocation(startLoc);
      }

      if (candidateStartNodeIds.length === 0) {
        setRouteResult(null);
        setActiveStartLocationId(null);
        setRouteStatusMessage('A walking route to this place has not been mapped yet.');
        return;
      }

      const calculated = findBestRouteBetweenNodes(
        graphBundle.nodes,
        graphBundle.edges,
        candidateStartNodeIds,
        destNodeIds,
        {
          stepFreeOnly,
          preferCovered,
          walkingSpeedMps,
          activeClosedEdgeIds: graphBundle.activeClosedEdgeIds,
        },
      );

      setRouteResult(calculated);
      if (!calculated.found) {
        setActiveStartLocationId(null);
        setRouteStatusMessage('A walking route to this place has not been mapped yet.');
      } else {
        setActiveStartLocationId(resolvedStartLocId);
        setRemainingDistanceMeters(calculated.totalDistanceMeters);
        setRemainingSeconds(calculated.estimatedWalkingSeconds);
      }
    },
    [
      selectedLocation,
      bundle,
      graphBundle,
      getNodesForLocation,
      startChoiceType,
      mainGateLocation,
      startLocationId,
      gps,
      networkToleranceMeters,
      gpsPolicy.publicMatchMaxAccuracyMeters,
      stepFreeOnly,
      preferCovered,
      walkingSpeedMps,
    ],
  );

  const startLiveNavigation = () => {
    if (!routeResult || !routeResult.found) return;
    setNavActive(true);
    setArrived(false);
    setArrivalConfirmed(false);
    offRouteCountRef.current = 0;

    if (routeResult.instructions[0]) {
      speakInstruction(routeResult.instructions[0].text);
    }

    gps.startWatching((reading) => {
      const progress = evaluateLiveNavigationProgress({
        userPosition: { latitude: reading.latitude, longitude: reading.longitude },
        accuracyMeters: reading.accuracyMeters,
        route: routeResult,
        consecutiveOffRouteCount: offRouteCountRef.current,
        arrivalRadiusMeters,
        arrivalMaxAccuracyMeters: gpsPolicy.arrivalMaxAccuracyMeters,
        walkingSpeedMps,
      });

      offRouteCountRef.current = progress.nextOffRouteCount;
      setRemainingDistanceMeters(progress.remainingDistanceMeters);
      setRemainingSeconds(progress.remainingSeconds);
      setLiveWarning(progress.progressWarning);

      if (progress.arrived) {
        setArrived(true);
        stopLiveNavigation();
        speakInstruction(
          `You have arrived at ${selectedLocation?.name ?? 'your destination'}.`,
        );
        return;
      }

      if (progress.shouldReroute) {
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
    [bundle, clearRoute, setSearchParams],
  );

  const handleClosePanel = () => {
    setPanelMode('none');
    setMobileSheetExpanded(false);
    setDetailsExpanded(false);
    if (!routeResult?.found) {
      setSelectedId('');
      setSearchParams({}, { replace: true });
    }
  };

  const handleOpenDirections = (locOverride?: PublicLocationRecord | null) => {
    if (locOverride) {
      setSelectedId(locOverride.id);
      setSearchParams({ location: locOverride.slug, directions: '1' }, { replace: true });
    } else if (!selectedId && bundle && bundle.locations.length > 0) {
      setSelectedId(bundle.locations[0].id);
    }
    setSearchDropdownOpen(false);
    setPanelMode('directions');
    setMobileSheetExpanded(true);
  };

  const handleSwapEndpoints = () => {
    if (startChoiceType === 'gps') {
      setRouteStatusMessage(
        'Choose Main Gate or Another Place as your starting point to swap start and destination.',
      );
      return;
    }
    const oldStartId =
      startChoiceType === 'main_gate' ? mainGateLocation?.id ?? '' : startLocationId;
    const oldDestId = selectedLocation?.id ?? '';
    if (!oldStartId || !oldDestId) {
      setRouteStatusMessage('Select both a starting place and destination to swap.');
      return;
    }
    setStartChoiceType('other');
    setStartLocationId(oldDestId);
    setSelectedId(oldStartId);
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

  const markers: MapMarkerItem[] = useMemo(() => {
    return filteredLocations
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
          isNearby: isNearbyExternalLocation({
            categoryName: loc.category_name,
            categorySlug: loc.category_slug,
            description: loc.description,
          }),
          footprintGeoJson: loc.footprint_geojson,
        };
      });
  }, [filteredLocations, selectedLocation, routeResult, activeStartLocationId]);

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
        });
      }
    }
    if (routeResult?.found && routeResult.polyline.length >= 2) {
      lines.push({
        id: 'active-walking-route',
        coords: routeResult.polyline,
        color: '#205A3E',
        weight: 6,
        opacity: 0.96,
        label: 'Your walking route',
      });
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
                  value={startLocationId}
                  onChange={(e) => setStartLocationId(e.target.value)}
                  aria-label="Choose starting place"
                  className="min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm bg-white"
                >
                  <option value="">Choose starting place...</option>
                  {startPlaceOptions.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                    </option>
                  ))}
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
              value={selectedLocation?.id ?? ''}
              onChange={(e) => handleSelectLocation(e.target.value, 'directions')}
              className="min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm text-[#17231E]"
            >
              <option value="">Select destination...</option>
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
            disabled={!selectedLocation && (bundle?.locations.length ?? 0) === 0}
            onClick={() => void computeRoute()}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[#205A3E] px-4 text-sm font-semibold text-white hover:bg-[#184730] disabled:opacity-50 cursor-pointer"
          >
            <Navigation className="h-4 w-4" aria-hidden="true" />
            <span>Get Walking Directions</span>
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

              <ol className="max-h-48 space-y-1.5 overflow-y-auto pr-1 text-xs">
                {routeResult.instructions.map((step) => (
                  <li
                    key={step.stepNumber}
                    className="rounded-lg bg-[#F3F7F4] px-2.5 py-2 text-[#17231E]"
                  >
                    <span className="font-semibold text-[#205A3E]">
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
                        Arrived at {selectedLocation?.name}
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
                        <span>Walking to {selectedLocation?.name}</span>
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
      return (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-[#DCE5DF] pb-2.5">
            <div>
              <h2 className="text-base font-bold text-[#17231E]">
                Campus Places ({filteredLocations.length})
              </h2>
              <p className="text-xs text-[#43554D]">
                Select any verified UAT place to inspect or route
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

          {filteredLocations.length === 0 ? (
            <div className="rounded-xl border border-[#DCE5DF] bg-[#F3F7F4] p-4 text-xs text-[#43554D]">
              No published places matched your current filter.
            </div>
          ) : (
            <ul className="space-y-1.5">
              {filteredLocations.map((loc) => {
                const active = selectedLocation?.id === loc.id;
                const nearby = isNearbyExternalLocation({
                  categoryName: loc.category_name,
                  categorySlug: loc.category_slug,
                  description: loc.description,
                });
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
                          <p className="truncate text-[11px] text-[#43554D]">
                            {loc.category_name}
                            {nearby ? ' · Surrounding Area' : ''}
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
            </ul>
          )}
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
                {selectedLocation.category_name}
                {' · '}
                {isSelectedNearby ? 'Surrounding Toru-Orua Area' : 'On UAT Campus'}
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
          campusBoundaryGeoJson={bundle?.campus?.boundary_geojson ?? null}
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
          fitCoords={routeResult?.found ? routeResult.polyline : null}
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

        {/* Floating Upper-Left Search Bar + Scrollable Category Filter Strip */}
        <div className="pointer-events-none absolute top-3 inset-x-3 z-30 flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
          <div className="pointer-events-auto flex flex-col gap-2 md:flex-row md:items-center md:gap-2.5 min-w-0 max-w-full">
            {/* Search Box + Directions & List Buttons */}
            <div ref={searchContainerRef} className="relative w-full md:w-[372px] shrink-0">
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
                  placeholder="Search UAT campus"
                  aria-label="Search UAT campus"
                  className="min-w-0 flex-1 bg-transparent py-2.5 text-sm text-[#17231E] placeholder:text-[#61736B] focus:outline-none"
                />
                {searchInput ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setDebouncedQuery('');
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

              {/* Ranked Live Search Results Dropdown */}
              {searchDropdownOpen && (searchInput.trim().length > 0 || isTypingDebouncePending) ? (
                <div
                  role="listbox"
                  aria-label="Campus search suggestions"
                  className="mt-1.5 max-h-[300px] overflow-y-auto rounded-2xl border border-[#DCE5DF] bg-white p-1.5 shadow-[var(--shadow-elevated)]"
                >
                  {isTypingDebouncePending ? (
                    <p className="px-3 py-2.5 text-xs text-[#61736B]">
                      Searching UAT campus...
                    </p>
                  ) : searchSuggestions.length === 0 ? (
                    <p className="px-3 py-2.5 text-xs text-[#43554D]">
                      No published places matched &ldquo;{searchInput}&rdquo;.
                    </p>
                  ) : (
                    searchSuggestions.map((loc) => {
                      const nearby = isNearbyExternalLocation({
                        categoryName: loc.category_name,
                        categorySlug: loc.category_slug,
                        description: loc.description,
                      });
                      return (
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
                              <MapPin className="h-4 w-4" aria-hidden="true" />
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-[#17231E]">
                              {loc.name}
                            </p>
                            <p className="truncate text-[11px] text-[#43554D]">
                              {loc.category_name}
                              {nearby ? ' · Surrounding Area' : ''}
                              {loc.department_name ? ` · ${loc.department_name}` : ''}
                            </p>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              ) : null}
            </div>

            {/* Horizontally Scrollable Category Filter Strip */}
            {visibleCategories.length > 0 ? (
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
                  className={`shrink-0 min-h-[38px] rounded-xl border px-3 text-xs font-semibold shadow-sm transition-colors cursor-pointer ${
                    categoryFilter === 'all'
                      ? 'border-[#205A3E] bg-[#205A3E] text-white'
                      : 'border-[#DCE5DF] bg-white/95 text-[#17231E] hover:bg-[#F3F7F4]'
                  }`}
                >
                  All Places
                </button>
                {visibleCategories.map((cat) => {
                  const active = categoryFilter === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryFilter(active ? 'all' : cat.id)}
                      aria-pressed={active}
                      className={`shrink-0 min-h-[38px] rounded-xl border px-3 text-xs font-semibold shadow-sm transition-colors cursor-pointer ${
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

          {/* Right: Compact Map Tour + Quick Directory Link */}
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

        {/* Non-blocking status toast when Supabase is unconfigured or errored */}
        {!loading && bundle && (!bundle.configured || bundle.error) ? (
          <div className="pointer-events-auto absolute top-28 md:top-20 left-1/2 z-20 -translate-x-1/2 max-w-md rounded-xl border border-[#DCE5DF] bg-white/95 px-4 py-2.5 text-xs text-[#43554D] shadow-md backdrop-blur flex items-center gap-2">
            <Compass className="h-4 w-4 text-[#39865F] shrink-0" aria-hidden="true" />
            <span>
              {bundle.error
                ? `Could not load campus places: ${bundle.error}`
                : 'Supabase connection pending — displaying base campus map view.'}
            </span>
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
