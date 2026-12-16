import { lineStringGeoJsonFromCoords, type LatLngPoint } from '../geospatial/geometry';
import type { EvaluatedTrackPoint } from '../geospatial/gpsQuality';
import { getSupabaseClient } from '../supabase/client';
import { mapSupabaseError } from '../supabase/errorMapper';
import type {
  CheckpointType,
  Database,
  EdgeDirectionality,
  Json,
  NavigationNodeType,
  PathSurfaceType,
  PublicationStatus,
  SurveySessionStatus,
  VerificationStatus,
} from '../supabase/schema.types';

export type SurveySessionRow = Database['public']['Tables']['survey_sessions']['Row'];
export type TrackPointRow = Database['public']['Tables']['survey_track_points']['Row'];
export type CheckpointRow = Database['public']['Tables']['survey_checkpoints']['Row'];
export type SurveySegmentRow = Database['public']['Tables']['survey_segments']['Row'];
export type NavigationNodeRow = Database['public']['Tables']['navigation_nodes']['Row'];
export type NavigationEdgeRow = Database['public']['Tables']['navigation_edges']['Row'];
export type RouteClosureRow = Database['public']['Tables']['route_closures']['Row'];
export type MapRevisionRow = Database['public']['Tables']['map_revisions']['Row'];

function requireClient() {
  const client = getSupabaseClient();
  if (!client) {
    throw mapSupabaseError(
      new Error('Supabase is not configured.'),
      'connect to Supabase',
    );
  }
  return client;
}

export async function createSurveySessionAdmin(params: {
  campusId: string;
  administratorId: string;
  surveyName: string;
  startingLocationId?: string | null;
  notes?: string | null;
}): Promise<SurveySessionRow> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('survey_sessions')
    .insert({
      campus_id: params.campusId,
      administrator_id: params.administratorId,
      survey_name: params.surveyName.trim(),
      starting_location_id: params.startingLocationId ?? null,
      session_status: 'recording',
      review_status: 'unverified',
      notes: params.notes?.trim() || null,
    })
    .select('*')
    .single();

  if (error) throw mapSupabaseError(error, 'start survey session');
  return data;
}

export async function updateSurveySessionAdmin(
  sessionId: string,
  updates: {
    session_status?: SurveySessionStatus;
    review_status?: VerificationStatus;
    ended_at?: string | null;
    recorded_distance_meters?: number;
    point_count?: number;
    checkpoint_count?: number;
    gap_count?: number;
    quality_summary?: Json;
    notes?: string | null;
  },
): Promise<SurveySessionRow> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('survey_sessions')
    .update(updates)
    .eq('id', sessionId)
    .select('*')
    .single();

  if (error) throw mapSupabaseError(error, 'update survey session');
  return data;
}

/**
 * Idempotent batch upsert of GPS points so retries never duplicate coordinates.
 */
export async function syncTrackPointsBatchAdmin(
  sessionId: string,
  points: EvaluatedTrackPoint[],
): Promise<TrackPointRow[]> {
  if (points.length === 0) return [];
  const supabase = requireClient();

  const rows = points.map((pt) => ({
    session_id: sessionId,
    client_point_id: pt.clientPointId,
    sequence_number: pt.sequenceNumber,
    latitude: pt.latitude,
    longitude: pt.longitude,
    accuracy_meters: pt.accuracyMeters,
    altitude_meters: pt.altitudeMeters,
    speed_mps: pt.speedMps,
    heading_degrees: pt.headingDegrees,
    quality_class: pt.qualityClass,
    is_excluded: pt.isExcluded,
    is_gap_marker: pt.isGapMarker,
    flag_reason: pt.flagReason,
    recorded_at: pt.recordedAtIso,
  }));

  const { data, error } = await supabase
    .from('survey_track_points')
    .upsert(rows, { onConflict: 'session_id,client_point_id' })
    .select('*');

  if (error) throw mapSupabaseError(error, 'sync walking track points');
  return data ?? [];
}

