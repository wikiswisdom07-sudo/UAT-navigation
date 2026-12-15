import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Footprints,
  HelpCircle,
  MapPin,
  Navigation,
  Search,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DigitalCompassCard } from '../../components/field/DigitalCompassCard';
import { Footer } from '../../components/layout/Footer';
import { Header } from '../../components/layout/Header';
import { CampusMapProviderCanvas } from '../../components/map/CampusMapProviderCanvas';
import type { MapMarkerItem, MapPolylineItem } from '../../components/map/LeafletMapCanvas';
import { GuidedTourDialog } from '../../components/onboarding/GuidedTourDialog';
import { Container } from '../../components/ui/Container';
import { useGeolocationTracker } from '../../lib/hooks/useGeolocationTracker';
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

function formatWalkingTimeEstimate(seconds: number): string {
  if (seconds <= 0) return '< 1 min walk';
  const mins = Math.max(1, Math.round(seconds / 60));
  return `~${mins} min walk`;
}

export function PublicMapPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSlug = searchParams.get('location') ?? '';
  const tourParam = searchParams.get('tour') === '1';

  const gps = useGeolocationTracker();

  const [bundle, setBundle] = useState<PublicDirectoryBundle | null>(null);
  const [graphBundle, setGraphBundle] = useState<PublicNavigationGraphBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<string>('');
  const [directoryExpanded, setDirectoryExpanded] = useState(false);

  // Simple Two-Question Route Planner State
  const [startChoiceType, setStartChoiceType] = useState<'gps' | 'main_gate' | 'other'>('gps');
  const [startLocationId, setStartLocationId] = useState<string>('');
  const [startSearchQuery, setStartSearchQuery] = useState('');
  const [destinationSearchQuery, setDestinationSearchQuery] = useState('');
  const [stepFreeOnly, setStepFreeOnly] = useState(false);
  const [preferCovered, setPreferCovered] = useState(false);
  const [routeResult, setRouteResult] = useState<CalculatedRouteResult | null>(null);
  const [routeStatusMessage, setRouteStatusMessage] = useState<string | null>(null);

  const [navActive, setNavActive] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [remainingDistanceMeters, setRemainingDistanceMeters] = useState<number | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [liveWarning, setLiveWarning] = useState<string | null>(null);
  const [arrived, setArrived] = useState(false);
  const [arrivalConfirmed, setArrivalConfirmed] = useState(false);

  // 6-step Visitor Onboarding Tour
  const [tourOpen, setTourOpen] = useState(() => {
    if (tourParam) return true;
    return !hasCompletedTour(PUBLIC_TOUR_STORAGE_KEY);
  });

  useEffect(() => {
    if (tourParam) {
      setTourOpen(true);
    }
  }, [tourParam]);

  const handleCloseTour = () => {
    markTourCompleted(PUBLIC_TOUR_STORAGE_KEY);
    setTourOpen(false);
    if (tourParam) {
      const next = new URLSearchParams(searchParams);
      next.delete('tour');
      setSearchParams(next, { replace: true });
    }
  };

  const offRouteCountRef = useRef(0);

  useEffect(() => {
    let active = true;
    void Promise.all([fetchPublicDirectory(), fetchPublicNavigationGraph()]).then(
      ([dirRes, navRes]) => {
        if (!active) return;
        setBundle(dirRes);
        setGraphBundle(navRes);
        setLoading(false);

        if (initialSlug) {
          const matched = dirRes.locations.find((l) => l.slug === initialSlug);
          if (matched) {
            setSelectedId(matched.id);
            return;
          }
        }
        if (dirRes.locations.length > 0) {
          setSelectedId(dirRes.locations[0].id);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [initialSlug]);

  const filteredLocations = useMemo(() => {
    if (!bundle) return [];
    const q = query.trim().toLowerCase();
    return bundle.locations.filter((loc) => {
      const matchesCat = categoryFilter === 'all' || loc.category_id === categoryFilter;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        loc.name.toLowerCase().includes(q) ||
        loc.category_name.toLowerCase().includes(q) ||
        (loc.faculty_name?.toLowerCase().includes(q) ?? false) ||
        (loc.department_name?.toLowerCase().includes(q) ?? false) ||
        (loc.description?.toLowerCase().includes(q) ?? false) ||
        loc.alt_names.some((alt) => alt.toLowerCase().includes(q))
      );
    });
  }, [bundle, query, categoryFilter]);

  const destinationMatches = useMemo(() => {
    if (!bundle) return [];
    const q = destinationSearchQuery.trim().toLowerCase();
    if (!q) return bundle.locations;
    return bundle.locations.filter(
      (loc) =>
        loc.name.toLowerCase().includes(q) ||
        loc.category_name.toLowerCase().includes(q) ||
        (loc.faculty_name?.toLowerCase().includes(q) ?? false) ||
        (loc.department_name?.toLowerCase().includes(q) ?? false) ||
        loc.alt_names.some((alt) => alt.toLowerCase().includes(q)),
    );
  }, [bundle, destinationSearchQuery]);

  const selectedLocation: PublicLocationRecord | null = useMemo(() => {
    if (!bundle) return null;
    return (
      bundle.locations.find((l) => l.id === selectedId) ??
      filteredLocations[0] ??
      null
    );
  }, [bundle, selectedId, filteredLocations]);

  // Detect verified Main Gate landmark automatically if published
  const mainGateLocation = useMemo(() => {
    if (!bundle) return null;
    return (
      bundle.locations.find((l) => l.name.toLowerCase().includes('main gate')) ?? null
    );
  }, [bundle]);

  const startPlaceOptions = useMemo(() => {
    if (!bundle) return [];
    const q = startSearchQuery.trim().toLowerCase();
    return bundle.locations.filter(
      (loc) =>
        !q ||
        loc.name.toLowerCase().includes(q) ||
        (loc.faculty_name?.toLowerCase().includes(q) ?? false) ||
        (loc.department_name?.toLowerCase().includes(q) ?? false) ||
        loc.alt_names.some((a) => a.toLowerCase().includes(q)),
    );
  }, [bundle, startSearchQuery]);

  const walkingSpeedMps = bundle?.settings?.walking_speed_mps ?? 1.35;
  const networkToleranceMeters = bundle?.settings?.network_match_tolerance_meters ?? 35;
  const arrivalRadiusMeters = bundle?.settings?.arrival_radius_meters ?? 18;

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

  const computeRoute = useCallback(
    async (explicitGps?: { latitude: number; longitude: number; accuracyMeters: number }) => {
      if (!selectedLocation || !graphBundle) return;
      setRouteStatusMessage(null);
      setArrived(false);
      setArrivalConfirmed(false);
      offRouteCountRef.current = 0;

      const destNodeIds = getNodesForLocation(selectedLocation);
      if (destNodeIds.length === 0) {
        setRouteResult(null);
        setRouteStatusMessage('A walking route to this place has not been mapped yet.');
        return;
      }

      let candidateStartNodeIds: string[] = [];

      if (startChoiceType === 'gps') {
        try {
          const reading =
            explicitGps ?? gps.currentReading ?? (await gps.captureSingleReading(true));
          const match = matchUserPositionToNetwork(
            { latitude: reading.latitude, longitude: reading.longitude },
            reading.accuracyMeters,
            graphBundle.nodes,
            graphBundle.edges,
            networkToleranceMeters,
          );
          if (!match.matched || !match.nearestNode) {
            setRouteResult(null);
            setRouteStatusMessage(
              match.reason || 'A walking route from your current spot has not been mapped yet.',
            );
            return;
          }
          candidateStartNodeIds = [match.nearestNode.id];
        } catch {
          setRouteResult(null);
          setRouteStatusMessage(
            'Could not read your GPS location. Move outdoors or choose Main Gate or Search for Another Place.',
          );
          return;
        }
      } else if (startChoiceType === 'main_gate') {
        candidateStartNodeIds = getNodesForLocation(mainGateLocation);
      } else {
        const startLoc = bundle?.locations.find((l) => l.id === startLocationId) ?? null;
        candidateStartNodeIds = getNodesForLocation(startLoc);
      }

      if (candidateStartNodeIds.length === 0) {
        setRouteResult(null);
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
        setRouteStatusMessage('A walking route to this place has not been mapped yet.');
      } else {
        setRemainingDistanceMeters(calculated.totalDistanceMeters);
        setRemainingSeconds(calculated.estimatedWalkingSeconds);
      }
    },
    [
      selectedLocation,
      graphBundle,
      getNodesForLocation,
      startChoiceType,
      mainGateLocation,
      startLocationId,
      gps,
      networkToleranceMeters,
      bundle,
      stepFreeOnly,
      preferCovered,
      walkingSpeedMps,
    ],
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

  const stopLiveNavigation = useCallback(() => {
    gps.stopWatching();
    setNavActive(false);
    setLiveWarning(null);
    offRouteCountRef.current = 0;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cleanup failures
      }
    }
  }, [gps]);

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
      stopLiveNavigation();
    };
  }, [stopLiveNavigation]);

  const markers: MapMarkerItem[] = useMemo(() => {
    return filteredLocations
      .filter((loc) => loc.latitude !== null && loc.longitude !== null)
      .map((loc) => ({
        id: loc.id,
        name: loc.name,
        subtitle: loc.category_name,
        latitude: loc.latitude as number,
        longitude: loc.longitude as number,
        isSelected: selectedLocation?.id === loc.id,
      }));
  }, [filteredLocations, selectedLocation]);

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
          opacity: 0.4,
        });
      }
    }
    if (routeResult?.found && routeResult.polyline.length >= 2) {
      lines.push({
        id: 'active-walking-route',
        coords: routeResult.polyline,
        color: '#205A3E',
        weight: 6,
        opacity: 0.95,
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

  const handleSelectLocation = (locId: string) => {
    setSelectedId(locId);
    setRouteResult(null);
    setRouteStatusMessage(null);
    setArrived(false);
    setArrivalConfirmed(false);
    const loc = bundle?.locations.find((l) => l.id === locId);
    if (loc) {
      setSearchParams({ location: loc.slug }, { replace: true });
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F7F4] text-[#17231E]">
      <Header />

      <main className="flex-1 py-6 sm:py-8">
        <Container>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-[#39865F]">
                University of Africa, Toru-Orua
              </p>
              <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-[#17231E]">
                Campus Map &amp; Walking Directions
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setTourOpen(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs font-semibold text-[#205A3E] hover:bg-[#E6EFE9] cursor-pointer"
              >
                <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Take Map Tour</span>
              </button>

              <Link
                to="/explore"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#205A3E] hover:underline underline-offset-4"
              >
                <span>Open Directory View</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {!loading && bundle && !bundle.configured ? (
            <div className="mt-5 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5">
              <div className="flex items-start gap-3">
                <Compass className="mt-0.5 h-5 w-5 text-[#39865F] shrink-0" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-bold text-[#17231E]">
                    Live campus database connection pending
                  </h2>
                  <p className="mt-1 text-sm text-[#43554D] leading-relaxed">
                    Configure{' '}
                    <code className="text-xs bg-[#F3F7F4] px-1.5 py-0.5 rounded">
                      VITE_SUPABASE_URL
                    </code>{' '}
                    and{' '}
                    <code className="text-xs bg-[#F3F7F4] px-1.5 py-0.5 rounded">
                      VITE_SUPABASE_PUBLISHABLE_KEY
                    </code>{' '}
                    to display campus buildings and walking directions.
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {bundle?.error ? (
            <div className="mt-5 rounded-[var(--radius-card)] border border-[#ED2637]/30 bg-[#FDECEE] p-4 text-sm text-[#ED2637]">
              Could not load campus places: {bundle.error}
            </div>
          ) : null}

          {/* Simple Two-Question Walking Planner + Search Bar */}
          <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Left: Always-Visible Simple Directions Planner */}
            <section className="lg:col-span-5 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#17231E]">
                  Find Your Way on Campus
                </h2>
                <p className="text-xs text-[#43554D]">
                  Answer the two questions below to get walking directions.
                </p>
              </div>

              {/* Question 1: Where are you? */}
              <div data-tour-target="public-where-are-you" className="space-y-2">
                <p className="text-xs font-bold text-[#17231E]">1. Where are you?</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setStartChoiceType('gps')}
                    className={`min-h-[40px] rounded-[var(--radius-control)] border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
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
                      className={`min-h-[40px] rounded-[var(--radius-control)] border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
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
                    className={`min-h-[40px] rounded-[var(--radius-control)] border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      startChoiceType === 'other'
                        ? 'border-[#205A3E] bg-[#205A3E] text-white'
                        : 'border-[#C3D2C8] bg-white text-[#17231E]'
                    }`}
                  >
                    Search for Another Place
                  </button>
                </div>

                {startChoiceType === 'other' ? (
                  <div className="space-y-2 pt-1">
                    <input
                      type="search"
                      value={startSearchQuery}
                      onChange={(e) => setStartSearchQuery(e.target.value)}
                      placeholder="Search starting building or gate..."
                      aria-label="Search starting campus place"
                      className="min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                    />
                    <select
                      value={startLocationId}
                      onChange={(e) => setStartLocationId(e.target.value)}
                      aria-label="Choose starting place"
                      className="min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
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
                <div data-tour-target="public-search-box" className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61736B]"
                    aria-hidden="true"
                  />
                  <input
                    id="public-destination-search"
                    type="search"
                    value={destinationSearchQuery}
                    onChange={(e) => {
                      setDestinationSearchQuery(e.target.value);
                      setQuery(e.target.value);
                    }}
                    placeholder="Search buildings, faculties, departments, or offices..."
                    className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white pl-9 pr-3 text-sm text-[#17231E] focus:border-[#205A3E] focus:outline-none"
                  />
                </div>

                <select
                  aria-label="Choose destination place"
                  value={selectedLocation?.id ?? ''}
                  onChange={(e) => handleSelectLocation(e.target.value)}
                  className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm text-[#17231E]"
                >
                  {destinationMatches.length === 0 ? (
                    <option value="">No matching campus places</option>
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
                disabled={!selectedLocation}
                onClick={() => void computeRoute()}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[#205A3E] px-4 text-sm font-semibold text-white hover:bg-[#184730] disabled:opacity-50 cursor-pointer"
              >
                <Navigation className="h-4 w-4" aria-hidden="true" />
                <span>Get Walking Directions</span>
              </button>

              {routeStatusMessage ? (
                <div
                  role="status"
                  className="rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3 text-xs text-[#ED2637]"
                >
                  {routeStatusMessage}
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
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#205A3E] bg-[#E6EFE9] px-4 text-xs font-semibold text-[#205A3E] cursor-pointer"
                    >
                      <Footprints className="h-4 w-4" aria-hidden="true" />
                      <span>Start Navigation</span>
                    </button>
                  ) : null}

                  <ol className="max-h-44 space-y-1.5 overflow-y-auto pr-1 text-xs">
                    {routeResult.instructions.map((step) => (
                      <li
                        key={step.stepNumber}
                        className="rounded bg-[#F3F7F4] px-2.5 py-2 text-[#17231E]"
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
            </section>

            {/* Right: Interactive Map + Selected Place Card */}
            <div className="lg:col-span-7 space-y-4">
              <CampusMapProviderCanvas
                verifiedCenter={verifiedCenter}
                defaultZoom={bundle?.settings?.default_zoom ?? 16}
                markers={markers}
                polylines={polylines}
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
                onSelectMarker={handleSelectLocation}
                onCenterOnUser={() => void gps.captureSingleReading(true)}
                enabledProviders={bundle?.settings?.enabled_map_providers ?? ['leaflet_osm']}
                heightClassName="h-[360px] sm:h-[460px]"
              />

              {/* Live Navigation Guidance Panel */}
              {navActive || arrived ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-[var(--radius-card)] border border-[#205A3E] bg-white p-4 shadow-[var(--shadow-card)]">
                    {arrived ? (
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2 text-[#205A3E]">
                          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                          <h3 className="text-sm font-bold">
                            Arrived at {selectedLocation?.name}
                          </h3>
                        </div>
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
                            className="inline-flex items-center gap-1 rounded border border-[#DCE5DF] px-2 py-1 text-[11px] font-medium text-[#43554D] cursor-pointer"
                          >
                            {voiceEnabled ? (
                              <Volume2 className="h-3.5 w-3.5 text-[#205A3E]" />
                            ) : (
                              <VolumeX className="h-3.5 w-3.5" />
                            )}
                            <span>{voiceEnabled ? 'Voice On' : 'Voice Off'}</span>
                          </button>
                        </div>

                        <p className="text-lg font-bold tabular-nums text-[#17231E]">
                          {remainingDistanceMeters !== null
                            ? `${Math.round(remainingDistanceMeters)} m remaining`
                            : ''}{' '}
                          {remainingSeconds !== null ? (
                            <span className="text-xs font-medium text-[#43554D]">
                              · {formatWalkingTimeEstimate(remainingSeconds)}
                            </span>
                          ) : null}
                        </p>

                        {routeResult?.instructions[0] ? (
                          <p className="text-xs text-[#43554D]">
                            {routeResult.instructions[0].text}
                          </p>
                        ) : null}

                        {liveWarning ? (
                          <p className="text-xs text-[#ED2637]">{liveWarning}</p>
                        ) : null}

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void gps.captureSingleReading(true)}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs font-semibold text-[#17231E] cursor-pointer"
                          >
                            <Crosshair className="h-3.5 w-3.5 text-[#205A3E]" />
                            <span>Re-centre Map</span>
                          </button>
                          <button
                            type="button"
                            onClick={stopLiveNavigation}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-control)] bg-[#ED2637] px-3.5 text-xs font-semibold text-white cursor-pointer"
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
                  />
                </div>
              ) : null}

              {/* Selected Place Card */}
              <div
                data-tour-target="public-place-card"
                className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)]"
              >
                {loading ? (
                  <p className="text-sm text-[#61736B]">Loading campus places...</p>
                ) : selectedLocation ? (
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                    {selectedLocation.primary_photo_url ? (
                      <img
                        src={selectedLocation.primary_photo_url}
                        alt={selectedLocation.primary_photo_alt ?? selectedLocation.name}
                        className="aspect-[16/10] w-full sm:w-48 rounded-lg object-cover shrink-0"
                      />
                    ) : null}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="text-xs font-semibold text-[#39865F]">
                        {selectedLocation.category_name}
                      </p>
                      <h2 className="text-xl font-bold text-[#17231E]">
                        {selectedLocation.name}
                      </h2>
                      {selectedLocation.faculty_name || selectedLocation.department_name ? (
                        <p className="text-xs text-[#43554D]">
                          {[selectedLocation.faculty_name, selectedLocation.department_name]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      ) : null}
                      {selectedLocation.parent_location_name ? (
                        <p className="text-xs text-[#43554D]">
                          Located inside {selectedLocation.parent_location_name}
                          {selectedLocation.floor_info ? ` · ${selectedLocation.floor_info}` : ''}
                          {selectedLocation.room_number
                            ? ` · Room ${selectedLocation.room_number}`
                            : ''}
                        </p>
                      ) : null}
                      {selectedLocation.entrance_instructions ? (
                        <p className="text-xs text-[#17231E] pt-1">
                          <strong>Entrance:</strong> {selectedLocation.entrance_instructions}
                        </p>
                      ) : null}
                      {selectedLocation.description ? (
                        <p className="text-sm text-[#43554D] leading-relaxed">
                          {selectedLocation.description}
                        </p>
                      ) : null}
                      <div className="pt-2">
                        <Link
                          to={`/location/${selectedLocation.slug}`}
                          className="inline-flex min-h-[38px] items-center gap-1.5 text-xs font-semibold text-[#205A3E] hover:underline"
                        >
                          <span>View Full Place Details</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div>
                    <h2 className="text-base font-bold text-[#17231E]">
                      No published places yet
                    </h2>
                    <p className="mt-1 text-sm text-[#43554D]">
                      Campus buildings and landmarks will appear here once published by UAT administrators.
                    </p>
                  </div>
                )}
              </div>

              {/* Browse All Places by Category (Clean Expandable Section) */}
              {(bundle?.locations ?? []).length > 0 ? (
                <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 shadow-[var(--shadow-card)]">
                  <button
                    type="button"
                    onClick={() => setDirectoryExpanded((v) => !v)}
                    className="flex w-full items-center justify-between text-xs font-bold text-[#17231E] cursor-pointer"
                  >
                    <span>Browse All Campus Places ({filteredLocations.length})</span>
                    {directoryExpanded ? (
                      <ChevronUp className="h-4 w-4 text-[#205A3E]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#205A3E]" />
                    )}
                  </button>

                  {directoryExpanded ? (
                    <div className="mt-3 space-y-3">
                      {(bundle?.categories ?? []).length > 0 ? (
                        <div className="flex items-center gap-2 overflow-x-auto pb-1">
                          <button
                            type="button"
                            onClick={() => setCategoryFilter('all')}
                            className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                              categoryFilter === 'all'
                                ? 'bg-[#205A3E] text-white'
                                : 'border border-[#DCE5DF] bg-white text-[#43554D]'
                            }`}
                          >
                            All
                          </button>
                          {bundle?.categories.map((cat) => (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => setCategoryFilter(cat.id)}
                              className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                                categoryFilter === cat.id
                                  ? 'bg-[#205A3E] text-white'
                                  : 'border border-[#DCE5DF] bg-white text-[#43554D]'
                              }`}
                            >
                              {cat.name}
                            </button>
                          ))}
                        </div>
                      ) : null}

                      <ul className="max-h-60 space-y-1 overflow-y-auto pr-1">
                        {filteredLocations.map((loc) => {
                          const active = selectedLocation?.id === loc.id;
                          return (
                            <li key={loc.id}>
                              <button
                                type="button"
                                onClick={() => handleSelectLocation(loc.id)}
                                className={`flex w-full min-h-[42px] items-center justify-between gap-2 rounded-[var(--radius-control)] px-3 py-1.5 text-left text-sm cursor-pointer ${
                                  active
                                    ? 'bg-[#205A3E] text-white'
                                    : 'text-[#17231E] hover:bg-[#F3F7F4]'
                                }`}
                              >
                                <span className="inline-flex items-center gap-2 min-w-0">
                                  <MapPin
                                    className={`h-3.5 w-3.5 shrink-0 ${
                                      active ? 'text-[#ED2637]' : 'text-[#39865F]'
                                    }`}
                                    aria-hidden="true"
                                  />
                                  <span className="truncate font-medium">{loc.name}</span>
                                </span>
                                <span className="text-xs shrink-0 opacity-80">
                                  {loc.latitude !== null ? 'Mapped' : 'Indoor'}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </Container>
      </main>

      <Footer />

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
