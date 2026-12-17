import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { getMarkerVisualSpec } from '../../lib/map/markerStyles';
import { clusterMapMarkers } from '../../lib/map/markerClustering';

export interface MapMarkerItem {
  id: string;
  name: string;
  subtitle?: string;
  latitude: number;
  longitude: number;
  isSelected?: boolean;
  isDraft?: boolean;
  kind?: 'location' | 'entrance' | 'checkpoint' | 'node' | 'junction' | 'gateway';
  categoryName?: string;
  categorySlug?: string;
  routeRole?: 'start' | 'destination';
  isNearby?: boolean;
  sourceProvider?: 'uat' | 'google_places';
  footprintGeoJson?: unknown;
}

export interface MapPolylineItem {
  id: string;
  coords: Array<{ latitude: number; longitude: number }>;
  color?: string;
  dashed?: boolean;
  weight?: number;
  opacity?: number;
  label?: string;
  sourceProvider?: 'uat' | 'google_routes';
}

export interface MapUserLocation {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  headingDegrees?: number | null;
}

interface LeafletMapCanvasProps {
  centerLat: number;
  centerLng: number;
  zoom?: number;
  campusOnlyMode?: boolean;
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
  showBuiltInZoomControl?: boolean;
}

function isGeoJsonObject(
  value: unknown,
): value is NonNullable<Parameters<typeof L.geoJSON>[0]> {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    'type' in (value as Record<string, unknown>)
  );
}