export async function toggleTrackPointExclusionAdmin(
  pointId: string,
  isExcluded: boolean,
  flagReason?: string | null,
): Promise<void> {
  const supabase = requireClient();
  const { error } = await supabase
    .from('survey_track_points')
    .update({
      is_excluded: isExcluded,
      flag_reason: flagReason ?? (isExcluded ? 'excluded_in_review' : null),
    })
    .eq('id', pointId);
  if (error) throw mapSupabaseError(error, 'update track point exclusion');
}

export async function createSurveyCheckpointAdmin(params: {
  sessionId: string;
  trackPointId?: string | null;
  locationId?: string | null;
  entranceId?: string | null;
  checkpointType: CheckpointType;
  label: string;
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  notes?: string | null;
  photoId?: string | null;
  capturedAtIso?: string;
}): Promise<CheckpointRow> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('survey_checkpoints')
    .insert({
      session_id: params.sessionId,
      track_point_id: params.trackPointId ?? null,
      location_id: params.locationId ?? null,
      entrance_id: params.entranceId ?? null,
      checkpoint_type: params.checkpointType,
      label: params.label.trim(),
      latitude: params.latitude,
      longitude: params.longitude,
      accuracy_meters: params.accuracyMeters ?? null,
      notes: params.notes?.trim() || null,
      photo_id: params.photoId ?? null,
      captured_at: params.capturedAtIso ?? new Date().toISOString(),
    })
    .select('*')
    .single();

  if (error) throw mapSupabaseError(error, 'save survey checkpoint');
  return data;
}

export async function createOrUpdateSurveySegmentAdmin(params: {
  id?: string;
  sessionId: string;
  startCheckpointId?: string | null;
  endCheckpointId?: string | null;
  segmentName: string;
  rawCoords: LatLngPoint[];
  processedCoords: LatLngPoint[];
  distanceMeters: number;
  qualityInfo?: Json;
  verificationStatus?: VerificationStatus;
  restrictions?: string | null;
  reviewedBy?: string | null;
  reviewNotes?: string | null;
}): Promise<SurveySegmentRow> {
  const supabase = requireClient();
  const payload = {
    session_id: params.sessionId,
    start_checkpoint_id: params.startCheckpointId ?? null,
    end_checkpoint_id: params.endCheckpointId ?? null,
    segment_name: params.segmentName.trim(),
    raw_geojson: lineStringGeoJsonFromCoords(params.rawCoords) as unknown as Json,
    processed_geojson: lineStringGeoJsonFromCoords(params.processedCoords) as unknown as Json,
    distance_meters: params.distanceMeters,
    quality_info: params.qualityInfo ?? {},
    verification_status: params.verificationStatus ?? 'pending_review',
    restrictions: params.restrictions?.trim() || null,
    reviewed_by: params.reviewedBy ?? null,
    review_notes: params.reviewNotes?.trim() || null,
  };

  if (params.id) {
    const { data, error } = await supabase
      .from('survey_segments')
      .update(payload)
      .eq('id', params.id)
      .select('*')
      .single();
    if (error) throw mapSupabaseError(error, 'update walking segment');
    return data;
  }

  const { data, error } = await supabase
    .from('survey_segments')
    .insert(payload)
    .select('*')
    .single();
  if (error) throw mapSupabaseError(error, 'save walking segment');
  return data;
}

export async function fetchSurveySessionsAdmin(): Promise<SurveySessionRow[]> {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('survey_sessions')
    .select('*')
    .order('updated_at', { ascending: false });
  if (error) throw mapSupabaseError(error, 'load field survey sessions');
  return data ?? [];
}

export async function fetchSurveySessionDetailAdmin(sessionId: string): Promise<{
  session: SurveySessionRow | null;
  points: TrackPointRow[];
  checkpoints: CheckpointRow[];
  segments: SurveySegmentRow[];
}> {
  const supabase = requireClient();
  const [sessionRes, pointsRes, checkpointsRes, segmentsRes] = await Promise.all([
    supabase.from('survey_sessions').select('*').eq('id', sessionId).maybeSingle(),
    supabase
      .from('survey_track_points')
      .select('*')
      .eq('session_id', sessionId)
      .order('sequence_number', { ascending: true }),
    supabase
      .from('survey_checkpoints')
      .select('*')
      .eq('session_id', sessionId)
      .order('captured_at', { ascending: true }),
    supabase
      .from('survey_segments')
      .select('*')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: true }),
  ]);

  const firstError =
    sessionRes.error || pointsRes.error || checkpointsRes.error || segmentsRes.error;
  if (firstError) throw mapSupabaseError(firstError, 'load survey session details');

  return {
    session: sessionRes.data ?? null,
    points: pointsRes.data ?? [],
    checkpoints: checkpointsRes.data ?? [],
    segments: segmentsRes.data ?? [],
  };
}

