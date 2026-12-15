import { useEffect, useRef, useState } from 'react';
import { Crosshair, Layers, MapPin } from 'lucide-react';
import { APP_ENV_CONFIG } from '../../config/env';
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
  | 'google_hybrid';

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
  onCenterOnUser?: () => void;
  heightClassName?: string;
}

const FALLBACK_REGION_CENTER = { lat: 5.1004, lng: 6.0652 }; // Sagbama / Toru-Orua regional viewport when campus center is not yet verified

interface GoogleMapsGlobal {
  maps?: {
    Map: new (
      el: HTMLElement,
      opts: {
        center: { lat: number; lng: number };
        zoom: number;
        mapTypeId: string;
      },
    ) => {
      addListener: (
        event: string,
        cb: (ev: { latLng?: { lat: () => number; lng: () => number } }) => void,
      ) => void;
      setCenter: (pos: { lat: number; lng: number }) => void;
    };
    Marker: new (opts: {
      position: { lat: number; lng: number };
      map: unknown;
      title?: string;
    }) => {
      addListener: (event: string, cb: () => void) => void;
      setMap: (map: unknown) => void;
    };
    Polyline: new (opts: {
      path: Array<{ lat: number; lng: number }>;
      geodesic?: boolean;
      strokeColor?: string;
      strokeOpacity?: number;
      strokeWeight?: number;
      map: unknown;
    }) => {
      setMap: (map: unknown) => void;
    };
    Circle: new (opts: {
      center: { lat: number; lng: number };
      radius: number;
      strokeColor?: string;
      strokeOpacity?: number;
      strokeWeight?: number;
      fillColor?: string;
      fillOpacity?: number;
      map: unknown;
    }) => {
      setMap: (map: unknown) => void;
    };
  };
}

let googleScriptPromise: Promise<boolean> | null = null;