function createPinIcon(item: MapMarkerItem): L.DivIcon {
  const isDestination = item.routeRole === 'destination';
  const isStart = item.routeRole === 'start';
  const isSelected = Boolean(item.isSelected);
  const isDraft = Boolean(item.isDraft);

  // Destination or Selected place: Crisp UAT Red teardrop pin
  if (
    isDestination ||
    (isSelected && item.kind !== 'node' && item.kind !== 'junction')
  ) {
    return L.divIcon({
      className: 'uat-leaflet-marker',
      html: `<div style="position:relative;width:30px;height:38px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 3px 6px rgba(23,35,30,0.34));">
        <svg viewBox="0 0 30 38" width="30" height="38" aria-hidden="true">
          <path d="M15 1C7.8 1 2 6.8 2 14c0 9.6 11.4 21.8 12.1 22.5a1.2 1.2 0 0 0 1.8 0C16.6 35.8 28 23.6 28 14 28 6.8 22.2 1 15 1z" fill="#ED2637" stroke="#FFFFFF" stroke-width="2.2"/>
          <circle cx="15" cy="14" r="5" fill="#FFFFFF"/>
        </svg>
      </div>`,
      iconSize: [30, 38],
      iconAnchor: [15, 36],
    });
  }

  // Walking Start Pin: Deep UAT Green teardrop
  if (isStart) {
    return L.divIcon({
      className: 'uat-leaflet-marker',
      html: `<div style="position:relative;width:28px;height:36px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 2px 5px rgba(23,35,30,0.3));">
        <svg viewBox="0 0 28 36" width="28" height="36" aria-hidden="true">
          <path d="M14 1C7.4 1 2 6.4 2 13c0 8.9 10.6 20.4 11.2 21.1a1.1 1.1 0 0 0 1.6 0C15.4 33.4 26 21.9 26 13 26 6.4 20.6 1 14 1z" fill="#205A3E" stroke="#FFFFFF" stroke-width="2.2"/>
          <circle cx="14" cy="13" r="4.5" fill="#FFFFFF"/>
        </svg>
      </div>`,
      iconSize: [28, 36],
      iconAnchor: [14, 34],
    });
  }

  // Technical nodes / junctions / entrances / checkpoints
  if (item.kind === 'node' || item.kind === 'junction') {
    const fill = isSelected ? '#ED2637' : item.kind === 'junction' ? '#39865F' : '#17231E';
    const size = item.kind === 'junction' ? 13 : 11;
    return L.divIcon({
      className: 'uat-leaflet-marker',
      html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${fill};border:2px solid #FFFFFF;box-shadow:0 1px 4px rgba(0,0,0,0.28);"></span>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
  }

  if (item.kind === 'checkpoint') {
    return L.divIcon({
      className: 'uat-leaflet-marker',
      html: `<span style="display:block;width:14px;height:14px;border-radius:9999px;background:#ED2637;border:2.5px solid #FFFFFF;box-shadow:0 1px 4px rgba(0,0,0,0.3);"></span>`,
      iconSize: [14, 14],
      iconAnchor: [7, 7],
    });
  }

  if (item.kind === 'entrance') {
    return L.divIcon({
      className: 'uat-leaflet-marker',
      html: `<span style="display:block;width:13px;height:13px;border-radius:4px;background:#39865F;border:2px solid #FFFFFF;box-shadow:0 1px 4px rgba(0,0,0,0.28);"></span>`,
      iconSize: [13, 13],
      iconAnchor: [6.5, 6.5],
    });
  }

  if (item.kind === 'gateway') {
    return L.divIcon({
      className: 'uat-leaflet-marker',
      html: `<span style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:#B45309;color:#FFFFFF;border:2.5px solid #FFFFFF;box-shadow:0 2px 6px rgba(23,35,30,0.32), 0 0 0 2px rgba(180,83,9,0.28);">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M5 20V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v14"/><path d="M9 20v-7a3 3 0 0 1 6 0v7"/><path d="M3 20h18"/></svg>
      </span>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });
  }

  // Category-specific campus marker badge
  const spec = getMarkerVisualSpec(item.categoryName, item.categorySlug);
  const bg = isDraft ? '#43554D' : spec.color;
  const borderStyle = isDraft || item.isNearby ? 'dashed' : 'solid';
  const size = 26;

  return L.divIcon({
    className: 'uat-leaflet-marker',
    html: `<span style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:9999px;background:${bg};color:#FFFFFF;border:2px ${borderStyle} #FFFFFF;box-shadow:0 2px 6px rgba(23,35,30,0.28), 0 0 0 2px ${spec.ringColor};">
      <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">${spec.svgInner}</svg>
    </span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function createClusterIcon(count: number): L.DivIcon {
  const size = count >= 20 ? 38 : 34;
  return L.divIcon({
    className: 'uat-leaflet-cluster',
    html: `<span style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:9999px;background:#205A3E;color:#FFFFFF;font-size:12px;font-weight:700;font-variant-numeric:tabular-nums;border:2.5px solid #FFFFFF;box-shadow:0 2px 8px rgba(23,35,30,0.32), 0 0 0 4px rgba(57,134,95,0.24);">${count}</span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function createUserLocationIcon(headingDegrees?: number | null): L.DivIcon {
  const arrowHtml =
    headingDegrees !== null && headingDegrees !== undefined
      ? `<span style="position:absolute;left:50%;top:-10px;width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-bottom:10px solid #1D4ED8;transform:translateX(-50%) rotate(${Math.round(
          headingDegrees,
        )}deg);transform-origin:6px 19px;opacity:0.9;"></span>`
      : '';

  return L.divIcon({
    className: 'uat-user-location-marker',
    html: `<span style="position:relative;display:block;width:18px;height:18px;border-radius:9999px;background:#1D4ED8;border:3px solid #FFFFFF;box-shadow:0 0 0 6px rgba(37,99,235,0.26);">${arrowHtml}</span>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

function createCampusOnlyGridLayer(): L.GridLayer {
  const Grid = L.GridLayer.extend({
    createTile() {
      const tile = document.createElement('canvas');
      const size = this.getTileSize();
      tile.width = size.x;
      tile.height = size.y;
      const ctx = tile.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#F3F7F4';
        ctx.fillRect(0, 0, size.x, size.y);
        ctx.strokeStyle = '#E2EBE5';
        ctx.lineWidth = 1;
        ctx.strokeRect(0, 0, size.x, size.y);
        ctx.strokeStyle = 'rgba(220, 229, 223, 0.45)';
        ctx.beginPath();
        ctx.moveTo(size.x / 2, 0);
        ctx.lineTo(size.x / 2, size.y);
        ctx.moveTo(0, size.y / 2);
        ctx.lineTo(size.x, size.y / 2);
        ctx.stroke();
      }
      return tile;
    },
  });
  return new (Grid as unknown as new () => L.GridLayer)();
}

export function LeafletMapCanvas({
  centerLat,
  centerLng,
  zoom = 15,
  campusOnlyMode = false,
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
  showBuiltInZoomControl = false,
}: LeafletMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.Layer | null>(null);
  const geoLayerRef = useRef<L.LayerGroup | null>(null);
  const polylineLayerRef = useRef<L.LayerGroup | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const onViewportChangeRef = useRef(onViewportChange);
  onViewportChangeRef.current = onViewportChange;

  const [currentZoom, setCurrentZoom] = useState<number>(zoom);
  const prevRecenterRef = useRef(recenterKey);
  const prevCenterPropRef = useRef({ lat: centerLat, lng: centerLng, zoom });

  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return;
    }

    const supportsSmoothZoom =
      typeof navigator === 'undefined' || !/jsdom/i.test(navigator.userAgent);

    const map = L.map(containerRef.current, {
      center: [centerLat, centerLng],
      zoom,
      zoomControl: showBuiltInZoomControl,
      zoomAnimation: supportsSmoothZoom,
      fadeAnimation: supportsSmoothZoom,
    });

    geoLayerRef.current = L.layerGroup().addTo(map);
    polylineLayerRef.current = L.layerGroup().addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);
    userLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const handleMoveOrZoom = () => {
      const center = map.getCenter();
      const nextZoom = map.getZoom();
      setCurrentZoom(nextZoom);
      onViewportChangeRef.current?.({
        lat: Number(center.lat.toFixed(6)),
        lng: Number(center.lng.toFixed(6)),
        zoom: nextZoom,
      });
    };

    map.on('zoomend', handleMoveOrZoom);
    map.on('moveend', handleMoveOrZoom);

    return () => {
      map.off('zoomend', handleMoveOrZoom);
      map.off('moveend', handleMoveOrZoom);
      map.stop();
      map.remove();
      mapRef.current = null;
      baseLayerRef.current = null;
      geoLayerRef.current = null;
      polylineLayerRef.current = null;
      markerLayerRef.current = null;
      userLayerRef.current = null;
    };
  }, [showBuiltInZoomControl]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
    }

    const nextBaseLayer = campusOnlyMode
      ? createCampusOnlyGridLayer()
      : L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 20,
        });

    nextBaseLayer.addTo(map);
    baseLayerRef.current = nextBaseLayer;
  }, [campusOnlyMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const recenterTriggered = recenterKey !== prevRecenterRef.current;
    prevRecenterRef.current = recenterKey;

    const propsChanged =
      Math.abs(centerLat - prevCenterPropRef.current.lat) > 1e-6 ||
      Math.abs(centerLng - prevCenterPropRef.current.lng) > 1e-6 ||
      zoom !== prevCenterPropRef.current.zoom;
    prevCenterPropRef.current = { lat: centerLat, lng: centerLng, zoom };

    if (!recenterTriggered && !propsChanged) {
      return;
    }

    const activeCenter = map.getCenter();
    const activeZoom = map.getZoom();
    const alreadyAligned =
      Math.abs(activeCenter.lat - centerLat) < 1e-5 &&
      Math.abs(activeCenter.lng - centerLng) < 1e-5 &&
      activeZoom === zoom;

    if (recenterTriggered || !alreadyAligned) {
      map.setView([centerLat, centerLng], zoom);
    }
  }, [centerLat, centerLng, zoom, recenterKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || zoomInTrigger === 0) return;
    map.zoomIn();
  }, [zoomInTrigger]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || zoomOutTrigger === 0) return;
    map.zoomOut();
  }, [zoomOutTrigger]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || northResetTrigger === 0) return;
    map.setView([centerLat, centerLng], Math.max(map.getZoom(), zoom));
  }, [northResetTrigger, centerLat, centerLng, zoom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fitCoords || fitCoords.length === 0) return;
    if (fitCoords.length === 1) {
      map.setView([fitCoords[0].latitude, fitCoords[0].longitude], Math.max(zoom, 17));
      return;
    }
    const bounds = L.latLngBounds(
      fitCoords.map((pt) => [pt.latitude, pt.longitude] as [number, number]),
    );
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 18 });
    }
  }, [fitCoords, fitBoundsTrigger, zoom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleClick = (event: L.LeafletMouseEvent) => {
      if (interactiveClickCoordinate && onMapClickCoordinate) {
        onMapClickCoordinate(
          Number(event.latlng.lat.toFixed(7)),
          Number(event.latlng.lng.toFixed(7)),
        );
      }
    };

    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [interactiveClickCoordinate, onMapClickCoordinate]);

  // Verified GeoJSON boundary & building footprints (never fabricated)
  useEffect(() => {
    const layer = geoLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (isGeoJsonObject(communityBoundaryGeoJson)) {
      L.geoJSON(communityBoundaryGeoJson, {
        style: {
          color: '#1D4ED8',
          weight: 2,
          dashArray: '8 5',
          fillColor: '#1D4ED8',
          fillOpacity: 0.04,
        },
      }).addTo(layer);
    }

    if (isGeoJsonObject(campusBoundaryGeoJson)) {
      L.geoJSON(campusBoundaryGeoJson, {
        style: {
          color: '#205A3E',
          weight: 2.2,
          dashArray: '6 5',
          fillColor: '#39865F',
          fillOpacity: 0.05,
        },
      }).addTo(layer);
    }

    if (draftBoundaryVertices && draftBoundaryVertices.length > 0) {
      const latLngs = draftBoundaryVertices.map(
        (pt) => [pt.lat, pt.lng] as [number, number],
      );
      if (latLngs.length >= 3) {
        L.polygon(latLngs, {
          color: '#B45309',
          weight: 2.2,
          dashArray: '5 4',
          fillColor: '#F59E0B',
          fillOpacity: 0.14,
        }).addTo(layer);
      } else if (latLngs.length === 2) {
        L.polyline(latLngs, {
          color: '#B45309',
          weight: 2.2,
          dashArray: '5 4',
        }).addTo(layer);
      }
      draftBoundaryVertices.forEach((pt, idx) => {
        L.circleMarker([pt.lat, pt.lng], {
          radius: 5,
          color: '#FFFFFF',
          weight: 2,
          fillColor: idx === 0 ? '#ED2637' : '#B45309',
          fillOpacity: 1,
        })
          .bindTooltip(`Vertex ${idx + 1}`, { direction: 'top' })
          .addTo(layer);
      });
    }

    for (const item of markers) {
      if (item.sourceProvider === 'google_places') continue;
      if (isGeoJsonObject(item.footprintGeoJson)) {
        L.geoJSON(item.footprintGeoJson, {
          style: {
            color: item.isSelected ? '#ED2637' : '#205A3E',
            weight: item.isSelected ? 2 : 1.2,
            fillColor: item.isSelected ? '#ED2637' : '#39865F',
            fillOpacity: item.isSelected ? 0.2 : 0.12,
          },
        }).addTo(layer);
      }
    }
  }, [campusBoundaryGeoJson, communityBoundaryGeoJson, draftBoundaryVertices, markers]);

  // Polylines with double-stroked high-contrast route casing (strict Google ToS isolation)
  useEffect(() => {
    const layer = polylineLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const line of polylines) {
      if (line.sourceProvider === 'google_routes') continue;
      if (line.coords.length < 2) continue;
      const latLngs = line.coords.map(
        (c) => [c.latitude, c.longitude] as [number, number],
      );
      const weight = line.weight ?? 5;

      if (!line.dashed && weight >= 5) {
        L.polyline(latLngs, {
          color: '#FFFFFF',
          weight: weight + 4,
          opacity: 0.94,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(layer);
      }

      const poly = L.polyline(latLngs, {
        color: line.color ?? '#205A3E',
        weight,
        opacity: line.opacity ?? 0.95,
        dashArray: line.dashed ? '8 6' : undefined,
        lineCap: 'round',
        lineJoin: 'round',
      });
      if (line.label) {
        poly.bindTooltip(line.label, { sticky: true });
      }
      poly.addTo(layer);
    }
  }, [polylines]);

  // Clustered Markers & Zoom-Aware Building Labels
  useEffect(() => {
    const map = mapRef.current;
    const layer = markerLayerRef.current;
    if (!layer) return;

    layer.clearLayers();
    // ToS & licensing separation: unverified Google Places markers are NEVER plotted on OpenStreetMap or Campus-Only basemaps
    const safeLeafletMarkers = markers.filter(
      (item) => item.sourceProvider !== 'google_places',
    );
    const clustered = clusterMapMarkers(safeLeafletMarkers, currentZoom);

    let permanentLabelsRendered = 0;
    const labelPoints: Array<{ x: number; y: number }> = [];

    for (const node of clustered) {
      if (node.isCluster) {
        const clusterMarker = L.marker([node.latitude, node.longitude], {
          icon: createClusterIcon(node.count),
          zIndexOffset: 250,
        });
        clusterMarker.bindTooltip(
          `${node.count} campus places — click to zoom in`,
          { direction: 'top', offset: [0, -10] },
        );
        clusterMarker.on('click', () => {
          if (!map) return;
          const bounds = L.latLngBounds(
            node.items.map((m) => [m.latitude, m.longitude] as [number, number]),
          );
          if (bounds.isValid()) {
            map.fitBounds(bounds, { padding: [48, 48], maxZoom: 18 });
          } else {
            map.setView([node.latitude, node.longitude], Math.min(20, currentZoom + 2));
          }
        });
        clusterMarker.addTo(layer);
        continue;
      }

      const item = node.item;
      const isPriorityPin =
        item.isSelected ||
        item.routeRole === 'destination' ||
        item.routeRole === 'start';

      const marker = L.marker([item.latitude, item.longitude], {
        icon: createPinIcon(item),
        zIndexOffset: isPriorityPin ? 450 : 120,
      });

      const shouldShowPermanentLabel =
        showBuildingLabels &&
        item.kind !== 'node' &&
        item.kind !== 'junction' &&
        (isPriorityPin || (currentZoom >= 17 && permanentLabelsRendered < 12));

      let usePermanent = false;
      if (shouldShowPermanentLabel) {
        if (isPriorityPin) {
          usePermanent = true;
        } else if (map) {
          const px = map.latLngToLayerPoint([item.latitude, item.longitude]);
          const overlaps = labelPoints.some(
            (pt) => Math.abs(pt.x - px.x) < 110 && Math.abs(pt.y - px.y) < 32,
          );
          if (!overlaps) {
            usePermanent = true;
            labelPoints.push({ x: px.x, y: px.y });
            permanentLabelsRendered += 1;
          }
        }
      }

      if (usePermanent) {
        marker.bindTooltip(item.name, {
          permanent: true,
          direction: 'bottom',
          offset: [0, 12],
          className: 'uat-map-building-label',
        });
      } else {
        marker.bindTooltip(item.name, {
          direction: 'top',
          offset: [0, -10],
        });
      }

      if (onSelectMarker) {
        marker.on('click', () => onSelectMarker(item.id));
      }

      marker.addTo(layer);
    }

    if (draftPin) {
      const draftMarker = L.marker([draftPin.lat, draftPin.lng], {
        icon: createPinIcon({
          id: 'draft-pin',
          name: 'Selected Position',
          latitude: draftPin.lat,
          longitude: draftPin.lng,
          isSelected: true,
          isDraft: true,
        }),
        zIndexOffset: 500,
      });
      draftMarker.bindTooltip('Selected / Draft Position', {
        direction: 'top',
        offset: [0, -10],
      });
      draftMarker.addTo(layer);
    }
  }, [markers, onSelectMarker, draftPin, currentZoom, showBuildingLabels]);

  useEffect(() => {
    const layer = userLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (!userLocation) return;

    const accuracyCircle = L.circle(
      [userLocation.latitude, userLocation.longitude],
      {
        radius: Math.max(3, Math.min(userLocation.accuracyMeters, 150)),
        color: '#2563EB',
        weight: 1.5,
        fillColor: '#2563EB',
        fillOpacity: 0.14,
      },
    );
    accuracyCircle.addTo(layer);

    const userMarker = L.marker([userLocation.latitude, userLocation.longitude], {
      icon: createUserLocationIcon(userLocation.headingDegrees),
      zIndexOffset: 600,
    });
    userMarker.bindTooltip(
      `Your GPS position (±${Math.round(userLocation.accuracyMeters)} m)`,
      { direction: 'top', offset: [0, -12] },
    );
    userMarker.addTo(layer);
  }, [userLocation]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClassName} bg-[#F3F7F4] z-0`}
      aria-label={
        campusOnlyMode
          ? 'Campus-Only vector overlay map view'
          : 'Interactive OpenStreetMap campus view'
      }
    />
  );
}