export async function fetchNavigationGraphAdmin(): Promise<{
  nodes: NavigationNodeRow[];
  edges: NavigationEdgeRow[];
  closures: RouteClosureRow[];
  revisions: MapRevisionRow[];
}> {
  const supabase = requireClient();
  const [nodesRes, edgesRes, closuresRes, revisionsRes] = await Promise.all([
    supabase.from('navigation_nodes').select('*').order('name', { ascending: true }),
    supabase.from('navigation_edges').select('*').order('created_at', { ascending: false }),
    supabase.from('route_closures').select('*').order('created_at', { ascending: false }),
    supabase.from('map_revisions').select('*').order('published_at', { ascending: false }).limit(20),
  ]);

  const firstError =
    nodesRes.error || edgesRes.error || closuresRes.error || revisionsRes.error;
  if (firstError) throw mapSupabaseError(firstError, 'load navigation graph');

  return {
    nodes: nodesRes.data ?? [],
    edges: edgesRes.data ?? [],
    closures: closuresRes.data ?? [],
    revisions: revisionsRes.data ?? [],
  };
}

export async function saveNavigationNodeAdmin(params: {
  id?: string;
  campusId: string;
  locationId?: string | null;
  entranceId?: string | null;
  nodeType: NavigationNodeType;
  name: string;
  latitude: number;
  longitude: number;
  isStepFree?: boolean;
  verificationStatus?: VerificationStatus;
  publicationStatus?: PublicationStatus;
  sourceCheckpointId?: string | null;
  actorId: string;
}): Promise<NavigationNodeRow> {
  const supabase = requireClient();
  const payload = {
    campus_id: params.campusId,
    location_id: params.locationId ?? null,
    entrance_id: params.entranceId ?? null,
    node_type: params.nodeType,
    name: params.name.trim(),
    latitude: params.latitude,
    longitude: params.longitude,
    is_step_free: params.isStepFree ?? true,
    verification_status: params.verificationStatus ?? 'unverified',
    publication_status: params.publicationStatus ?? 'draft',
    source_checkpoint_id: params.sourceCheckpointId ?? null,
    created_by: params.actorId,
  };

  let targetId = params.id;
  if (!targetId && params.sourceCheckpointId) {
    const { data: existingCpNode, error: cpLookupErr } = await supabase
      .from('navigation_nodes')
      .select('id')
      .eq('source_checkpoint_id', params.sourceCheckpointId)
      .maybeSingle();
    if (cpLookupErr) throw mapSupabaseError(cpLookupErr, 'lookup checkpoint node');
    if (existingCpNode?.id) {
      targetId = existingCpNode.id;
    }
  }
  if (!targetId && params.entranceId) {
    const { data: existingEntranceNode, error: entLookupErr } = await supabase
      .from('navigation_nodes')
      .select('id')
      .eq('entrance_id', params.entranceId)
      .maybeSingle();
    if (entLookupErr) throw mapSupabaseError(entLookupErr, 'lookup entrance node');
    if (existingEntranceNode?.id) {
      targetId = existingEntranceNode.id;
    }
  }

  if (targetId) {
    const { data, error } = await supabase
      .from('navigation_nodes')
      .update(payload)
      .eq('id', targetId)
      .select('*')
      .single();
    if (error) throw mapSupabaseError(error, 'update navigation node');
    return data;
  }

  const { data, error } = await supabase
    .from('navigation_nodes')
    .insert(payload)
    .select('*')
    .single();
  if (error) throw mapSupabaseError(error, 'create navigation node');
  return data;
}