function loadOfficialGoogleMapsScript(apiKey: string): Promise<boolean> {
  if (!apiKey) return Promise.resolve(false);
  const win = window as unknown as { google?: GoogleMapsGlobal };
  if (win.google?.maps?.Map) {
    return Promise.resolve(true);
  }
  if (googleScriptPromise) {
    return googleScriptPromise;
  }

  googleScriptPromise = new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly`;
    script.async = true;
    script.defer = true;
    script.onload = () =>
      resolve(Boolean((window as unknown as { google?: GoogleMapsGlobal }).google?.maps?.Map));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return googleScriptPromise;
}

export function CampusMapProviderCanvas({
  verifiedCenter,
  defaultZoom = 15,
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
  onCenterOnUser,
  heightClassName = 'h-[420px] sm:h-[500px]',
}: CampusMapProviderCanvasProps) {
  const googleApiKey = APP_ENV_CONFIG.googleMaps.apiKey;
  const hasGoogleKey = APP_ENV_CONFIG.googleMaps.isConfigured;

  const [providerMode, setProviderMode] = useState<MapProviderMode>(() => {
    if (!hasGoogleKey && defaultProviderMode.startsWith('google_')) {
      return 'leaflet_osm';
    }
    return defaultProviderMode;
  });
  const [googleLoaded, setGoogleLoaded] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [recenterKey, setRecenterKey] = useState(0);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [forceFitMarkers, setForceFitMarkers] = useState(false);
  const googleContainerRef = useRef<HTMLDivElement | null>(null);

  const effectiveCenter = verifiedCenter
    ? verifiedCenter
    : userLocation
      ? { lat: userLocation.latitude, lng: userLocation.longitude }
      : draftPin
        ? draftPin
        : markers.length > 0
          ? { lat: markers[0].latitude, lng: markers[0].longitude }
          : FALLBACK_REGION_CENTER;

  const effectiveZoom =
    verifiedCenter || markers.length > 0 || draftPin || userLocation ? defaultZoom : 13;

  const isGoogleMode =
    hasGoogleKey &&
    (providerMode === 'google_roadmap' ||
      providerMode === 'google_satellite' ||
      providerMode === 'google_hybrid');

  // Only show Google Maps layer buttons when a valid API key is actually configured;
  // unused enabledProviders values never block or prompt users for a Google Maps key.
  const showGoogleOptions = hasGoogleKey && enabledProviders.length > 0;

  useEffect(() => {
    if (!hasGoogleKey) {
      setGoogleError(null);
      if (providerMode.startsWith('google_')) {
        setProviderMode('leaflet_osm');
      }
      return;
    }

    if (!isGoogleMode) {
      setGoogleError(null);
      return;
    }

    let cancelled = false;
    void loadOfficialGoogleMapsScript(googleApiKey).then((ok) => {
      if (cancelled) return;
      if (!ok) {
        setGoogleError('Could not load Google Maps API. Falling back to OpenStreetMap.');
        setProviderMode('leaflet_osm');
        return;
      }
      setGoogleLoaded(true);
      setGoogleError(null);
    });

    return () => {
      cancelled = true;
    };
  }, [isGoogleMode, googleApiKey, hasGoogleKey]);

  useEffect(() => {
    if (!isGoogleMode || !googleLoaded || !googleContainerRef.current) {
      return;
    }

    const gmaps = (window as unknown as { google?: GoogleMapsGlobal }).google?.maps;
    if (!gmaps) return;

    const mapTypeId =
      providerMode === 'google_satellite'
        ? 'satellite'
        : providerMode === 'google_hybrid'
          ? 'hybrid'
          : 'roadmap';

    const map = new gmaps.Map(googleContainerRef.current, {
      center: effectiveCenter,
      zoom: effectiveZoom,
      mapTypeId,
    });

    if (interactiveClickCoordinate && onMapClickCoordinate) {
      map.addListener('click', (ev) => {
        if (ev.latLng) {
          onMapClickCoordinate(
            Number(ev.latLng.lat().toFixed(7)),
            Number(ev.latLng.lng().toFixed(7)),
          );
        }
      });
    }

    const cleanupHandles: Array<{ setMap: (m: unknown) => void }> = [];

    for (const line of polylines) {
      if (line.coords.length < 2) continue;
      cleanupHandles.push(
        new gmaps.Polyline({
          path: line.coords.map((c) => ({ lat: c.latitude, lng: c.longitude })),
          geodesic: true,
          strokeColor: line.color ?? '#205A3E',
          strokeOpacity: line.opacity ?? 0.9,
          strokeWeight: line.weight ?? 5,
          map,
        }),
      );
    }

    for (const item of markers) {
      const m = new gmaps.Marker({
        position: { lat: item.latitude, lng: item.longitude },
        map,
        title: item.name,
      });
      if (onSelectMarker) {
        m.addListener('click', () => onSelectMarker(item.id));
      }
      cleanupHandles.push(m);
    }

    if (draftPin) {
      cleanupHandles.push(
        new gmaps.Marker({
          position: draftPin,
          map,
          title: 'Selected / Draft Position',
        }),
      );
    }

    if (userLocation) {
      cleanupHandles.push(
        new gmaps.Circle({
          center: { lat: userLocation.latitude, lng: userLocation.longitude },
          radius: Math.max(3, Math.min(userLocation.accuracyMeters, 150)),
          strokeColor: '#39865F',
          strokeOpacity: 0.7,
          strokeWeight: 1.5,
          fillColor: '#39865F',
          fillOpacity: 0.14,
          map,
        }),
      );
      cleanupHandles.push(
        new gmaps.Marker({
          position: { lat: userLocation.latitude, lng: userLocation.longitude },
          map,
          title: `Your GPS position (±${Math.round(userLocation.accuracyMeters)} m)`,
        }),
      );
    }

    return () => {
      for (const h of cleanupHandles) {
        h.setMap(null);
      }
    };
  }, [
    isGoogleMode,
    providerMode,
    googleLoaded,
    effectiveCenter,
    effectiveZoom,
    markers,
    polylines,
    userLocation,
    draftPin,
    interactiveClickCoordinate,
    onMapClickCoordinate,
    onSelectMarker,
  ]);

  return (
    <div className="flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white shadow-[var(--shadow-card)]">
      {/* Map Provider & Center Status Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#DCE5DF] bg-white px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-xs text-[#43554D] min-w-0">
          <MapPin className="h-4 w-4 text-[#ED2637] shrink-0" aria-hidden="true" />
          {verifiedCenter ? (
            <span className="font-medium text-[#17231E] truncate">
              Toru-Orua Campus Map
            </span>
          ) : (
            <span className="truncate">
              Regional Toru-Orua view — campus center not set yet
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {markers.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setForceFitMarkers(true);
                setFitTrigger((n) => n + 1);
              }}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#DCE5DF] bg-white px-2.5 py-1 text-xs font-medium text-[#205A3E] hover:bg-[#F3F7F4] cursor-pointer"
              title="Zoom map to show all mapped campus places"
            >
              <span>Fit Campus Locations</span>
            </button>
          ) : null}

          {onCenterOnUser ? (
            <button
              type="button"
              onClick={() => {
                setForceFitMarkers(false);
                onCenterOnUser();
                setRecenterKey((k) => k + 1);
              }}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#DCE5DF] bg-white px-2.5 py-1 text-xs font-medium text-[#205A3E] hover:bg-[#F3F7F4] cursor-pointer"
              title="Center map on current GPS location"
            >
              <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
              <span>My GPS</span>
            </button>
          ) : null}

          <Layers className="h-3.5 w-3.5 text-[#39865F] ml-1 mr-0.5" aria-hidden="true" />
          <button
            type="button"
            onClick={() => setProviderMode('leaflet_osm')}
            className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
              providerMode === 'leaflet_osm'
                ? 'bg-[#205A3E] text-white'
                : 'border border-[#DCE5DF] bg-white text-[#43554D] hover:bg-[#F3F7F4]'
            }`}
          >
            OpenStreetMap
          </button>

          <button
            type="button"
            onClick={() => setProviderMode('campus_only')}
            className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
              providerMode === 'campus_only'
                ? 'bg-[#205A3E] text-white'
                : 'border border-[#DCE5DF] bg-white text-[#43554D] hover:bg-[#F3F7F4]'
            }`}
          >
            Campus-Only
          </button>

          {showGoogleOptions ? (
            <>
              <button
                type="button"
                onClick={() => setProviderMode('google_roadmap')}
                title="Google Maps Roadmap"
                className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  providerMode === 'google_roadmap'
                    ? 'bg-[#205A3E] text-white'
                    : 'border border-[#DCE5DF] bg-white text-[#43554D] hover:bg-[#F3F7F4]'
                }`}
              >
                Roadmap
              </button>
              <button
                type="button"
                onClick={() => setProviderMode('google_satellite')}
                title="Google Maps Satellite"
                className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  providerMode === 'google_satellite'
                    ? 'bg-[#205A3E] text-white'
                    : 'border border-[#DCE5DF] bg-white text-[#43554D] hover:bg-[#F3F7F4]'
                }`}
              >
                Satellite
              </button>
              <button
                type="button"
                onClick={() => setProviderMode('google_hybrid')}
                title="Google Maps Hybrid"
                className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  providerMode === 'google_hybrid'
                    ? 'bg-[#205A3E] text-white'
                    : 'border border-[#DCE5DF] bg-white text-[#43554D] hover:bg-[#F3F7F4]'
                }`}
              >
                Hybrid
              </button>
            </>
          ) : null}
        </div>
      </div>

      {googleError ? (
        <div className="border-b border-[#DCE5DF] bg-[#FDECEE] px-4 py-2 text-xs text-[#ED2637]">
          {googleError}
        </div>
      ) : null}

      {!isGoogleMode ? (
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
          fitCoords={
            forceFitMarkers && markers.length > 0
              ? markers.map((m) => ({ latitude: m.latitude, longitude: m.longitude }))
              : fitCoords
          }
          fitBoundsTrigger={fitTrigger}
          recenterKey={recenterKey}
          heightClassName={heightClassName}
        />
      ) : (
        <div
          ref={googleContainerRef}
          className={`w-full ${heightClassName} bg-[#F3F7F4]`}
          aria-label="Google Maps campus view"
        />
      )}
    </div>
  );
}
