import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  DoorOpen,
  EyeOff,
  MapPin,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import {
  CampusMapProviderCanvas,
  type MapProviderMode,
} from '../../components/map/CampusMapProviderCanvas';
import type { MapMarkerItem } from '../../components/map/LeafletMapCanvas';
import { Button } from '../../components/ui/Button';
import { ErrorAlert } from '../../components/ui/ErrorAlert';
import { APP_ENV_CONFIG } from '../../config/env';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { DEFAULT_MAX_GATEWAY_GAP_METERS } from '../../lib/routing/hybridRouter';
import type {
  CampusGatewayRow,
  CoverageBoundaryRow,
  LocationRow,
} from '../../lib/services/campusDataService';
import type { NavigationNodeRow } from '../../lib/services/fieldSurveyService';
import {
  computeGatewayGapMetrics,
  deleteGatewayDraftAdmin,
  fetchAdminGatewaysBundle,
  publishGatewayAdmin,
  saveGatewayDraftAdmin,
  setGatewayOperationalStatusAdmin,
  unpublishGatewayAdmin,
  verifyGatewayAdmin,
} from '../../lib/services/gatewayAdminService';
import type {
  GatewayKind,
  GatewayOperationalStatus,
} from '../../lib/supabase/schema.types';

type MapPickTarget = 'gateway' | 'external' | null;

function getOperationalBadgeStyle(status: GatewayOperationalStatus, enabled: boolean): string {
  if (!enabled || status === 'closed') {
    return 'border-[#ED2637]/30 bg-red-50 text-[#C61D2C]';
  }
  if (status === 'restricted' || status === 'maintenance') {
    return 'border-amber-300 bg-amber-50 text-amber-800';
  }
  return 'border-[#39865F]/40 bg-[#E6EFE9] text-[#205A3E]';
}

function getPublicationBadgeStyle(pub: string, ver: string): string {
  if (pub === 'published' && ver === 'verified') {
    return 'border-[#39865F]/40 bg-[#E6EFE9] text-[#205A3E]';
  }
  if (ver === 'verified') {
    return 'border-[#1D4ED8]/30 bg-blue-50 text-[#1D4ED8]';
  }
  return 'border-amber-300 bg-amber-50 text-amber-800';
}

