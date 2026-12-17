import { useEffect, useRef, useState } from 'react';
import { APP_ENV_CONFIG } from '../../config/env';
import type {
  GoogleMapsGlobalApi,
  GoogleMapsInstanceLike,
  GoogleMapsListenerHandle,
  LoadedGoogleMapsBundle,
} from '../../lib/map/googleMapsLoader';
import { clusterMapMarkers } from '../../lib/map/markerClustering';
import { getMarkerVisualSpec } from '../../lib/map/markerStyles';
import type {
  MapMarkerItem,
  MapPolylineItem,
  MapUserLocation,
} from './LeafletMapCanvas';

export type GoogleBaseMapTypeId = 'roadmap' | 'satellite' | 'hybrid' | 'terrain';

interface GoogleMapCanvasProps {
  centerLat: number;
  centerLng: number;
  zoom?: number;
  mapTypeId: GoogleBaseMapTypeId;
  loadedBundle: LoadedGoogleMapsBundle;
  markers: MapMarkerItem[];
  polylines?: MapPolylineItem[];
  userLocation?: MapUserLocation | null;
  onSelectMarker?: (id: string) => void;
  interactiveClickCoordinate?: boolean;
  onMapClickCoordinate?: (lat: number, lng: number) => void;
  draftPin?: { lat: number; lng: number } | null;
  fitCoords?: Array<{ latitude: number; longitude: number }> | null;
  fitBoundsTrigger?: number;
  recenterKey?: number;
  heightClassName?: string;
  campusBoundaryGeoJson?: unknown;
  communityBoundaryGeoJson?: unknown;
  draftBoundaryVertices?: Array<{ lat: number; lng: number }> | null;
  showBuildingLabels?: boolean;
  onViewportChange?: (viewport: { lat: number; lng: number; zoom: number }) => void;
  zoomInTrigger?: number;
  zoomOutTrigger?: number;
  northResetTrigger?: number;
}

interface OverlayHandle {
  clear: () => void;
}

function extractPolygonRingsFromGeoJson(
  geoJson: unknown,
): Array<Array<Array<{ lat: number; lng: number }>>> {
  if (!geoJson || typeof geoJson !== 'object') return [];
  const obj = geoJson as {
    type?: string;
    coordinates?: unknown;
    geometry?: unknown;
    features?: unknown[];
  };

  if (obj.type === 'Feature') {
    return extractPolygonRingsFromGeoJson(obj.geometry);
  }
  if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
    return obj.features.flatMap((f) => extractPolygonRingsFromGeoJson(f));
  }
  if (obj.type === 'Polygon' && Array.isArray(obj.coordinates)) {
    const rings = (obj.coordinates as unknown[])
      .filter((ring): ring is unknown[] => Array.isArray(ring))
      .map((ring) =>
        ring
          .filter(
            (pt): pt is [number, number] =>
              Array.isArray(pt) &&
              pt.length >= 2 &&
              Number.isFinite(Number(pt[0])) &&
              Number.isFinite(Number(pt[1])),
          )
          .map((pt) => ({ lat: Number(pt[1]), lng: Number(pt[0]) })),
      )
      .filter((ring) => ring.length >= 3);
    return rings.length > 0 ? [rings] : [];
  }
  if (obj.type === 'MultiPolygon' && Array.isArray(obj.coordinates)) {
    return (obj.coordinates as unknown[]).flatMap((poly) =>
      extractPolygonRingsFromGeoJson({ type: 'Polygon', coordinates: poly }),
    );
  }
  return [];
}

