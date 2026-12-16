import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Compass,
  Edit3,
  Eye,
  GitCommit,
  MapPin,
  Scissors,
} from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { CampusMapProviderCanvas } from '../../components/map/CampusMapProviderCanvas';
import type { MapMarkerItem, MapPolylineItem } from '../../components/map/LeafletMapCanvas';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  calculatePolylineDistanceMeters,
  parseLineStringGeoJson,
  type LatLngPoint,
} from '../../lib/geospatial/geometry';
import {
  buildProcessedGeometryFromPoints,
  type EvaluatedTrackPoint,
} from '../../lib/geospatial/gpsQuality';
import {
  prepareProposedSegmentsFromSession,
  splitPolylineAtJunction,
} from '../../lib/geospatial/guidedRouteBuilder';
import {
  fetchAllPhotosAdmin,
  fetchAdminReferenceData,
  publishCampusPhotoAdmin,
  saveLocationAdmin,
} from '../../lib/services/adminDataService';
import {
  createOrUpdateSurveySegmentAdmin,
  fetchNavigationGraphAdmin,
  fetchSurveySessionDetailAdmin,
  publishCampusNavigationGraphAdmin,
  saveNavigationEdgeAdmin,
  saveNavigationNodeAdmin,
  splitNavigationEdgeAtJunctionAdmin,
  toggleTrackPointExclusionAdmin,
  updateSurveySessionAdmin,
  type CheckpointRow,
  type NavigationEdgeRow,
  type NavigationNodeRow,
  type SurveySegmentRow,
  type SurveySessionRow,
  type TrackPointRow,
} from '../../lib/services/fieldSurveyService';
import type { Database, EdgeDirectionality, PathSurfaceType } from '../../lib/supabase/schema.types';

