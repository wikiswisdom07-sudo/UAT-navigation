import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import {
  Ban,
  CheckCircle2,
  GitBranch,
  Globe,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { CampusMapProviderCanvas } from '../../components/map/CampusMapProviderCanvas';
import type { MapMarkerItem, MapPolylineItem } from '../../components/map/LeafletMapCanvas';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { haversineDistanceMeters, parseLineStringGeoJson } from '../../lib/geospatial/geometry';
import { splitPolylineAtJunction } from '../../lib/geospatial/guidedRouteBuilder';
import { fetchAdminReferenceData } from '../../lib/services/adminDataService';
import {
  createRouteClosureAdmin,
  fetchNavigationGraphAdmin,
  publishCampusNavigationGraphAdmin,
  reopenRouteClosureAdmin,
  saveNavigationEdgeAdmin,
  saveNavigationNodeAdmin,
  splitNavigationEdgeAtJunctionAdmin,
  type MapRevisionRow,
  type NavigationEdgeRow,
  type NavigationNodeRow,
  type RouteClosureRow,
} from '../../lib/services/fieldSurveyService';
import type { LocationRow } from '../../lib/services/campusDataService';
import type {
  EdgeDirectionality,
  NavigationNodeType,
  PathSurfaceType,
} from '../../lib/supabase/schema.types';

export function AdminRoutesGraphPage() {
  const { id: selectedEdgeOrNodeId } = useParams<{ id?: string }>();
  const { user, membership } = useAdminAuth();
  const canPublishOrVerify =
    membership?.role === 'reviewer' || membership?.role === 'super_admin';

  const [campusId, setCampusId] = useState('');
  const [verifiedCenter, setVerifiedCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [nodes, setNodes] = useState<NavigationNodeRow[]>([]);
  const [edges, setEdges] = useState<NavigationEdgeRow[]>([]);
  const [closures, setClosures] = useState<RouteClosureRow[]>([]);
  const [revisions, setRevisions] = useState<MapRevisionRow[]>([]);

  const [activeTab, setActiveTab] = useState<'nodes' | 'edges' | 'closures' | 'revisions'>('edges');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('');
  const [draftPin, setDraftPin] = useState<{ lat: number; lng: number } | null>(null);

  // Add Node form
  const [nodeName, setNodeName] = useState('');
  const [nodeType, setNodeType] = useState<NavigationNodeType>('junction');
  const [nodeLocationId, setNodeLocationId] = useState('');
  const [nodeLat, setNodeLat] = useState('');
  const [nodeLng, setNodeLng] = useState('');

  // Connect Edge form
  const [fromNodeId, setFromNodeId] = useState('');
  const [toNodeId, setToNodeId] = useState('');
  const [edgeName, setEdgeName] = useState('');
  const [edgeDirection, setEdgeDirection] = useState<EdgeDirectionality>('bidirectional');
  const [edgeSurface, setEdgeSurface] = useState<PathSurfaceType>('paved');
  const [edgeStepFree, setEdgeStepFree] = useState(true);
  const [edgeCovered, setEdgeCovered] = useState(false);

  // Closure form
  const [closureEdgeId, setClosureEdgeId] = useState('');
  const [closureReason, setClosureReason] = useState('');

  // Publish revision form
  const [revisionLabel, setRevisionLabel] = useState('');
  const [revisionSummary, setRevisionSummary] = useState('');

  // Split edge at junction form
  const [splitEdgeId, setSplitEdgeId] = useState('');
  const [splitJunctionNodeId, setSplitJunctionNodeId] = useState('');

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadGraph = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [refData, graphData] = await Promise.all([
        fetchAdminReferenceData(),
        fetchNavigationGraphAdmin(),
      ]);
      const campus = refData.campuses[0] ?? null;
      if (campus) {
        setCampusId(campus.id);
        if (campus.center_lat !== null && campus.center_lng !== null) {
          setVerifiedCenter({ lat: campus.center_lat, lng: campus.center_lng });
        }
      }
      setLocations(refData.locations);
      setNodes(graphData.nodes);
      setEdges(graphData.edges);
      setClosures(graphData.closures);
      setRevisions(graphData.revisions);

      if (selectedEdgeOrNodeId) {
        const matchedNode = graphData.nodes.find((n) => n.id === selectedEdgeOrNodeId);
        if (matchedNode) {
          setSelectedNodeId(matchedNode.id);
          setActiveTab('nodes');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load navigation graph.');
    } finally {
      setLoading(false);
    }
  }, [selectedEdgeOrNodeId]);

  useEffect(() => {
    void loadGraph();
  }, [loadGraph]);

  const handleMapClickCoordinate = (lat: number, lng: number) => {
    setDraftPin({ lat, lng });
    setNodeLat(String(lat));
    setNodeLng(String(lng));
  };

  const handleAddNode = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !campusId) return;
    const latNum = Number(nodeLat);
    const lngNum = Number(nodeLng);
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
      setError('Click on the map or enter valid coordinates for the new node.');
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await saveNavigationNodeAdmin({
        campusId,
        locationId: nodeLocationId || null,
        nodeType,
        name: nodeName.trim(),
        latitude: latNum,
        longitude: lngNum,
        isStepFree: true,
        verificationStatus: canPublishOrVerify ? 'verified' : 'pending_review',
        publicationStatus: 'draft',
        actorId: user.id,
      });
      setNodeName('');
      setDraftPin(null);
      await loadGraph();
      setNotice('Navigation node saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save navigation node.');
    } finally {
      setBusy(false);
    }
  };

  const handleConnectEdge = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !campusId) return;
    const n1 = nodes.find((n) => n.id === fromNodeId);
    const n2 = nodes.find((n) => n.id === toNodeId);
    if (!n1 || !n2 || n1.id === n2.id) {
      setError('Select two distinct navigation nodes to connect.');
      return;
    }

    const p1 = { latitude: Number(n1.latitude), longitude: Number(n1.longitude) };
    const p2 = { latitude: Number(n2.latitude), longitude: Number(n2.longitude) };
    const dist = Math.max(
      1,
      haversineDistanceMeters(p1.latitude, p1.longitude, p2.latitude, p2.longitude),
    );

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await saveNavigationEdgeAdmin({
        campusId,
        fromNodeId: n1.id,
        toNodeId: n2.id,
        edgeName: edgeName.trim() || `${n1.name} – ${n2.name}`,
        pathCoords: [p1, p2],
        distanceMeters: dist,
        directionality: edgeDirection,
        isPedestrianAccessible: true,
        isStepFree: edgeStepFree,
        isCovered: edgeCovered,
        surfaceType: edgeSurface,
        verificationStatus: canPublishOrVerify ? 'verified' : 'pending_review',
        publicationStatus: 'draft',
        actorId: user.id,
      });
      setEdgeName('');
      await loadGraph();
      setNotice('Connected pedestrian walkway edge.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create walkway edge.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleVerifyNode = async (n: NavigationNodeRow) => {
    if (!user || !canPublishOrVerify) return;
    setBusy(true);
    try {
      await saveNavigationNodeAdmin({
        id: n.id,
        campusId: n.campus_id,
        locationId: n.location_id,
        entranceId: n.entrance_id,
        nodeType: n.node_type,
        name: n.name,
        latitude: Number(n.latitude),
        longitude: Number(n.longitude),
        isStepFree: n.is_step_free,
        verificationStatus:
          n.verification_status === 'verified' ? 'pending_review' : 'verified',
        publicationStatus: n.publication_status,
        sourceCheckpointId: n.source_checkpoint_id,
        actorId: user.id,
      });
      await loadGraph();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update node verification.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleVerifyEdge = async (edge: NavigationEdgeRow) => {
    if (!user || !canPublishOrVerify) return;
    setBusy(true);
    try {
      const coords = parseLineStringGeoJson(edge.path_geojson);
      await saveNavigationEdgeAdmin({
        id: edge.id,
        campusId: edge.campus_id,
        fromNodeId: edge.from_node_id,
        toNodeId: edge.to_node_id,
        edgeName: edge.edge_name,
        pathCoords: coords,
        distanceMeters: Number(edge.distance_meters),
        directionality: edge.directionality,
        isPedestrianAccessible: edge.is_pedestrian_accessible,
        isStepFree: edge.is_step_free,
        isCovered: edge.is_covered,
        surfaceType: edge.surface_type,
        isClosed: edge.is_closed,
        verificationStatus:
          edge.verification_status === 'verified' ? 'pending_review' : 'verified',
        publicationStatus: edge.publication_status,
        sourceSegmentId: edge.source_segment_id,
        actorId: user.id,
      });
      await loadGraph();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update edge verification.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateClosure = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !campusId || !closureEdgeId || !closureReason.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await createRouteClosureAdmin({
        campusId,
        edgeId: closureEdgeId,
        reason: closureReason,
        actorId: user.id,
      });
      setClosureReason('');
      await loadGraph();
      setNotice('Temporary route closure activated; routing now bypasses this path.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create route closure.');
    } finally {
      setBusy(false);
    }
  };

  const handlePublishGraph = async (e: FormEvent) => {
    e.preventDefault();
    if (!campusId || !canPublishOrVerify) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const revId = await publishCampusNavigationGraphAdmin({
        campusId,
        revisionLabel: revisionLabel.trim() || `Graph Release ${new Date().toISOString().slice(0, 10)}`,
        summary:
          revisionSummary.trim() ||
          'Published verified pedestrian nodes and walkways for public campus wayfinding.',
      });
      setRevisionLabel('');
      setRevisionSummary('');
      await loadGraph();
      setNotice(`Published verified campus navigation graph (Revision ${revId.slice(0, 8)}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish navigation graph.');
    } finally {
      setBusy(false);
    }
  };

  const markers: MapMarkerItem[] = useMemo(
    () =>
      nodes.map((n) => ({
        id: n.id,
        name: `${n.name} (${n.publication_status})`,
        latitude: Number(n.latitude),
        longitude: Number(n.longitude),
        isSelected: n.id === selectedNodeId,
        kind: 'node',
      })),
    [nodes, selectedNodeId],
  );

  const polylines: MapPolylineItem[] = useMemo(
    () =>
      edges.map((e) => ({
        id: e.id,
        coords: parseLineStringGeoJson(e.path_geojson),
        color: e.is_closed
          ? '#ED2637'
          : e.publication_status === 'published'
            ? '#205A3E'
            : '#61736B',
        dashed: e.is_closed || e.publication_status !== 'published',
        weight: e.publication_status === 'published' ? 5 : 3,
        label: e.edge_name ?? 'Pedestrian path',
      })),
    [edges],
  );

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const splitEdgePreview = useMemo(() => {
    const edge = edges.find((e) => e.id === splitEdgeId);
    const node = nodes.find((n) => n.id === splitJunctionNodeId);
    if (!edge || !node) return null;
    if (edge.from_node_id === node.id || edge.to_node_id === node.id) {
      return {
        canSplit: false,
        reason: 'This node is already an endpoint of the selected walkway.',
        firstHalfCoords: [],
        secondHalfCoords: [],
        firstDistanceMeters: 0,
        secondDistanceMeters: 0,
        distanceToPolylineMeters: 0,
      };
    }
    const coords = parseLineStringGeoJson(edge.path_geojson);
    return splitPolylineAtJunction(
      coords,
      { latitude: Number(node.latitude), longitude: Number(node.longitude) },
      25,
    );
  }, [edges, nodes, splitEdgeId, splitJunctionNodeId]);

  const handleSplitSelectedEdge = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !splitEdgePreview?.canSplit) return;
    const edge = edges.find((item) => item.id === splitEdgeId);
    const node = nodes.find((item) => item.id === splitJunctionNodeId);
    if (!edge || !node) return;

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await splitNavigationEdgeAtJunctionAdmin({
        existingEdge: edge,
        junctionNode: node,
        firstHalfCoords: splitEdgePreview.firstHalfCoords,
        secondHalfCoords: splitEdgePreview.secondHalfCoords,
        firstDistanceMeters: splitEdgePreview.firstDistanceMeters,
        secondDistanceMeters: splitEdgePreview.secondDistanceMeters,
        actorId: user.id,
      });
      setSplitEdgeId('');
      setSplitJunctionNodeId('');
      await loadGraph();
      setNotice(
        `Split walkway "${edge.edge_name ?? edge.id}" at "${node.name}".`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to split walkway edge.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminLayout
      title="Pedestrian Navigation Graph & Closures"
      subtitle="Connect verified building entrances and walkway junctions, manage temporary closures, and publish map releases"
    >
      {error ? (
        <div
          role="alert"
          className="mb-4 rounded-[var(--radius-control)] border border-[#ED2637]/40 bg-[#FDECEE] p-3 text-xs text-[#ED2637]"
        >
          {error}
        </div>
      ) : null}

      {notice ? (
        <div className="mb-4 flex items-center gap-2 rounded-[var(--radius-control)] border border-[#39865F]/30 bg-[#E6EFE9] p-3 text-xs font-medium text-[#205A3E]">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Interactive Network Map */}
        <div className="lg:col-span-7 space-y-4">
          <CampusMapProviderCanvas
            verifiedCenter={verifiedCenter}
            defaultZoom={17}
            markers={markers}
            polylines={polylines}
            onSelectMarker={(id) => {
              setSelectedNodeId(id);
              if (!fromNodeId) setFromNodeId(id);
              else if (!toNodeId && id !== fromNodeId) setToNodeId(id);
            }}
            interactiveClickCoordinate
            onMapClickCoordinate={handleMapClickCoordinate}
            draftPin={draftPin}
            heightClassName="h-[420px] sm:h-[520px]"
          />

          <p className="text-xs text-[#61736B]">
            Legend: Solid green = published open walkway · Dashed grey = draft/unverified edge · Dashed red = closed path. Click map to set coordinates for a new node, or click two nodes to pre-fill edge endpoints.
          </p>
        </div>

        {/* Builder & Publishing Sidebar */}
        <div className="lg:col-span-5 space-y-4">
          {/* Publish Verified Campus Graph */}
          {canPublishOrVerify ? (
            <form
              onSubmit={handlePublishGraph}
              className="rounded-[var(--radius-card)] border border-[#205A3E]/30 bg-white p-4 shadow-[var(--shadow-card)] space-y-3"
            >
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-[#205A3E]" aria-hidden="true" />
                <h2 className="text-sm font-bold text-[#17231E]">
                  Publish Verified Campus Graph
                </h2>
              </div>
              <input
                type="text"
                value={revisionLabel}
                onChange={(e) => setRevisionLabel(e.target.value)}
                placeholder="Release label (e.g., Term 1 Verified Network)"
                className="min-h-[38px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
              />
              <input
                type="text"
                value={revisionSummary}
                onChange={(e) => setRevisionSummary(e.target.value)}
                placeholder="Summary of newly verified paths or closures"
                className="min-h-[38px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
              />
              <button
                type="submit"
                disabled={busy || !campusId}
                className="min-h-[40px] w-full rounded-[var(--radius-control)] bg-[#205A3E] px-4 text-xs font-semibold text-white hover:bg-[#184730] cursor-pointer"
              >
                Publish Verified Nodes &amp; Edges
              </button>
            </form>
          ) : null}

          {/* Add Node */}
          <form
            onSubmit={handleAddNode}
            className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 space-y-3"
          >
            <div className="flex items-center gap-2">
              <Plus className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-[#17231E]">Add Navigation Node</h2>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={nodeName}
                onChange={(e) => setNodeName(e.target.value)}
                placeholder="Node label (e.g., Central Quad Junction)"
                className="col-span-2 min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
              />
              <select
                value={nodeType}
                onChange={(e) => setNodeType(e.target.value as NavigationNodeType)}
                className="min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2 text-xs"
              >
                <option value="junction">Walkway Junction</option>
                <option value="building_entrance">Building Entrance</option>
                <option value="intersection">Pedestrian Intersection</option>
                <option value="gate">Campus Gate</option>
                <option value="landmark">Campus Landmark</option>
                <option value="crossing">Pedestrian Crossing</option>
              </select>
              <select
                value={nodeLocationId}
                onChange={(e) => setNodeLocationId(e.target.value)}
                className="min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2 text-xs"
              >
                <option value="">No linked building</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={nodeLat}
                onChange={(e) => setNodeLat(e.target.value)}
                placeholder="Latitude (click map)"
                className="min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs font-mono"
              />
              <input
                type="text"
                required
                value={nodeLng}
                onChange={(e) => setNodeLng(e.target.value)}
                placeholder="Longitude (click map)"
                className="min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[38px] w-full rounded-[var(--radius-control)] border border-[#205A3E] bg-[#E6EFE9] px-3 text-xs font-semibold text-[#205A3E] cursor-pointer"
            >
              Save Node
            </button>
          </form>

          {/* Connect Two Nodes */}
          <form
            onSubmit={handleConnectEdge}
            className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 space-y-3"
          >
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-[#17231E]">Connect Nodes into Edge</h2>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={fromNodeId}
                onChange={(e) => setFromNodeId(e.target.value)}
                className="min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2 text-xs"
              >
                <option value="">From node...</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </select>
              <select
                value={toNodeId}
                onChange={(e) => setToNodeId(e.target.value)}
                className="min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2 text-xs"
              >
                <option value="">To node...</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={edgeName}
                onChange={(e) => setEdgeName(e.target.value)}
                placeholder="Path label (e.g., Library North Walkway)"
                className="col-span-2 min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
              />
              <select
                value={edgeDirection}
                onChange={(e) => setEdgeDirection(e.target.value as EdgeDirectionality)}
                className="min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2 text-xs"
              >
                <option value="bidirectional">Two-way</option>
                <option value="forward_only">One-way forward</option>
              </select>
              <select
                value={edgeSurface}
                onChange={(e) => setEdgeSurface(e.target.value as PathSurfaceType)}
                className="min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2 text-xs"
              >
                <option value="paved">Paved</option>
                <option value="interlock">Interlock</option>
                <option value="concrete">Concrete</option>
                <option value="unpaved_earth">Unpaved / earth</option>
                <option value="gravel">Gravel</option>
                <option value="covered_walkway">Covered corridor</option>
                <option value="stairs">Stairs</option>
                <option value="ramp">Ramp</option>
                <option value="unknown">Unknown</option>
              </select>
            </div>
            <div className="flex gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={edgeStepFree}
                  onChange={(e) => setEdgeStepFree(e.target.checked)}
                />
                <span>Step-free</span>
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={edgeCovered}
                  onChange={(e) => setEdgeCovered(e.target.checked)}
                />
                <span>Covered</span>
              </label>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[38px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
            >
              Connect Walkway Edge
            </button>
          </form>

          {/* Split Walkway Edge at Junction Node */}
          <form
            onSubmit={handleSplitSelectedEdge}
            className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 space-y-3"
          >
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-[#205A3E]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-[#17231E]">
                Split Edge at Junction Node
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-2">
              <select
                value={splitEdgeId}
                onChange={(e) => setSplitEdgeId(e.target.value)}
                className="min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2 text-xs"
              >
                <option value="">Choose walkway edge to split...</option>
                {edges.map((edge) => (
                  <option key={edge.id} value={edge.id}>
                    {edge.edge_name ?? edge.id} ({Math.round(Number(edge.distance_meters))} m)
                  </option>
                ))}
              </select>
              <select
                value={splitJunctionNodeId}
                onChange={(e) => setSplitJunctionNodeId(e.target.value)}
                className="min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2 text-xs"
              >
                <option value="">Choose junction node (within 25 m)...</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </select>
            </div>
            {splitEdgePreview ? (
              <p
                className={`text-[11px] ${
                  splitEdgePreview.canSplit ? 'text-[#205A3E]' : 'text-[#92400E]'
                }`}
              >
                {splitEdgePreview.canSplit
                  ? `Ready to split (${splitEdgePreview.distanceToPolylineMeters} m from walkway): ${Math.round(splitEdgePreview.firstDistanceMeters)} m + ${Math.round(splitEdgePreview.secondDistanceMeters)} m`
                  : splitEdgePreview.reason}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={busy || !splitEdgePreview?.canSplit}
              className="min-h-[38px] w-full rounded-[var(--radius-control)] border border-[#205A3E] bg-[#E6EFE9] px-3 text-xs font-semibold text-[#205A3E] disabled:opacity-50 cursor-pointer"
            >
              Split Walkway Edge
            </button>
          </form>
        </div>
      </div>

      {/* Tabs: Edges / Nodes / Closures / Revisions */}
      <div className="mt-8 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white shadow-[var(--shadow-card)] overflow-hidden">
        <div className="flex flex-wrap border-b border-[#DCE5DF] bg-[#F3F7F4]">
          {(
            [
              ['edges', `Walkway Edges (${edges.length})`],
              ['nodes', `Graph Nodes (${nodes.length})`],
              ['closures', `Route Closures (${closures.length})`],
              ['revisions', `Published Revisions (${revisions.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`px-4 py-3 text-xs font-semibold cursor-pointer ${
                activeTab === key
                  ? 'border-b-2 border-[#205A3E] bg-white text-[#205A3E]'
                  : 'text-[#43554D] hover:text-[#17231E]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="p-4">
          {loading ? (
            <p className="text-sm text-[#61736B]">Loading navigation graph data...</p>
          ) : activeTab === 'edges' ? (
            edges.length === 0 ? (
              <p className="text-sm text-[#61736B]">
                No walkway edges in the graph yet. Review a field survey or connect two nodes above.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#DCE5DF] text-[#43554D]">
                    <tr>
                      <th className="py-2 pr-3">Path</th>
                      <th className="py-2 pr-3">From → To</th>
                      <th className="py-2 pr-3">Distance</th>
                      <th className="py-2 pr-3">Attributes</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE5DF]">
                    {edges.map((e) => (
                      <tr key={e.id}>
                        <td className="py-2.5 pr-3 font-semibold text-[#17231E]">
                          {e.edge_name ?? 'Unnamed path'}
                        </td>
                        <td className="py-2.5 pr-3 text-[#43554D]">
                          {nodeMap.get(e.from_node_id)?.name ?? '?'} →{' '}
                          {nodeMap.get(e.to_node_id)?.name ?? '?'}
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums">
                          {Math.round(Number(e.distance_meters))} m
                        </td>
                        <td className="py-2.5 pr-3 text-[#61736B]">
                          {e.directionality === 'forward_only' ? 'One-way' : 'Two-way'} ·{' '}
                          {e.surface_type}
                          {e.is_step_free ? ' · Step-free' : ''}
                          {e.is_closed ? ' · CLOSED' : ''}
                        </td>
                        <td className="py-2.5 pr-3">
                          {e.verification_status} / {e.publication_status}
                        </td>
                        <td className="py-2.5 text-right">
                          {canPublishOrVerify ? (
                            <button
                              type="button"
                              onClick={() => void handleToggleVerifyEdge(e)}
                              className="rounded border border-[#C3D2C8] px-2.5 py-1 font-medium text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
                            >
                              {e.verification_status === 'verified' ? 'Unverify' : 'Verify'}
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : activeTab === 'nodes' ? (
            nodes.length === 0 ? (
              <p className="text-sm text-[#61736B]">No navigation nodes created yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#DCE5DF] text-[#43554D]">
                    <tr>
                      <th className="py-2 pr-3">Node</th>
                      <th className="py-2 pr-3">Type</th>
                      <th className="py-2 pr-3">Coordinates</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Verify</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE5DF]">
                    {nodes.map((n) => (
                      <tr key={n.id}>
                        <td className="py-2.5 pr-3 font-semibold text-[#17231E]">{n.name}</td>
                        <td className="py-2.5 pr-3">{n.node_type}</td>
                        <td className="py-2.5 pr-3 font-mono">
                          {Number(n.latitude).toFixed(6)}, {Number(n.longitude).toFixed(6)}
                        </td>
                        <td className="py-2.5 pr-3">
                          {n.verification_status} / {n.publication_status}
                        </td>
                        <td className="py-2.5 text-right">
                          {canPublishOrVerify ? (
                            <button
                              type="button"
                              onClick={() => void handleToggleVerifyNode(n)}
                              className="rounded border border-[#C3D2C8] px-2.5 py-1 font-medium text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
                            >
                              {n.verification_status === 'verified' ? 'Unverify' : 'Verify'}
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : activeTab === 'closures' ? (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateClosure}
                className="flex flex-col gap-2.5 rounded-lg border border-[#DCE5DF] bg-[#F3F7F4] p-3.5 sm:flex-row"
              >
                <select
                  required
                  value={closureEdgeId}
                  onChange={(e) => setClosureEdgeId(e.target.value)}
                  className="min-h-[38px] flex-1 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-2.5 text-xs"
                >
                  <option value="">Select walkway to close temporarily...</option>
                  {edges
                    .filter((e) => !e.is_closed)
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.edge_name ?? e.id}
                      </option>
                    ))}
                </select>
                <input
                  type="text"
                  required
                  value={closureReason}
                  onChange={(e) => setClosureReason(e.target.value)}
                  placeholder="Reason (e.g., drainage works / seasonal flooding)"
                  className="min-h-[38px] flex-1 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-[var(--radius-control)] bg-[#ED2637] px-4 text-xs font-semibold text-white cursor-pointer"
                >
                  <Ban className="h-3.5 w-3.5" />
                  <span>Close Path</span>
                </button>
              </form>

              {closures.length === 0 ? (
                <p className="text-sm text-[#61736B]">No route closures logged.</p>
              ) : (
                <ul className="divide-y divide-[#DCE5DF] text-xs">
                  {closures.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div>
                        <p className="font-semibold text-[#17231E]">{c.reason}</p>
                        <p className="text-[#61736B]">
                          {c.is_active ? 'Active Closure' : 'Reopened'} ·{' '}
                          {new Date(c.created_at).toLocaleString()}
                        </p>
                      </div>
                      {c.is_active ? (
                        <button
                          type="button"
                          onClick={() =>
                            void reopenRouteClosureAdmin(c.id, c.edge_id)
                              .then(loadGraph)
                              .catch((err: unknown) =>
                                setError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Could not reopen closed path.',
                                ),
                              )
                          }
                          className="inline-flex items-center gap-1 rounded border border-[#205A3E] bg-[#E6EFE9] px-3 py-1 font-semibold text-[#205A3E] cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Reopen Path</span>
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : revisions.length === 0 ? (
            <p className="text-sm text-[#61736B]">No map revisions published yet.</p>
          ) : (
            <ul className="divide-y divide-[#DCE5DF] text-xs">
              {revisions.map((r) => {
                const meta =
                  r.snapshot_meta && typeof r.snapshot_meta === 'object' && !Array.isArray(r.snapshot_meta)
                    ? (r.snapshot_meta as Record<string, unknown>)
                    : {};
                const nodeCount = Number(meta.published_nodes ?? 0);
                const edgeCount = Number(meta.published_open_edges ?? 0);
                return (
                  <li key={r.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-[#17231E]">{r.revision_label}</p>
                      <p className="text-[#43554D]">{r.summary}</p>
                    </div>
                    <div className="text-right text-[#61736B] tabular-nums shrink-0">
                      <p>
                        {nodeCount} nodes · {edgeCount} open paths
                      </p>
                      <p>{new Date(r.published_at).toLocaleString()}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}
