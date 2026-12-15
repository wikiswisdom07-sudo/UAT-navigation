import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Eye, GitCommit, Scissors } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { CampusMapProviderCanvas } from '../../components/map/CampusMapProviderCanvas';
import type { MapMarkerItem, MapPolylineItem } from '../../components/map/LeafletMapCanvas';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  calculatePolylineDistanceMeters,
  type LatLngPoint,
} from '../../lib/geospatial/geometry';
import {
  buildProcessedGeometryFromPoints,
  type EvaluatedTrackPoint,
} from '../../lib/geospatial/gpsQuality';
import {
  createOrUpdateSurveySegmentAdmin,
  fetchSurveySessionDetailAdmin,
  saveNavigationEdgeAdmin,
  saveNavigationNodeAdmin,
  toggleTrackPointExclusionAdmin,
  updateSurveySessionAdmin,
  type CheckpointRow,
  type SurveySegmentRow,
  type SurveySessionRow,
  type TrackPointRow,
} from '../../lib/services/fieldSurveyService';
import { fetchAdminReferenceData } from '../../lib/services/adminDataService';
import type { EdgeDirectionality, PathSurfaceType } from '../../lib/supabase/schema.types';

function toEvaluatedList(rows: TrackPointRow[]): EvaluatedTrackPoint[] {
  return rows.map((pt) => ({
    clientPointId: pt.client_point_id,
    sequenceNumber: pt.sequence_number,
    latitude: Number(pt.latitude),
    longitude: Number(pt.longitude),
    accuracyMeters: Number(pt.accuracy_meters),
    altitudeMeters: pt.altitude_meters !== null ? Number(pt.altitude_meters) : null,
    speedMps: pt.speed_mps !== null ? Number(pt.speed_mps) : null,
    headingDegrees: pt.heading_degrees !== null ? Number(pt.heading_degrees) : null,
    qualityClass: pt.quality_class,
    isExcluded: pt.is_excluded,
    isGapMarker: pt.is_gap_marker,
    flagReason: pt.flag_reason,
    syncStatus: 'synced',
    distanceFromPreviousMeters: 0,
    recordedAtIso: pt.recorded_at,
  }));
}

