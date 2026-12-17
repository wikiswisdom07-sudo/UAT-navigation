import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Crosshair,
  Layers,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  Navigation,
  Plus,
  X,
} from 'lucide-react';
import { APP_ENV_CONFIG } from '../../config/env';
import {
  loadGoogleMapsApi,
  subscribeGoogleMapsStatus,
  type LoadedGoogleMapsBundle,
} from '../../lib/map/googleMapsLoader';
import { resolveCampusInitialViewport } from '../../lib/map/markerClustering';
import { GoogleMapCanvas, type GoogleBaseMapTypeId } from './GoogleMapCanvas';
import {
  LeafletMapCanvas,
  type MapMarkerItem,
  type MapPolylineItem,
  type MapUserLocation,
} from './LeafletMapCanvas';

export type MapProviderMode =
  | 'leaflet_osm'
  | 'campus_only'
  | 'google_roadmap'
  | 'google_satellite'
  | 'google_hybrid'
  | 'google_terrain';

interface LayerOptionSpec {
  id: MapProviderMode;
  title: string;
  subtitle: string;
  requiresGoogleKey: boolean;
  previewClass: string;
  previewKind: 'osm' | 'campus' | 'roadmap' | 'satellite' | 'hybrid' | 'terrain';
}

export const MAP_LAYER_OPTIONS: LayerOptionSpec[] = [
  {
    id: 'leaflet_osm',
    title: 'Standard Map',
    subtitle: 'OpenStreetMap streets & paths',
    requiresGoogleKey: false,
    previewClass: 'bg-gradient-to-br from-[#EDF5EF] via-[#F9FBF9] to-[#DCE9E1]',
    previewKind: 'osm',
  },
  {
    id: 'campus_only',
    title: 'Campus Only',
    subtitle: 'Clean campus buildings & routes',
    requiresGoogleKey: false,
    previewClass: 'bg-gradient-to-br from-[#F3F7F4] to-[#E2ECE5]',
    previewKind: 'campus',
  },
  {
    id: 'google_roadmap',
    title: 'Google Roadmap',
    subtitle: 'Google streets & place context',
    requiresGoogleKey: true,
    previewClass: 'bg-gradient-to-br from-[#F4F6F8] via-[#E9EEF2] to-[#DFE7EC]',
    previewKind: 'roadmap',
  },
  {
    id: 'google_satellite',
    title: 'Satellite',
    subtitle: 'Aerial imagery overlay',
    requiresGoogleKey: true,
    previewClass: 'bg-gradient-to-br from-[#1C3829] via-[#274D3A] to-[#13241B]',
    previewKind: 'satellite',
  },
  {
    id: 'google_hybrid',
    title: 'Hybrid',
    subtitle: 'Satellite + street labels',
    requiresGoogleKey: true,
    previewClass: 'bg-gradient-to-br from-[#203D2E] via-[#2B523E] to-[#182B21]',
    previewKind: 'hybrid',
  },
  {
    id: 'google_terrain',
    title: 'Terrain',
    subtitle: 'Physical relief & contours',
    requiresGoogleKey: true,
    previewClass: 'bg-gradient-to-br from-[#DCE8DC] via-[#C6DAC9] to-[#E9EFE5]',
    previewKind: 'terrain',
  },
];

interface CampusMapProviderCanvasProps {
  verifiedCenter: { lat: number; lng: number } | null;
  defaultZoom?: number;
  markers: MapMarkerItem[];
  polylines?: MapPolylineItem[];
  userLocation?: MapUserLocation | null;
  onSelectMarker?: (id: string) => void;
  interactiveClickCoordinate?: boolean;
  onMapClickCoordinate?: (lat: number, lng: number) => void;
  draftPin?: { lat: number; lng: number } | null;
  fitCoords?: Array<{ latitude: number; longitude: number }> | null;
  enabledProviders?: string[];
  defaultProviderMode?: MapProviderMode;
  providerMode?: MapProviderMode;
  onCenterOnUser?: () => void;
  heightClassName?: string;
  campusBoundaryGeoJson?: unknown;
  communityBoundaryGeoJson?: unknown;
  draftBoundaryVertices?: Array<{ lat: number; lng: number }> | null;
  showBuildingLabels?: boolean;
  showStatusChip?: boolean;
  fullScreenActive?: boolean;
  onToggleFullScreen?: () => void;
  onProviderModeChange?: (mode: MapProviderMode) => void;
  controlsBottomOffsetClassName?: string;
  followHeading?: boolean;
  onToggleFollowHeading?: () => void;
}

