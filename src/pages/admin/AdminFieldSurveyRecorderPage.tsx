import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  CloudUpload,
  Flag,
  Lock,
  MapPin,
  Pause,
  Play,
  Plus,
  Square,
  Unlock,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { DigitalCompassCard } from '../../components/field/DigitalCompassCard';
import { CampusMapProviderCanvas } from '../../components/map/CampusMapProviderCanvas';
import type { MapMarkerItem, MapPolylineItem } from '../../components/map/LeafletMapCanvas';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  aggregateStationarySamples,
  buildProcessedGeometryFromPoints,
  classifyGpsAccuracy,
  evaluateTrackPoint,
  type EvaluatedTrackPoint,
  type RawGpsReading,
} from '../../lib/geospatial/gpsQuality';
import {
  clearSurveyRecoverySnapshot,
  loadSurveyRecoverySnapshot,
  saveSurveyRecoverySnapshot,
} from '../../lib/geospatial/surveyRecoveryBuffer';
import { useGeolocationTracker } from '../../lib/hooks/useGeolocationTracker';
import { useOnlineStatus } from '../../lib/hooks/useOnlineStatus';
import { useWakeLock } from '../../lib/hooks/useWakeLock';
import {
  fetchAdminReferenceData,
  saveLocationAdmin,
  uploadCampusPhotoAdmin,
} from '../../lib/services/adminDataService';
import {
  createOrUpdateSurveySegmentAdmin,
  createSurveyCheckpointAdmin,
  createSurveySessionAdmin,
  fetchSurveySessionDetailAdmin,
  syncTrackPointsBatchAdmin,
  updateSurveySessionAdmin,
  type CheckpointRow,
  type SurveySessionRow,
} from '../../lib/services/fieldSurveyService';
import type { CategoryRow, DepartmentRow, FacultyRow, LocationRow } from '../../lib/services/campusDataService';
import type { CheckpointType } from '../../lib/supabase/schema.types';
import { slugify } from '../../lib/validation/locationValidation';

function formatQualityBadge(accuracyMeters: number | null): {
  label: string;
  className: string;
} {
  if (accuracyMeters === null) {
    return {
      label: 'Awaiting GPS fix',
      className: 'border-[#DCE5DF] bg-[#F3F7F4] text-[#43554D]',
    };
  }
  const cls = classifyGpsAccuracy(accuracyMeters);
  if (cls === 'preferred') {
    return {
      label: `Strong GPS (±${Math.round(accuracyMeters)} m)`,
      className: 'border-[#39865F]/40 bg-[#E6EFE9] text-[#205A3E]',
    };
  }
  if (cls === 'caution') {
    return {
      label: `Moderate GPS (±${Math.round(accuracyMeters)} m)`,
      className: 'border-[#43554D]/40 bg-[#F3F7F4] text-[#17231E]',
    };
  }
  return {
    label: `Poor GPS (±${Math.round(accuracyMeters)} m)`,
    className: 'border-[#ED2637]/40 bg-[#FDECEE] text-[#ED2637]',
  };
}