export function AdminSurveyReviewPage() {
  const { id: sessionId } = useParams<{ id: string }>();
  const { user, membership } = useAdminAuth();
  const canVerify =
    membership?.role === 'reviewer' || membership?.role === 'super_admin';

  const [session, setSession] = useState<SurveySessionRow | null>(null);
  const [points, setPoints] = useState<TrackPointRow[]>([]);
  const [checkpoints, setCheckpoints] = useState<CheckpointRow[]>([]);
  const [segments, setSegments] = useState<SurveySegmentRow[]>([]);
  const [verifiedCenter, setVerifiedCenter] = useState<{ lat: number; lng: number } | null>(null);

  const [showRawTrack, setShowRawTrack] = useState(true);
  const [showProcessedTrack, setShowProcessedTrack] = useState(true);
  const [trimStartCount, setTrimStartCount] = useState(0);
  const [trimEndCount, setTrimEndCount] = useState(0);

  const [segmentName, setSegmentName] = useState('');
  const [directionality, setDirectionality] = useState<EdgeDirectionality>('bidirectional');
  const [surfaceType, setSurfaceType] = useState<PathSurfaceType>('paved');
  const [isStepFree, setIsStepFree] = useState(true);
  const [isCovered, setIsCovered] = useState(false);
  const [reviewNotes, setReviewNotes] = useState('');

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (!sessionId) return;
    setLoading(true);
    setError(null);
    try {
      const [data, refData] = await Promise.all([
        fetchSurveySessionDetailAdmin(sessionId),
        fetchAdminReferenceData(),
      ]);
      const campus = refData.campuses[0] ?? null;
      if (campus && campus.center_lat !== null && campus.center_lng !== null) {
        setVerifiedCenter({ lat: campus.center_lat, lng: campus.center_lng });
      }
      setSession(data.session);
      setPoints(data.points);
      setCheckpoints(data.checkpoints);
      setSegments(data.segments);
      if (data.segments[0]) {
        setSegmentName(data.segments[0].segment_name);
        setReviewNotes(data.segments[0].review_notes ?? '');
      } else if (data.session) {
        setSegmentName(data.session.survey_name);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load survey details.');
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const trimmedEvaluatedPoints = useMemo(() => {
    const evalList = toEvaluatedList(points);
    const startIdx = Math.min(trimStartCount, Math.max(0, evalList.length - 2));
    const endIdx = Math.max(startIdx + 2, evalList.length - trimEndCount);
    return evalList.slice(startIdx, endIdx);
  }, [points, trimStartCount, trimEndCount]);

  const geometryPreview = useMemo(
    () => buildProcessedGeometryFromPoints(trimmedEvaluatedPoints, 1.5),
    [trimmedEvaluatedPoints],
  );

  const handleTogglePoint = async (pt: TrackPointRow) => {
    setError(null);
    try {
      await toggleTrackPointExclusionAdmin(pt.id, !pt.is_excluded);
      setPoints((prev) =>
        prev.map((row) =>
          row.id === pt.id ? { ...row, is_excluded: !row.is_excluded } : row,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update point status.');
    }
  };

  const handleSaveProcessedSegment = async () => {
    if (!session || !user) return;
    if (geometryPreview.processedCoords.length < 2) {
      setError('At least two non-excluded points are required to save a processed segment.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      const saved = await createOrUpdateSurveySegmentAdmin({
        id: segments[0]?.id,
        sessionId: session.id,
        startCheckpointId: checkpoints[0]?.id ?? null,
        endCheckpointId:
          checkpoints.length > 1 ? checkpoints[checkpoints.length - 1].id : null,
        segmentName: segmentName.trim() || session.survey_name,
        rawCoords: geometryPreview.rawCoords,
        processedCoords: geometryPreview.processedCoords,
        distanceMeters: geometryPreview.distanceMeters,
        qualityInfo: {
          totalPoints: points.length,
          excludedPoints: geometryPreview.excludedCount,
          trimmedStart: trimStartCount,
          trimmedEnd: trimEndCount,
        },
        verificationStatus: 'pending_review',
        reviewedBy: user.id,
        reviewNotes: reviewNotes || null,
      });
      setSegments([saved]);
      setNotice('Saved cleaned segment geometry for review.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save processed segment.');
    } finally {
      setBusy(false);
    }
  };

  const handlePromoteToVerifiedGraph = async () => {
    if (!session || !user || !canVerify) return;
    if (geometryPreview.processedCoords.length < 2) {
      setError('At least two processed coordinates are required before promoting to the graph.');
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      const startCoord = geometryPreview.processedCoords[0];
      const endCoord =
        geometryPreview.processedCoords[geometryPreview.processedCoords.length - 1];
      const startCp = checkpoints[0] ?? null;
      const endCp =
        checkpoints.length > 1 ? checkpoints[checkpoints.length - 1] : null;

      const startNode = await saveNavigationNodeAdmin({
        campusId: session.campus_id,
        locationId: startCp?.location_id ?? session.starting_location_id ?? null,
        entranceId: startCp?.entrance_id ?? null,
        nodeType: startCp?.location_id ? 'building_entrance' : 'junction',
        name: startCp?.label ?? `${segmentName || session.survey_name} Start`,
        latitude: startCp ? Number(startCp.latitude) : startCoord.latitude,
        longitude: startCp ? Number(startCp.longitude) : startCoord.longitude,
        isStepFree,
        verificationStatus: 'verified',
        publicationStatus: 'draft',
        sourceCheckpointId: startCp?.id ?? null,
        actorId: user.id,
      });

      const endNode = await saveNavigationNodeAdmin({
        campusId: session.campus_id,
        locationId: endCp?.location_id ?? null,
        entranceId: endCp?.entrance_id ?? null,
        nodeType: endCp?.location_id ? 'building_entrance' : 'junction',
        name: endCp?.label ?? `${segmentName || session.survey_name} End`,
        latitude: endCp ? Number(endCp.latitude) : endCoord.latitude,
        longitude: endCp ? Number(endCp.longitude) : endCoord.longitude,
        isStepFree,
        verificationStatus: 'verified',
        publicationStatus: 'draft',
        sourceCheckpointId: endCp?.id ?? null,
        actorId: user.id,
      });

      // Snap endpoints directly to verified node positions so DB 25m endpoint check passes cleanly
      const snappedPath: LatLngPoint[] = [
        { latitude: Number(startNode.latitude), longitude: Number(startNode.longitude) },
        ...geometryPreview.processedCoords.slice(1, -1),
        { latitude: Number(endNode.latitude), longitude: Number(endNode.longitude) },
      ];
      const finalDist = calculatePolylineDistanceMeters(snappedPath);

      const savedSegment = await createOrUpdateSurveySegmentAdmin({
        id: segments[0]?.id,
        sessionId: session.id,
        startCheckpointId: startCp?.id ?? null,
        endCheckpointId: endCp?.id ?? null,
        segmentName: segmentName.trim() || session.survey_name,
        rawCoords: geometryPreview.rawCoords,
        processedCoords: snappedPath,
        distanceMeters: finalDist,
        verificationStatus: 'verified',
        reviewedBy: user.id,
        reviewNotes: reviewNotes || 'Verified and promoted to navigation graph.',
      });

      await saveNavigationEdgeAdmin({
        campusId: session.campus_id,
        fromNodeId: startNode.id,
        toNodeId: endNode.id,
        edgeName: segmentName.trim() || session.survey_name,
        pathCoords: snappedPath,
        distanceMeters: finalDist,
        directionality,
        isPedestrianAccessible: true,
        isStepFree,
        isCovered,
        surfaceType,
        isClosed: false,
        verificationStatus: 'verified',
        publicationStatus: 'draft',
        sourceSegmentId: savedSegment.id,
        actorId: user.id,
      });

      await updateSurveySessionAdmin(session.id, {
        session_status: 'verified',
        review_status: 'verified',
      });

      await loadDetail();
      setNotice(
        'Verified pedestrian nodes and edge added to the campus graph (draft). Open Routes & Graph to publish to the public map.',
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to promote segment to navigation graph.',
      );
    } finally {
      setBusy(false);
    }
  };

  const markers: MapMarkerItem[] = useMemo(
    () =>
      checkpoints.map((cp) => ({
        id: cp.id,
        name: cp.label,
        subtitle: cp.checkpoint_type,
        latitude: Number(cp.latitude),
        longitude: Number(cp.longitude),
        kind:
          cp.checkpoint_type === 'pedestrian_intersection' ||
          cp.checkpoint_type === 'road_junction'
            ? 'junction'
            : 'checkpoint',
      })),
    [checkpoints],
  );

  const polylines: MapPolylineItem[] = useMemo(() => {
    const list: MapPolylineItem[] = [];
    if (showRawTrack && geometryPreview.rawCoords.length >= 2) {
      list.push({
        id: 'raw-track',
        coords: geometryPreview.rawCoords,
        color: '#61736B',
        dashed: true,
        weight: 3,
        label: 'Raw GPS track (immutable record)',
      });
    }
    if (showProcessedTrack && geometryPreview.processedCoords.length >= 2) {
      list.push({
        id: 'processed-track',
        coords: geometryPreview.processedCoords,
        color: '#205A3E',
        weight: 5,
        label: 'Cleaned pedestrian path',
      });
    }
    return list;
  }, [showRawTrack, showProcessedTrack, geometryPreview]);

  return (
    <AdminLayout
      title={session ? `Review: ${session.survey_name}` : 'Survey Review'}
      subtitle="Inspect raw GPS points against processed geometry, trim noise, and promote verified paths"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/admin-nav/field-mapping/history"
          className="text-xs font-semibold text-[#205A3E] hover:underline"
        >
          ← Back to Survey History
        </Link>
        <Link
          to="/admin-nav/routes"
          className="text-xs font-semibold text-[#205A3E] hover:underline"
        >
          Open Navigation Graph →
        </Link>
      </div>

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

      {loading ? (
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8 text-sm text-[#61736B]">
          Loading survey points and checkpoints...
        </div>
      ) : !session ? (
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8 text-sm text-[#61736B]">
          Survey session not found.
        </div>
      ) : (
        <div className="space-y-6">
          {/* Map Comparison + Editing Controls */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white px-4 py-2.5 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#17231E]">
                  <Eye className="h-3.5 w-3.5 text-[#39865F]" />
                  <span>Overlay Layers:</span>
                </span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showRawTrack}
                    onChange={(e) => setShowRawTrack(e.target.checked)}
                  />
                  <span>Raw GPS (dashed grey)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showProcessedTrack}
                    onChange={(e) => setShowProcessedTrack(e.target.checked)}
                  />
                  <span>Cleaned Path (solid green)</span>
                </label>
              </div>

              <CampusMapProviderCanvas
                verifiedCenter={verifiedCenter}
                defaultZoom={17}
                markers={markers}
                polylines={polylines}
                fitCoords={
                  geometryPreview.rawCoords.length >= 2
                    ? geometryPreview.rawCoords
                    : null
                }
                heightClassName="h-[420px] sm:h-[500px]"
              />
            </div>

            <div className="lg:col-span-5 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] space-y-4">
              <h2 className="text-base font-bold text-[#17231E]">
                Segment Cleanup &amp; Graph Promotion
              </h2>

              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded bg-[#F3F7F4] p-2.5">
                  <p className="text-[#61736B]">Cleaned Dist.</p>
                  <p className="mt-0.5 text-base font-bold tabular-nums text-[#17231E]">
                    {Math.round(geometryPreview.distanceMeters)} m
                  </p>
                </div>
                <div className="rounded bg-[#F3F7F4] p-2.5">
                  <p className="text-[#61736B]">Raw Pts</p>
                  <p className="mt-0.5 text-base font-bold tabular-nums text-[#17231E]">
                    {points.length}
                  </p>
                </div>
                <div className="rounded bg-[#F3F7F4] p-2.5">
                  <p className="text-[#61736B]">Simplified</p>
                  <p className="mt-0.5 text-base font-bold tabular-nums text-[#17231E]">
                    {geometryPreview.processedCoords.length}
                  </p>
                </div>
              </div>

              {/* Trim Start / End */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="flex items-center gap-1 text-xs font-semibold text-[#17231E]">
                    <Scissors className="h-3.5 w-3.5 text-[#39865F]" />
                    <span>Trim Start Pts</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={Math.max(0, points.length - 3)}
                    value={trimStartCount}
                    onChange={(e) => setTrimStartCount(Math.max(0, Number(e.target.value) || 0))}
                    className="mt-1 min-h-[38px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 text-xs font-semibold text-[#17231E]">
                    <Scissors className="h-3.5 w-3.5 text-[#39865F]" />
                    <span>Trim End Pts</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={Math.max(0, points.length - 3)}
                    value={trimEndCount}
                    onChange={(e) => setTrimEndCount(Math.max(0, Number(e.target.value) || 0))}
                    className="mt-1 min-h-[38px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Walkway / Segment Name
                </label>
                <input
                  type="text"
                  value={segmentName}
                  onChange={(e) => setSegmentName(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#17231E]">
                    Directionality
                  </label>
                  <select
                    value={directionality}
                    onChange={(e) => setDirectionality(e.target.value as EdgeDirectionality)}
                    className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-2.5 text-xs"
                  >
                    <option value="bidirectional">Two-way pedestrian</option>
                    <option value="forward_only">One-way forward</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#17231E]">
                    Surface Type
                  </label>
                  <select
                    value={surfaceType}
                    onChange={(e) => setSurfaceType(e.target.value as PathSurfaceType)}
                    className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-2.5 text-xs"
                  >
                    <option value="paved">Paved walkway</option>
                    <option value="interlock">Interlock / tiles</option>
                    <option value="concrete">Concrete</option>
                    <option value="unpaved_earth">Unpaved / laterite</option>
                    <option value="gravel">Gravel footpath</option>
                    <option value="covered_walkway">Covered corridor</option>
                    <option value="stairs">Stairs / stepped</option>
                    <option value="ramp">Accessible ramp</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-4 text-xs">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={isStepFree}
                    onChange={(e) => setIsStepFree(e.target.checked)}
                  />
                  <span>Step-free / wheelchair accessible</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={isCovered}
                    onChange={(e) => setIsCovered(e.target.checked)}
                  />
                  <span>Shaded / covered path</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Review Notes
                </label>
                <textarea
                  rows={2}
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  className="mt-1 w-full rounded-[var(--radius-control)] border border-[#C3D2C8] p-2.5 text-xs"
                />
              </div>

              <div className="flex flex-col gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveProcessedSegment()}
                  className="min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-4 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
                >
                  Save Processed Segment Draft
                </button>

                {canVerify ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePromoteToVerifiedGraph()}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-4 text-xs font-semibold text-white hover:bg-[#184730] cursor-pointer"
                  >
                    <GitCommit className="h-4 w-4" aria-hidden="true" />
                    <span>Verify &amp; Add to Campus Navigation Graph</span>
                  </button>
                ) : (
                  <p className="text-xs text-[#61736B]">
                    Reviewer or Super Administrator role required to promote verified paths to the navigation graph.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Raw GPS Point Inspector Table */}
          <section className="overflow-hidden rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white shadow-[var(--shadow-card)]">
            <div className="border-b border-[#DCE5DF] px-5 py-3.5">
              <h2 className="text-sm font-bold text-[#17231E]">
                Recorded GPS Track Points ({points.length})
              </h2>
              <p className="text-xs text-[#61736B]">
                Raw coordinates remain preserved; exclude noisy or drifted points before saving the processed walkway.
              </p>
            </div>
            <div className="max-h-[340px] overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-[#DCE5DF] bg-[#F3F7F4] font-semibold text-[#43554D]">
                  <tr>
                    <th className="px-4 py-2.5">#</th>
                    <th className="px-4 py-2.5">Coordinates</th>
                    <th className="px-4 py-2.5">Accuracy</th>
                    <th className="px-4 py-2.5">Quality / Flag</th>
                    <th className="px-4 py-2.5 text-right">Include</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE5DF]">
                  {points.map((pt) => (
                    <tr
                      key={pt.id}
                      className={pt.is_excluded ? 'bg-[#FDECEE]/45 text-[#61736B]' : ''}
                    >
                      <td className="px-4 py-2 tabular-nums">{pt.sequence_number}</td>
                      <td className="px-4 py-2 font-mono">
                        {Number(pt.latitude).toFixed(6)}, {Number(pt.longitude).toFixed(6)}
                      </td>
                      <td className="px-4 py-2 tabular-nums">
                        ±{Math.round(Number(pt.accuracy_meters))} m
                      </td>
                      <td className="px-4 py-2">
                        {pt.quality_class}
                        {pt.flag_reason ? ` · ${pt.flag_reason}` : ''}
                        {pt.is_gap_marker ? ' · GAP' : ''}
                      </td>
                      <td className="px-4 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => void handleTogglePoint(pt)}
                          className={`rounded px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                            pt.is_excluded
                              ? 'border border-[#ED2637]/40 bg-white text-[#ED2637]'
                              : 'border border-[#39865F]/40 bg-[#E6EFE9] text-[#205A3E]'
                          }`}
                        >
                          {pt.is_excluded ? 'Excluded (Restore)' : 'Included (Exclude)'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </AdminLayout>
  );
}