function getGoogleMapTypeId(mode: MapProviderMode): GoogleBaseMapTypeId {
  switch (mode) {
    case 'google_satellite':
      return 'satellite';
    case 'google_hybrid':
      return 'hybrid';
    case 'google_terrain':
      return 'terrain';
    default:
      return 'roadmap';
  }
}

export function CampusMapProviderCanvas({
  verifiedCenter,
  defaultZoom = 16,
  markers,
  polylines = [],
  userLocation = null,
  onSelectMarker,
  interactiveClickCoordinate = false,
  onMapClickCoordinate,
  draftPin = null,
  fitCoords = null,
  enabledProviders = ['leaflet_osm'],
  defaultProviderMode = 'leaflet_osm',
  providerMode: controlledProviderMode,
  onCenterOnUser,
  heightClassName = 'h-[420px] sm:h-[500px]',
  campusBoundaryGeoJson = null,
  communityBoundaryGeoJson = null,
  draftBoundaryVertices = null,
  showBuildingLabels = true,
  showStatusChip = true,
  fullScreenActive,
  onToggleFullScreen,
  onProviderModeChange,
  controlsBottomOffsetClassName = 'bottom-3',
  followHeading = false,
  onToggleFollowHeading,
}: CampusMapProviderCanvasProps) {
  const googleApiKey = APP_ENV_CONFIG.googleMaps.apiKey;
  const hasGoogleKey = APP_ENV_CONFIG.googleMaps.isConfigured;

  const [internalProviderMode, setInternalProviderMode] = useState<MapProviderMode>(() => {
    if (!hasGoogleKey && defaultProviderMode.startsWith('google_')) {
      return 'leaflet_osm';
    }
    return defaultProviderMode;
  });

  const requestedMode = controlledProviderMode ?? internalProviderMode;
  const providerMode: MapProviderMode =
    !hasGoogleKey && requestedMode.startsWith('google_') ? 'leaflet_osm' : requestedMode;

  const [layersOpen, setLayersOpen] = useState(false);
  const [googleBundle, setGoogleBundle] = useState<LoadedGoogleMapsBundle | null>(null);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [googleDisabledForSession, setGoogleDisabledForSession] = useState(false);
  const [recenterKey, setRecenterKey] = useState(0);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [forceFitMarkers, setForceFitMarkers] = useState(false);
  const [zoomInTrigger, setZoomInTrigger] = useState(0);
  const [zoomOutTrigger, setZoomOutTrigger] = useState(0);
  const [northResetTrigger, setNorthResetTrigger] = useState(0);
  const [internalFullScreen, setInternalFullScreen] = useState(false);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const layerPopoverRef = useRef<HTMLDivElement | null>(null);
  const onProviderModeChangeRef = useRef(onProviderModeChange);
  onProviderModeChangeRef.current = onProviderModeChange;

  const setResolvedProviderMode = useCallback(
    (nextMode: MapProviderMode) => {
      if (controlledProviderMode === undefined) {
        setInternalProviderMode(nextMode);
      }
      onProviderModeChangeRef.current?.(nextMode);
    },
    [controlledProviderMode],
  );

  const initialViewport = useMemo(
    () =>
      resolveCampusInitialViewport({
        verifiedCenter,
        defaultZoom,
        markers: markers.filter((m) => m.kind !== 'node' && m.kind !== 'junction'),
      }),
    [verifiedCenter, defaultZoom, markers],
  );

  // Preserve viewport center & zoom continuously across layer switches
  const [preservedViewport, setPreservedViewport] = useState<{
    lat: number;
    lng: number;
    zoom: number;
  } | null>(null);

  const effectiveCenter = preservedViewport
    ? { lat: preservedViewport.lat, lng: preservedViewport.lng }
    : draftPin
      ? draftPin
      : initialViewport.center;
  const effectiveZoom = preservedViewport ? preservedViewport.zoom : initialViewport.zoom;

  const isFullScreen =
    fullScreenActive !== undefined ? fullScreenActive : internalFullScreen;

  const wantsGoogleMode =
    hasGoogleKey &&
    !googleDisabledForSession &&
    (providerMode === 'google_roadmap' ||
      providerMode === 'google_satellite' ||
      providerMode === 'google_hybrid' ||
      providerMode === 'google_terrain');

  const isGoogleActiveAndReady = Boolean(
    wantsGoogleMode && googleBundle?.ok && googleBundle.gmaps,
  );

  const handleSelectProvider = useCallback(
    (nextMode: MapProviderMode) => {
      if (nextMode.startsWith('google_') && !hasGoogleKey) {
        return;
      }
      if (nextMode.startsWith('google_') && googleDisabledForSession) {
        // Allow explicit manual retry when user purposefully re-selects a Google layer
        setGoogleDisabledForSession(false);
        setGoogleError(null);
      }
      setResolvedProviderMode(nextMode);
      setLayersOpen(false);
    },
    [hasGoogleKey, googleDisabledForSession, setResolvedProviderMode],
  );

  const handleToggleFullScreen = useCallback(() => {
    if (onToggleFullScreen) {
      onToggleFullScreen();
      return;
    }
    const el = shellRef.current;
    if (!internalFullScreen && el && typeof el.requestFullscreen === 'function') {
      el.requestFullscreen().catch(() => {
        // Fallback to fixed viewport expansion inside sandboxed iframes / iOS
      });
    } else if (
      internalFullScreen &&
      document.fullscreenElement &&
      typeof document.exitFullscreen === 'function'
    ) {
      document.exitFullscreen().catch(() => {});
    }
    setInternalFullScreen((prev) => !prev);
  }, [internalFullScreen, onToggleFullScreen]);

  // Smoothly follow user position while followHeading is active without touching recorded tracks
  useEffect(() => {
    if (!followHeading || !userLocation) return;
    setPreservedViewport((prev) => ({
      lat: userLocation.latitude,
      lng: userLocation.longitude,
      zoom: Math.max(prev?.zoom ?? effectiveZoom, 17),
    }));
  }, [
    followHeading,
    userLocation?.latitude,
    userLocation?.longitude,
    effectiveZoom,
  ]);

  // Close Layers popover on outside click or Escape
  useEffect(() => {
    if (!layersOpen) return;
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setLayersOpen(false);
      }
    };
    const handlePointer = (ev: MouseEvent) => {
      if (
        layerPopoverRef.current &&
        !layerPopoverRef.current.contains(ev.target as Node)
      ) {
        setLayersOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('mousedown', handlePointer);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('mousedown', handlePointer);
    };
  }, [layersOpen]);

  // Subscribe to async Google Maps auth/quota runtime failures even after initial script load
  useEffect(() => {
    return subscribeGoogleMapsStatus((state) => {
      if (
        state.status === 'auth_error' ||
        state.status === 'quota_error' ||
        state.status === 'network_error' ||
        state.status === 'load_error'
      ) {
        setGoogleError(state.message);
        setGoogleBundle(null);
        setGoogleDisabledForSession(true);
        if (providerMode.startsWith('google_')) {
          setResolvedProviderMode('leaflet_osm');
        }
      }
    });
  }, [providerMode, setResolvedProviderMode]);

  // Lazy-load Google Maps JS API strictly when a Google view is activated
  useEffect(() => {
    if (!hasGoogleKey) {
      setGoogleError(null);
      setGoogleBundle(null);
      return;
    }

    if (!wantsGoogleMode || googleBundle?.ok) {
      return;
    }

    let cancelled = false;
    void loadGoogleMapsApi(googleApiKey).then((res) => {
      if (cancelled) return;
      if (!res.ok) {
        setGoogleError(res.message);
        setGoogleBundle(null);
        setGoogleDisabledForSession(true);
        setResolvedProviderMode('leaflet_osm');
        return;
      }
      setGoogleBundle(res);
      setGoogleError(null);
    });

    return () => {
      cancelled = true;
    };
  }, [wantsGoogleMode, googleApiKey, hasGoogleKey, googleBundle?.ok, setResolvedProviderMode]);

  const handleZoomIn = () => {
    setZoomInTrigger((n) => n + 1);
  };

  const handleZoomOut = () => {
    setZoomOutTrigger((n) => n + 1);
  };

  const handleFitCampus = () => {
    if (markers.length === 0) return;
    setPreservedViewport(null);
    setForceFitMarkers(true);
    setFitTrigger((n) => n + 1);
  };

  const handleResetNorth = () => {
    if (followHeading && onToggleFollowHeading) {
      onToggleFollowHeading();
    }
    setPreservedViewport({
      lat: initialViewport.center.lat,
      lng: initialViewport.center.lng,
      zoom: initialViewport.zoom,
    });
    setNorthResetTrigger((n) => n + 1);
    setRecenterKey((k) => k + 1);
  };

  const activeLayerMeta =
    MAP_LAYER_OPTIONS.find((opt) => opt.id === providerMode) ?? MAP_LAYER_OPTIONS[0];

  const resolvedFitCoords =
    forceFitMarkers && markers.length > 0
      ? markers.map((m) => ({ latitude: m.latitude, longitude: m.longitude }))
      : fitCoords ?? initialViewport.fitBoundsCoords;

  const resolvedHeightClass =
    isFullScreen && fullScreenActive === undefined ? 'h-[100dvh]' : heightClassName;

  return (
    <div
      ref={shellRef}
      className={
        isFullScreen && fullScreenActive === undefined
          ? 'fixed inset-0 z-50 bg-[#F3F7F4]'
          : 'relative w-full h-full overflow-hidden rounded-[var(--radius-card)] border border-[#DCE5DF] bg-[#F3F7F4] shadow-[var(--shadow-card)]'
      }
    >
      {/* Map Renderer */}
      {isGoogleActiveAndReady && googleBundle ? (
        <GoogleMapCanvas
          centerLat={effectiveCenter.lat}
          centerLng={effectiveCenter.lng}
          zoom={effectiveZoom}
          mapTypeId={getGoogleMapTypeId(providerMode)}
          loadedBundle={googleBundle}
          markers={markers}
          polylines={polylines}
          userLocation={userLocation}
          onSelectMarker={onSelectMarker}
          interactiveClickCoordinate={interactiveClickCoordinate}
          onMapClickCoordinate={onMapClickCoordinate}
          draftPin={draftPin}
          fitCoords={resolvedFitCoords}
          fitBoundsTrigger={fitTrigger}
          recenterKey={recenterKey}
          heightClassName={resolvedHeightClass}
          campusBoundaryGeoJson={campusBoundaryGeoJson}
          communityBoundaryGeoJson={communityBoundaryGeoJson}
          draftBoundaryVertices={draftBoundaryVertices}
          showBuildingLabels={showBuildingLabels}
          onViewportChange={setPreservedViewport}
          zoomInTrigger={zoomInTrigger}
          zoomOutTrigger={zoomOutTrigger}
          northResetTrigger={northResetTrigger}
        />
      ) : (
        <LeafletMapCanvas
          centerLat={effectiveCenter.lat}
          centerLng={effectiveCenter.lng}
          zoom={effectiveZoom}
          campusOnlyMode={providerMode === 'campus_only'}
          markers={markers}
          polylines={polylines}
          userLocation={userLocation}
          onSelectMarker={onSelectMarker}
          interactiveClickCoordinate={interactiveClickCoordinate}
          onMapClickCoordinate={onMapClickCoordinate}
          draftPin={draftPin}
          fitCoords={resolvedFitCoords}
          fitBoundsTrigger={fitTrigger}
          recenterKey={recenterKey}
          heightClassName={resolvedHeightClass}
          campusBoundaryGeoJson={campusBoundaryGeoJson}
          communityBoundaryGeoJson={communityBoundaryGeoJson}
          draftBoundaryVertices={draftBoundaryVertices}
          showBuildingLabels={showBuildingLabels}
          onViewportChange={setPreservedViewport}
          zoomInTrigger={zoomInTrigger}
          zoomOutTrigger={zoomOutTrigger}
          northResetTrigger={northResetTrigger}
          showBuiltInZoomControl={false}
        />
      )}

      {/* Loading Indicator while Google Maps initializes */}
      {wantsGoogleMode && !isGoogleActiveAndReady && !googleError ? (
        <div
          role="status"
          className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2 rounded-lg border border-[#DCE5DF] bg-white/95 px-3 py-1.5 text-xs font-medium text-[#205A3E] shadow-md backdrop-blur"
        >
          Loading {activeLayerMeta.title} view...
        </div>
      ) : null}

      {/* Non-secret Optional Google Maps Error Banner with Fallback Notice */}
      {googleError ? (
        <div
          role="status"
          className="pointer-events-auto absolute top-3 left-1/2 z-20 flex max-w-[92%] -translate-x-1/2 items-center gap-2 rounded-lg border border-[#ED2637]/30 bg-white/95 px-3 py-1.5 text-xs font-medium text-[#ED2637] shadow-md backdrop-blur"
        >
          <span>{googleError}</span>
          <button
            type="button"
            onClick={() => setGoogleError(null)}
            aria-label="Dismiss map notice"
            className="rounded p-0.5 text-[#43554D] hover:bg-[#F3F7F4] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Bottom-Left Compact Layers Switcher + Optional Campus Indicator */}
      <div
        ref={layerPopoverRef}
        className={`pointer-events-none absolute left-3 ${controlsBottomOffsetClassName} z-20 flex flex-col items-start gap-2`}
      >
        {layersOpen ? (
          <div
            role="dialog"
            aria-label="Select map view layer"
            data-tour-target="map-layers-popover"
            className="pointer-events-auto w-[288px] sm:w-[340px] rounded-2xl border border-[#DCE5DF] bg-white p-3 shadow-[var(--shadow-elevated)]"
          >
            <div className="mb-2.5 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-[#17231E]">Map Views &amp; Layers (6)</p>
                <p className="text-[11px] text-[#61736B]">
                  Active view: {activeLayerMeta.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLayersOpen(false)}
                aria-label="Close map layers"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#43554D] hover:bg-[#F3F7F4] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {MAP_LAYER_OPTIONS.map((layer) => {
                const enabledBySetting =
                  !layer.requiresGoogleKey ||
                  enabledProviders.length === 0 ||
                  enabledProviders.includes(layer.id) ||
                  hasGoogleKey;
                const isAvailable =
                  !layer.requiresGoogleKey || (hasGoogleKey && enabledBySetting);
                const isActive = providerMode === layer.id;

                return (
                  <button
                    key={layer.id}
                    type="button"
                    disabled={!isAvailable}
                    aria-pressed={isActive}
                    onClick={() => handleSelectProvider(layer.id)}
                    title={
                      isAvailable
                        ? `${layer.title}: ${layer.subtitle}`
                        : `${layer.title} is unavailable until an optional Google Maps API key is configured.`
                    }
                    className={`flex flex-col items-start rounded-xl border p-2 text-left transition-colors ${
                      isActive
                        ? 'border-[#205A3E] bg-[#E6EFE9]/70 ring-1 ring-[#205A3E]'
                        : isAvailable
                          ? 'border-[#DCE5DF] bg-white hover:bg-[#F3F7F4] cursor-pointer'
                          : 'border-[#DCE5DF] bg-[#F3F7F4]/70 opacity-65 cursor-not-allowed'
                    }`}
                  >
                    <div
                      className={`mb-1.5 h-9 w-full rounded-lg border border-black/10 ${layer.previewClass} relative overflow-hidden`}
                    >
                      {layer.previewKind === 'terrain' ? (
                        <svg viewBox="0 0 80 28" className="h-full w-full opacity-55" aria-hidden="true">
                          <path d="M0 24 Q20 12 40 20 T80 14 L80 28 L0 28 Z" fill="#5D8C6D" />
                        </svg>
                      ) : layer.previewKind === 'hybrid' || layer.previewKind === 'roadmap' ? (
                        <svg viewBox="0 0 80 28" className="h-full w-full opacity-60" aria-hidden="true">
                          <path
                            d="M0 18 L80 9 M22 0 L34 28"
                            stroke={layer.previewKind === 'hybrid' ? '#FFFFFF' : '#94A3B8'}
                            strokeWidth="2"
                          />
                        </svg>
                      ) : null}
                      <span
                        className={`absolute left-2 top-2 h-2 w-2 rounded-full ${
                          layer.requiresGoogleKey ? 'bg-white/90' : 'bg-[#205A3E]'
                        }`}
                      />
                      <span className="absolute right-2 bottom-2 h-1.5 w-6 rounded-full bg-[#39865F]/80" />
                    </div>
                    <span className="text-xs font-bold text-[#17231E] leading-tight">
                      {layer.title}
                    </span>
                    <span className="mt-0.5 text-[10px] leading-tight text-[#43554D]">
                      {isAvailable
                        ? layer.subtitle
                        : 'Requires optional Google Maps key'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-tour-target="map-layers-btn"
            aria-label="Map layers"
            aria-expanded={layersOpen}
            onClick={() => setLayersOpen((prev) => !prev)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#DCE5DF] bg-white/95 px-3 py-2 text-xs font-bold text-[#17231E] shadow-[var(--shadow-elevated)] hover:bg-[#F3F7F4] backdrop-blur cursor-pointer"
          >
            <Layers className="h-4 w-4 text-[#205A3E]" aria-hidden="true" />
            <span>Layers</span>
            <span className="text-[11px] font-medium text-[#43554D]">
              · {activeLayerMeta.title}
            </span>
          </button>

          {showStatusChip ? (
            <div className="hidden sm:inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#DCE5DF] bg-white/90 px-2.5 py-1 text-[11px] text-[#43554D] shadow-sm backdrop-blur">
              <MapPin className="h-3.5 w-3.5 text-[#ED2637] shrink-0" aria-hidden="true" />
              <span className="font-medium text-[#17231E]">{initialViewport.label}</span>
            </div>
          ) : null}
        </div>
      </div>

      {/* Bottom-Right Floating Navigation Controls (Zoom, GPS, Fit Campus, Reset Center, Full Screen) */}
      <div
        className={`pointer-events-auto absolute right-3 ${controlsBottomOffsetClassName} z-20 flex flex-col items-end gap-2`}
      >
        <div className="flex flex-col overflow-hidden rounded-xl border border-[#DCE5DF] bg-white/95 shadow-[var(--shadow-elevated)] backdrop-blur">
          {onCenterOnUser ? (
            <button
              type="button"
              onClick={() => {
                setForceFitMarkers(false);
                if (userLocation) {
                  setPreservedViewport({
                    lat: userLocation.latitude,
                    lng: userLocation.longitude,
                    zoom: Math.max(effectiveZoom, 17),
                  });
                }
                onCenterOnUser();
                setRecenterKey((k) => k + 1);
              }}
              aria-label="Center on my current location"
              title="Center on my current GPS location"
              className="flex h-10 w-10 items-center justify-center border-b border-[#DCE5DF] text-[#1D4ED8] hover:bg-[#F3F7F4] cursor-pointer"
            >
              <Crosshair className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}

          {markers.length > 0 ? (
            <button
              type="button"
              onClick={handleFitCampus}
              aria-label="Fit all mapped campus locations"
              title="Fit all mapped campus locations"
              className="flex h-10 w-10 items-center justify-center border-b border-[#DCE5DF] text-[#205A3E] hover:bg-[#F3F7F4] cursor-pointer"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}

          <button
            type="button"
            onClick={handleResetNorth}
            aria-label="Reset campus orientation north"
            title="Reset campus orientation north & recenter"
            className="flex h-10 w-10 items-center justify-center border-b border-[#DCE5DF] text-[#43554D] hover:bg-[#F3F7F4] cursor-pointer"
          >
            <Navigation className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleToggleFullScreen}
            aria-label={isFullScreen ? 'Exit full screen map' : 'Full screen map'}
            title={isFullScreen ? 'Exit full screen map' : 'Full screen map'}
            className="flex h-10 w-10 items-center justify-center text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
          >
            {isFullScreen ? (
              <Minimize2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="flex flex-col overflow-hidden rounded-xl border border-[#DCE5DF] bg-white/95 shadow-[var(--shadow-elevated)] backdrop-blur">
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="Zoom in"
            title="Zoom in"
            className="flex h-10 w-10 items-center justify-center border-b border-[#DCE5DF] text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            aria-label="Zoom out"
            title="Zoom out"
            className="flex h-10 w-10 items-center justify-center text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