export function AdminFieldSurveyRecorderPage() {
  const { id: routeSessionId } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { user } = useAdminAuth();
  const isOnline = useOnlineStatus();
  const gps = useGeolocationTracker();
  const wakeLock = useWakeLock();

  const [campusId, setCampusId] = useState('');
  const [verifiedCenter, setVerifiedCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [faculties, setFaculties] = useState<FacultyRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [locations, setLocations] = useState<LocationRow[]>([]);

  const [session, setSession] = useState<SurveySessionRow | null>(null);
  const [surveyName, setSurveyName] = useState('');
  const [startingLocationId, setStartingLocationId] = useState('');
  const [sessionNotes, setSessionNotes] = useState('');

  const [points, setPoints] = useState<EvaluatedTrackPoint[]>([]);
  const [checkpoints, setCheckpoints] = useState<CheckpointRow[]>([]);
  const [recordedDistance, setRecordedDistance] = useState(0);
  const [lastGpsSkipNotice, setLastGpsSkipNotice] = useState<string | null>(null);
  const [visibilityWarning, setVisibilityWarning] = useState<string | null>(null);

  const [syncing, setSyncing] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingInit, setLoadingInit] = useState(true);

  // Stop / Junction / Note quick modal state
  const [checkpointModal, setCheckpointModal] = useState<{
    open: boolean;
    type: CheckpointType;
    label: string;
    locationId: string;
    notes: string;
  }>({
    open: false,
    type: 'facility_stop',
    label: '',
    locationId: '',
    notes: '',
  });
  const [checkpointPhotoFile, setCheckpointPhotoFile] = useState<File | null>(null);
  const [savingCheckpoint, setSavingCheckpoint] = useState(false);

  // Guided 4-Step Capture Location Modal
  const [captureLocationOpen, setCaptureLocationOpen] = useState(false);
  const [captureSamples, setCaptureSamples] = useState<RawGpsReading[]>([]);
  const [samplingBusy, setSamplingBusy] = useState(false);
  const [locPhotoFile, setLocPhotoFile] = useState<File | null>(null);
  const [locName, setLocName] = useState('');
  const [locCategoryId, setLocCategoryId] = useState('');
  const [locFacultyId, setLocFacultyId] = useState('');
  const [locDepartmentId, setLocDepartmentId] = useState('');
  const [locEntranceNotes, setLocEntranceNotes] = useState('');
  const [locFloorRoom, setLocFloorRoom] = useState('');
  const [locDescription, setLocDescription] = useState('');
  const [savingNewLocation, setSavingNewLocation] = useState(false);

  const pointsRef = useRef<EvaluatedTrackPoint[]>([]);
  pointsRef.current = points;
  const distanceRef = useRef(0);
  distanceRef.current = recordedDistance;
  const sessionRef = useRef<SurveySessionRow | null>(null);
  sessionRef.current = session;

  // Load campus & reference lists + existing session or local recovery buffer
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const refData = await fetchAdminReferenceData();
        if (!active) return;

        const campus = refData.campuses[0] ?? null;
        if (campus) {
          setCampusId(campus.id);
          if (campus.center_lat !== null && campus.center_lng !== null) {
            setVerifiedCenter({ lat: campus.center_lat, lng: campus.center_lng });
          }
        }
        setCategories(refData.categories);
        setFaculties(refData.faculties);
        setDepartments(refData.departments);
        setLocations(refData.locations);
        if (refData.categories[0]) {
          setLocCategoryId(refData.categories[0].id);
        }

        if (routeSessionId) {
          const detail = await fetchSurveySessionDetailAdmin(routeSessionId);
          if (!active) return;
          if (detail.session) {
            setSession(detail.session);
            setSurveyName(detail.session.survey_name);
            setStartingLocationId(detail.session.starting_location_id ?? '');
            setSessionNotes(detail.session.notes ?? '');

            const dbPoints: EvaluatedTrackPoint[] = detail.points.map((pt, idx) => ({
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
              recordedAtIso: pt.recorded_at,
              syncStatus: 'synced',
              distanceFromPreviousMeters: idx === 0 ? 0 : 0,
            }));

            const recovery = loadSurveyRecoverySnapshot();
            if (
              recovery &&
              recovery.sessionId === routeSessionId &&
              (!user?.id || !recovery.administratorId || recovery.administratorId === user.id)
            ) {
              const seenIds = new Set(dbPoints.map((p) => p.clientPointId));
              const merged = [...dbPoints];
              for (const localPt of recovery.points) {
                if (!seenIds.has(localPt.clientPointId)) {
                  merged.push(localPt);
                }
              }
              merged.sort((a, b) => a.sequenceNumber - b.sequenceNumber);
              setPoints(merged);
              setRecordedDistance(
                Math.max(
                  Number(detail.session.recorded_distance_meters),
                  recovery.recordedDistanceMeters,
                ),
              );
              if (recovery.interruptionNote) {
                setVisibilityWarning(recovery.interruptionNote);
              }
            } else {
              setPoints(dbPoints);
              setRecordedDistance(Number(detail.session.recorded_distance_meters));
            }
            setCheckpoints(detail.checkpoints);
          }
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to initialize field survey.');
        }
      } finally {
        if (active) setLoadingInit(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [routeSessionId]);

  const persistRecovery = useCallback(
    (
      nextSession: SurveySessionRow,
      nextPoints: EvaluatedTrackPoint[],
      nextDistance: number,
      interruptionNote: string | null = null,
    ) => {
      saveSurveyRecoverySnapshot({
        sessionId: nextSession.id,
        campusId: nextSession.campus_id,
        surveyName: nextSession.survey_name,
        administratorId: nextSession.administrator_id,
        sessionStatus: nextSession.session_status,
        startedAtIso: nextSession.started_at,
        nextSequenceNumber:
          nextPoints.length > 0
            ? Math.max(...nextPoints.map((p) => p.sequenceNumber)) + 1
            : 1,
        recordedDistanceMeters: nextDistance,
        points: nextPoints,
        pendingCheckpoints: [],
        lastUpdatedIso: new Date().toISOString(),
        interruptionNote,
      });
    },
    [],
  );

  // Sync unsynced points to Supabase idempotently
  const syncPendingPoints = useCallback(
    async (explicitPoints?: EvaluatedTrackPoint[]) => {
      const activeSession = sessionRef.current;
      if (!activeSession || !isOnline) return;
      const targetList = explicitPoints ?? pointsRef.current;
      const pending = targetList.filter((p) => p.syncStatus !== 'synced');
      if (pending.length === 0) return;

      setSyncing(true);
      try {
        await syncTrackPointsBatchAdmin(activeSession.id, pending);
        const syncedIds = new Set(pending.map((p) => p.clientPointId));
        setPoints((prev) => {
          const updated = prev.map((p) =>
            syncedIds.has(p.clientPointId) ? { ...p, syncStatus: 'synced' as const } : p,
          );
          const allSynced = updated.every((p) => p.syncStatus === 'synced');
          if (allSynced && activeSession.session_status !== 'recording') {
            clearSurveyRecoverySnapshot();
          } else {
            persistRecovery(activeSession, updated, distanceRef.current);
          }
          return updated;
        });

        await updateSurveySessionAdmin(activeSession.id, {
          point_count: targetList.length,
          recorded_distance_meters: Number(distanceRef.current.toFixed(2)),
          gap_count: targetList.filter((p) => p.isGapMarker).length,
        });
      } catch (err) {
        setError(
          err instanceof Error
            ? `Sync paused (saved in recovery buffer): ${err.message}`
            : 'Sync paused; survey points preserved in local recovery buffer.',
        );
      } finally {
        setSyncing(false);
      }
    },
    [isOnline, persistRecovery],
  );

  // Warn and mark interruption when browser tab/app is backgrounded mid-recording
  useEffect(() => {
    const handleVisibility = () => {
      const s = sessionRef.current;
      if (!s || s.session_status !== 'recording') return;
      if (document.hidden) {
        const note =
          'App backgrounded or screen locked during active walk; check for GPS signal gap on resume.';
        setVisibilityWarning(note);
        persistRecovery(s, pointsRef.current, distanceRef.current, note);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [persistRecovery]);

  // Periodic background batch sync while recording
  useEffect(() => {
    if (!session || session.session_status !== 'recording') return;
    const timer = window.setInterval(() => {
      void syncPendingPoints();
    }, 10000);
    return () => window.clearInterval(timer);
  }, [session, syncPendingPoints]);

  const handleIncomingTrackReading = useCallback(
    (reading: RawGpsReading) => {
      const currentSession = sessionRef.current;
      if (!currentSession || currentSession.session_status !== 'recording') return;

      const prevPoints = pointsRef.current;
      const prevAccepted = prevPoints.length > 0 ? prevPoints[prevPoints.length - 1] : null;
      const outcome = evaluateTrackPoint(
        reading,
        prevAccepted,
        prevAccepted?.headingDegrees ?? null,
      );

      if (!outcome.acceptedForTrack) {
        setLastGpsSkipNotice(
          outcome.flagReason === 'stationary_drift'
            ? 'Holding steady (stationary GPS drift filtered)'
            : `Filtered reading (${outcome.flagReason ?? 'quality check'})`,
        );
        return;
      }

      setLastGpsSkipNotice(null);
      const nextSeq =
        prevPoints.length > 0
          ? prevPoints[prevPoints.length - 1].sequenceNumber + 1
          : 1;

      const newPoint: EvaluatedTrackPoint = {
        ...reading,
        clientPointId: crypto.randomUUID(),
        sequenceNumber: nextSeq,
        qualityClass: outcome.qualityClass,
        isExcluded: outcome.qualityClass === 'rejected',
        isGapMarker: outcome.isGapMarker,
        flagReason: outcome.flagReason,
        syncStatus: 'pending',
        distanceFromPreviousMeters: outcome.distanceFromPreviousMeters,
      };

      const nextPoints = [...prevPoints, newPoint];
      const nextDistance = outcome.countsTowardDistance
        ? Number((distanceRef.current + outcome.distanceFromPreviousMeters).toFixed(2))
        : distanceRef.current;

      setPoints(nextPoints);
      setRecordedDistance(nextDistance);
      persistRecovery(currentSession, nextPoints, nextDistance, null);

      if (outcome.isGapMarker) {
        setVisibilityWarning(
          `Signal gap detected (+${Math.round(outcome.distanceFromPreviousMeters)} m jump after delay). Check continuity during review.`,
        );
      }

      const unsynced = nextPoints.filter((p) => p.syncStatus !== 'synced');
      if (unsynced.length >= 5) {
        void syncPendingPoints(nextPoints);
      }
    },
    [persistRecovery, syncPendingPoints],
  );

  const handleStartSession = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !campusId) {
      setError('Administrator session and campus record are required before starting a survey.');
      return;
    }
    if (!surveyName.trim()) {
      setError('Enter a descriptive survey name (e.g., Main Gate to Faculty of Science).');
      return;
    }
    setError(null);
    setStatusNotice(null);

    try {
      const created = await createSurveySessionAdmin({
        campusId,
        administratorId: user.id,
        surveyName: surveyName.trim(),
        startingLocationId: startingLocationId || null,
        notes: sessionNotes || null,
      });
      setSession(created);
      sessionRef.current = created;
      persistRecovery(created, [], 0, null);
      gps.startWatching(handleIncomingTrackReading, { highAccuracy: true });
      await wakeLock.requestWakeLock();
      setStatusNotice('Live GPS recording started. Walk along the campus pedestrian path.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create survey session.');
    }
  };

  const handlePauseRecording = async () => {
    if (!session) return;
    gps.stopWatching();
    await wakeLock.releaseWakeLock();
    const updated = await updateSurveySessionAdmin(session.id, {
      session_status: 'paused',
      recorded_distance_meters: Number(recordedDistance.toFixed(2)),
      point_count: points.length,
    });
    setSession(updated);
    persistRecovery(updated, points, recordedDistance, null);
    await syncPendingPoints();
    setStatusNotice('Survey paused and buffered safely.');
  };

  const handleResumeRecording = async () => {
    if (!session) return;
    const updated = await updateSurveySessionAdmin(session.id, {
      session_status: 'recording',
    });
    setSession(updated);
    sessionRef.current = updated;
    gps.startWatching(handleIncomingTrackReading, { highAccuracy: true });
    await wakeLock.requestWakeLock();
    setVisibilityWarning(null);
    setStatusNotice('GPS recording resumed.');
  };

  const handleFinishRecording = async (targetStatus: 'completed' | 'awaiting_review') => {
    if (!session) return;
    setError(null);
    gps.stopWatching();
    await wakeLock.releaseWakeLock();

    try {
      await syncPendingPoints();
      const processed = buildProcessedGeometryFromPoints(points, 1.5);
      if (processed.processedCoords.length >= 2) {
        const firstCp = checkpoints[0]?.id ?? null;
        const lastCp = checkpoints.length > 1 ? checkpoints[checkpoints.length - 1].id : null;
        await createOrUpdateSurveySegmentAdmin({
          sessionId: session.id,
          startCheckpointId: firstCp,
          endCheckpointId: lastCp,
          segmentName: session.survey_name,
          rawCoords: processed.rawCoords,
          processedCoords: processed.processedCoords,
          distanceMeters: processed.distanceMeters,
          qualityInfo: {
            totalPoints: points.length,
            excludedPoints: processed.excludedCount,
            gapCount: points.filter((p) => p.isGapMarker).length,
          },
          verificationStatus: 'pending_review',
        });
      }

      const updated = await updateSurveySessionAdmin(session.id, {
        session_status: targetStatus,
        review_status: targetStatus === 'awaiting_review' ? 'pending_review' : 'unverified',
        ended_at: new Date().toISOString(),
        recorded_distance_meters: Number(recordedDistance.toFixed(2)),
        point_count: points.length,
        checkpoint_count: checkpoints.length,
        gap_count: points.filter((p) => p.isGapMarker).length,
      });
      setSession(updated);
      clearSurveyRecoverySnapshot();
      setStatusNotice(
        targetStatus === 'awaiting_review'
          ? 'Survey finalized and submitted for verification review.'
          : 'Survey saved as draft.',
      );
      if (targetStatus === 'awaiting_review') {
        navigate(`/admin-nav/field-mapping/review/${session.id}`);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not finalize survey online; unsynced points remain in local recovery buffer.',
      );
    }
  };

  const openCheckpointModal = (type: CheckpointType) => {
    setCheckpointPhotoFile(null);
    setCheckpointModal({
      open: true,
      type,
      label:
        type === 'pedestrian_intersection' || type === 'road_junction'
          ? `Walkway Junction ${checkpoints.length + 1}`
          : type === 'landmark'
            ? `Field Observation ${checkpoints.length + 1}`
            : '',
      locationId: '',
      notes: '',
    });
  };

  const handleSaveCheckpoint = async (e: FormEvent) => {
    e.preventDefault();
    if (!session || !user) return;
    setError(null);
    setSavingCheckpoint(true);

    try {
      const reading =
        gps.currentReading ?? (await gps.captureSingleReading(true));

      let photoId: string | null = null;
      if (checkpointPhotoFile) {
        const targetLocId = checkpointModal.locationId || startingLocationId || locations[0]?.id;
        if (!targetLocId) {
          throw new Error(
            'Select a facility or capture a location first before attaching a photograph to this checkpoint.',
          );
        }
        const uploaded = await uploadCampusPhotoAdmin({
          file: checkpointPhotoFile,
          locationId: targetLocId,
          caption: checkpointModal.label || 'Field survey checkpoint photo',
          altText: `${checkpointModal.label || 'Campus checkpoint'} field survey photograph`,
          photoType: 'exterior',
          photographerOrSource: user.email ?? 'UAT Field Mapper',
          usageAuthorization: 'UAT Navigate field survey',
          uploadedBy: user.id,
        });
        photoId = uploaded.id;
      }

      const cp = await createSurveyCheckpointAdmin({
        sessionId: session.id,
        locationId: checkpointModal.locationId || null,
        checkpointType: checkpointModal.type,
        label: checkpointModal.label.trim() || `${checkpointModal.type} checkpoint`,
        latitude: reading.latitude,
        longitude: reading.longitude,
        accuracyMeters: reading.accuracyMeters,
        notes: checkpointModal.notes || null,
        photoId,
        capturedAtIso: reading.recordedAtIso,
      });

      const nextCheckpoints = [...checkpoints, cp];
      setCheckpoints(nextCheckpoints);
      await updateSurveySessionAdmin(session.id, {
        checkpoint_count: nextCheckpoints.length,
      });
      setCheckpointModal((prev) => ({ ...prev, open: false }));
      setStatusNotice(`Saved checkpoint "${cp.label}" (±${Math.round(reading.accuracyMeters)} m).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save checkpoint.');
    } finally {
      setSavingCheckpoint(false);
    }
  };

  // Stationary Multi-Sample Capture for Guided Location Capture
  const handleCollectStationarySample = async () => {
    setSamplingBusy(true);
    setError(null);
    try {
      const sample = await gps.captureSingleReading(true);
      setCaptureSamples((prev) => [...prev, sample]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not obtain GPS sample.');
    } finally {
      setSamplingBusy(false);
    }
  };

  const captureSummary = useMemo(
    () => aggregateStationarySamples(captureSamples),
    [captureSamples],
  );

  const handleSaveCapturedLocation = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !campusId || !captureSummary) return;
    if (!locName.trim() || !locCategoryId) {
      setError('Location name and category are required.');
      return;
    }

    setSavingNewLocation(true);
    setError(null);
    try {
      const createdLoc = await saveLocationAdmin(
        {
          campus_id: campusId,
          category_id: locCategoryId,
          faculty_id: locFacultyId || null,
          department_id: locDepartmentId || null,
          parent_location_id: null,
          name: locName.trim(),
          slug: `${slugify(locName.trim())}-${Date.now().toString().slice(-4)}`,
          alt_names: [],
          description: locDescription.trim() || null,
          latitude: captureSummary.representativeLatitude,
          longitude: captureSummary.representativeLongitude,
          floor_info: locFloorRoom.trim() || null,
          room_number: null,
          entrance_instructions: locEntranceNotes.trim() || null,
          accessibility_notes: null,
          opening_hours: null,
          public_contact: null,
          survey_accuracy_meters: captureSummary.representativeAccuracyMeters,
          collection_method: 'field_gps',
          coordinate_provenance: `Stationary GPS multi-sample (${captureSummary.usedSampleCount}/${captureSummary.sampleCount} samples, spread ${captureSummary.spreadMeters} m)`,
          verification_status: 'pending_review',
          verification_notes: 'Captured in live field survey recorder; awaiting reviewer check.',
          publication_status: 'draft',
        },
        user.id,
      );

      setLocations((prev) => [createdLoc, ...prev]);

      let photoId: string | null = null;
      if (locPhotoFile) {
        const uploaded = await uploadCampusPhotoAdmin({
          file: locPhotoFile,
          locationId: createdLoc.id,
          caption: `${createdLoc.name} field reference photograph`,
          altText: `${createdLoc.name} exterior view captured during UAT campus survey`,
          photoType: 'exterior',
          photographerOrSource: user.email ?? 'UAT Field Mapper',
          usageAuthorization: 'UAT Navigate field survey',
          uploadedBy: user.id,
        });
        photoId = uploaded.id;
      }

      if (session) {
        const cp = await createSurveyCheckpointAdmin({
          sessionId: session.id,
          locationId: createdLoc.id,
          checkpointType: 'building_entrance',
          label: createdLoc.name,
          latitude: captureSummary.representativeLatitude,
          longitude: captureSummary.representativeLongitude,
          accuracyMeters: captureSummary.representativeAccuracyMeters,
          notes: locEntranceNotes.trim() || 'Captured draft campus location',
          photoId,
        });
        const nextCps = [...checkpoints, cp];
        setCheckpoints(nextCps);
        await updateSurveySessionAdmin(session.id, {
          checkpoint_count: nextCps.length,
        });
      } else {
        setStartingLocationId(createdLoc.id);
      }

      setCaptureLocationOpen(false);
      setCaptureSamples([]);
      setLocName('');
      setLocDescription('');
      setLocEntranceNotes('');
      setLocFloorRoom('');
      setLocPhotoFile(null);
      setStatusNotice(
        `Saved draft location "${createdLoc.name}" (±${Math.round(
          captureSummary.representativeAccuracyMeters,
        )} m). Ready for review before public publishing.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save captured location.');
    } finally {
      setSavingNewLocation(false);
    }
  };

  const mapMarkers: MapMarkerItem[] = useMemo(() => {
    return checkpoints.map((cp) => ({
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
    }));
  }, [checkpoints]);

  const mapPolylines: MapPolylineItem[] = useMemo(() => {
    const eligible = points.filter((p) => !p.isExcluded);
    if (eligible.length < 2) return [];
    return [
      {
        id: 'active-survey-track',
        coords: eligible.map((p) => ({ latitude: p.latitude, longitude: p.longitude })),
        color: '#ED2637',
        weight: 4,
        label: 'Live GPS survey track',
      },
    ];
  }, [points]);

  const gpsBadge = formatQualityBadge(gps.currentReading?.accuracyMeters ?? null);
  const unsyncedCount = points.filter((p) => p.syncStatus !== 'synced').length;

  return (
    <AdminLayout
      title={session ? session.survey_name : 'New Campus Field Survey'}
      subtitle="Live mobile GPS walkway recorder, digital compass, and stationary location capture"
    >
      {/* Top Field Telemetry Strip */}
      <div className="mb-4 grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="lg:col-span-7 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${gpsBadge.className}`}
            >
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{gpsBadge.label}</span>
            </span>

            <span
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium ${
                isOnline
                  ? 'border-[#39865F]/30 bg-[#E6EFE9] text-[#205A3E]'
                  : 'border-[#ED2637]/40 bg-[#FDECEE] text-[#ED2637]'
              }`}
            >
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              <span>{isOnline ? 'Online' : 'Offline Buffer'}</span>
            </span>

            {wakeLock.supported ? (
              <button
                type="button"
                onClick={() =>
                  wakeLock.active ? void wakeLock.releaseWakeLock() : void wakeLock.requestWakeLock()
                }
                className="inline-flex items-center gap-1 rounded-md border border-[#DCE5DF] bg-[#F3F7F4] px-2.5 py-1 text-xs font-medium text-[#17231E] cursor-pointer"
              >
                {wakeLock.active ? (
                  <Lock className="h-3.5 w-3.5 text-[#205A3E]" />
                ) : (
                  <Unlock className="h-3.5 w-3.5 text-[#61736B]" />
                )}
                <span>{wakeLock.active ? 'Screen Awake' : 'Allow Wake Lock'}</span>
              </button>
            ) : null}
          </div>

          <div className="text-xs font-mono text-[#43554D] tabular-nums">
            {gps.currentReading
              ? `${gps.currentReading.latitude.toFixed(6)}, ${gps.currentReading.longitude.toFixed(6)}`
              : 'Waiting for coordinates'}
          </div>
        </div>

        <div className="lg:col-span-5">
          <DigitalCompassCard
            compact
            gpsCourseDegrees={gps.currentReading?.headingDegrees ?? null}
          />
        </div>
      </div>

      {/* Errors, Warnings & Sync Notices */}
      {gps.error ? (
        <div
          role="alert"
          className="mb-4 rounded-[var(--radius-control)] border border-[#ED2637]/40 bg-[#FDECEE] p-3 text-xs text-[#ED2637]"
        >
          <strong>GPS Notice:</strong> {gps.error.message}
        </div>
      ) : null}

      {visibilityWarning ? (
        <div className="mb-4 flex items-start gap-2 rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3 text-xs text-[#ED2637]">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{visibilityWarning}</span>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="mb-4 rounded-[var(--radius-control)] border border-[#ED2637]/40 bg-[#FDECEE] p-3 text-xs text-[#ED2637]"
        >
          {error}
        </div>
      ) : null}

      {statusNotice ? (
        <div className="mb-4 flex items-center gap-2 rounded-[var(--radius-control)] border border-[#39865F]/30 bg-[#E6EFE9] p-3 text-xs font-medium text-[#205A3E]">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{statusNotice}</span>
        </div>
      ) : null}

      {/* Main Split: Setup/Controls + Live Map */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left / Top Field Controls */}
        <div className="lg:col-span-5 space-y-4">
          {/* Guided Capture Location Button (Always available before or during walk) */}
          <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 shadow-[var(--shadow-card)] flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#17231E]">
                Capture a Campus Location
              </h2>
              <p className="text-xs text-[#43554D]">
                Multi-sample stationary GPS + photo + building metadata (saved as draft).
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setCaptureSamples([]);
                setCaptureLocationOpen(true);
              }}
              className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] border border-[#205A3E] bg-[#E6EFE9] px-3.5 py-2 text-xs font-semibold text-[#205A3E] hover:bg-[#DCEAE1] cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Capture Location</span>
            </button>
          </div>

          {!session ? (
            <form
              onSubmit={handleStartSession}
              className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] space-y-4"
            >
              <h2 className="text-base font-bold text-[#17231E]">
                1. Configure &amp; Start Path Survey
              </h2>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Survey Route / Walkway Name *
                </label>
                <input
                  type="text"
                  required
                  value={surveyName}
                  onChange={(e) => setSurveyName(e.target.value)}
                  placeholder="e.g., Main Gate to Faculty of Science Walkway"
                  className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Starting Campus Location (optional)
                </label>
                <select
                  value={startingLocationId}
                  onChange={(e) => setStartingLocationId(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                >
                  <option value="">Select mapped/draft facility...</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name} ({loc.verification_status})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Field Notes (optional)
                </label>
                <textarea
                  rows={2}
                  value={sessionNotes}
                  onChange={(e) => setSessionNotes(e.target.value)}
                  placeholder="Surface condition, shade, stairs, or gate access notes..."
                  className="mt-1.5 w-full rounded-[var(--radius-control)] border border-[#C3D2C8] p-3 text-sm"
                />
              </div>

              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void gps.captureSingleReading(true)}
                  className="inline-flex min-h-[46px] items-center justify-center rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-4 py-2 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
                >
                  Test Current GPS
                </button>
                <button
                  type="submit"
                  disabled={loadingInit || !campusId}
                  className="flex-1 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[#205A3E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#184730] disabled:opacity-50 cursor-pointer"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>Start Recording</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] space-y-4">
              {/* Live Metrics */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-[#F3F7F4] p-3">
                  <p className="text-[11px] text-[#61736B]">Distance</p>
                  <p className="text-lg font-bold tabular-nums text-[#17231E]">
                    {Math.round(recordedDistance)} m
                  </p>
                </div>
                <div className="rounded-lg bg-[#F3F7F4] p-3">
                  <p className="text-[11px] text-[#61736B]">Track Pts</p>
                  <p className="text-lg font-bold tabular-nums text-[#17231E]">
                    {points.length}
                  </p>
                </div>
                <div className="rounded-lg bg-[#F3F7F4] p-3">
                  <p className="text-[11px] text-[#61736B]">Checkpoints</p>
                  <p className="text-lg font-bold tabular-nums text-[#17231E]">
                    {checkpoints.length}
                  </p>
                </div>
              </div>

              {lastGpsSkipNotice ? (
                <p className="text-xs text-[#61736B]">{lastGpsSkipNotice}</p>
              ) : null}

              {/* Large Touch Recording Controls */}
              <div className="grid grid-cols-2 gap-2.5">
                {session.session_status === 'recording' ? (
                  <button
                    type="button"
                    onClick={() => void handlePauseRecording()}
                    className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[#17231E] bg-[#17231E] px-4 py-2.5 text-sm font-semibold text-white cursor-pointer"
                  >
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    <span>Pause Recording</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleResumeRecording()}
                    className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[#205A3E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#184730] cursor-pointer"
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    <span>Resume Recording</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void syncPendingPoints()}
                  disabled={syncing || unsyncedCount === 0 || !isOnline}
                  className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-4 py-2.5 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4] disabled:opacity-50 cursor-pointer"
                >
                  <CloudUpload className="h-4 w-4 text-[#205A3E]" aria-hidden="true" />
                  <span>
                    {syncing
                      ? 'Syncing...'
                      : unsyncedCount > 0
                        ? `Sync (${unsyncedCount})`
                        : 'Synced'}
                  </span>
                </button>
              </div>

              {/* Field Checkpoint Touch Grid */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => openCheckpointModal('facility_stop')}
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#39865F]/40 bg-[#E6EFE9] px-3 py-2 text-xs font-semibold text-[#205A3E] cursor-pointer"
                >
                  <Flag className="h-4 w-4" aria-hidden="true" />
                  <span>Mark Stop</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCheckpointModal('pedestrian_intersection')}
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 py-2 text-xs font-semibold text-[#17231E] cursor-pointer"
                >
                  <MapPin className="h-4 w-4 text-[#ED2637]" aria-hidden="true" />
                  <span>Mark Junction</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCheckpointModal('building_entrance')}
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 py-2 text-xs font-semibold text-[#17231E] cursor-pointer"
                >
                  <Camera className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
                  <span>Take Photograph</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCheckpointModal('landmark')}
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 py-2 text-xs font-semibold text-[#17231E] cursor-pointer"
                >
                  <span>Add Note</span>
                </button>
              </div>

              {/* Finish / Review Controls */}
              <div className="border-t border-[#DCE5DF] pt-4 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleFinishRecording('completed')}
                  className="flex-1 inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-4 py-2 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
                >
                  <span>Save Draft</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleFinishRecording('awaiting_review')}
                  className="flex-1 inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[#ED2637] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Finish &amp; Review</span>
                </button>
              </div>

              <div className="text-right">
                <Link
                  to={`/admin-nav/field-mapping/review/${session.id}`}
                  className="text-xs font-semibold text-[#205A3E] hover:underline"
                >
                  Open Survey Inspector →
                </Link>
              </div>
            </div>
          )}

          {/* Recorded Checkpoints Summary */}
          {checkpoints.length > 0 ? (
            <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#61736B]">
                Captured Checkpoints ({checkpoints.length})
              </h3>
              <ul className="mt-2.5 space-y-2 text-xs">
                {checkpoints.map((cp) => (
                  <li
                    key={cp.id}
                    className="flex items-center justify-between gap-2 rounded-md bg-[#F3F7F4] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#17231E] truncate">{cp.label}</p>
                      <p className="text-[11px] text-[#61736B]">
                        {cp.checkpoint_type} · {Number(cp.latitude).toFixed(6)},{' '}
                        {Number(cp.longitude).toFixed(6)}
                      </p>
                    </div>
                    {cp.accuracy_meters !== null ? (
                      <span className="shrink-0 tabular-nums text-[#43554D]">
                        ±{Math.round(Number(cp.accuracy_meters))} m
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        {/* Live Field Map */}
        <div className="lg:col-span-7">
          <CampusMapProviderCanvas
            verifiedCenter={verifiedCenter}
            defaultZoom={17}
            markers={mapMarkers}
            polylines={mapPolylines}
            userLocation={
              gps.currentReading
                ? {
                    latitude: gps.currentReading.latitude,
                    longitude: gps.currentReading.longitude,
                    accuracyMeters: gps.currentReading.accuracyMeters,
                    headingDegrees: gps.currentReading.headingDegrees,
                  }
                : null
            }
            onCenterOnUser={() => void gps.captureSingleReading(true)}
            heightClassName="h-[380px] sm:h-[520px] lg:h-[600px]"
          />
        </div>
      </div>

      {/* Quick Checkpoint / Junction / Photo Modal */}
      {checkpointModal.open ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <form
            onSubmit={handleSaveCheckpoint}
            className="w-full max-w-md rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#17231E]">
                Record Field Checkpoint ({checkpointModal.type})
              </h2>
              <button
                type="button"
                onClick={() => setCheckpointModal((p) => ({ ...p, open: false }))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DCE5DF] cursor-pointer"
                aria-label="Close checkpoint modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#17231E]">
                Checkpoint Label *
              </label>
              <input
                type="text"
                required
                value={checkpointModal.label}
                onChange={(e) =>
                  setCheckpointModal((p) => ({ ...p, label: e.target.value }))
                }
                placeholder="e.g., Library North Entrance or Covered Walkway Junction"
                className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#17231E]">
                Link to Existing Location (optional)
              </label>
              <select
                value={checkpointModal.locationId}
                onChange={(e) =>
                  setCheckpointModal((p) => ({ ...p, locationId: e.target.value }))
                }
                className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
              >
                <option value="">Standalone junction / waypoint</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#17231E]">
                Field Photograph (optional, EXIF stripped before upload)
              </label>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e: ChangeEvent<HTMLInputElement>) =>
                  setCheckpointPhotoFile(e.target.files?.[0] ?? null)
                }
                className="mt-1.5 block w-full text-xs text-[#43554D]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#17231E]">
                Notes (optional)
              </label>
              <textarea
                rows={2}
                value={checkpointModal.notes}
                onChange={(e) =>
                  setCheckpointModal((p) => ({ ...p, notes: e.target.value }))
                }
                className="mt-1.5 w-full rounded-[var(--radius-control)] border border-[#C3D2C8] p-2.5 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCheckpointModal((p) => ({ ...p, open: false }))}
                className="min-h-[40px] rounded-[var(--radius-control)] border border-[#DCE5DF] px-4 text-xs font-semibold text-[#17231E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCheckpoint}
                className="min-h-[40px] rounded-[var(--radius-control)] bg-[#205A3E] px-4 text-xs font-semibold text-white hover:bg-[#184730] cursor-pointer"
              >
                {savingCheckpoint ? 'Saving...' : 'Save Checkpoint'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Guided 4-Step Capture Campus Location Modal */}
      {captureLocationOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
        >
          <form
            onSubmit={handleSaveCapturedLocation}
            className="my-8 w-full max-w-lg rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#17231E]">
                Guided Capture: Campus Location
              </h2>
              <button
                type="button"
                onClick={() => setCaptureLocationOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DCE5DF] cursor-pointer"
                aria-label="Close capture location modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Step A: Multi-sample stationary GPS */}
            <div className="rounded-[var(--radius-control)] border border-[#DCE5DF] bg-[#F3F7F4] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#17231E]">
                  Step A · Stationary Multi-Sample GPS (3–5 readings recommended)
                </p>
                <button
                  type="button"
                  onClick={() => void handleCollectStationarySample()}
                  disabled={samplingBusy}
                  className="min-h-[36px] rounded-[var(--radius-control)] bg-[#205A3E] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  {samplingBusy
                    ? 'Reading...'
                    : `Take Sample (${captureSamples.length})`}
                </button>
              </div>

              {captureSummary ? (
                <div className="text-xs text-[#17231E] space-y-1">
                  <p className="font-mono">
                    {captureSummary.representativeLatitude.toFixed(7)},{' '}
                    {captureSummary.representativeLongitude.toFixed(7)}
                  </p>
                  <p className="text-[#43554D]">
                    Weighted uncertainty: ±{captureSummary.representativeAccuracyMeters} m ·
                    Spread: {captureSummary.spreadMeters} m · Samples used:{' '}
                    {captureSummary.usedSampleCount}/{captureSummary.sampleCount}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-[#61736B]">
                  Stand outside the primary entrance and collect multiple GPS samples to compute a weighted centroid.
                </p>
              )}
            </div>

            {/* Step B: Photo */}
            <div>
              <label className="block text-xs font-semibold text-[#17231E]">
                Step B · Take / Attach Entrance Photo (EXIF stripped)
              </label>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e: ChangeEvent<HTMLInputElement>) =>
                  setLocPhotoFile(e.target.files?.[0] ?? null)
                }
                className="mt-1.5 block w-full text-xs text-[#43554D]"
              />
            </div>

            {/* Step C: Metadata */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#17231E]">
                  Step C · Facility Name *
                </label>
                <input
                  type="text"
                  required
                  value={locName}
                  onChange={(e) => setLocName(e.target.value)}
                  placeholder="e.g., Faculty of Science Main Block"
                  className="mt-1 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Category *
                </label>
                <select
                  required
                  value={locCategoryId}
                  onChange={(e) => setLocCategoryId(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Faculty (optional)
                </label>
                <select
                  value={locFacultyId}
                  onChange={(e) => setLocFacultyId(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                >
                  <option value="">None</option>
                  {faculties.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Department (optional)
                </label>
                <select
                  value={locDepartmentId}
                  onChange={(e) => setLocDepartmentId(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                >
                  <option value="">None</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Floor / Room Note (optional)
                </label>
                <input
                  type="text"
                  value={locFloorRoom}
                  onChange={(e) => setLocFloorRoom(e.target.value)}
                  placeholder="e.g., Ground Floor"
                  className="mt-1 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#17231E]">
                  Entrance Instructions
                </label>
                <input
                  type="text"
                  value={locEntranceNotes}
                  onChange={(e) => setLocEntranceNotes(e.target.value)}
                  placeholder="e.g., Enter through the covered portico facing the central quad"
                  className="mt-1 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#17231E]">
                  Description (optional)
                </label>
                <textarea
                  rows={2}
                  value={locDescription}
                  onChange={(e) => setLocDescription(e.target.value)}
                  className="mt-1 w-full rounded-[var(--radius-control)] border border-[#C3D2C8] p-2.5 text-sm"
                />
              </div>
            </div>

            {/* Step D: Save Draft */}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCaptureLocationOpen(false)}
                className="min-h-[42px] rounded-[var(--radius-control)] border border-[#DCE5DF] px-4 text-xs font-semibold text-[#17231E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!captureSummary || savingNewLocation}
                className="min-h-[42px] rounded-[var(--radius-control)] bg-[#205A3E] px-5 text-xs font-semibold text-white hover:bg-[#184730] disabled:opacity-50 cursor-pointer"
              >
                {savingNewLocation ? 'Saving Draft...' : 'Save Draft Location'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </AdminLayout>
  );
}