export async function saveNavigationEdgeAdmin(params: {
  id?: string;
  campusId: string;
  fromNodeId: string;
  toNodeId: string;
  edgeName?: string | null;
  pathCoords: LatLngPoint[];
  distanceMeters: number;
  directionality?: EdgeDirectionality;
  isPedestrianAccessible?: boolean;
  isStepFree?: boolean;
  isCovered?: boolean;
  surfaceType?: PathSurfaceType;
  isClosed?: boolean;
  verificationStatus?: VerificationStatus;
  publicationStatus?: PublicationStatus;
  sourceSegmentId?: string | null;
  actorId: string;
}): Promise<NavigationEdgeRow> {
  const supabase = requireClient();
  const payload = {
    campus_id: params.campusId,
    from_node_id: params.fromNodeId,
    to_node_id: params.toNodeId,
    edge_name: params.edgeName?.trim() || null,
    path_geojson: lineStringGeoJsonFromCoords(params.pathCoords) as unknown as Json,
    distance_meters: Math.max(1, Number(params.distanceMeters.toFixed(2))),
    estimated_cost_seconds: Math.max(1, Number((params.distanceMeters / 1.35).toFixed(2))),
    directionality: params.directionality ?? 'bidirectional',
    is_pedestrian_accessible: params.isPedestrianAccessible ?? true,
    is_step_free: params.isStepFree ?? true,
    is_covered: params.isCovered ?? false,
    surface_type: params.surfaceType ?? 'unknown',
    is_closed: params.isClosed ?? false,
    verification_status: params.verificationStatus ?? 'unverified',
    publication_status: params.publicationStatus ?? 'draft',
    source_segment_id: params.sourceSegmentId ?? null,
    created_by: params.actorId,
  };

  if (params.id) {
    const { data, error } = await supabase
      .from('navigation_edges')
      .update(payload)
      .eq('id', params.id)
      .select('*')
      .single();
    if (error) throw mapSupabaseError(error, 'update walkway edge');
    return data;
  }

  const { data, error } = await supabase
    .from('navigation_edges')
    .insert(payload)
    .select('*')
    .single();
  if (error) throw mapSupabaseError(error, 'create walkway edge');
  return data;
}

const activeEdgeSplits = new Set<string>();

/**
 * Splits an existing walkway edge at a confirmed junction node into two connected edges.
 * Uses the transactional Supabase RPC `split_navigation_edge_at_junction` when available,
 * and falls back safely with endpoint checks + automatic Part 1 rollback if Part 2 creation fails.
 */