type LocationRow = Database['public']['Tables']['campus_locations']['Row'];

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
  const [existingNodes, setExistingNodes] = useState<NavigationNodeRow[]>([]);
  const [existingEdges, setExistingEdges] = useState<NavigationEdgeRow[]>([]);
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [photoLocationIds, setPhotoLocationIds] = useState<Set<string>>(new Set());
  const [verifiedCenter, setVerifiedCenter] = useState<{ lat: number; lng: number } | null>(null);

  // Reviewer junction confirmation toggles (segmentIndex -> { useStart, useEnd })
  const [confirmedJunctions, setConfirmedJunctions] = useState<
    Record<number, { useStart?: boolean; useEnd?: boolean }>
  >({});

  const [showRawTrack, setShowRawTrack] = useState(false);
  const [showProcessedTrack, setShowProcessedTrack] = useState(true);
  const [trimStartCount, setTrimStartCount] = useState(0);
  const [trimEndCount, setTrimEndCount] = useState(0);

  const [directionality, setDirectionality] = useState<EdgeDirectionality>('bidirectional');
  const [surfaceType, setSurfaceType] = useState<PathSurfaceType>('paved');
  const [isStepFree, setIsStepFree] = useState(true);
  const [isCovered, setIsCovered] = useState(false);
  const [reviewNotes, setReviewNotes] = useState('');

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [publishedSuccess, setPublishedSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (!sessionId) return;
    setLoading(true);
    setError(null);
    try {
      const [data, refData, graphData, allPhotos] = await Promise.all([
        fetchSurveySessionDetailAdmin(sessionId),
        fetchAdminReferenceData(),
        fetchNavigationGraphAdmin(),
        fetchAllPhotosAdmin(),
      ]);
      const campus = refData.campuses[0] ?? null;
      if (campus && campus.center_lat !== null && campus.center_lng !== null) {
        setVerifiedCenter({ lat: campus.center_lat, lng: campus.center_lng });
      }
      setLocations(refData.locations);
      setExistingNodes(graphData.nodes);
      setExistingEdges(graphData.edges ?? []);
      setPhotoLocationIds(new Set(allPhotos.map((p) => p.location_id)));
      setSession(data.session);
      setPoints(data.points);
      setCheckpoints(data.checkpoints);
      setSegments(data.segments);
      if (data.segments[0]?.review_notes) {
        setReviewNotes(data.segments[0].review_notes);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load mapping walk details.');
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

  const guidedPreparation = useMemo(() => {
    if (!session) return null;
    return prepareProposedSegmentsFromSession({
      surveyName: session.survey_name,
      points: trimmedEvaluatedPoints,
      checkpoints,
      existingNodes,
    });
  }, [session, trimmedEvaluatedPoints, checkpoints, existingNodes]);

  const fullTrackGeometry = useMemo(
    () => buildProcessedGeometryFromPoints(trimmedEvaluatedPoints, 1.5),
    [trimmedEvaluatedPoints],
  );

  // Detect checkpoints along existing published/draft walkways that could split an edge cleanly
  const junctionSplitCandidates = useMemo(() => {
    const candidates: Array<{
      checkpoint: CheckpointRow;
      edge: NavigationEdgeRow;
      splitPreview: ReturnType<typeof splitPolylineAtJunction>;
    }> = [];
    if (checkpoints.length === 0 || existingEdges.length === 0) return candidates;

    for (const cp of checkpoints) {
      const cpCoord: LatLngPoint = {
        latitude: Number(cp.latitude),
        longitude: Number(cp.longitude),
      };
      for (const edge of existingEdges) {
        if (edge.is_closed) continue;
        const coords = parseLineStringGeoJson(edge.path_geojson);
        const splitPreview = splitPolylineAtJunction(coords, cpCoord, 25);
        if (splitPreview.canSplit) {
          candidates.push({ checkpoint: cp, edge, splitPreview });
          break;
        }
      }
    }
    return candidates;
  }, [checkpoints, existingEdges]);

  const handleSplitEdgeAtCheckpoint = async (candidate: {
    checkpoint: CheckpointRow;
    edge: NavigationEdgeRow;
    splitPreview: ReturnType<typeof splitPolylineAtJunction>;
  }) => {
    if (!session || !user || !canVerify || !candidate.splitPreview.canSplit) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const cp = candidate.checkpoint;
      const existingMatch = existingNodes.find((n) => n.source_checkpoint_id === cp.id);
      const junctionNode =
        existingMatch ??
        (await saveNavigationNodeAdmin({
          campusId: session.campus_id,
          locationId: cp.location_id ?? null,
          entranceId: cp.entrance_id ?? null,
          nodeType: cp.location_id ? 'building_entrance' : 'junction',
          name: cp.label,
          latitude: Number(cp.latitude),
          longitude: Number(cp.longitude),
          isStepFree,
          verificationStatus: 'verified',
          publicationStatus: candidate.edge.publication_status,
          sourceCheckpointId: cp.id,
          actorId: user.id,
        }));

      await splitNavigationEdgeAtJunctionAdmin({
        existingEdge: candidate.edge,
        junctionNode,
        firstHalfCoords: candidate.splitPreview.firstHalfCoords,
        secondHalfCoords: candidate.splitPreview.secondHalfCoords,
        firstDistanceMeters: candidate.splitPreview.firstDistanceMeters,
        secondDistanceMeters: candidate.splitPreview.secondDistanceMeters,
        actorId: user.id,
      });

      await loadDetail();
      setNotice(
        `Split "${candidate.edge.edge_name ?? 'walkway'}" at junction "${cp.label}".`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not split existing path at junction.',
      );
    } finally {
      setBusy(false);
    }
  };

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

  const handleSaveForLater = async () => {
    if (!session || !guidedPreparation) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      for (const seg of guidedPreparation.segments) {
        if (seg.processedCoords.length < 2) continue;
        const matchingExisting = segments[seg.segmentIndex];
        await createOrUpdateSurveySegmentAdmin({
          id: matchingExisting?.id,
          sessionId: session.id,
          startCheckpointId: seg.startCheckpoint?.id ?? null,
          endCheckpointId: seg.endCheckpoint?.id ?? null,
          segmentName: seg.segmentName,
          rawCoords: seg.rawCoords,
          processedCoords: seg.processedCoords,
          distanceMeters: seg.distanceMeters,
          qualityInfo: {
            segmentIndex: seg.segmentIndex,
            totalPoints: seg.pointCount,
            excludedPoints: seg.excludedPointCount,
            gapCount: seg.gapCount,
            issues: seg.issueMessages,
          },
          verificationStatus: 'pending_review',
          reviewedBy: user?.id ?? null,
          reviewNotes: reviewNotes || null,
        });
      }
      await updateSurveySessionAdmin(session.id, {
        session_status: 'awaiting_review',
        review_status: 'pending_review',
      });
      await loadDetail();
      setNotice('Saved this mapping walk for later review.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save changes.');
    } finally {
      setBusy(false);
    }
  };

  // Stage 6 & 7: Approve & Publish Campus Map (blocks segments with GPS gaps)
  const handleApproveAndPublish = async () => {
    if (!session || !user || !canVerify || !guidedPreparation) return;
    const validSegments = guidedPreparation.segments.filter(
      (s) => s.eligibleForPublication && s.processedCoords.length >= 2,
    );
    const blockedSegments = guidedPreparation.segments.filter(
      (s) => !s.eligibleForPublication,
    );

    if (validSegments.length === 0) {
      setError(
        blockedSegments.length > 0
          ? 'Automatic publishing is blocked because every section in this walk has a GPS signal gap or too few clear points. Record the missing section cleanly outdoors before publishing.'
          : 'This walk does not have enough clear GPS points to publish a walking path yet. Try recording the walk outdoors again.',
      );
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      // Save blocked segments as pending_review only without generating synthetic navigation edges
      for (const blocked of blockedSegments) {
        if (blocked.processedCoords.length < 2) continue;
        const existingSeg = segments[blocked.segmentIndex];
        await createOrUpdateSurveySegmentAdmin({
          id: existingSeg?.id,
          sessionId: session.id,
          startCheckpointId: blocked.startCheckpoint?.id ?? null,
          endCheckpointId: blocked.endCheckpoint?.id ?? null,
          segmentName: blocked.segmentName,
          rawCoords: blocked.rawCoords,
          processedCoords: blocked.processedCoords,
          distanceMeters: blocked.distanceMeters,
          qualityInfo: {
            segmentIndex: blocked.segmentIndex,
            totalPoints: blocked.pointCount,
            excludedPoints: blocked.excludedPointCount,
            gapCount: blocked.gapCount,
            issues: blocked.issueMessages,
          },
          verificationStatus: 'pending_review',
          reviewedBy: user.id,
          reviewNotes: 'Held back from publication due to GPS gap — record missing section cleanly.',
        });
      }

      // Cache saved nodes per checkpoint ID so consecutive legs share exact node IDs cleanly
      const nodeByCheckpointId = new Map<string, NavigationNodeRow>();

      const resolveEndpointNode = async (
        cp: CheckpointRow | null,
        fallbackCoord: LatLngPoint,
        fallbackLabel: string,
        suggestedExistingNodeId: string | null,
        useExistingSuggested: boolean,
      ): Promise<NavigationNodeRow> => {
        if (useExistingSuggested && suggestedExistingNodeId) {
          const foundNode = existingNodes.find((n) => n.id === suggestedExistingNodeId);
          if (foundNode) return foundNode;
        }
        if (cp && nodeByCheckpointId.has(cp.id)) {
          return nodeByCheckpointId.get(cp.id)!;
        }
        const savedNode = await saveNavigationNodeAdmin({
          campusId: session.campus_id,
          locationId: cp?.location_id ?? null,
          entranceId: cp?.entrance_id ?? null,
          nodeType: cp?.location_id ? 'building_entrance' : 'junction',
          name: cp?.label ?? fallbackLabel,
          latitude: cp ? Number(cp.latitude) : fallbackCoord.latitude,
          longitude: cp ? Number(cp.longitude) : fallbackCoord.longitude,
          isStepFree,
          verificationStatus: 'verified',
          publicationStatus: 'draft',
          sourceCheckpointId: cp?.id ?? null,
          actorId: user.id,
        });
        if (cp) {
          nodeByCheckpointId.set(cp.id, savedNode);
        }
        return savedNode;
      };

      for (const seg of validSegments) {
        const jConf = confirmedJunctions[seg.segmentIndex] ?? {};
        const startNode = await resolveEndpointNode(
          seg.startCheckpoint,
          seg.processedCoords[0],
          `${seg.segmentName} Start`,
          seg.suggestedStartNodeId,
          Boolean(jConf.useStart),
        );
        const endNode = await resolveEndpointNode(
          seg.endCheckpoint,
          seg.processedCoords[seg.processedCoords.length - 1],
          `${seg.segmentName} End`,
          seg.suggestedEndNodeId,
          Boolean(jConf.useEnd),
        );

        const snappedPath: LatLngPoint[] = [
          { latitude: Number(startNode.latitude), longitude: Number(startNode.longitude) },
          ...seg.processedCoords.slice(1, -1),
          { latitude: Number(endNode.latitude), longitude: Number(endNode.longitude) },
        ];
        const finalDist = calculatePolylineDistanceMeters(snappedPath);

        const existingSeg = segments[seg.segmentIndex];
        const savedSegment = await createOrUpdateSurveySegmentAdmin({
          id: existingSeg?.id,
          sessionId: session.id,
          startCheckpointId: seg.startCheckpoint?.id ?? null,
          endCheckpointId: seg.endCheckpoint?.id ?? null,
          segmentName: seg.segmentName,
          rawCoords: seg.rawCoords,
          processedCoords: snappedPath,
          distanceMeters: finalDist,
          verificationStatus: 'verified',
          reviewedBy: user.id,
          reviewNotes: reviewNotes || 'Verified and published from Guided Campus Mapping.',
        });

        await saveNavigationEdgeAdmin({
          campusId: session.campus_id,
          fromNodeId: startNode.id,
          toNodeId: endNode.id,
          edgeName: seg.segmentName,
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
      }

      // Publish any draft campus places captured during this walk + their draft photos
      const touchedLocationIds = new Set<string>();
      if (session.starting_location_id) touchedLocationIds.add(session.starting_location_id);
      for (const cp of checkpoints) {
        if (cp.location_id) touchedLocationIds.add(cp.location_id);
      }

      if (touchedLocationIds.size > 0) {
        const allPhotos = await fetchAllPhotosAdmin();
        for (const locId of touchedLocationIds) {
          const loc = locations.find((l) => l.id === locId);
          if (loc && loc.publication_status !== 'published' && (loc.latitude !== null || loc.parent_location_id)) {
            await saveLocationAdmin(
              {
                id: loc.id,
                campus_id: loc.campus_id,
                category_id: loc.category_id,
                faculty_id: loc.faculty_id,
                department_id: loc.department_id,
                parent_location_id: loc.parent_location_id,
                name: loc.name,
                slug: loc.slug,
                alt_names: loc.alt_names,
                description: loc.description,
                latitude: loc.latitude,
                longitude: loc.longitude,
                floor_info: loc.floor_info,
                room_number: loc.room_number,
                entrance_instructions: loc.entrance_instructions,
                accessibility_notes: loc.accessibility_notes,
                opening_hours: loc.opening_hours,
                public_contact: loc.public_contact,
                survey_accuracy_meters: loc.survey_accuracy_meters,
                collection_method: loc.collection_method,
                coordinate_provenance: loc.coordinate_provenance,
                verification_status: 'verified',
                verification_notes: 'Verified and published from Guided Campus Mapping.',
                publication_status: 'published',
              },
              user.id,
            );
          }

          const draftPhotosForLoc = allPhotos.filter(
            (p) => p.location_id === locId && p.publication_status !== 'published',
          );
          for (const photo of draftPhotosForLoc) {
            await publishCampusPhotoAdmin(photo);
          }
        }
      }

      await updateSurveySessionAdmin(session.id, {
        session_status: blockedSegments.length > 0 ? 'awaiting_review' : 'verified',
        review_status: blockedSegments.length > 0 ? 'pending_review' : 'verified',
      });

      await publishCampusNavigationGraphAdmin({
        campusId: session.campus_id,
        revisionLabel: `Walk Update · ${new Date().toISOString().slice(0, 10)}`,
        summary: `Published ${validSegments.length} path section(s) from "${session.survey_name}".`,
      });

      setPublishedSuccess(true);
      await loadDetail();
      setNotice(
        blockedSegments.length > 0
          ? `Published ${validSegments.length} clean path section(s). ${blockedSegments.length} incomplete section(s) were held back for re-walking.`
          : 'Your campus map has been updated.',
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to publish updates to the campus map.',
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
    if (showRawTrack && fullTrackGeometry.rawCoords.length >= 2) {
      list.push({
        id: 'raw-track',
        coords: fullTrackGeometry.rawCoords,
        color: '#61736B',
        dashed: true,
        weight: 3,
        label: 'Original GPS points',
      });
    }
    if (showProcessedTrack && guidedPreparation) {
      guidedPreparation.segments.forEach((seg, idx) => {
        if (seg.processedCoords.length < 2) return;
        list.push({
          id: `prepared-seg-${idx}`,
          coords: seg.processedCoords,
          color: idx % 2 === 0 ? '#205A3E' : '#39865F',
          weight: 5,
          label: seg.segmentName,
        });
      });
    }
    return list;
  }, [showRawTrack, showProcessedTrack, fullTrackGeometry, guidedPreparation]);

  return (
    <AdminLayout
      title={session ? `Review Walk: ${session.survey_name}` : 'Review Mapping Walk'}
      subtitle="Check the places and walking paths you recorded, then publish them to the public map"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/admin-nav/review"
          className="text-xs font-semibold text-[#205A3E] hover:underline"
        >
          ← Back to Review &amp; Publish
        </Link>
        <Link
          to="/admin-nav/field-mapping/new"
          className="text-xs font-semibold text-[#205A3E] hover:underline"
        >
          Start Another Mapping Session →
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

      {publishedSuccess ? (
        /* ================= STAGE 7: PUBLISH CONFIRMATION ================= */
        <div className="rounded-[var(--radius-card)] border border-[#39865F]/40 bg-white p-8 text-center shadow-[var(--shadow-card)] space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#E6EFE9] text-[#205A3E]">
            <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="text-2xl font-bold text-[#17231E]">
            Your campus map has been updated.
          </h2>
          <p className="mx-auto max-w-lg text-sm text-[#43554D]">
            The places and walking paths from this session are now live for students, staff, and campus visitors.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              to="/map"
              className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-control)] bg-[#205A3E] px-5 text-sm font-semibold text-white hover:bg-[#184730]"
            >
              View Public Map
            </Link>
            <Link
              to="/admin-nav/field-mapping/new"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#205A3E] bg-[#E6EFE9] px-5 text-sm font-semibold text-[#205A3E]"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              <span>Start Another Mapping Session</span>
            </Link>
            <Link
              to="/admin-nav"
              className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-5 text-sm font-semibold text-[#17231E]"
            >
              Return to Dashboard
            </Link>
          </div>
        </div>
      ) : loading ? (
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8 text-sm text-[#61736B]">
          Preparing your walk summary...
        </div>
      ) : !session ? (
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8 text-sm text-[#61736B]">
          Mapping session not found.
        </div>
      ) : (
        /* ================= STAGE 6: SIMPLE REVIEW & VALIDATION ================= */
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Map Preview */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white px-4 py-2.5 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#17231E]">
                  <Eye className="h-3.5 w-3.5 text-[#39865F]" aria-hidden="true" />
                  <span>Map Preview</span>
                </span>
                <div className="flex flex-wrap gap-3">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showProcessedTrack}
                      onChange={(e) => setShowProcessedTrack(e.target.checked)}
                    />
                    <span>Walked Path</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showRawTrack}
                      onChange={(e) => setShowRawTrack(e.target.checked)}
                    />
                    <span>Raw GPS Points</span>
                  </label>
                </div>
              </div>

              <CampusMapProviderCanvas
                verifiedCenter={verifiedCenter}
                defaultZoom={17}
                markers={markers}
                polylines={polylines}
                fitCoords={
                  fullTrackGeometry.rawCoords.length >= 1
                    ? fullTrackGeometry.rawCoords
                    : checkpoints.map((c) => ({
                        latitude: Number(c.latitude),
                        longitude: Number(c.longitude),
                      }))
                }
                heightClassName="h-[420px] sm:h-[500px]"
              />
            </div>

            {/* Right Review & Publish Checklist */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] space-y-4">
                <h2 className="text-base font-bold text-[#17231E]">Walk Summary</h2>

                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded bg-[#F3F7F4] p-2.5">
                    <p className="text-[#61736B]">Total Walk</p>
                    <p className="mt-0.5 text-base font-bold tabular-nums text-[#17231E]">
                      {Math.round(guidedPreparation?.totalDistanceMeters ?? 0)} m
                    </p>
                  </div>
                  <div className="rounded bg-[#F3F7F4] p-2.5">
                    <p className="text-[#61736B]">Places</p>
                    <p className="mt-0.5 text-base font-bold tabular-nums text-[#17231E]">
                      {checkpoints.length}
                    </p>
                  </div>
                  <div className="rounded bg-[#F3F7F4] p-2.5">
                    <p className="text-[#61736B]">Path Sections</p>
                    <p className="mt-0.5 text-base font-bold tabular-nums text-[#17231E]">
                      {guidedPreparation?.segments.length ?? 0}
                    </p>
                  </div>
                </div>

                {/* Plain-English Issues Banner */}
                {guidedPreparation && guidedPreparation.overallIssues.length > 0 ? (
                  <div className="rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3 text-xs text-[#ED2637] space-y-1">
                    <p className="font-bold flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Please check before publishing:</span>
                    </p>
                    <ul className="list-disc pl-5 space-y-0.5">
                      {guidedPreparation.overallIssues.map((msg, i) => (
                        <li key={i}>{msg}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {/* Captured Places Checklist */}
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-[#61736B]">
                    Places Captured ({checkpoints.length})
                  </h3>
                  {checkpoints.length === 0 ? (
                    <p className="text-xs text-[#61736B]">
                      No places were marked during this walk.
                    </p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {checkpoints.map((cp) => {
                        const hasPhoto =
                          Boolean(cp.photo_id) ||
                          (cp.location_id ? photoLocationIds.has(cp.location_id) : false);
                        return (
                          <li
                            key={cp.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#DCE5DF] bg-[#F3F7F4] px-3 py-2"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <MapPin className="h-3.5 w-3.5 text-[#205A3E] shrink-0" />
                              <span className="font-semibold text-[#17231E] truncate">
                                {cp.label}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {cp.location_id ? (
                                <>
                                  {!hasPhoto ? (
                                    <Link
                                      to={`/admin-nav/locations/${cp.location_id}#photos`}
                                      className="inline-flex items-center gap-1 text-[#205A3E] font-semibold hover:underline"
                                    >
                                      <Camera className="h-3 w-3" aria-hidden="true" />
                                      <span>Add Photo</span>
                                    </Link>
                                  ) : (
                                    <span className="text-[#39865F] font-medium">Photo ready</span>
                                  )}
                                  <Link
                                    to={`/admin-nav/locations/${cp.location_id}`}
                                    className="inline-flex items-center gap-1 text-[#43554D] hover:text-[#17231E]"
                                  >
                                    <Edit3 className="h-3 w-3" aria-hidden="true" />
                                    <span>Edit Place</span>
                                  </Link>
                                </>
                              ) : null}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                {/* Walking Path Sections */}
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-[#61736B]">
                    Walking Path Sections
                  </h3>
                  {guidedPreparation?.segments.map((seg) => (
                    <div
                      key={seg.segmentIndex}
                      className={`rounded-md border p-3 text-xs space-y-1.5 ${
                        seg.eligibleForPublication
                          ? 'border-[#DCE5DF]'
                          : 'border-[#B45309]/40 bg-[#FFFBEB]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#17231E]">{seg.segmentName}</span>
                        <span className="tabular-nums font-medium text-[#205A3E]">
                          {Math.round(seg.distanceMeters)} m
                        </span>
                      </div>

                      {!seg.eligibleForPublication ? (
                        <div className="space-y-1.5">
                          <p className="font-semibold text-[#92400E]">
                            Blocked from automatic publishing (incomplete GPS recording or gap)
                          </p>
                          <Link
                            to={`/admin-nav/field-mapping/new`}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#205A3E] bg-white px-3 text-xs font-semibold text-[#205A3E] hover:bg-[#E6EFE9]"
                          >
                            Record Missing Section
                          </Link>
                        </div>
                      ) : null}

                      {seg.issueMessages.map((msg, i) => (
                        <p key={i} className="text-[#92400E]">
                          {msg}
                        </p>
                      ))}

                      {seg.suggestedJunctionNote ? (
                        <div className="rounded bg-[#E6EFE9] p-2 space-y-1.5 text-[#17231E]">
                          <p className="font-medium">{seg.suggestedJunctionNote}</p>
                          <div className="flex flex-wrap gap-3">
                            {seg.suggestedStartNodeId ? (
                              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-[#205A3E]">
                                <input
                                  type="checkbox"
                                  checked={Boolean(
                                    confirmedJunctions[seg.segmentIndex]?.useStart,
                                  )}
                                  onChange={(e) =>
                                    setConfirmedJunctions((prev) => ({
                                      ...prev,
                                      [seg.segmentIndex]: {
                                        ...prev[seg.segmentIndex],
                                        useStart: e.target.checked,
                                      },
                                    }))
                                  }
                                />
                                <span>Confirm Connection (Start)</span>
                              </label>
                            ) : null}
                            {seg.suggestedEndNodeId ? (
                              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-[#205A3E]">
                                <input
                                  type="checkbox"
                                  checked={Boolean(
                                    confirmedJunctions[seg.segmentIndex]?.useEnd,
                                  )}
                                  onChange={(e) =>
                                    setConfirmedJunctions((prev) => ({
                                      ...prev,
                                      [seg.segmentIndex]: {
                                        ...prev[seg.segmentIndex],
                                        useEnd: e.target.checked,
                                      },
                                    }))
                                  }
                                />
                                <span>Confirm Connection (End)</span>
                              </label>
                            ) : null}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>

                {/* Junction Splits Along Existing Campus Walkways */}
                {canVerify && junctionSplitCandidates.length > 0 ? (
                  <div className="space-y-2 rounded-md border border-[#205A3E]/30 bg-[#E6EFE9]/60 p-3 text-xs">
                    <h3 className="font-bold text-[#17231E]">
                      Connect New Junctions Into Existing Paths
                    </h3>
                    {junctionSplitCandidates.map((cand) => (
                      <div
                        key={`${cand.checkpoint.id}-${cand.edge.id}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded bg-white p-2 border border-[#DCE5DF]"
                      >
                        <div>
                          <p className="font-semibold text-[#17231E]">
                            {cand.checkpoint.label} sits on &ldquo;
                            {cand.edge.edge_name ?? 'Existing Walkway'}&rdquo;
                          </p>
                          <p className="text-[11px] text-[#43554D]">
                            {cand.splitPreview.distanceToPolylineMeters} m from path · splits into{' '}
                            {Math.round(cand.splitPreview.firstDistanceMeters)} m +{' '}
                            {Math.round(cand.splitPreview.secondDistanceMeters)} m
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSplitEdgeAtCheckpoint(cand)}
                          className="min-h-[36px] rounded-[var(--radius-control)] bg-[#205A3E] px-3 text-xs font-semibold text-white cursor-pointer"
                        >
                          Split Path &amp; Connect
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}

                {/* Simple Path Options */}
                <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                  <div>
                    <label className="block font-semibold text-[#17231E]">Path Surface</label>
                    <select
                      value={surfaceType}
                      onChange={(e) => setSurfaceType(e.target.value as PathSurfaceType)}
                      className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-2.5 text-xs"
                    >
                      <option value="paved">Paved walkway</option>
                      <option value="interlock">Interlock / tiles</option>
                      <option value="concrete">Concrete</option>
                      <option value="unpaved_earth">Unpaved path</option>
                      <option value="gravel">Gravel footpath</option>
                      <option value="covered_walkway">Covered corridor</option>
                      <option value="stairs">Stairs</option>
                      <option value="ramp">Accessible ramp</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#17231E]">Walk Direction</label>
                    <select
                      value={directionality}
                      onChange={(e) => setDirectionality(e.target.value as EdgeDirectionality)}
                      className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-2.5 text-xs"
                    >
                      <option value="bidirectional">Two-way path</option>
                      <option value="forward_only">One-way forward</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 text-xs">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isStepFree}
                      onChange={(e) => setIsStepFree(e.target.checked)}
                    />
                    <span>Step-free / wheelchair friendly</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isCovered}
                      onChange={(e) => setIsCovered(e.target.checked)}
                    />
                    <span>Shaded / covered walkway</span>
                  </label>
                </div>

                {/* Primary Actions */}
                <div className="space-y-2.5 pt-2 border-t border-[#DCE5DF]">
                  {canVerify ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleApproveAndPublish()}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[#205A3E] px-4 text-sm font-semibold text-white hover:bg-[#184730] disabled:opacity-50 cursor-pointer"
                    >
                      <GitCommit className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {busy ? 'Updating Campus Map...' : 'Approve & Publish Campus Map'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveForLater()}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[#205A3E] px-4 text-sm font-semibold text-white hover:bg-[#184730] disabled:opacity-50 cursor-pointer"
                    >
                      <span>{busy ? 'Submitting...' : 'Submit for Review'}</span>
                    </button>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveForLater()}
                      className="min-h-[42px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
                    >
                      Save for Later
                    </button>
                    <Link
                      to="/admin-nav/field-mapping/new"
                      className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4]"
                    >
                      Record Again
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Expandable Advanced GPS Cleanup & Point Table */}
          <details className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)]">
            <summary className="cursor-pointer text-sm font-bold text-[#17231E]">
              Inspect Individual GPS Points &amp; Trim Endpoints (Advanced)
            </summary>

            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="flex items-center gap-1 text-xs font-semibold text-[#17231E]">
                    <Scissors className="h-3.5 w-3.5 text-[#39865F]" />
                    <span>Trim Start Points</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={Math.max(0, points.length - 3)}
                    value={trimStartCount}
                    onChange={(e) => setTrimStartCount(Math.max(0, Number(e.target.value) || 0))}
                    className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 text-xs font-semibold text-[#17231E]">
                    <Scissors className="h-3.5 w-3.5 text-[#39865F]" />
                    <span>Trim End Points</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={Math.max(0, points.length - 3)}
                    value={trimEndCount}
                    onChange={(e) => setTrimEndCount(Math.max(0, Number(e.target.value) || 0))}
                    className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#17231E]">
                    Reviewer Notes
                  </label>
                  <input
                    type="text"
                    value={reviewNotes}
                    onChange={(e) => setReviewNotes(e.target.value)}
                    placeholder="Optional notes"
                    className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                  />
                </div>
              </div>

              <div className="max-h-[320px] overflow-auto rounded-[var(--radius-control)] border border-[#DCE5DF]">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-[#DCE5DF] bg-[#F3F7F4] font-semibold text-[#43554D]">
                    <tr>
                      <th className="px-4 py-2.5">#</th>
                      <th className="px-4 py-2.5">Coordinates</th>
                      <th className="px-4 py-2.5">Accuracy</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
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
            </div>
          </details>
        </div>
      )}
    </AdminLayout>
  );
}