function buildMarkerElement(
  item: MapMarkerItem,
  showLabel: boolean,
): HTMLElement {
  const isDestination = item.routeRole === 'destination';
  const isStart = item.routeRole === 'start';
  const isSelected = Boolean(item.isSelected);
  const isDraft = Boolean(item.isDraft);

  const wrapper = document.createElement('div');
  wrapper.style.position = 'relative';
  wrapper.style.display = 'flex';
  wrapper.style.flexDirection = 'column';
  wrapper.style.alignItems = 'center';
  wrapper.style.cursor = 'pointer';
  wrapper.setAttribute('aria-label', item.name);

  if (
    isDestination ||
    (isSelected && item.kind !== 'node' && item.kind !== 'junction')
  ) {
    wrapper.innerHTML = `<div style="position:relative;width:30px;height:38px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 3px 6px rgba(23,35,30,0.34));">
      <svg viewBox="0 0 30 38" width="30" height="38" aria-hidden="true">
        <path d="M15 1C7.8 1 2 6.8 2 14c0 9.6 11.4 21.8 12.1 22.5a1.2 1.2 0 0 0 1.8 0C16.6 35.8 28 23.6 28 14 28 6.8 22.2 1 15 1z" fill="#ED2637" stroke="#FFFFFF" stroke-width="2.2"/>
        <circle cx="15" cy="14" r="5" fill="#FFFFFF"/>
      </svg>
    </div>`;
  } else if (isStart) {
    wrapper.innerHTML = `<div style="position:relative;width:28px;height:36px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 2px 5px rgba(23,35,30,0.3));">
      <svg viewBox="0 0 28 36" width="28" height="36" aria-hidden="true">
        <path d="M14 1C7.4 1 2 6.4 2 13c0 8.9 10.6 20.4 11.2 21.1a1.1 1.1 0 0 0 1.6 0C15.4 33.4 26 21.9 26 13 26 6.4 20.6 1 14 1z" fill="#205A3E" stroke="#FFFFFF" stroke-width="2.2"/>
        <circle cx="14" cy="13" r="4.5" fill="#FFFFFF"/>
      </svg>
    </div>`;
  } else if (item.kind === 'node' || item.kind === 'junction') {
    const fill = isSelected ? '#ED2637' : item.kind === 'junction' ? '#39865F' : '#17231E';
    const size = item.kind === 'junction' ? 13 : 11;
    wrapper.innerHTML = `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${fill};border:2px solid #FFFFFF;box-shadow:0 1px 4px rgba(0,0,0,0.28);"></span>`;
  } else if (item.kind === 'checkpoint') {
    wrapper.innerHTML = `<span style="display:block;width:14px;height:14px;border-radius:9999px;background:#ED2637;border:2.5px solid #FFFFFF;box-shadow:0 1px 4px rgba(0,0,0,0.3);"></span>`;
  } else if (item.kind === 'entrance') {
    wrapper.innerHTML = `<span style="display:block;width:13px;height:13px;border-radius:4px;background:#39865F;border:2px solid #FFFFFF;box-shadow:0 1px 4px rgba(0,0,0,0.28);"></span>`;
  } else if (item.kind === 'gateway') {
    wrapper.innerHTML = `<span style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:#B45309;color:#FFFFFF;border:2.5px solid #FFFFFF;box-shadow:0 2px 6px rgba(23,35,30,0.32), 0 0 0 2px rgba(180,83,9,0.28);">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M5 20V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v14"/><path d="M9 20v-7a3 3 0 0 1 6 0v7"/><path d="M3 20h18"/></svg>
    </span>`;
  } else if (item.sourceProvider === 'google_places') {
    wrapper.innerHTML = `<span style="display:flex;align-items:center;justify-content:center;width:25px;height:25px;border-radius:9999px;background:#1D4ED8;color:#FFFFFF;border:2px dashed #FFFFFF;box-shadow:0 2px 6px rgba(23,35,30,0.28), 0 0 0 2px rgba(29,78,216,0.25);">
      <span style="width:7px;height:7px;border-radius:9999px;background:#FFFFFF;"></span>
    </span>`;
  } else {
    const spec = getMarkerVisualSpec(item.categoryName, item.categorySlug);
    const bg = isDraft ? '#43554D' : spec.color;
    const borderStyle = isDraft || item.isNearby ? 'dashed' : 'solid';
    wrapper.innerHTML = `<span style="display:flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:9999px;background:${bg};color:#FFFFFF;border:2px ${borderStyle} #FFFFFF;box-shadow:0 2px 6px rgba(23,35,30,0.28), 0 0 0 2px ${spec.ringColor};">
      <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">${spec.svgInner}</svg>
    </span>`;
  }

  if (showLabel) {
    const badge = document.createElement('span');
    badge.textContent = item.name;
    badge.style.marginTop = '3px';
    badge.style.padding = '2px 7px';
    badge.style.borderRadius = '6px';
    badge.style.background = 'rgba(255,255,255,0.94)';
    badge.style.border = '1px solid #DCE5DF';
    badge.style.color = '#17231E';
    badge.style.fontSize = '11px';
    badge.style.fontWeight = '700';
    badge.style.whiteSpace = 'nowrap';
    badge.style.maxWidth = '155px';
    badge.style.overflow = 'hidden';
    badge.style.textOverflow = 'ellipsis';
    badge.style.boxShadow = '0 2px 6px rgba(23,35,30,0.16)';
    wrapper.appendChild(badge);
  }

  return wrapper;
}