export async function splitNavigationEdgeAtJunctionAdmin(params: {
  existingEdge: NavigationEdgeRow;
  junctionNode: NavigationNodeRow;
  firstHalfCoords: LatLngPoint[];
  secondHalfCoords: LatLngPoint[];
  firstDistanceMeters: number;
  secondDistanceMeters: number;
  actorId: string;
}): Promise<{ firstEdge: NavigationEdgeRow; secondEdge: NavigationEdgeRow }> {
  if (
    params.junctionNode.id === params.existingEdge.from_node_id ||
    params.junctionNode.id === params.existingEdge.to_node_id
  ) {
    throw new Error('This walkway segment already starts or ends at the selected junction.');
  }

  if (params.firstHalfCoords.length < 2 || params.secondHalfCoords.length < 2) {
    throw new Error('Both split walkway halves must contain at least 2 valid coordinates.');
  }

  if (activeEdgeSplits.has(params.existingEdge.id)) {
    throw new Error('A junction split for this walkway is already in progress. Please wait.');
  }

  activeEdgeSplits.add(params.existingEdge.id);
  const supabase = requireClient();

  try {
    const baseName = params.existingEdge.edge_name?.trim() || 'Campus Walkway';
    const firstGeoJson = lineStringGeoJsonFromCoords(params.firstHalfCoords) as unknown as Json;
    const secondGeoJson = lineStringGeoJsonFromCoords(params.secondHalfCoords) as unknown as Json;

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      'split_navigation_edge_at_junction',
      {
        p_existing_edge_id: params.existingEdge.id,
        p_junction_node_id: params.junctionNode.id,
        p_first_half_geojson: firstGeoJson,
        p_second_half_geojson: secondGeoJson,
        p_edge_name: baseName,
      },
    );

    if (!rpcError && rpcData && typeof rpcData === 'object' && !Array.isArray(rpcData)) {
      const payload = rpcData as { first_edge_id?: string; second_edge_id?: string };
      if (payload.first_edge_id && payload.second_edge_id) {
        const [firstRes, secondRes] = await Promise.all([
          supabase.from('navigation_edges').select('*').eq('id', payload.first_edge_id).single(),
          supabase.from('navigation_edges').select('*').eq('id', payload.second_edge_id).single(),
        ]);

        if (firstRes.error) throw mapSupabaseError(firstRes.error, 'load split walkway Part 1');
        if (secondRes.error) throw mapSupabaseError(secondRes.error, 'load split walkway Part 2');
        return { firstEdge: firstRes.data, secondEdge: secondRes.data };
      }
    }

    if (rpcError) {
      const errCode = String((rpcError as { code?: unknown }).code ?? '');
      const errMsg = String(rpcError.message ?? '').toLowerCase();
      const missingRpc =
        errCode === '42883' ||
        errCode === 'PGRST202' ||
        errMsg.includes('could not find the function') ||
        errMsg.includes('does not exist');

      if (!missingRpc) {
        throw mapSupabaseError(rpcError, 'split walkway edge at junction');
      }
    }

    // Legacy two-step fallback only when migration 0010 RPC is not yet deployed:
    // preserves original edge values and rolls back Part 1 if Part 2 insert fails.
    const firstEdge = await saveNavigationEdgeAdmin({
      id: params.existingEdge.id,
      campusId: params.existingEdge.campus_id,
      fromNodeId: params.existingEdge.from_node_id,
      toNodeId: params.junctionNode.id,
      edgeName: `${baseName} (Part 1)`,
      pathCoords: params.firstHalfCoords,
      distanceMeters: params.firstDistanceMeters,
      directionality: params.existingEdge.directionality,
      isPedestrianAccessible: params.existingEdge.is_pedestrian_accessible,
      isStepFree: params.existingEdge.is_step_free,
      isCovered: params.existingEdge.is_covered,
      surfaceType: params.existingEdge.surface_type,
      isClosed: params.existingEdge.is_closed,
      verificationStatus: params.existingEdge.verification_status,
      publicationStatus: params.existingEdge.publication_status,
      sourceSegmentId: params.existingEdge.source_segment_id,
      actorId: params.actorId,
    });

    try {
      const secondEdge = await saveNavigationEdgeAdmin({
        campusId: params.existingEdge.campus_id,
        fromNodeId: params.junctionNode.id,
        toNodeId: params.existingEdge.to_node_id,
        edgeName: `${baseName} (Part 2)`,
        pathCoords: params.secondHalfCoords,
        distanceMeters: params.secondDistanceMeters,
        directionality: params.existingEdge.directionality,
        isPedestrianAccessible: params.existingEdge.is_pedestrian_accessible,
        isStepFree: params.existingEdge.is_step_free,
        isCovered: params.existingEdge.is_covered,
        surfaceType: params.existingEdge.surface_type,
        isClosed: params.existingEdge.is_closed,
        verificationStatus: params.existingEdge.verification_status,
        publicationStatus: params.existingEdge.publication_status,
        sourceSegmentId: params.existingEdge.source_segment_id,
        actorId: params.actorId,
      });

      return { firstEdge, secondEdge };
    } catch (part2Err) {
      // Best-effort rollback of Part 1 so a half-split graph never persists
      try {
        await supabase
          .from('navigation_edges')
          .update({
            to_node_id: params.existingEdge.to_node_id,
            edge_name: params.existingEdge.edge_name,
            path_geojson: params.existingEdge.path_geojson,
            distance_meters: params.existingEdge.distance_meters,
            estimated_cost_seconds: params.existingEdge.estimated_cost_seconds,
          })
          .eq('id', params.existingEdge.id);
      } catch {
        // Ignore rollback failure and surface original error
      }
      throw part2Err;
    }
  } finally {
    activeEdgeSplits.delete(params.existingEdge.id);
  }
}

