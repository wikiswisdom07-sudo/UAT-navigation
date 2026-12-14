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
}

interface LeafletMapCanvasProps {
  centerLat: number;
  centerLng: number;
  zoom?: number;
  markers: MapMarkerItem[];
  onSelectMarker?: (id: string) => void;
  interactiveClickCoordinate?: boolean;
  onMapClickCoordinate?: (lat: number, lng: number) => void;
  draftPin?: { lat: number; lng: number } | null;
  heightClassName?: string;
}

function createPinIcon(isSelected: boolean, isDraft: boolean): L.DivIcon {
  const fill = isSelected ? '#ED2637' : isDraft ? '#43554D' : '#205A3E';
  const size = isSelected ? 20 : 14;
  const ring = isSelected ? '0 0 0 5px rgba(237, 38, 55, 0.22)' : '0 1px 4px rgba(0,0,0,0.28)';

  return L.divIcon({
    className: 'uat-leaflet-marker',
    html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${fill};border:2.5px solid #FFFFFF;box-shadow:${ring};"></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export function LeafletMapCanvas({
  centerLat,
  centerLng,
  zoom = 15,
  markers,
  onSelectMarker,
  interactiveClickCoordinate = false,
  onMapClickCoordinate,
  draftPin = null,
  heightClassName = 'h-[420px] sm:h-[500px]',
}: LeafletMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return;
    }

    const map = L.map(containerRef.current, {
      center: [centerLat, centerLng],
      zoom,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    markerLayerRef.current = layerGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      markerLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView([centerLat, centerLng], zoom);
  }, [centerLat, centerLng, zoom]);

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
    const layer = markerLayerRef.current;
    if (!layer) return;

    layer.clearLayers();

    for (const item of markers) {
      const marker = L.marker([item.latitude, item.longitude], {
        icon: createPinIcon(Boolean(item.isSelected), Boolean(item.isDraft)),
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
        icon: createPinIcon(true, true),
      });
      draftMarker.bindTooltip('Selected / Draft Position', {
        direction: 'top',
        offset: [0, -10],
      });
      draftMarker.addTo(layer);
    }
  }, [markers, onSelectMarker, draftPin]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClassName} bg-[#F3F7F4] z-0`}
      aria-label="Interactive OpenStreetMap campus view"
    />
  );
}