function buildClusterElement(count: number): HTMLElement {
  const size = count >= 20 ? 38 : 34;
  const el = document.createElement('div');
  el.style.cursor = 'pointer';
  el.innerHTML = `<span style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:9999px;background:#205A3E;color:#FFFFFF;font-size:12px;font-weight:700;font-variant-numeric:tabular-nums;border:2.5px solid #FFFFFF;box-shadow:0 2px 8px rgba(23,35,30,0.32), 0 0 0 4px rgba(57,134,95,0.24);">${count}</span>`;
  return el;
}

function buildUserLocationElement(headingDegrees?: number | null): HTMLElement {
  const el = document.createElement('div');
  const arrowHtml =
    headingDegrees !== null && headingDegrees !== undefined
      ? `<span style="position:absolute;left:50%;top:-10px;width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-bottom:10px solid #1D4ED8;transform:translateX(-50%) rotate(${Math.round(
          headingDegrees,
        )}deg);transform-origin:6px 19px;opacity:0.9;"></span>`
      : '';
  el.innerHTML = `<span style="position:relative;display:block;width:18px;height:18px;border-radius:9999px;background:#1D4ED8;border:3px solid #FFFFFF;box-shadow:0 0 0 6px rgba(37,99,235,0.26);">${arrowHtml}</span>`;
  return el;
}

function buildDraftPinElement(): HTMLElement {
  const el = document.createElement('div');
  el.innerHTML = `<span style="display:flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:9999px;background:#ED2637;border:3px solid #FFFFFF;box-shadow:0 0 0 6px rgba(237,38,55,0.28);"></span>`;
  return el;
}