export async function createRouteClosureAdmin(params: {
  campusId: string;
  edgeId: string;
  reason: string;
  endsAt?: string | null;
  actorId: string;
}): Promise<void> {
  const supabase = requireClient();
  const [closureRes, edgeRes] = await Promise.all([
    supabase.from('route_closures').insert({
      campus_id: params.campusId,
      edge_id: params.edgeId,
      reason: params.reason.trim(),
      ends_at: params.endsAt || null,
      is_active: true,
      created_by: params.actorId,
    }),
    supabase.from('navigation_edges').update({ is_closed: true }).eq('id', params.edgeId),
  ]);

  if (closureRes.error) throw mapSupabaseError(closureRes.error, 'create route closure');
  if (edgeRes.error) throw mapSupabaseError(edgeRes.error, 'mark walkway edge closed');
}

export async function reopenRouteClosureAdmin(
  closureId: string,
  edgeId: string,
): Promise<void> {
  const supabase = requireClient();
  const [closureRes, edgeRes] = await Promise.all([
    supabase.from('route_closures').update({ is_active: false }).eq('id', closureId),
    supabase.from('navigation_edges').update({ is_closed: false }).eq('id', edgeId),
  ]);
  if (closureRes.error) throw mapSupabaseError(closureRes.error, 'reopen route closure');
  if (edgeRes.error) throw mapSupabaseError(edgeRes.error, 'reopen walkway edge');
}

export async function publishCampusNavigationGraphAdmin(params: {
  campusId: string;
  revisionLabel: string;
  summary: string;
}): Promise<string> {
  const supabase = requireClient();
  const { data, error } = await supabase.rpc('publish_campus_navigation_graph', {
    p_campus_id: params.campusId,
    p_revision_label: params.revisionLabel.trim(),
    p_summary: params.summary.trim(),
  });
  if (error) throw mapSupabaseError(error, 'publish campus navigation graph');
  return data;
}

export async function fetchPhase3DashboardCounts(): Promise<{
  surveySessions: number;
  recordedSegments: number;
  verifiedEdges: number;
  publishedEdges: number;
  navigationNodes: number;
  pendingReviewSessions: number;
  activeClosures: number;
}> {
  const supabase = requireClient();
  const [
    sessionsRes,
    segmentsRes,
    verifiedEdgesRes,
    publishedEdgesRes,
    nodesRes,
    pendingRes,
    closuresRes,
  ] = await Promise.all([
    supabase.from('survey_sessions').select('id', { count: 'exact', head: true }),
    supabase.from('survey_segments').select('id', { count: 'exact', head: true }),
    supabase
      .from('navigation_edges')
      .select('id', { count: 'exact', head: true })
      .eq('verification_status', 'verified'),
    supabase
      .from('navigation_edges')
      .select('id', { count: 'exact', head: true })
      .eq('publication_status', 'published'),
    supabase.from('navigation_nodes').select('id', { count: 'exact', head: true }),
    supabase
      .from('survey_sessions')
      .select('id', { count: 'exact', head: true })
      .in('session_status', ['completed', 'awaiting_review']),
    supabase
      .from('route_closures')
      .select('id', { count: 'exact', head: true })
      .eq('is_active', true),
  ]);

  const firstError =
    sessionsRes.error ||
    segmentsRes.error ||
    verifiedEdgesRes.error ||
    publishedEdgesRes.error ||
    nodesRes.error ||
    pendingRes.error ||
    closuresRes.error;
  if (firstError) {
    throw mapSupabaseError(firstError, 'load field survey metrics');
  }

  return {
    surveySessions: sessionsRes.count ?? 0,
    recordedSegments: segmentsRes.count ?? 0,
    verifiedEdges: verifiedEdgesRes.count ?? 0,
    publishedEdges: publishedEdgesRes.count ?? 0,
    navigationNodes: nodesRes.count ?? 0,
    pendingReviewSessions: pendingRes.count ?? 0,
    activeClosures: closuresRes.count ?? 0,
  };
}
