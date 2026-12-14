import { useEffect, useRef, useState } from 'react';
import { Layers, MapPin } from 'lucide-react';
import { LeafletMapCanvas, type MapMarkerItem } from './LeafletMapCanvas';

export type MapProviderMode =
  | 'leaflet_osm'
  | 'google_roadmap'
  | 'google_satellite'
  | 'google_hybrid';

interface CampusMapProviderCanvasProps {
  verifiedCenter: { lat: number; lng: number } | null;
  defaultZoom?: number;
  markers: MapMarkerItem[];
  onSelectMarker?: (id: string) => void;
  interactiveClickCoordinate?: boolean;
  onMapClickCoordinate?: (lat: number, lng: number) => void;
  draftPin?: { lat: number; lng: number } | null;
  enabledProviders?: string[];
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
    script.onload = () => resolve(Boolean((window as unknown as { google?: GoogleMapsGlobal }).google?.maps?.Map));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return googleScriptPromise;
}

export function CampusMapProviderCanvas({
  verifiedCenter,
  defaultZoom = 15,
  markers,
  onSelectMarker,
  interactiveClickCoordinate = false,
  onMapClickCoordinate,
  draftPin = null,
  enabledProviders = ['leaflet_osm'],
  heightClassName = 'h-[420px] sm:h-[500px]',
}: CampusMapProviderCanvasProps) {
  const googleApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ?? '';
  const hasGoogleKey = Boolean(googleApiKey);

  const [providerMode, setProviderMode] = useState<MapProviderMode>('leaflet_osm');
  const [googleLoaded, setGoogleLoaded] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const googleContainerRef = useRef<HTMLDivElement | null>(null);

  const effectiveCenter = verifiedCenter
    ? verifiedCenter
    : draftPin
      ? draftPin
      : markers.length > 0
        ? { lat: markers[0].latitude, lng: markers[0].longitude }
        : FALLBACK_REGION_CENTER;

  const effectiveZoom = verifiedCenter || markers.length > 0 || draftPin ? defaultZoom : 13;

  const showGoogleOptions =
    hasGoogleKey ||
    enabledProviders.some((p) => p.startsWith('google_'));

  useEffect(() => {
    if (providerMode === 'leaflet_osm') {
      setGoogleError(null);
      return;
    }

    if (!hasGoogleKey) {
      setGoogleError('Google Maps API key is not configured. Showing OpenStreetMap instead.');
      setProviderMode('leaflet_osm');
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
  }, [providerMode, googleApiKey, hasGoogleKey]);

  useEffect(() => {
    if (providerMode === 'leaflet_osm' || !googleLoaded || !googleContainerRef.current) {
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

    const createdMarkers = markers.map((item) => {
      const m = new gmaps.Marker({
        position: { lat: item.latitude, lng: item.longitude },
        map,
        title: item.name,
      });
      if (onSelectMarker) {
        m.addListener('click', () => onSelectMarker(item.id));
      }
      return m;
    });

    if (draftPin) {
      createdMarkers.push(
        new gmaps.Marker({
          position: draftPin,
          map,
          title: 'Selected / Draft Position',
        }),
      );
    }

    return () => {
      for (const m of createdMarkers) {
        m.setMap(null);
      }
    };
  }, [
    providerMode,
    googleLoaded,
    effectiveCenter,
    effectiveZoom,
    markers,
    draftPin,
    interactiveClickCoordinate,
    onMapClickCoordinate,
    onSelectMarker,
  ]);

  return (
    <div className="flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white shadow-[var(--shadow-card)]">
      {/* Map Provider & Center Status Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE5DF] bg-white px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs text-[#43554D]">
          <MapPin className="h-4 w-4 text-[#ED2637] shrink-0" aria-hidden="true" />
          {verifiedCenter ? (
            <span className="font-medium text-[#17231E]">
              Toru-Orua Campus Basemap
            </span>
          ) : (
            <span>
              Regional Toru-Orua viewport (verified campus centre not yet set)
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-[#39865F] mr-1" aria-hidden="true" />
          <button
            type="button"
            onClick={() => setProviderMode('leaflet_osm')}
            className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
              providerMode === 'leaflet_osm'
                ? 'bg-[#205A3E] text-white'
                : 'border border-[#DCE5DF] bg-white text-[#43554D] hover:bg-[#F3F7F4]'
            }`}
          >
            OpenStreetMap
          </button>

          {showGoogleOptions ? (
            <>
              <button
                type="button"
                disabled={!hasGoogleKey}
                onClick={() => setProviderMode('google_roadmap')}
                title={
                  hasGoogleKey
                    ? 'Google Maps Roadmap'
                    : 'Set VITE_GOOGLE_MAPS_API_KEY to enable Google Maps'
                }
                className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  providerMode === 'google_roadmap'
                    ? 'bg-[#205A3E] text-white'
                    : 'border border-[#DCE5DF] bg-white text-[#43554D] hover:bg-[#F3F7F4]'
                }`}
              >
                Roadmap
              </button>
              <button
                type="button"
                disabled={!hasGoogleKey}
                onClick={() => setProviderMode('google_satellite')}
                title={
                  hasGoogleKey
                    ? 'Google Maps Satellite'
                    : 'Set VITE_GOOGLE_MAPS_API_KEY to enable Google Maps'
                }
                className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  providerMode === 'google_satellite'
                    ? 'bg-[#205A3E] text-white'
                    : 'border border-[#DCE5DF] bg-white text-[#43554D] hover:bg-[#F3F7F4]'
                }`}
              >
                Satellite
              </button>
              <button
                type="button"
                disabled={!hasGoogleKey}
                onClick={() => setProviderMode('google_hybrid')}
                title={
                  hasGoogleKey
                    ? 'Google Maps Hybrid'
                    : 'Set VITE_GOOGLE_MAPS_API_KEY to enable Google Maps'
                }
                className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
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

      {providerMode === 'leaflet_osm' ? (
        <LeafletMapCanvas
          centerLat={effectiveCenter.lat}
          centerLng={effectiveCenter.lng}
          zoom={effectiveZoom}
          markers={markers}
          onSelectMarker={onSelectMarker}
          interactiveClickCoordinate={interactiveClickCoordinate}
          onMapClickCoordinate={onMapClickCoordinate}
          draftPin={draftPin}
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