function buildLegacyMarkerSvgUrl(item: MapMarkerItem): string {
  const isDest = item.routeRole === 'destination' || item.isSelected;
  const fill = isDest
    ? '#ED2637'
    : item.routeRole === 'start'
      ? '#205A3E'
      : getMarkerVisualSpec(item.categoryName, item.categorySlug).color;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="${fill}" stroke="#FFFFFF" stroke-width="2.5"/></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function buildLegacyClusterSvgUrl(count: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="34" viewBox="0 0 34 34"><circle cx="17" cy="17" r="15" fill="#205A3E" stroke="#FFFFFF" stroke-width="2.5"/><text x="17" y="21" text-anchor="middle" fill="#FFFFFF" font-size="12" font-family="sans-serif" font-weight="bold">${count}</text></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export function GoogleMapCanvas({
  centerLat,
  centerLng,
  zoom = 16,
  mapTypeId,
  loadedBundle,
  markers,
  polylines = [],
  userLocation = null,
  onSelectMarker,
  interactiveClickCoordinate = false,
  onMapClickCoordinate,
  draftPin = null,
  fitCoords = null,
  fitBoundsTrigger = 0,
  recenterKey = 0,
  heightClassName = 'h-[420px] sm:h-[500px]',
  campusBoundaryGeoJson = null,
  communityBoundaryGeoJson = null,
  draftBoundaryVertices = null,
  showBuildingLabels = true,
  onViewportChange,
  zoomInTrigger = 0,
  zoomOutTrigger = 0,
  northResetTrigger = 0,
}: GoogleMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<GoogleMapsInstanceLike | null>(null);
  const [currentZoom, setCurrentZoom] = useState<number>(zoom);

  // Store callback props in refs so overlay effects never recreate the Map instance
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;
  const onSelectMarkerRef = useRef(onSelectMarker);
  onSelectMarkerRef.current = onSelectMarker;
  const onMapClickCoordinateRef = useRef(onMapClickCoordinate);
  onMapClickCoordinateRef.current = onMapClickCoordinate;
  const interactiveClickRef = useRef(interactiveClickCoordinate);
  interactiveClickRef.current = interactiveClickCoordinate;

  const geoOverlaysRef = useRef<OverlayHandle[]>([]);
  const polylineOverlaysRef = useRef<OverlayHandle[]>([]);
  const markerOverlaysRef = useRef<OverlayHandle[]>([]);
  const userOverlaysRef = useRef<OverlayHandle[]>([]);

  const prevRecenterRef = useRef(recenterKey);
  const prevFitTriggerRef = useRef(fitBoundsTrigger);
  const prevZoomInRef = useRef(zoomInTrigger);
  const prevZoomOutRef = useRef(zoomOutTrigger);
  const prevNorthResetRef = useRef(northResetTrigger);

  // 1. Initialize Google Map ONCE per mount (no map recreation on layer switching!)
  useEffect(() => {
    const el = containerRef.current;
    const gmaps =
      loadedBundle.gmaps ??
      (window as unknown as { google?: GoogleMapsGlobalApi }).google?.maps ??
      null;

    if (!el || !gmaps || typeof gmaps.Map !== 'function') {
      return;
    }

    const map = new gmaps.Map(el, {
      center: { lat: centerLat, lng: centerLng },
      zoom,
      mapTypeId,
      mapId: APP_ENV_CONFIG.googleMaps.mapId,
      disableDefaultUI: true,
      gestureHandling: 'greedy',
      clickableIcons: false,
      internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
    });
    mapRef.current = map;

    const listenerHandles: GoogleMapsListenerHandle[] = [];

    const idleHandle = map.addListener('idle', () => {
      const center = map.getCenter?.();
      const nextZoom = map.getZoom?.();
      if (typeof nextZoom === 'number') {
        setCurrentZoom(nextZoom);
      }
      if (center && typeof nextZoom === 'number') {
        onViewportChangeRef.current?.({
          lat: Number(center.lat().toFixed(6)),
          lng: Number(center.lng().toFixed(6)),
          zoom: nextZoom,
        });
      }
    });
    if (idleHandle) listenerHandles.push(idleHandle);

    const clickHandle = map.addListener('click', (ev) => {
      if (!interactiveClickRef.current || !ev.latLng) return;
      onMapClickCoordinateRef.current?.(
        Number(ev.latLng.lat().toFixed(7)),
        Number(ev.latLng.lng().toFixed(7)),
      );
    });
    if (clickHandle) listenerHandles.push(clickHandle);

    return () => {
      for (const handle of listenerHandles) {
        try {
          handle.remove?.();
          gmaps.event?.removeListener?.(handle);
        } catch {
          // Ignore listener removal errors
        }
      }
      for (const h of [
        ...geoOverlaysRef.current,
        ...polylineOverlaysRef.current,
        ...markerOverlaysRef.current,
        ...userOverlaysRef.current,
      ]) {
        h.clear();
      }
      geoOverlaysRef.current = [];
      polylineOverlaysRef.current = [];
      markerOverlaysRef.current = [];
      userOverlaysRef.current = [];
      mapRef.current = null;
    };
    // Intentionally mounted once per Google view session; dynamic changes handled via setters below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedBundle.gmaps]);

  // 2. Switch Google base layer (roadmap | satellite | hybrid | terrain) in-place with zero extra map loads
  useEffect(() => {
    const map = mapRef.current;
    if (!map || typeof map.setMapTypeId !== 'function') return;
    if (map.getMapTypeId?.() !== mapTypeId) {
      map.setMapTypeId(mapTypeId);
    }
  }, [mapTypeId]);

  // 3. Respond to explicit recenter, zoom, reset-north, and Fit Campus triggers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (recenterKey !== prevRecenterRef.current) {
      prevRecenterRef.current = recenterKey;
      map.setCenter({ lat: centerLat, lng: centerLng });
      map.setZoom?.(zoom);
    }
  }, [recenterKey, centerLat, centerLng, zoom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (zoomInTrigger !== prevZoomInRef.current) {
      prevZoomInRef.current = zoomInTrigger;
      const curr = map.getZoom?.() ?? zoom;
      map.setZoom?.(Math.min(20, curr + 1));
    }
  }, [zoomInTrigger, zoom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (zoomOutTrigger !== prevZoomOutRef.current) {
      prevZoomOutRef.current = zoomOutTrigger;
      const curr = map.getZoom?.() ?? zoom;
      map.setZoom?.(Math.max(10, curr - 1));
    }
  }, [zoomOutTrigger, zoom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (northResetTrigger !== prevNorthResetRef.current) {
      prevNorthResetRef.current = northResetTrigger;
      map.setHeading?.(0);
      map.setTilt?.(0);
      map.setCenter({ lat: centerLat, lng: centerLng });
      map.setZoom?.(zoom);
    }
  }, [northResetTrigger, centerLat, centerLng, zoom]);

  useEffect(() => {
    const map = mapRef.current;
    const gmaps = loadedBundle.gmaps;
    if (!map || !gmaps?.LatLngBounds || !map.fitBounds) return;
    if (fitBoundsTrigger === prevFitTriggerRef.current) return;
    prevFitTriggerRef.current = fitBoundsTrigger;

    if (!fitCoords || fitCoords.length === 0) return;
    if (fitCoords.length === 1) {
      map.setCenter({ lat: fitCoords[0].latitude, lng: fitCoords[0].longitude });
      map.setZoom?.(Math.max(zoom, 17));
      return;
    }
    const bounds = new gmaps.LatLngBounds();
    for (const c of fitCoords) {
      bounds.extend({ lat: c.latitude, lng: c.longitude });
    }
    map.fitBounds(bounds, { top: 64, right: 56, bottom: 72, left: 56 });
  }, [fitBoundsTrigger, fitCoords, loadedBundle, zoom]);

  // 4. Render Campus Boundary + Building Footprint GeoJSON Polygons
  useEffect(() => {
    const map = mapRef.current;
    const gmaps = loadedBundle.gmaps;
    for (const h of geoOverlaysRef.current) h.clear();
    geoOverlaysRef.current = [];

    if (!map || !gmaps?.Polygon) return;

    const handles: OverlayHandle[] = [];

    if (communityBoundaryGeoJson) {
      const polygons = extractPolygonRingsFromGeoJson(communityBoundaryGeoJson);
      for (const paths of polygons) {
        const poly = new gmaps.Polygon({
          paths,
          strokeColor: '#1D4ED8',
          strokeOpacity: 0.72,
          strokeWeight: 2,
          fillColor: '#1D4ED8',
          fillOpacity: 0.05,
          clickable: false,
          zIndex: 8,
          map,
        });
        handles.push({ clear: () => poly.setMap(null) });
      }
    }

    if (campusBoundaryGeoJson) {
      const polygons = extractPolygonRingsFromGeoJson(campusBoundaryGeoJson);
      for (const paths of polygons) {
        const poly = new gmaps.Polygon({
          paths,
          strokeColor: '#205A3E',
          strokeOpacity: 0.78,
          strokeWeight: 2.2,
          fillColor: '#39865F',
          fillOpacity: 0.08,
          clickable: false,
          zIndex: 10,
          map,
        });
        handles.push({ clear: () => poly.setMap(null) });
      }
    }

    if (draftBoundaryVertices && draftBoundaryVertices.length > 0) {
      if (draftBoundaryVertices.length >= 3) {
        const draftPoly = new gmaps.Polygon({
          paths: [draftBoundaryVertices],
          strokeColor: '#B45309',
          strokeOpacity: 0.9,
          strokeWeight: 2.5,
          fillColor: '#F59E0B',
          fillOpacity: 0.14,
          clickable: false,
          zIndex: 20,
          map,
        });
        handles.push({ clear: () => draftPoly.setMap(null) });
      } else if (draftBoundaryVertices.length === 2 && gmaps.Polyline) {
        const draftLine = new gmaps.Polyline({
          path: draftBoundaryVertices,
          strokeColor: '#B45309',
          strokeOpacity: 0.9,
          strokeWeight: 2.5,
          zIndex: 20,
          map,
        });
        handles.push({ clear: () => draftLine.setMap(null) });
      }

      if (gmaps.Circle) {
        draftBoundaryVertices.forEach((pt, idx) => {
          const vertexCircle = new gmaps.Circle({
            center: pt,
            radius: 6,
            strokeColor: '#FFFFFF',
            strokeOpacity: 1,
            strokeWeight: 2,
            fillColor: idx === 0 ? '#ED2637' : '#B45309',
            fillOpacity: 1,
            zIndex: 22,
            map,
          });
          handles.push({ clear: () => vertexCircle.setMap(null) });
        });
      }
    }

    for (const item of markers) {
      if (!item.footprintGeoJson) continue;
      const polygons = extractPolygonRingsFromGeoJson(item.footprintGeoJson);
      for (const paths of polygons) {
        const poly = new gmaps.Polygon({
          paths,
          strokeColor: item.isSelected ? '#ED2637' : '#39865F',
          strokeOpacity: 0.85,
          strokeWeight: item.isSelected ? 2 : 1.3,
          fillColor: item.isSelected ? '#ED2637' : '#205A3E',
          fillOpacity: item.isSelected ? 0.2 : 0.12,
          clickable: false,
          zIndex: item.isSelected ? 25 : 15,
          map,
        });
        handles.push({ clear: () => poly.setMap(null) });
      }
    }

    geoOverlaysRef.current = handles;
  }, [campusBoundaryGeoJson, communityBoundaryGeoJson, draftBoundaryVertices, markers, loadedBundle]);

  // 5. Render Polylines (white halo + primary track/route/dashed lines)
  useEffect(() => {
    const map = mapRef.current;
    const gmaps = loadedBundle.gmaps;
    for (const h of polylineOverlaysRef.current) h.clear();
    polylineOverlaysRef.current = [];

    if (!map || !gmaps?.Polyline) return;

    const handles: OverlayHandle[] = [];

    for (const line of polylines) {
      if (line.coords.length < 2) continue;
      const path = line.coords.map((c) => ({ lat: c.latitude, lng: c.longitude }));

      if (!line.dashed) {
        const casing = new gmaps.Polyline({
          path,
          geodesic: true,
          strokeColor: '#FFFFFF',
          strokeOpacity: 0.92,
          strokeWeight: (line.weight ?? 5) + 4,
          zIndex: 40,
          map,
        });
        handles.push({ clear: () => casing.setMap(null) });
      }

      const mainLine = new gmaps.Polyline({
        path,
        geodesic: true,
        strokeColor: line.color ?? '#205A3E',
        strokeOpacity: line.dashed ? 0 : line.opacity ?? 0.95,
        strokeWeight: line.weight ?? 5,
        zIndex: 45,
        ...(line.dashed
          ? {
              icons: [
                {
                  icon: {
                    path: 'M 0,-1 0,1',
                    strokeColor: line.color ?? '#205A3E',
                    strokeOpacity: line.opacity ?? 0.95,
                    strokeWeight: line.weight ?? 4,
                    scale: 3,
                  },
                  offset: '0',
                  repeat: '14px',
                },
              ],
            }
          : {}),
        map,
      });
      handles.push({ clear: () => mainLine.setMap(null) });
    }

    polylineOverlaysRef.current = handles;
  }, [polylines, loadedBundle]);

  // 6. Render Clustered & Individual Campus Markers (AdvancedMarkerElement preferred)
  useEffect(() => {
    const map = mapRef.current;
    const gmaps = loadedBundle.gmaps;
    for (const h of markerOverlaysRef.current) h.clear();
    markerOverlaysRef.current = [];

    if (!map || !gmaps) return;

    const AdvancedMarker =
      loadedBundle.AdvancedMarkerElement ?? gmaps.marker?.AdvancedMarkerElement ?? null;
    const LegacyMarker = gmaps.Marker ?? null;

    const handles: OverlayHandle[] = [];
    const entries = clusterMapMarkers(markers, currentZoom);

    for (const entry of entries) {
      if (entry.isCluster) {
        const pos = { lat: entry.latitude, lng: entry.longitude };
        const fitCluster = () => {
          if (gmaps.LatLngBounds && map.fitBounds) {
            const bounds = new gmaps.LatLngBounds();
            for (const item of entry.items) {
              bounds.extend({ lat: item.latitude, lng: item.longitude });
            }
            map.fitBounds(bounds, { top: 48, right: 48, bottom: 48, left: 48 });
          } else {
            map.setCenter(pos);
            map.setZoom?.(Math.min(18, currentZoom + 2));
          }
        };

        if (AdvancedMarker) {
          const el = buildClusterElement(entry.count);
          el.addEventListener('click', fitCluster);
          const m = new AdvancedMarker({
            map,
            position: pos,
            content: el,
            title: `${entry.count} campus locations`,
            zIndex: 350,
            gmpClickable: true,
          });
          const clickHandle = m.addListener?.('click', fitCluster);
          handles.push({
            clear: () => {
              el.removeEventListener('click', fitCluster);
              clickHandle?.remove?.();
              m.map = null;
            },
          });
        } else if (LegacyMarker) {
          const m = new LegacyMarker({
            map,
            position: pos,
            title: `${entry.count} campus locations`,
            zIndex: 350,
            icon: { url: buildLegacyClusterSvgUrl(entry.count) },
          });
          const clickHandle = m.addListener('click', fitCluster);
          handles.push({
            clear: () => {
              clickHandle?.remove?.();
              m.setMap(null);
            },
          });
        }
        continue;
      }

      const item = entry.item;
      const pos = { lat: item.latitude, lng: item.longitude };
      const showLabel =
        Boolean(showBuildingLabels) &&
        (currentZoom >= 16 || Boolean(item.isSelected) || Boolean(item.routeRole)) &&
        item.kind !== 'node' &&
        item.kind !== 'junction' &&
        item.kind !== 'checkpoint' &&
        item.kind !== 'entrance';
      const zIndex = item.isSelected || item.routeRole ? 900 : 250;

      const handleClick = () => {
        onSelectMarkerRef.current?.(item.id);
      };

      if (AdvancedMarker) {
        const el = buildMarkerElement(item, showLabel);
        el.addEventListener('click', handleClick);
        const m = new AdvancedMarker({
          map,
          position: pos,
          content: el,
          title: item.name,
          zIndex,
          gmpClickable: Boolean(onSelectMarkerRef.current),
        });
        const clickHandle = m.addListener?.('click', handleClick);
        handles.push({
          clear: () => {
            el.removeEventListener('click', handleClick);
            clickHandle?.remove?.();
            m.map = null;
          },
        });
      } else if (LegacyMarker) {
        const m = new LegacyMarker({
          map,
          position: pos,
          title: item.name,
          zIndex,
          icon: { url: buildLegacyMarkerSvgUrl(item) },
        });
        const clickHandle = m.addListener('click', handleClick);
        handles.push({
          clear: () => {
            clickHandle?.remove?.();
            m.setMap(null);
          },
        });
      }
    }

    if (draftPin) {
      if (AdvancedMarker) {
        const el = buildDraftPinElement();
        const m = new AdvancedMarker({
          map,
          position: draftPin,
          content: el,
          title: 'Selected / Draft Position',
          zIndex: 850,
        });
        handles.push({
          clear: () => {
            m.map = null;
          },
        });
      } else if (LegacyMarker) {
        const m = new LegacyMarker({
          map,
          position: draftPin,
          title: 'Selected / Draft Position',
          zIndex: 850,
        });
        handles.push({
          clear: () => m.setMap(null),
        });
      }
    }

    markerOverlaysRef.current = handles;
  }, [markers, draftPin, currentZoom, showBuildingLabels, loadedBundle]);

  // 7. Render User GPS Accuracy Circle + Live Position Marker
  useEffect(() => {
    const map = mapRef.current;
    const gmaps = loadedBundle.gmaps;
    for (const h of userOverlaysRef.current) h.clear();
    userOverlaysRef.current = [];

    if (!map || !gmaps || !userLocation) return;

    const handles: OverlayHandle[] = [];
    const pos = { lat: userLocation.latitude, lng: userLocation.longitude };

    if (gmaps.Circle) {
      const circle = new gmaps.Circle({
        center: pos,
        radius: Math.max(3, Math.min(userLocation.accuracyMeters, 150)),
        strokeColor: '#2563EB',
        strokeOpacity: 0.75,
        strokeWeight: 1.5,
        fillColor: '#2563EB',
        fillOpacity: 0.14,
        zIndex: 500,
        map,
      });
      handles.push({ clear: () => circle.setMap(null) });
    }

    const AdvancedMarker =
      loadedBundle.AdvancedMarkerElement ?? gmaps.marker?.AdvancedMarkerElement ?? null;
    if (AdvancedMarker) {
      const el = buildUserLocationElement(userLocation.headingDegrees);
      const m = new AdvancedMarker({
        map,
        position: pos,
        content: el,
        title: `Your GPS position (±${Math.round(userLocation.accuracyMeters)} m)`,
        zIndex: 950,
      });
      handles.push({
        clear: () => {
          m.map = null;
        },
      });
    } else if (gmaps.Marker) {
      const m = new gmaps.Marker({
        position: pos,
        map,
        title: `Your GPS position (±${Math.round(userLocation.accuracyMeters)} m)`,
        zIndex: 950,
      });
      handles.push({
        clear: () => m.setMap(null),
      });
    }

    userOverlaysRef.current = handles;
  }, [userLocation, loadedBundle]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClassName} bg-[#F3F7F4]`}
      aria-label="Google Maps campus view"
    />
  );
}
