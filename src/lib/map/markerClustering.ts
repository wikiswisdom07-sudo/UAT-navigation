import type { MapMarkerItem } from '../../components/map/LeafletMapCanvas';

export const APPROXIMATE_REGION_CENTER = { lat: 5.1004, lng: 6.0652 };

export interface ResolvedCampusViewport {
  center: { lat: number; lng: number };
  zoom: number;
  source: 'verified_center' | 'mapped_locations' | 'regional_fallback';
  fitBoundsCoords: Array<{ latitude: number; longitude: number }> | null;
  label: string;
}

/**
 * Resolves the initial campus map viewport using strict UAT priority:
 * 1. Verified administrator campus center + configured zoom
 * 2. Bounds/centroid of verified mapped campus locations
 * 3. Approximate Toru-Orua regional fallback (never uses user's remote GPS as campus center)
 */
export function resolveCampusInitialViewport(params: {
  verifiedCenter: { lat: number; lng: number } | null;
  defaultZoom?: number;
  markers: Array<{ latitude: number; longitude: number }>;
}): ResolvedCampusViewport {
  const defaultZoom = params.defaultZoom ?? 16;

  if (
    params.verifiedCenter &&
    Number.isFinite(params.verifiedCenter.lat) &&
    Number.isFinite(params.verifiedCenter.lng)
  ) {
    return {
      center: params.verifiedCenter,
      zoom: defaultZoom,
      source: 'verified_center',
      fitBoundsCoords: null,
      label: 'Toru-Orua Campus Map',
    };
  }

  if (params.markers.length > 0) {
    const sum = params.markers.reduce(
      (acc, m) => ({
        lat: acc.lat + m.latitude,
        lng: acc.lng + m.longitude,
      }),
      { lat: 0, lng: 0 },
    );
    return {
      center: {
        lat: Number((sum.lat / params.markers.length).toFixed(6)),
        lng: Number((sum.lng / params.markers.length).toFixed(6)),
      },
      zoom: params.markers.length === 1 ? Math.max(defaultZoom, 17) : defaultZoom,
      source: 'mapped_locations',
      fitBoundsCoords: params.markers,
      label: 'Mapped UAT Campus Places',
    };
  }

  return {
    center: APPROXIMATE_REGION_CENTER,
    zoom: 13,
    source: 'regional_fallback',
    fitBoundsCoords: null,
    label: 'Approximate Toru-Orua regional view',
  };
}

export interface MarkerClusterGroup {
  id: string;
  isCluster: true;
  latitude: number;
  longitude: number;
  count: number;
  items: MapMarkerItem[];
}

export interface SingleMarkerEntry {
  id: string;
  isCluster: false;
  item: MapMarkerItem;
}

export type ClusteredMarkerNode = MarkerClusterGroup | SingleMarkerEntry;

/**
 * Lightweight deterministic spatial grid clustering based on Web Mercator zoom pixel space.
 * Avoids overcrowding overlapping campus pins at zoomed-out levels while keeping
 * selected, start, and destination pins unclustered for instant clarity.
 */
export function clusterMapMarkers(
  markers: MapMarkerItem[],
  zoom: number,
  cellRadiusPx = 44,
): ClusteredMarkerNode[] {
  if (markers.length <= 1 || zoom >= 17) {
    return markers.map((item) => ({
      id: item.id,
      isCluster: false,
      item,
    }));
  }

  const worldSize = 256 * Math.pow(2, Math.max(1, Math.min(20, zoom)));
  const project = (lat: number, lng: number) => {
    const sinLat = Math.sin((lat * Math.PI) / 180);
    const clampedSin = Math.max(-0.9999, Math.min(0.9999, sinLat));
    const x = ((lng + 180) / 360) * worldSize;
    const y =
      (0.5 - Math.log((1 + clampedSin) / (1 - clampedSin)) / (4 * Math.PI)) *
      worldSize;
    return { x, y };
  };

  const priorityPinned: SingleMarkerEntry[] = [];
  const buckets = new Map<string, MapMarkerItem[]>();

  for (const item of markers) {
    if (
      item.isSelected ||
      item.routeRole === 'start' ||
      item.routeRole === 'destination' ||
      item.kind === 'checkpoint' ||
      item.kind === 'junction'
    ) {
      priorityPinned.push({ id: item.id, isCluster: false, item });
      continue;
    }

    const pt = project(item.latitude, item.longitude);
    const gx = Math.floor(pt.x / cellRadiusPx);
    const gy = Math.floor(pt.y / cellRadiusPx);
    const key = `${gx}:${gy}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.push(item);
    } else {
      buckets.set(key, [item]);
    }
  }

  const output: ClusteredMarkerNode[] = [...priorityPinned];
  for (const [key, group] of buckets.entries()) {
    if (group.length === 1) {
      output.push({
        id: group[0].id,
        isCluster: false,
        item: group[0],
      });
    } else {
      const avgLat =
        group.reduce((sum, m) => sum + m.latitude, 0) / group.length;
      const avgLng =
        group.reduce((sum, m) => sum + m.longitude, 0) / group.length;
      output.push({
        id: `cluster-${key}`,
        isCluster: true,
        latitude: avgLat,
        longitude: avgLng,
        count: group.length,
        items: group,
      });
    }
  }

  return output;
}
