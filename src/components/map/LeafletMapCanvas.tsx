import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface MapMarkerItem {
  id: string;
  name: string;
  subtitle?: string;
  latitude: number;
  longitude: number;
  isSelected?: boolean;
  isDraft?: boolean;
  kind?: 'location' | 'entrance' | 'checkpoint' | 'node' | 'junction';
}

export interface MapPolylineItem {
  id: string;
  coords: Array<{ latitude: number; longitude: number }>;
  color?: string;
  dashed?: boolean;
  weight?: number;
  opacity?: number;
  label?: string;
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
}

function createPinIcon(item: MapMarkerItem): L.DivIcon {
  const isSelected = Boolean(item.isSelected);
  const isDraft = Boolean(item.isDraft);
  let fill = '#205A3E';
  let size = 14;

  if (isSelected) {
    fill = '#ED2637';
    size = 20;
  } else if (item.kind === 'entrance') {
    fill = '#39865F';
    size = 13;
  } else if (item.kind === 'checkpoint') {
    fill = '#ED2637';
    size = 14;
  } else if (item.kind === 'node' || item.kind === 'junction') {
    fill = '#17231E';
    size = 11;
  } else if (isDraft) {
    fill = '#43554D';
  }

  const ring = isSelected
    ? '0 0 0 5px rgba(237, 38, 55, 0.22)'
    : '0 1px 4px rgba(0,0,0,0.28)';

  return L.divIcon({
    className: 'uat-leaflet-marker',
    html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${fill};border:2.5px solid #FFFFFF;box-shadow:${ring};"></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function createUserLocationIcon(headingDegrees?: number | null): L.DivIcon {
  const arrowHtml =
    headingDegrees !== null && headingDegrees !== undefined
      ? `<span style="position:absolute;left:50%;top:-7px;width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:8px solid #205A3E;transform:translateX(-50%) rotate(${Math.round(
          headingDegrees,
        )}deg);transform-origin:5px 15px;"></span>`
      : '';

  return L.divIcon({
    className: 'uat-user-location-marker',
    html: `<span style="position:relative;display:block;width:16px;height:16px;border-radius:9999px;background:#205A3E;border:3px solid #FFFFFF;box-shadow:0 0 0 5px rgba(57,134,95,0.28);">${arrowHtml}</span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
}

function createCampusOnlyGridLayer(): L.GridLayer {
  const Grid = L.GridLayer.extend({
    createTile(coords: L.Coords) {
      const tile = document.createElement('canvas');
      const size = this.getTileSize();
      tile.width = size.x;
      tile.height = size.y;
      const ctx = tile.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#F3F7F4';
        ctx.fillRect(0, 0, size.x, size.y);
        ctx.strokeStyle = '#DCE5DF';
        ctx.lineWidth = 1;
        ctx.strokeRect(0, 0, size.x, size.y);
        ctx.strokeStyle = 'rgba(220, 229, 223, 0.45)';
        ctx.beginPath();
        ctx.moveTo(size.x / 2, 0);
        ctx.lineTo(size.x / 2, size.y);
        ctx.moveTo(0, size.y / 2);
        ctx.lineTo(size.x, size.y / 2);
        ctx.stroke();

        if ((coords.x + coords.y) % 4 === 0) {
          ctx.fillStyle = 'rgba(67, 85, 77, 0.22)';
          ctx.font = '10px Inter, sans-serif';
          ctx.fillText('UAT Vector Overlay', 10, 20);
        }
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
}: LeafletMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.Layer | null>(null);
  const polylineLayerRef = useRef<L.LayerGroup | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return;
    }

    const map = L.map(containerRef.current, {
      center: [centerLat, centerLng],
      zoom,
      zoomControl: true,
    });

    polylineLayerRef.current = L.layerGroup().addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);
    userLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      baseLayerRef.current = null;
      polylineLayerRef.current = null;
      markerLayerRef.current = null;
      userLayerRef.current = null;
    };
  }, []);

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
    map.setView([centerLat, centerLng], zoom);
  }, [centerLat, centerLng, zoom, recenterKey]);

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
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 18 });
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

  useEffect(() => {
    const layer = polylineLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const line of polylines) {
      if (line.coords.length < 2) continue;
      const latLngs = line.coords.map(
        (c) => [c.latitude, c.longitude] as [number, number],
      );
      const poly = L.polyline(latLngs, {
        color: line.color ?? '#205A3E',
        weight: line.weight ?? 5,
        opacity: line.opacity ?? 0.9,
        dashArray: line.dashed ? '8 6' : undefined,
      });
      if (line.label) {
        poly.bindTooltip(line.label, { sticky: true });
      }
      poly.addTo(layer);
    }
  }, [polylines]);

  useEffect(() => {
    const layer = markerLayerRef.current;
    if (!layer) return;

    layer.clearLayers();

    for (const item of markers) {
      const marker = L.marker([item.latitude, item.longitude], {
        icon: createPinIcon(item),
      });

      marker.bindTooltip(item.name, {
        direction: 'top',
        offset: [0, -8],
      });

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
      });
      draftMarker.bindTooltip('Selected / Draft Position', {
        direction: 'top',
        offset: [0, -10],
      });
      draftMarker.addTo(layer);
    }
  }, [markers, onSelectMarker, draftPin]);

  useEffect(() => {
    const layer = userLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    if (!userLocation) return;

    const accuracyCircle = L.circle(
      [userLocation.latitude, userLocation.longitude],
      {
        radius: Math.max(3, Math.min(userLocation.accuracyMeters, 150)),
        color: '#39865F',
        weight: 1.5,
        fillColor: '#39865F',
        fillOpacity: 0.14,
      },
    );
    accuracyCircle.addTo(layer);

    const userMarker = L.marker([userLocation.latitude, userLocation.longitude], {
      icon: createUserLocationIcon(userLocation.headingDegrees),
      zIndexOffset: 500,
    });
    userMarker.bindTooltip(
      `Your GPS position (±${Math.round(userLocation.accuracyMeters)} m)`,
      { direction: 'top', offset: [0, -10] },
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