export function AdminGatewaysPage() {
  const { membership } = useAdminAuth();
  const canVerifyAndPublish =
    membership?.role === 'super_admin' || membership?.role === 'reviewer';

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [gapWarning, setGapWarning] = useState<string | null>(null);

  const [campusId, setCampusId] = useState('');
  const [campusCenter, setCampusCenter] = useState<{ lat: number; lng: number } | null>(
    null,
  );
  const [gateways, setGateways] = useState<CampusGatewayRow[]>([]);
  const [nodes, setNodes] = useState<NavigationNodeRow[]>([]);
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [communityBoundary, setCommunityBoundary] =
    useState<CoverageBoundaryRow | null>(null);

  const [mapProviderMode, setMapProviderMode] = useState<MapProviderMode>('leaflet_osm');
  const [pickTarget, setPickTarget] = useState<MapPickTarget>('gateway');

  // Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [gatewayKind, setGatewayKind] = useState<GatewayKind>('main_gate');
  const [operationalStatus, setOperationalStatus] =
    useState<GatewayOperationalStatus>('open');
  const [navigationNodeId, setNavigationNodeId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [externalAccessLat, setExternalAccessLat] = useState('');
  const [externalAccessLng, setExternalAccessLng] = useState('');
  const [isEnabled, setIsEnabled] = useState(true);
  const [isAccessible, setIsAccessible] = useState(true);
  const [isStepFree, setIsStepFree] = useState(true);
  const [photoUrl, setPhotoUrl] = useState('');
  const [adminNotes, setAdminNotes] = useState('');

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchAdminGatewaysBundle();
    if (res.error) {
      setError(res.error);
    }
    setCampusId(res.campusId ?? '');
    setCampusCenter(res.campusCenter);
    setGateways(res.gateways);
    setNodes(res.nodes);
    setLocations(res.locations);
    setCommunityBoundary(res.communityBoundary);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const publishedVerifiedNodes = useMemo(
    () =>
      nodes.filter(
        (n) => n.publication_status === 'published' && n.verification_status === 'verified',
      ),
    [nodes],
  );

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === navigationNodeId) ?? null,
    [nodes, navigationNodeId],
  );

  const liveGapInfo = useMemo(() => {
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!selectedNode || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return null;
    }
    const extLat = externalAccessLat.trim() ? Number(externalAccessLat) : lat;
    const extLng = externalAccessLng.trim() ? Number(externalAccessLng) : lng;
    if (!Number.isFinite(extLat) || !Number.isFinite(extLng)) {
      return null;
    }
    return computeGatewayGapMetrics({
      gatewayLat: lat,
      gatewayLng: lng,
      externalLat: extLat,
      externalLng: extLng,
      nodeLat: selectedNode.latitude,
      nodeLng: selectedNode.longitude,
    });
  }, [selectedNode, latitude, longitude, externalAccessLat, externalAccessLng]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setGatewayKind('main_gate');
    setOperationalStatus('open');
    setNavigationNodeId('');
    setLocationId('');
    setLatitude('');
    setLongitude('');
    setExternalAccessLat('');
    setExternalAccessLng('');
    setIsEnabled(true);
    setIsAccessible(true);
    setIsStepFree(true);
    setPhotoUrl('');
    setAdminNotes('');
    setGapWarning(null);
  };

  const selectGatewayForEdit = (gw: CampusGatewayRow) => {
    setEditingId(gw.id);
    setName(gw.name);
    setGatewayKind(gw.gateway_kind);
    setOperationalStatus(gw.operational_status);
    setNavigationNodeId(gw.node_id);
    setLocationId(gw.location_id ?? '');
    setLatitude(String(gw.latitude));
    setLongitude(String(gw.longitude));
    setExternalAccessLat(
      gw.external_access_lat !== null ? String(gw.external_access_lat) : String(gw.latitude),
    );
    setExternalAccessLng(
      gw.external_access_lng !== null ? String(gw.external_access_lng) : String(gw.longitude),
    );
    setIsEnabled(gw.is_enabled);
    setIsAccessible(gw.is_accessible);
    setIsStepFree(gw.is_step_free);
    setPhotoUrl(gw.photo_url ?? '');
    setAdminNotes(gw.admin_notes ?? '');
    setNotice(null);
    setError(null);
  };

  const handleSaveGateway = async (e: FormEvent) => {
    e.preventDefault();
    if (!campusId) {
      setError('Campus profile not found. Verify Settings before saving gateways.');
      return;
    }

    const lat = Number(latitude);
    const lng = Number(longitude);
    const extLat = externalAccessLat.trim() ? Number(externalAccessLat) : lat;
    const extLng = externalAccessLng.trim() ? Number(externalAccessLng) : lng;

    setBusy(true);
    setError(null);
    setNotice(null);
    setGapWarning(null);

    const res = await saveGatewayDraftAdmin({
      id: editingId,
      campusId,
      name,
      gatewayKind,
      operationalStatus,
      navigationNodeId,
      locationId: locationId || null,
      latitude: lat,
      longitude: lng,
      externalAccessLat: extLat,
      externalAccessLng: extLng,
      isEnabled,
      isAccessible,
      isStepFree,
      photoUrl: photoUrl || null,
      adminNotes: adminNotes || null,
      linkedNode: selectedNode,
      communityBoundaryGeoJson: communityBoundary?.boundary_geojson ?? null,
    });

    setBusy(false);

    if (!res.ok) {
      setError(res.error ?? 'Could not save campus gateway.');
      return;
    }

    if (res.data) {
      setEditingId(res.data.id);
    }
    setGapWarning(res.warning ?? null);
    setNotice(
      editingId
        ? `Updated gateway "${name.trim()}".`
        : `Saved draft gateway "${name.trim()}". Verify and publish when ready for hybrid routing.`,
    );
    await loadWorkspace();
  };

  const handleVerify = async (gatewayId: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await verifyGatewayAdmin(gatewayId);
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Could not verify gateway.');
      return;
    }
    setNotice('Gateway verified. Ready for publication when connection gap checks pass.');
    await loadWorkspace();
  };

  const handlePublish = async (gw: CampusGatewayRow) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const linked = nodes.find((n) => n.id === gw.node_id);
    const res = await publishGatewayAdmin({ gateway: gw, linkedNode: linked });
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Could not publish gateway.');
      return;
    }
    setNotice(`"${gw.name}" is now published and active for hybrid campus-to-community routing.`);
    await loadWorkspace();
  };

  const handleUnpublish = async (gw: CampusGatewayRow) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await unpublishGatewayAdmin(gw.id);
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Could not unpublish gateway.');
      return;
    }
    setNotice(`"${gw.name}" unpublished and excluded from public hybrid routes.`);
    await loadWorkspace();
  };

  const handleQuickOperationalChange = async (
    gw: CampusGatewayRow,
    nextStatus: GatewayOperationalStatus,
    nextEnabled: boolean,
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await setGatewayOperationalStatusAdmin({
      gatewayId: gw.id,
      operationalStatus: nextStatus,
      isEnabled: nextEnabled,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Could not update gateway operational status.');
      return;
    }
    setNotice(`Updated "${gw.name}" operational status to ${nextStatus.toUpperCase()}.`);
    await loadWorkspace();
  };

  const handleDelete = async (gw: CampusGatewayRow) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await deleteGatewayDraftAdmin(gw.id);
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Could not delete gateway.');
      return;
    }
    if (editingId === gw.id) {
      resetForm();
    }
    setNotice(`Removed gateway "${gw.name}".`);
    await loadWorkspace();
  };

  const handleMapClick = (lat: number, lng: number) => {
    if (pickTarget === 'gateway') {
      setLatitude(lat.toFixed(6));
      setLongitude(lng.toFixed(6));
      if (!externalAccessLat.trim() || !externalAccessLng.trim()) {
        setExternalAccessLat(lat.toFixed(6));
        setExternalAccessLng(lng.toFixed(6));
      }
    } else if (pickTarget === 'external') {
      setExternalAccessLat(lat.toFixed(6));
      setExternalAccessLng(lng.toFixed(6));
    }
  };

  const mapMarkers: MapMarkerItem[] = useMemo(() => {
    const items: MapMarkerItem[] = [];

    for (const n of publishedVerifiedNodes) {
      items.push({
        id: `node-${n.id}`,
        name: n.name,
        subtitle:
          n.id === navigationNodeId
            ? 'Selected linked campus junction'
            : 'Verified campus node',
        latitude: n.latitude,
        longitude: n.longitude,
        kind: n.node_type === 'junction' ? 'junction' : 'node',
        isSelected: n.id === navigationNodeId,
        sourceProvider: 'uat',
      });
    }

    for (const gw of gateways) {
      items.push({
        id: `gw-${gw.id}`,
        name: gw.name,
        subtitle: `Gateway (${gw.operational_status})`,
        latitude: gw.latitude,
        longitude: gw.longitude,
        kind: 'gateway',
        isSelected: gw.id === editingId,
        sourceProvider: 'uat',
      });
    }

    const draftLat = Number(latitude);
    const draftLng = Number(longitude);
    if (!editingId && Number.isFinite(draftLat) && Number.isFinite(draftLng) && draftLat !== 0) {
      items.push({
        id: 'draft-gateway-pin',
        name: name.trim() || 'Draft Gateway',
        subtitle: 'Tap map to reposition',
        latitude: draftLat,
        longitude: draftLng,
        kind: 'gateway',
        isDraft: true,
        isSelected: true,
        sourceProvider: 'uat',
      });
    }

    const extLat = Number(externalAccessLat);
    const extLng = Number(externalAccessLng);
    if (Number.isFinite(extLat) && Number.isFinite(extLng) && extLat !== 0) {
      items.push({
        id: 'draft-external-pin',
        name: 'External Road Access Point',
        subtitle: 'Google walking leg handoff coordinate',
        latitude: extLat,
        longitude: extLng,
        kind: 'checkpoint',
        sourceProvider: 'uat',
      });
    }

    return items;
  }, [
    publishedVerifiedNodes,
    gateways,
    navigationNodeId,
    editingId,
    latitude,
    longitude,
    externalAccessLat,
    externalAccessLng,
    name,
  ]);

  const handleSelectGatewayMarker = useCallback(
    (markerId: string) => {
      if (markerId.startsWith('node-')) {
        setNavigationNodeId(markerId.slice('node-'.length));
        return;
      }
      if (markerId.startsWith('gw-')) {
        const gwId = markerId.slice('gw-'.length);
        const match = gateways.find((g) => g.id === gwId);
        if (match) {
          selectGatewayForEdit(match);
        }
      }
    },
    [gateways],
  );

  return (
    <AdminLayout
      title="Campus Gateways"
      subtitle="Configure verified university entrances that connect campus walkways to Toru-Orua community paths"
    >
      <div className="space-y-6">
        {error ? <ErrorAlert error={error} /> : null}
        {gapWarning ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-[var(--radius-card)] border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-900"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
            <span>{gapWarning}</span>
          </div>
        ) : null}
        {notice ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-[var(--radius-card)] border border-[#39865F]/40 bg-[#E6EFE9] p-3.5 text-sm text-[#205A3E]"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        ) : null}

        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#17231E] flex items-center gap-2">
                <DoorOpen className="h-4 w-4 text-[#205A3E]" aria-hidden="true" />
                <span>Campus-to-Community Gateway Controls</span>
              </h2>
              <p className="mt-1 text-xs text-[#43554D]">
                Every gateway must link to a verified, published campus navigation node within{' '}
                {DEFAULT_MAX_GATEWAY_GAP_METERS} m. Closed or disabled gateways are skipped safely
                during hybrid routing.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {APP_ENV_CONFIG.googleMaps.isConfigured ? (
                <button
                  type="button"
                  onClick={() =>
                    setMapProviderMode((prev) =>
                      prev === 'google_roadmap' ? 'leaflet_osm' : 'google_roadmap',
                    )
                  }
                  className="min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-[#F3F7F4] px-3 text-xs font-semibold text-[#17231E] hover:bg-[#E6EFE9] cursor-pointer"
                >
                  {mapProviderMode === 'google_roadmap'
                    ? 'Switch to Standard OSM'
                    : 'View Google Satellite / Road'}
                </button>
              ) : null}
              <Button
                type="button"
                variant="secondary"
                onClick={resetForm}
                className="gap-1.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New Gateway</span>
              </Button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Interactive Map Picker & Existing Gateways */}
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <p className="text-xs font-semibold text-[#17231E]">
                  Interactive Map Picker (tap node marker or tap map to set coordinates)
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPickTarget('gateway')}
                    className={`min-h-[34px] rounded-[var(--radius-control)] border px-2.5 text-xs font-semibold cursor-pointer ${
                      pickTarget === 'gateway'
                        ? 'border-[#205A3E] bg-[#205A3E] text-white'
                        : 'border-[#DCE5DF] bg-white text-[#43554D]'
                    }`}
                  >
                    Tap = Gateway Pin
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickTarget('external')}
                    className={`min-h-[34px] rounded-[var(--radius-control)] border px-2.5 text-xs font-semibold cursor-pointer ${
                      pickTarget === 'external'
                        ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                        : 'border-[#DCE5DF] bg-white text-[#43554D]'
                    }`}
                  >
                    Tap = External Road Access
                  </button>
                </div>
              </div>

              <div className="h-[340px] sm:h-[400px] overflow-hidden rounded-[var(--radius-control)] border border-[#DCE5DF]">
                <CampusMapProviderCanvas
                  providerMode={mapProviderMode}
                  onProviderModeChange={setMapProviderMode}
                  verifiedCenter={campusCenter}
                  markers={mapMarkers}
                  polylines={[]}
                  communityBoundaryGeoJson={communityBoundary?.boundary_geojson ?? null}
                  onSelectMarker={handleSelectGatewayMarker}
                  interactiveClickCoordinate={pickTarget !== null}
                  onMapClickCoordinate={handleMapClick}
                  heightClassName="h-full"
                />
              </div>
            </div>

            {/* Saved Gateways List */}
            <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#17231E]">
                  Configured Gateways ({gateways.length})
                </h3>
                {loading ? (
                  <span className="text-xs text-[#61736B]">Loading...</span>
                ) : null}
              </div>

              {gateways.length === 0 ? (
                <p className="rounded-[var(--radius-control)] border border-dashed border-[#C3D2C8] bg-[#F3F7F4] p-4 text-xs text-[#43554D]">
                  No campus gateways configured yet. Select a verified walkway junction near your
                  Main Gate on the map, set its external road access point, and save it to enable
                  hybrid routing into Toru-Orua.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {gateways.map((gw) => {
                    const linkedNode = nodes.find((n) => n.id === gw.node_id);
                    const gaps = linkedNode
                      ? computeGatewayGapMetrics({
                          gatewayLat: gw.latitude,
                          gatewayLng: gw.longitude,
                          externalLat: gw.external_access_lat,
                          externalLng: gw.external_access_lng,
                          nodeLat: linkedNode.latitude,
                          nodeLng: linkedNode.longitude,
                        })
                      : null;

                    return (
                      <div
                        key={gw.id}
                        className={`rounded-[var(--radius-control)] border p-3.5 transition-colors ${
                          editingId === gw.id
                            ? 'border-[#205A3E] bg-[#F3F7F4]'
                            : 'border-[#DCE5DF] bg-white'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#17231E]">{gw.name}</p>
                            <p className="text-xs text-[#43554D]">
                              Linked node:{' '}
                              <span className="font-medium text-[#17231E]">
                                {linkedNode?.name ?? 'Missing node'}
                              </span>
                              {gaps ? (
                                <span className="ml-2 text-[#61736B]">
                                  · Node gap: {gaps.nodeToGatewayGapMeters} m · Road gap:{' '}
                                  {gaps.externalGapMeters} m
                                </span>
                              ) : null}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold uppercase ${getOperationalBadgeStyle(
                                gw.operational_status,
                                gw.is_enabled,
                              )}`}
                            >
                              {gw.is_enabled ? gw.operational_status : 'Disabled'}
                            </span>
                            <span
                              className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold capitalize ${getPublicationBadgeStyle(
                                gw.publication_status,
                                gw.verification_status,
                              )}`}
                            >
                              {gw.publication_status} ({gw.verification_status})
                            </span>
                          </div>
                        </div>

                        {gaps?.exceedsSafetyThreshold ? (
                          <p className="mt-2 text-xs font-medium text-[#C61D2C]">
                            Connection gap exceeds {DEFAULT_MAX_GATEWAY_GAP_METERS} m — excluded
                            from public hybrid routing until adjusted.
                          </p>
                        ) : null}

                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => selectGatewayForEdit(gw)}
                            className="min-h-[34px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-2.5 text-xs font-semibold text-[#17231E] hover:bg-[#E6EFE9] cursor-pointer"
                          >
                            Edit
                          </button>

                          {gw.operational_status === 'open' && gw.is_enabled ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleQuickOperationalChange(gw, 'closed', false)
                              }
                              className="min-h-[34px] rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-red-50 px-2.5 text-xs font-semibold text-[#C61D2C] hover:bg-red-100 cursor-pointer"
                            >
                              Close Temporarily
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleQuickOperationalChange(gw, 'open', true)
                              }
                              className="min-h-[34px] rounded-[var(--radius-control)] border border-[#39865F]/40 bg-[#E6EFE9] px-2.5 text-xs font-semibold text-[#205A3E] hover:bg-[#D5E6DC] cursor-pointer"
                            >
                              Reopen Gateway
                            </button>
                          )}

                          {canVerifyAndPublish && gw.verification_status !== 'verified' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleVerify(gw.id)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-[var(--radius-control)] border border-[#1D4ED8]/30 bg-blue-50 px-2.5 text-xs font-semibold text-[#1D4ED8] cursor-pointer"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Verify</span>
                            </button>
                          ) : null}

                          {canVerifyAndPublish && gw.publication_status !== 'published' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handlePublish(gw)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-[var(--radius-control)] bg-[#205A3E] px-2.5 text-xs font-semibold text-white cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Publish</span>
                            </button>
                          ) : canVerifyAndPublish ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleUnpublish(gw)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-[var(--radius-control)] border border-[#DCE5DF] bg-white px-2.5 text-xs font-semibold text-[#43554D] cursor-pointer"
                            >
                              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Unpublish</span>
                            </button>
                          ) : null}

                          {canVerifyAndPublish && gw.publication_status !== 'published' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDelete(gw)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-[var(--radius-control)] border border-[#DCE5DF] px-2.5 text-xs font-medium text-[#C61D2C] hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Gateway Editor Form */}
          <form
            onSubmit={(e) => void handleSaveGateway(e)}
            className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 sm:p-5 space-y-4 lg:col-span-5 h-fit"
          >
            <h3 className="text-sm font-bold text-[#17231E] flex items-center gap-2">
              <MapPin className="h-4 w-4 text-[#205A3E]" aria-hidden="true" />
              <span>{editingId ? 'Edit Campus Gateway' : 'Register New Campus Gateway'}</span>
            </h3>

            <div>
              <label
                htmlFor="gw-name"
                className="block text-xs font-semibold text-[#43554D] mb-1"
              >
                Gateway Name *
              </label>
              <input
                id="gw-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., University of Africa Main Gate"
                className="w-full min-h-[42px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm text-[#17231E]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="gw-kind"
                  className="block text-xs font-semibold text-[#43554D] mb-1"
                >
                  Gateway Type
                </label>
                <select
                  id="gw-kind"
                  value={gatewayKind}
                  onChange={(e) => setGatewayKind(e.target.value as GatewayKind)}
                  className="w-full min-h-[42px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm text-[#17231E]"
                >
                  <option value="main_gate">Main Gate</option>
                  <option value="pedestrian_gate">Pedestrian Gate</option>
                  <option value="community_access">Community Access Point</option>
                  <option value="bridge_crossing">Bridge / Footpath Crossing</option>
                  <option value="emergency_gate">Emergency Gate</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="gw-op-status"
                  className="block text-xs font-semibold text-[#43554D] mb-1"
                >
                  Operational Status
                </label>
                <select
                  id="gw-op-status"
                  value={operationalStatus}
                  onChange={(e) =>
                    setOperationalStatus(e.target.value as GatewayOperationalStatus)
                  }
                  className="w-full min-h-[42px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm text-[#17231E]"
                >
                  <option value="open">Open for Pedestrians</option>
                  <option value="restricted">Restricted Access</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="gw-node"
                className="block text-xs font-semibold text-[#43554D] mb-1"
              >
                Linked Verified Campus Navigation Node *
              </label>
              <select
                id="gw-node"
                required
                value={navigationNodeId}
                onChange={(e) => setNavigationNodeId(e.target.value)}
                className="w-full min-h-[42px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm text-[#17231E]"
              >
                <option value="">Select verified walkway junction...</option>
                {publishedVerifiedNodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name} ({n.node_type})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="gw-lat"
                  className="block text-xs font-semibold text-[#43554D] mb-1"
                >
                  Gateway Lat *
                </label>
                <input
                  id="gw-lat"
                  type="number"
                  step="any"
                  required
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                  className="w-full min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm text-[#17231E]"
                />
              </div>
              <div>
                <label
                  htmlFor="gw-lng"
                  className="block text-xs font-semibold text-[#43554D] mb-1"
                >
                  Gateway Lng *
                </label>
                <input
                  id="gw-lng"
                  type="number"
                  step="any"
                  required
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  className="w-full min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm text-[#17231E]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="gw-ext-lat"
                  className="block text-xs font-semibold text-[#43554D] mb-1"
                >
                  External Road Lat
                </label>
                <input
                  id="gw-ext-lat"
                  type="number"
                  step="any"
                  value={externalAccessLat}
                  onChange={(e) => setExternalAccessLat(e.target.value)}
                  placeholder="Optional (defaults to Gate)"
                  className="w-full min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm text-[#17231E]"
                />
              </div>
              <div>
                <label
                  htmlFor="gw-ext-lng"
                  className="block text-xs font-semibold text-[#43554D] mb-1"
                >
                  External Road Lng
                </label>
                <input
                  id="gw-ext-lng"
                  type="number"
                  step="any"
                  value={externalAccessLng}
                  onChange={(e) => setExternalAccessLng(e.target.value)}
                  placeholder="Optional (defaults to Gate)"
                  className="w-full min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm text-[#17231E]"
                />
              </div>
            </div>

            {liveGapInfo ? (
              <div
                className={`rounded-[var(--radius-control)] border px-3 py-2 text-xs ${
                  liveGapInfo.exceedsSafetyThreshold
                    ? 'border-[#ED2637]/30 bg-red-50 text-[#C61D2C]'
                    : 'border-[#39865F]/30 bg-[#F3F7F4] text-[#205A3E]'
                }`}
              >
                Linked Node Gap: <strong>{liveGapInfo.nodeToGatewayGapMeters} m</strong> ·
                External Road Gap: <strong>{liveGapInfo.externalGapMeters} m</strong> (limit{' '}
                {DEFAULT_MAX_GATEWAY_GAP_METERS} m)
              </div>
            ) : null}

            <div>
              <label
                htmlFor="gw-location"
                className="block text-xs font-semibold text-[#43554D] mb-1"
              >
                Linked Campus Location (Optional, for photo & directory link)
              </label>
              <select
                id="gw-location"
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
                className="w-full min-h-[42px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm text-[#17231E]"
              >
                <option value="">None</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="gw-photo"
                className="block text-xs font-semibold text-[#43554D] mb-1"
              >
                Published Photo URL (Optional)
              </label>
              <input
                id="gw-photo"
                type="url"
                value={photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                placeholder="https://..."
                className="w-full min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm text-[#17231E]"
              />
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 text-xs font-medium text-[#17231E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isEnabled}
                  onChange={(e) => setIsEnabled(e.target.checked)}
                />
                <span>Enable gateway for public hybrid routing</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-[#17231E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAccessible}
                  onChange={(e) => setIsAccessible(e.target.checked)}
                />
                <span>Pedestrian accessible passage</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-[#17231E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isStepFree}
                  onChange={(e) => setIsStepFree(e.target.checked)}
                />
                <span>Step-free / wheelchair-compatible gate access</span>
              </label>
            </div>

            <div>
              <label
                htmlFor="gw-notes"
                className="block text-xs font-semibold text-[#43554D] mb-1"
              >
                Administrator Notes
              </label>
              <textarea
                id="gw-notes"
                rows={2}
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                placeholder="Security checkpoint note, pedestrian lane hint, or opening hours..."
                className="w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white p-2.5 text-sm text-[#17231E]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Button type="submit" disabled={busy} className="gap-1.5">
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{editingId ? 'Save Gateway Changes' : 'Save Draft Gateway'}</span>
              </Button>
              {editingId ? (
                <Button type="button" variant="secondary" onClick={resetForm}>
                  Cancel Edit
                </Button>
              ) : null}
            </div>
          </form>
        </div>
      </div>
    </AdminLayout>
  );
}
