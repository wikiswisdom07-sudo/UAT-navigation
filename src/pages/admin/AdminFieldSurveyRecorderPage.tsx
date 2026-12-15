import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Compass,
  Flag,
  Lock,
  MapPin,
  Pause,
  Play,
  Plus,
  RefreshCw,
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
import { PhotoPickerField } from '../../components/media/PhotoPickerField';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  aggregateStationarySamples,
  classifyGpsAccuracy,
  evaluateTrackPoint,
  type EvaluatedTrackPoint,
  type RawGpsReading,
} from '../../lib/geospatial/gpsQuality';
import { prepareProposedSegmentsFromSession } from '../../lib/geospatial/guidedRouteBuilder';
import {
  clearSurveyRecoverySnapshot,
  loadSurveyRecoverySnapshot,
  saveSurveyRecoverySnapshot,
  type SurveyRecoverySnapshot,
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
import type {
  CategoryRow,
  DepartmentRow,
  FacultyRow,
  LocationRow,
} from '../../lib/services/campusDataService';
import type { CheckpointType } from '../../lib/supabase/schema.types';
import { slugify } from '../../lib/validation/locationValidation';

type PlaceSelectionMode = 'existing' | 'academic' | 'new';

function formatFriendlyGpsBadge(accuracyMeters: number | null): {
  label: string;
  className: string;
} {
  if (accuracyMeters === null) {
    return {
      label: 'Waiting for GPS',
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
      className: 'border-[#C3D2C8] bg-[#F3F7F4] text-[#17231E]',
    };
  }
  return {
    label: `Poor GPS (±${Math.round(accuracyMeters)} m)`,
    className: 'border-[#ED2637]/40 bg-[#FDECEE] text-[#ED2637]',
  };
}

export function AdminFieldSurveyRecorderPage() {
  const { id: routeSessionId } = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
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
  const [points, setPoints] = useState<EvaluatedTrackPoint[]>([]);
  const [checkpoints, setCheckpoints] = useState<CheckpointRow[]>([]);
  const [recordedDistance, setRecordedDistance] = useState(0);
  const [lastGpsSkipNotice, setLastGpsSkipNotice] = useState<string | null>(null);
  const [visibilityWarning, setVisibilityWarning] = useState<string | null>(null);
  const [unfinishedRecovery, setUnfinishedRecovery] = useState<SurveyRecoverySnapshot | null>(null);

  const [loadingInit, setLoadingInit] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [startingWalk, setStartingWalk] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Non-fatal photo retry state
  const [pendingRetryPhoto, setPendingRetryPhoto] = useState<{
    file: File;
    locationId: string;
    locationName: string;
  } | null>(null);
  const [retryingPhoto, setRetryingPhoto] = useState(false);

  // Stage 2: Mark Your Starting Place state
  const [startMode, setStartMode] = useState<PlaceSelectionMode>('new');
  const [startSearch, setStartSearch] = useState('');
  const [startLocationId, setStartLocationId] = useState('');
  const [startAcademicKey, setStartAcademicKey] = useState('');
  const [startPlaceName, setStartPlaceName] = useState('');
  const [startCategoryId, setStartCategoryId] = useState('');
  const [startFacultyId, setStartFacultyId] = useState('');
  const [startDepartmentId, setStartDepartmentId] = useState('');
  const [startParentBuildingId, setStartParentBuildingId] = useState('');
  const [startFloorInfo, setStartFloorInfo] = useState('');
  const [startEntranceNotes, setStartEntranceNotes] = useState('');
  const [startPhotoFile, setStartPhotoFile] = useState<File | null>(null);
  const [walkNameInput, setWalkNameInput] = useState('');

  // Stage 3: Walking Screen UI toggles
  const [moreOptionsOpen, setMoreOptionsOpen] = useState(false);
  const [gpsDetailsOpen, setGpsDetailsOpen] = useState(false);

  // Stage 4: Mark Another Place While Walking Modal
  const [markPlaceOpen, setMarkPlaceOpen] = useState(false);
  const [markSamples, setMarkSamples] = useState<RawGpsReading[]>([]);
  const [markSamplingBusy, setMarkSamplingBusy] = useState(false);
  const [markMode, setMarkMode] = useState<PlaceSelectionMode>('new');
  const [markSearch, setMarkSearch] = useState('');
  const [markExistingLocationId, setMarkExistingLocationId] = useState('');
  const [markAcademicKey, setMarkAcademicKey] = useState('');
  const [markPlaceName, setMarkPlaceName] = useState('');
  const [markCategoryId, setMarkCategoryId] = useState('');
  const [markFacultyId, setMarkFacultyId] = useState('');
  const [markDepartmentId, setMarkDepartmentId] = useState('');
  const [markParentBuildingId, setMarkParentBuildingId] = useState('');
  const [markFloorInfo, setMarkFloorInfo] = useState('');
  const [markEntranceNotes, setMarkEntranceNotes] = useState('');
  const [markPhotoFile, setMarkPhotoFile] = useState<File | null>(null);
  const [savingStopPlace, setSavingStopPlace] = useState(false);

  // More Options: Junction / Note / Additional Photo Modal
  const [checkpointModal, setCheckpointModal] = useState<{
    open: boolean;
    type: CheckpointType;
    label: string;
    locationId: string;
    notes: string;
  }>({
    open: false,
    type: 'pedestrian_intersection',
    label: '',
    locationId: '',
    notes: '',
  });
  const [checkpointPhotoFile, setCheckpointPhotoFile] = useState<File | null>(null);
  const [savingCheckpoint, setSavingCheckpoint] = useState(false);

  // Guards against double-tap duplicate submissions
  const startingGuardRef = useRef(false);
  const savingStopGuardRef = useRef(false);
  const pointsRef = useRef<EvaluatedTrackPoint[]>([]);
  pointsRef.current = points;
  const distanceRef = useRef(0);
  distanceRef.current = recordedDistance;
  const sessionRef = useRef<SurveySessionRow | null>(null);
  sessionRef.current = session;

  // Initialize reference lists, query param pre-selection, or existing session resume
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
          setStartCategoryId(refData.categories[0].id);
          setMarkCategoryId(refData.categories[0].id);
        }

        const qLocationId = searchParams.get('locationId');
        const qFacultyId = searchParams.get('facultyId');
        const qDepartmentId = searchParams.get('departmentId');

        if (!routeSessionId) {
          if (qLocationId) {
            const matchedLoc = refData.locations.find((l) => l.id === qLocationId);
            if (matchedLoc) {
              setStartMode('existing');
              setStartLocationId(matchedLoc.id);
              setWalkNameInput(`Walk from ${matchedLoc.name}`);
            }
          } else if (qDepartmentId) {
            const dept = refData.departments.find((d) => d.id === qDepartmentId);
            if (dept) {
              setStartMode('academic');
              setStartAcademicKey(`department:${dept.id}`);
              setStartDepartmentId(dept.id);
              setStartFacultyId(dept.faculty_id);
              setStartPlaceName(dept.name);
              setWalkNameInput(`Walk from ${dept.name}`);
            }
          } else if (qFacultyId) {
            const fac = refData.faculties.find((f) => f.id === qFacultyId);
            if (fac) {
              setStartMode('academic');
              setStartAcademicKey(`faculty:${fac.id}`);
              setStartFacultyId(fac.id);
              setStartPlaceName(fac.name);
              setWalkNameInput(`Walk from ${fac.name}`);
            }
          }

          const localSnap = loadSurveyRecoverySnapshot();
          if (
            localSnap &&
            (!user?.id || !localSnap.administratorId || localSnap.administratorId === user.id)
          ) {
            setUnfinishedRecovery(localSnap);
          }
        }

        if (routeSessionId) {
          const detail = await fetchSurveySessionDetailAdmin(routeSessionId);
          if (!active) return;
          if (detail.session) {
            setSession(detail.session);
            setWalkNameInput(detail.session.survey_name);

            const dbPoints: EvaluatedTrackPoint[] = detail.points.map((pt) => ({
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
              distanceFromPreviousMeters: 0,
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
          setError(err instanceof Error ? err.message : 'Failed to load guided mapping setup.');
        }
      } finally {
        if (active) setLoadingInit(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [routeSessionId, searchParams, user?.id]);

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
            ? `Saved safely on this phone; sync will retry when connection improves (${err.message}).`
            : 'Saved safely on this phone; waiting for stronger internet connection to sync.',
        );
      } finally {
        setSyncing(false);
      }
    },
    [isOnline, persistRecovery],
  );

  // Warn and preserve snapshot when screen locks or browser is backgrounded
  useEffect(() => {
    const handleVisibility = () => {
      const s = sessionRef.current;
      if (!s || s.session_status !== 'recording') return;
      if (document.hidden) {
        const note =
          'Recording interrupted when your screen locked or switched apps. Keep walking and tap Resume if needed.';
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
            ? 'Holding steady — waiting for you to walk'
            : 'Filtering shaky GPS signal',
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
          'GPS signal pause detected during your walk. You can review this section after finishing.',
        );
      }

      const unsynced = nextPoints.filter((p) => p.syncStatus !== 'synced');
      if (unsynced.length >= 5) {
        void syncPendingPoints(nextPoints);
      }
    },
    [persistRecovery, syncPendingPoints],
  );

  // Academic options list (Faculties & Departments with quick status info)
  const academicOptions = useMemo(() => {
    const mappedFacultyIds = new Set(
      locations.filter((l) => l.faculty_id).map((l) => l.faculty_id as string),
    );
    const mappedDeptIds = new Set(
      locations.filter((l) => l.department_id).map((l) => l.department_id as string),
    );
    return [
      ...faculties.map((f) => ({
        key: `faculty:${f.id}`,
        kind: 'faculty' as const,
        id: f.id,
        facultyId: f.id,
        departmentId: '',
        name: f.name,
        label: `${f.name} (Faculty)${mappedFacultyIds.has(f.id) ? ' · Already linked' : ' · Not mapped yet'}`,
      })),
      ...departments.map((d) => ({
        key: `department:${d.id}`,
        kind: 'department' as const,
        id: d.id,
        facultyId: d.faculty_id,
        departmentId: d.id,
        name: d.name,
        label: `${d.name} (Department)${mappedDeptIds.has(d.id) ? ' · Already linked' : ' · Not mapped yet'}`,
      })),
    ];
  }, [faculties, departments, locations]);

  const filteredStartLocations = useMemo(() => {
    const q = startSearch.trim().toLowerCase();
    return locations.filter((l) => !q || l.name.toLowerCase().includes(q));
  }, [locations, startSearch]);

  const filteredMarkLocations = useMemo(() => {
    const q = markSearch.trim().toLowerCase();
    return locations.filter((l) => !q || l.name.toLowerCase().includes(q));
  }, [locations, markSearch]);

  const handleGetMyLocation = async () => {
    setError(null);
    setStatusNotice(null);
    try {
      const reading = await gps.captureSingleReading(true);
      setStatusNotice(
        `GPS ready (±${Math.round(reading.accuracyMeters)} m). You are ready to mark your starting place.`,
      );
    } catch {
      setError('Waiting for your location. Move to an open outdoor area and try again.');
    }
  };

  const handleRetryPendingPhoto = async () => {
    if (!pendingRetryPhoto || !user) return;
    setRetryingPhoto(true);
    setError(null);
    try {
      await uploadCampusPhotoAdmin({
        file: pendingRetryPhoto.file,
        locationId: pendingRetryPhoto.locationId,
        caption: `${pendingRetryPhoto.locationName} entrance photo`,
        altText: `${pendingRetryPhoto.locationName} campus building photograph`,
        photoType: 'exterior',
        photographerOrSource: user.email ?? 'UAT Field Mapper',
        usageAuthorization: 'UAT Navigate guided mapping',
        uploadedBy: user.id,
      });
      setStatusNotice(`Photo uploaded for "${pendingRetryPhoto.locationName}".`);
      setPendingRetryPhoto(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Photo retry failed: ${err.message}`
          : 'Photo upload still failed. You can add it later during Review.',
      );
    } finally {
      setRetryingPhoto(false);
    }
  };

  // Stage 2 submit: Save Starting Place & Start Walking (guarded against double submission)
  const handleStartGuidedWalk = async (event: FormEvent) => {
    event.preventDefault();
    if (startingGuardRef.current) return;
    if (!user || !campusId) {
      setError('Please wait for your campus setup to finish loading.');
      return;
    }

    // Validate chosen starting place
    let resolvedName = '';
    if (startMode === 'existing') {
      const found = locations.find((l) => l.id === startLocationId);
      if (!found) {
        setError('Choose a starting place from the list or switch to Add New Place.');
        return;
      }
      resolvedName = found.name;
    } else if (startMode === 'academic') {
      const opt = academicOptions.find((o) => o.key === startAcademicKey);
      if (!opt && !startPlaceName.trim()) {
        setError('Select a Faculty or Department to map.');
        return;
      }
      resolvedName = startPlaceName.trim() || opt?.name || '';
    } else {
      if (!startPlaceName.trim() || !startCategoryId) {
        setError('Enter the name and type of your starting place.');
        return;
      }
      resolvedName = startPlaceName.trim();
    }

    startingGuardRef.current = true;
    setStartingWalk(true);
    setError(null);
    setStatusNotice(null);

    try {
      // Obtain GPS reading for starting spot (reuse recent reading if < 15s old)
      let startReading = gps.currentReading;
      if (
        !startReading ||
        Date.now() - Date.parse(startReading.recordedAtIso) > 15000
      ) {
        try {
          startReading = await gps.captureSingleReading(true);
        } catch {
          setError(
            'Waiting for your location. Move to an open outdoor area and try again.',
          );
          return;
        }
      }

      // Save or update starting place
      let savedPlace: LocationRow;
      if (startMode === 'existing') {
        const existing = locations.find((l) => l.id === startLocationId)!;
        if (existing.latitude === null || existing.longitude === null) {
          savedPlace = await saveLocationAdmin(
            {
              id: existing.id,
              campus_id: existing.campus_id,
              category_id: existing.category_id,
              faculty_id: existing.faculty_id,
              department_id: existing.department_id,
              parent_location_id: existing.parent_location_id,
              name: existing.name,
              slug: existing.slug,
              alt_names: existing.alt_names,
              description: existing.description,
              latitude: startReading.latitude,
              longitude: startReading.longitude,
              floor_info: existing.floor_info,
              room_number: existing.room_number,
              entrance_instructions:
                startEntranceNotes.trim() || existing.entrance_instructions,
              accessibility_notes: existing.accessibility_notes,
              opening_hours: existing.opening_hours,
              public_contact: existing.public_contact,
              survey_accuracy_meters: startReading.accuracyMeters,
              collection_method: 'field_gps',
              coordinate_provenance: `Guided campus mapping start point (±${Math.round(
                startReading.accuracyMeters,
              )} m)`,
              verification_status: 'pending_review',
              verification_notes: existing.verification_notes,
              publication_status:
                existing.publication_status === 'published' ? 'published' : 'draft',
            },
            user.id,
          );
          setLocations((prev) =>
            prev.map((l) => (l.id === savedPlace.id ? savedPlace : l)),
          );
        } else {
          savedPlace = existing;
        }
      } else {
        const academicOpt =
          startMode === 'academic'
            ? academicOptions.find((o) => o.key === startAcademicKey)
            : null;
        const resolvedCategoryId = startCategoryId || categories[0]?.id;
        if (!resolvedCategoryId) {
          setError('No place categories are configured yet.');
          return;
        }
        savedPlace = await saveLocationAdmin(
          {
            campus_id: campusId,
            category_id: resolvedCategoryId,
            faculty_id: academicOpt?.facultyId || startFacultyId || null,
            department_id: academicOpt?.departmentId || startDepartmentId || null,
            parent_location_id: startParentBuildingId || null,
            name: resolvedName,
            slug: `${slugify(resolvedName)}-${Date.now().toString(36).slice(-4)}`,
            alt_names: [],
            description: null,
            latitude: startReading.latitude,
            longitude: startReading.longitude,
            floor_info: startFloorInfo.trim() || null,
            room_number: null,
            entrance_instructions: startEntranceNotes.trim() || null,
            accessibility_notes: null,
            opening_hours: null,
            public_contact: null,
            survey_accuracy_meters: startReading.accuracyMeters,
            collection_method: 'field_gps',
            coordinate_provenance: `Guided campus mapping start point (±${Math.round(
              startReading.accuracyMeters,
            )} m)`,
            verification_status: 'pending_review',
            verification_notes: 'Captured at start of guided mapping walk.',
            publication_status: 'draft',
          },
          user.id,
        );
        setLocations((prev) => [savedPlace, ...prev]);
      }

      // Optional photo upload — NON-FATAL if network or storage rejects it
      let startPhotoId: string | null = null;
      if (startPhotoFile) {
        try {
          const uploaded = await uploadCampusPhotoAdmin({
            file: startPhotoFile,
            locationId: savedPlace.id,
            caption: `${savedPlace.name} entrance photo`,
            altText: `${savedPlace.name} campus building entrance`,
            photoType: 'exterior',
            photographerOrSource: user.email ?? 'UAT Field Mapper',
            usageAuthorization: 'UAT Navigate guided mapping',
            uploadedBy: user.id,
          });
          startPhotoId = uploaded.id;
        } catch {
          setPendingRetryPhoto({
            file: startPhotoFile,
            locationId: savedPlace.id,
            locationName: savedPlace.name,
          });
          setStatusNotice(
            `Place "${savedPlace.name}" saved, but photo upload failed. Walking continues — use Retry Photo or add it later in Review.`,
          );
        }
      }

      const finalWalkName =
        walkNameInput.trim() || `Walk from ${savedPlace.name}`;
      const created = await createSurveySessionAdmin({
        campusId,
        administratorId: user.id,
        surveyName: finalWalkName,
        startingLocationId: savedPlace.id,
        notes: startEntranceNotes.trim() || null,
      });

      const firstCheckpoint = await createSurveyCheckpointAdmin({
        sessionId: created.id,
        locationId: savedPlace.id,
        checkpointType: 'building_entrance',
        label: savedPlace.name,
        latitude: startReading.latitude,
        longitude: startReading.longitude,
        accuracyMeters: startReading.accuracyMeters,
        notes: startEntranceNotes.trim() || 'Starting place',
        photoId: startPhotoId,
        capturedAtIso: startReading.recordedAtIso,
      });

      await updateSurveySessionAdmin(created.id, {
        checkpoint_count: 1,
      });

      setSession(created);
      sessionRef.current = created;
      setCheckpoints([firstCheckpoint]);
      setWalkNameInput(finalWalkName);
      setStartPhotoFile(null);
      setUnfinishedRecovery(null);
      persistRecovery(created, [], 0, null);

      gps.startWatching(handleIncomingTrackReading, { highAccuracy: true });
      await wakeLock.requestWakeLock();

      if (!startPhotoFile || startPhotoId) {
        setStatusNotice(
          `Started mapping from "${savedPlace.name}". Walk along the campus path and tap "Mark This Place" whenever you reach another building.`,
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not start mapping session.',
      );
    } finally {
      startingGuardRef.current = false;
      setStartingWalk(false);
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
    setStatusNotice('Mapping paused. Your walk is saved safely on this phone.');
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
    setStatusNotice('Mapping resumed. Keep walking along the path.');
  };

  // Stage 4: Open "Mark This Place" while GPS watcher continues uninterrupted
  const openMarkPlaceSheet = () => {
    setMarkSamples(gps.currentReading ? [gps.currentReading] : []);
    setMarkMode('new');
    setMarkSearch('');
    setMarkExistingLocationId('');
    setMarkAcademicKey('');
    setMarkPlaceName('');
    setMarkFacultyId('');
    setMarkDepartmentId('');
    setMarkParentBuildingId('');
    setMarkFloorInfo('');
    setMarkEntranceNotes('');
    setMarkPhotoFile(null);
    setMarkPlaceOpen(true);

    // Collect an extra stationary reading immediately without stopping the live walk
    setMarkSamplingBusy(true);
    void gps
      .captureSingleReading(true)
      .then((reading) => {
        setMarkSamples((prev) => [...prev, reading]);
      })
      .catch(() => {
        // Fallback smoothly to current reading or manual refresh button
      })
      .finally(() => {
        setMarkSamplingBusy(false);
      });
  };

  const handleRefreshStopGps = async () => {
    setMarkSamplingBusy(true);
    setError(null);
    try {
      const sample = await gps.captureSingleReading(true);
      setMarkSamples((prev) => [...prev, sample]);
    } catch {
      setError('Waiting for your location. Move to an open outdoor area and try again.');
    } finally {
      setMarkSamplingBusy(false);
    }
  };

  const markSummary = useMemo(
    () => aggregateStationarySamples(markSamples),
    [markSamples],
  );

  const handleSavePlaceWhileWalking = async (event: FormEvent) => {
    event.preventDefault();
    if (savingStopGuardRef.current || !session || !user || !campusId) return;

    let resolvedName = '';
    if (markMode === 'existing') {
      const found = locations.find((l) => l.id === markExistingLocationId);
      if (!found) {
        setError('Select an existing place or switch to Add New Place.');
        return;
      }
      resolvedName = found.name;
    } else if (markMode === 'academic') {
      const opt = academicOptions.find((o) => o.key === markAcademicKey);
      if (!opt && !markPlaceName.trim()) {
        setError('Select a Faculty or Department.');
        return;
      }
      resolvedName = markPlaceName.trim() || opt?.name || '';
    } else {
      if (!markPlaceName.trim() || !markCategoryId) {
        setError('Enter the place name and category.');
        return;
      }
      resolvedName = markPlaceName.trim();
    }

    const pos = markSummary
      ? {
          lat: markSummary.representativeLatitude,
          lng: markSummary.representativeLongitude,
          acc: markSummary.representativeAccuracyMeters,
          iso: new Date().toISOString(),
        }
      : gps.currentReading
        ? {
            lat: gps.currentReading.latitude,
            lng: gps.currentReading.longitude,
            acc: gps.currentReading.accuracyMeters,
            iso: gps.currentReading.recordedAtIso,
          }
        : null;

    if (!pos) {
      setError('Waiting for your location. Tap Refresh GPS Position outdoors.');
      return;
    }

    savingStopGuardRef.current = true;
    setSavingStopPlace(true);
    setError(null);

    try {
      let targetLocation: LocationRow;
      if (markMode === 'existing') {
        const existing = locations.find((l) => l.id === markExistingLocationId)!;
        if (existing.latitude === null || existing.longitude === null) {
          targetLocation = await saveLocationAdmin(
            {
              id: existing.id,
              campus_id: existing.campus_id,
              category_id: existing.category_id,
              faculty_id: existing.faculty_id,
              department_id: existing.department_id,
              parent_location_id: existing.parent_location_id,
              name: existing.name,
              slug: existing.slug,
              alt_names: existing.alt_names,
              description: existing.description,
              latitude: pos.lat,
              longitude: pos.lng,
              floor_info: existing.floor_info,
              room_number: existing.room_number,
              entrance_instructions:
                markEntranceNotes.trim() || existing.entrance_instructions,
              accessibility_notes: existing.accessibility_notes,
              opening_hours: existing.opening_hours,
              public_contact: existing.public_contact,
              survey_accuracy_meters: pos.acc,
              collection_method: 'field_gps',
              coordinate_provenance: `Guided walk stop capture (±${Math.round(pos.acc)} m)`,
              verification_status: 'pending_review',
              verification_notes: existing.verification_notes,
              publication_status:
                existing.publication_status === 'published' ? 'published' : 'draft',
            },
            user.id,
          );
          setLocations((prev) =>
            prev.map((l) => (l.id === targetLocation.id ? targetLocation : l)),
          );
        } else {
          targetLocation = existing;
        }
      } else {
        const academicOpt =
          markMode === 'academic'
            ? academicOptions.find((o) => o.key === markAcademicKey)
            : null;
        const resolvedCat = markCategoryId || categories[0]?.id;
        if (!resolvedCat) {
          setError('No place categories configured.');
          return;
        }
        targetLocation = await saveLocationAdmin(
          {
            campus_id: campusId,
            category_id: resolvedCat,
            faculty_id: academicOpt?.facultyId || markFacultyId || null,
            department_id: academicOpt?.departmentId || markDepartmentId || null,
            parent_location_id: markParentBuildingId || null,
            name: resolvedName,
            slug: `${slugify(resolvedName)}-${Date.now().toString(36).slice(-4)}`,
            alt_names: [],
            description: null,
            latitude: pos.lat,
            longitude: pos.lng,
            floor_info: markFloorInfo.trim() || null,
            room_number: null,
            entrance_instructions: markEntranceNotes.trim() || null,
            accessibility_notes: null,
            opening_hours: null,
            public_contact: null,
            survey_accuracy_meters: pos.acc,
            collection_method: 'field_gps',
            coordinate_provenance: `Guided walk stop capture (±${Math.round(pos.acc)} m)`,
            verification_status: 'pending_review',
            verification_notes: 'Captured during guided campus mapping walk.',
            publication_status: 'draft',
          },
          user.id,
        );
        setLocations((prev) => [targetLocation, ...prev]);
      }

      // Non-fatal photo upload
      let photoId: string | null = null;
      if (markPhotoFile) {
        try {
          const uploaded = await uploadCampusPhotoAdmin({
            file: markPhotoFile,
            locationId: targetLocation.id,
            caption: `${targetLocation.name} entrance photo`,
            altText: `${targetLocation.name} campus building entrance`,
            photoType: 'exterior',
            photographerOrSource: user.email ?? 'UAT Field Mapper',
            usageAuthorization: 'UAT Navigate guided mapping',
            uploadedBy: user.id,
          });
          photoId = uploaded.id;
        } catch {
          setPendingRetryPhoto({
            file: markPhotoFile,
            locationId: targetLocation.id,
            locationName: targetLocation.name,
          });
        }
      }

      const cp = await createSurveyCheckpointAdmin({
        sessionId: session.id,
        locationId: targetLocation.id,
        checkpointType: 'building_entrance',
        label: targetLocation.name,
        latitude: pos.lat,
        longitude: pos.lng,
        accuracyMeters: pos.acc,
        notes: markEntranceNotes.trim() || null,
        photoId,
        capturedAtIso: pos.iso,
      });

      const nextCheckpoints = [...checkpoints, cp];
      setCheckpoints(nextCheckpoints);
      await updateSurveySessionAdmin(session.id, {
        checkpoint_count: nextCheckpoints.length,
      });

      setMarkPlaceOpen(false);
      setStatusNotice(
        `Saved "${targetLocation.name}" along your walk. Keep walking or tap Finish Mapping when done.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this place.');
    } finally {
      savingStopGuardRef.current = false;
      setSavingStopPlace(false);
    }
  };

  // Optional Junction / Note / Extra Photo checkpoint modal from More Options
  const openExtraCheckpointModal = (type: CheckpointType) => {
    setCheckpointPhotoFile(null);
    setCheckpointModal({
      open: true,
      type,
      label:
        type === 'pedestrian_intersection'
          ? `Path Junction ${checkpoints.length + 1}`
          : type === 'landmark'
            ? `Field Note ${checkpoints.length + 1}`
            : '',
      locationId: '',
      notes: '',
    });
  };

  const handleSaveExtraCheckpoint = async (e: FormEvent) => {
    e.preventDefault();
    if (!session || !user) return;
    setError(null);
    setSavingCheckpoint(true);

    try {
      const reading = gps.currentReading ?? (await gps.captureSingleReading(true));
      let photoId: string | null = null;
      if (checkpointPhotoFile) {
        const targetLocId =
          checkpointModal.locationId || session.starting_location_id || locations[0]?.id;
        if (targetLocId) {
          try {
            const uploaded = await uploadCampusPhotoAdmin({
              file: checkpointPhotoFile,
              locationId: targetLocId,
              caption: checkpointModal.label || 'Campus mapping photo',
              altText: `${checkpointModal.label || 'Campus landmark'} photograph`,
              photoType: 'exterior',
              photographerOrSource: user.email ?? 'UAT Field Mapper',
              usageAuthorization: 'UAT Navigate guided mapping',
              uploadedBy: user.id,
            });
            photoId = uploaded.id;
          } catch {
            setStatusNotice('Checkpoint saved, though photo upload could not complete right now.');
          }
        }
      }

      const cp = await createSurveyCheckpointAdmin({
        sessionId: session.id,
        locationId: checkpointModal.locationId || null,
        checkpointType: checkpointModal.type,
        label: checkpointModal.label.trim() || 'Campus Junction',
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
      setStatusNotice(`Saved "${cp.label}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save checkpoint.');
    } finally {
      setSavingCheckpoint(false);
    }
  };

  // Stage 5: Finish Mapping & Automatic Route Preparation (multi-stop slicing via guidedRouteBuilder)
  const handleFinishMapping = async () => {
    if (!session) return;
    setError(null);
    setFinishing(true);
    gps.stopWatching();
    await wakeLock.releaseWakeLock();

    try {
      await syncPendingPoints();
      const summary = prepareProposedSegmentsFromSession({
        surveyName: session.survey_name,
        points,
        checkpoints,
      });

      for (const seg of summary.segments) {
        if (seg.processedCoords.length < 2) continue;
        await createOrUpdateSurveySegmentAdmin({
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
        });
      }

      const updated = await updateSurveySessionAdmin(session.id, {
        session_status: 'awaiting_review',
        review_status: 'pending_review',
        ended_at: new Date().toISOString(),
        recorded_distance_meters: Number(recordedDistance.toFixed(2)),
        point_count: points.length,
        checkpoint_count: checkpoints.length,
        gap_count: points.filter((p) => p.isGapMarker).length,
      });
      setSession(updated);
      clearSurveyRecoverySnapshot();
      navigate(`/admin-nav/field-mapping/review/${session.id}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not finish uploading right now. Your walk remains safely saved on this device.',
      );
    } finally {
      setFinishing(false);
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
        id: 'active-walk-track',
        coords: eligible.map((p) => ({ latitude: p.latitude, longitude: p.longitude })),
        color: '#ED2637',
        weight: 4,
        label: 'Walked campus path',
      },
    ];
  }, [points]);

  const gpsBadge = formatFriendlyGpsBadge(gps.currentReading?.accuracyMeters ?? null);
  const unsyncedCount = points.filter((p) => p.syncStatus !== 'synced').length;

  const friendlyWalkState = useMemo(() => {
    if (!session) return 'Ready';
    if (syncing) return 'Synchronizing';
    if (!isOnline) return 'Offline — saving locally';
    if (visibilityWarning) return 'Recording interrupted';
    if (session.session_status === 'paused') return 'Paused';
    if (session.session_status === 'recording') {
      return gps.currentReading ? 'Recording' : 'Waiting for GPS';
    }
    return 'Saved';
  }, [session, syncing, isOnline, visibilityWarning, gps.currentReading]);

  return (
    <AdminLayout
      title={session ? session.survey_name : 'Guided Campus Mapping'}
      subtitle={
        session
          ? 'Walk outdoors along campus paths and mark places along your way'
          : 'Follow the simple steps below to map buildings and walking paths outdoors'
      }
    >
      {/* Continue Unfinished Session Banner (when starting fresh) */}
      {!session && unfinishedRecovery ? (
        <div className="mb-5 rounded-[var(--radius-card)] border border-[#ED2637]/40 bg-[#FDECEE] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-bold text-[#17231E]">
              Continue Your Mapping Session: {unfinishedRecovery.surveyName}
            </p>
            <p className="text-xs text-[#43554D] mt-0.5">
              {Math.round(unfinishedRecovery.recordedDistanceMeters)} m walked · saved safely on this phone.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <Link
              to={`/admin-nav/field-mapping/session/${unfinishedRecovery.sessionId}`}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-3.5 text-xs font-semibold text-white"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Resume Walk</span>
            </Link>
            <button
              type="button"
              onClick={() => {
                clearSurveyRecoverySnapshot();
                setUnfinishedRecovery(null);
              }}
              className="min-h-[40px] rounded-[var(--radius-control)] border border-[#ED2637]/40 bg-white px-3 text-xs font-semibold text-[#ED2637] cursor-pointer"
            >
              Discard
            </button>
          </div>
        </div>
      ) : null}

      {/* Non-fatal photo upload retry bar */}
      {pendingRetryPhoto ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3 text-xs text-[#17231E]">
          <span>
            Place <strong>{pendingRetryPhoto.locationName}</strong> was saved, but its photo could not upload.
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={retryingPhoto}
              onClick={() => void handleRetryPendingPhoto()}
              className="min-h-[36px] rounded-[var(--radius-control)] bg-[#205A3E] px-3 font-semibold text-white cursor-pointer"
            >
              {retryingPhoto ? 'Uploading...' : 'Retry Photo'}
            </button>
            <button
              type="button"
              onClick={() => setPendingRetryPhoto(null)}
              className="min-h-[36px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 font-medium text-[#43554D] cursor-pointer"
            >
              Skip
            </button>
          </div>
        </div>
      ) : null}

      {gps.error ? (
        <div
          role="alert"
          className="mb-4 rounded-[var(--radius-control)] border border-[#ED2637]/40 bg-[#FDECEE] p-3 text-xs text-[#ED2637]"
        >
          Waiting for your location. Move to an open outdoor area and try again. ({gps.error.message})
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

      {!session ? (
        /* ================= PRE-WALK: STAGE 1 (PREPARE) & STAGE 2 (MARK STARTING PLACE) ================= */
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-5">
            {/* Stage 1: Prepare */}
            <section className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#39865F]">Step 1 · Prepare</p>
                  <h2 className="text-lg font-bold text-[#17231E]">
                    Ready to map the campus?
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => void handleGetMyLocation()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#205A3E] bg-[#E6EFE9] px-4 py-2 text-xs font-semibold text-[#205A3E] hover:bg-[#DCEAE1] cursor-pointer"
                >
                  <Compass className="h-4 w-4" aria-hidden="true" />
                  <span>Get My Location</span>
                </button>
              </div>

              <p className="text-xs text-[#43554D] leading-relaxed">
                Stand outdoors near your starting building where the sky is clear. Keep your phone screen awake while walking.
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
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
                  <span>{isOnline ? 'Internet connected' : 'Offline — saves on phone'}</span>
                </span>
              </div>
            </section>

            {/* Stage 2: Mark Your Starting Place */}
            <form
              onSubmit={handleStartGuidedWalk}
              className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] space-y-4"
            >
              <div>
                <p className="text-xs font-semibold text-[#39865F]">Step 2 · Starting Place</p>
                <h2 className="text-lg font-bold text-[#17231E]">
                  Mark Your Starting Place
                </h2>
                <p className="mt-1 text-xs text-[#43554D]">
                  Choose a place that is already in the system, pick an unmapped faculty/department, or add a new place where you are standing.
                </p>
              </div>

              {/* 3 Mode Tabs */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setStartMode('new')}
                  className={`min-h-[44px] rounded-[var(--radius-control)] border px-3 py-2 text-xs font-semibold cursor-pointer ${
                    startMode === 'new'
                      ? 'border-[#205A3E] bg-[#205A3E] text-white'
                      : 'border-[#DCE5DF] bg-[#F3F7F4] text-[#17231E]'
                  }`}
                >
                  New Campus Place
                </button>
                <button
                  type="button"
                  onClick={() => setStartMode('existing')}
                  className={`min-h-[44px] rounded-[var(--radius-control)] border px-3 py-2 text-xs font-semibold cursor-pointer ${
                    startMode === 'existing'
                      ? 'border-[#205A3E] bg-[#205A3E] text-white'
                      : 'border-[#DCE5DF] bg-[#F3F7F4] text-[#17231E]'
                  }`}
                >
                  Existing Place
                </button>
                <button
                  type="button"
                  onClick={() => setStartMode('academic')}
                  className={`min-h-[44px] rounded-[var(--radius-control)] border px-3 py-2 text-xs font-semibold cursor-pointer ${
                    startMode === 'academic'
                      ? 'border-[#205A3E] bg-[#205A3E] text-white'
                      : 'border-[#DCE5DF] bg-[#F3F7F4] text-[#17231E]'
                  }`}
                >
                  Faculty / Department
                </button>
              </div>

              {startMode === 'existing' ? (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#17231E]">
                      Search Existing Places
                    </label>
                    <input
                      type="search"
                      value={startSearch}
                      onChange={(e) => setStartSearch(e.target.value)}
                      placeholder="Type a building or place name..."
                      className="mt-1 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#17231E]">
                      Choose Starting Place *
                    </label>
                    <select
                      required
                      value={startLocationId}
                      onChange={(e) => {
                        setStartLocationId(e.target.value);
                        const found = locations.find((l) => l.id === e.target.value);
                        if (found && !walkNameInput) {
                          setWalkNameInput(`Walk from ${found.name}`);
                        }
                      }}
                      className="mt-1 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                    >
                      <option value="">Select a place...</option>
                      {filteredStartLocations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name}
                          {loc.latitude === null ? ' (needs location)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : startMode === 'academic' ? (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#17231E]">
                      Select Faculty or Department *
                    </label>
                    <select
                      required
                      value={startAcademicKey}
                      onChange={(e) => {
                        const key = e.target.value;
                        setStartAcademicKey(key);
                        const opt = academicOptions.find((o) => o.key === key);
                        if (opt) {
                          setStartPlaceName(opt.name);
                          setStartFacultyId(opt.facultyId);
                          setStartDepartmentId(opt.departmentId);
                          if (!walkNameInput) setWalkNameInput(`Walk from ${opt.name}`);
                        }
                      }}
                      className="mt-1 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                    >
                      <option value="">Choose Faculty or Department...</option>
                      {academicOptions.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-[#17231E]">
                        Place Label *
                      </label>
                      <input
                        type="text"
                        required
                        value={startPlaceName}
                        onChange={(e) => setStartPlaceName(e.target.value)}
                        placeholder="e.g. Department of Computer Science"
                        className="mt-1 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#17231E]">
                        Category *
                      </label>
                      <select
                        value={startCategoryId}
                        onChange={(e) => setStartCategoryId(e.target.value)}
                        className="mt-1 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                      >
                        {categories.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-[#17231E]">
                      Place Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={startPlaceName}
                      onChange={(e) => setStartPlaceName(e.target.value)}
                      placeholder="e.g. Main Gate, University Library, Senate Building"
                      className="mt-1 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#17231E]">
                      Category *
                    </label>
                    <select
                      required
                      value={startCategoryId}
                      onChange={(e) => setStartCategoryId(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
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
                      Shared Building (optional)
                    </label>
                    <select
                      value={startParentBuildingId}
                      onChange={(e) => setStartParentBuildingId(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                    >
                      <option value="">Standalone building</option>
                      {locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          Inside {loc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#17231E]">
                    Floor / Room (optional)
                  </label>
                  <input
                    type="text"
                    value={startFloorInfo}
                    onChange={(e) => setStartFloorInfo(e.target.value)}
                    placeholder="e.g. Ground Floor, Room 102"
                    className="mt-1 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#17231E]">
                    Walk Title (optional)
                  </label>
                  <input
                    type="text"
                    value={walkNameInput}
                    onChange={(e) => setWalkNameInput(e.target.value)}
                    placeholder="Auto-named from your starting place"
                    className="mt-1 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Entrance Instructions (optional)
                </label>
                <input
                  type="text"
                  value={startEntranceNotes}
                  onChange={(e) => setStartEntranceNotes(e.target.value)}
                  placeholder="e.g. Use the front steps facing the main walkway"
                  className="mt-1 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <PhotoPickerField
                idPrefix="guided-start-photo"
                label="Entrance Photo (optional)"
                helperText="Take a clear photo of the building entrance or choose one from your gallery."
                file={startPhotoFile}
                onFileChange={setStartPhotoFile}
              />

              <button
                type="submit"
                disabled={loadingInit || startingWalk || !campusId}
                className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[#205A3E] px-5 py-3 text-sm font-semibold text-white hover:bg-[#184730] disabled:opacity-50 cursor-pointer"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>
                  {startingWalk ? 'Saving & Starting Walk...' : 'Save Place & Start Walking'}
                </span>
              </button>
            </form>
          </div>

          <div className="lg:col-span-5">
            <CampusMapProviderCanvas
              verifiedCenter={verifiedCenter}
              defaultZoom={16}
              markers={locations
                .filter((l) => l.latitude !== null && l.longitude !== null)
                .map((l) => ({
                  id: l.id,
                  name: l.name,
                  latitude: l.latitude as number,
                  longitude: l.longitude as number,
                  isDraft: l.publication_status !== 'published',
                }))}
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
              onCenterOnUser={() => void handleGetMyLocation()}
              heightClassName="h-[360px] sm:h-[520px]"
            />
          </div>
        </div>
      ) : (
        /* ================= STAGE 3: SIMPLE WALKING SCREEN ================= */
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Top / Left Live Controls */}
          <div className="lg:col-span-5 space-y-4">
            {/* Simple Status Card */}
            <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 shadow-[var(--shadow-card)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-[#39865F]/40 bg-[#E6EFE9] px-3 py-1 text-xs font-bold text-[#205A3E]">
                  <span className="h-2 w-2 rounded-full bg-[#ED2637]" aria-hidden="true" />
                  <span>{friendlyWalkState}</span>
                </span>

                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold ${gpsBadge.className}`}
                >
                  <span>{gpsBadge.label}</span>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="rounded-lg bg-[#F3F7F4] p-3">
                  <p className="text-[11px] font-medium text-[#61736B]">Distance Walked</p>
                  <p className="text-xl font-bold tabular-nums text-[#17231E]">
                    {Math.round(recordedDistance)} m
                  </p>
                </div>
                <div className="rounded-lg bg-[#F3F7F4] p-3">
                  <p className="text-[11px] font-medium text-[#61736B]">Places Captured</p>
                  <p className="text-xl font-bold tabular-nums text-[#17231E]">
                    {checkpoints.length}
                  </p>
                </div>
              </div>

              {lastGpsSkipNotice ? (
                <p className="text-xs text-[#61736B]">{lastGpsSkipNotice}</p>
              ) : null}

              {/* Prominent Thumb-Friendly Controls */}
              <button
                type="button"
                onClick={openMarkPlaceSheet}
                className="inline-flex min-h-[54px] w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[#205A3E] px-5 py-3 text-base font-bold text-white shadow-sm hover:bg-[#184730] cursor-pointer"
              >
                <Plus className="h-5 w-5" aria-hidden="true" />
                <span>Mark This Place</span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                {session.session_status === 'recording' ? (
                  <button
                    type="button"
                    onClick={() => void handlePauseRecording()}
                    className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#17231E] bg-[#17231E] px-4 text-sm font-semibold text-white cursor-pointer"
                  >
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    <span>Pause Mapping</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleResumeRecording()}
                    className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#205A3E] bg-[#E6EFE9] px-4 text-sm font-semibold text-[#205A3E] cursor-pointer"
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    <span>Resume Mapping</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={finishing}
                  onClick={() => void handleFinishMapping()}
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[#ED2637] px-4 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <Square className="h-4 w-4" aria-hidden="true" />
                  <span>{finishing ? 'Preparing...' : 'Finish Mapping'}</span>
                </button>
              </div>

              {/* Collapsible More Options Drawer */}
              <div className="border-t border-[#DCE5DF] pt-3">
                <button
                  type="button"
                  aria-expanded={moreOptionsOpen}
                  onClick={() => setMoreOptionsOpen((o) => !o)}
                  className="flex min-h-[40px] w-full items-center justify-between rounded-md px-2 text-xs font-semibold text-[#43554D] hover:bg-[#F3F7F4] cursor-pointer"
                >
                  <span>More Options (Junctions, Notes &amp; GPS Details)</span>
                  {moreOptionsOpen ? (
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>

                {moreOptionsOpen ? (
                  <div className="mt-3 space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => openExtraCheckpointModal('pedestrian_intersection')}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs font-semibold text-[#17231E] cursor-pointer"
                      >
                        <Flag className="h-3.5 w-3.5 text-[#ED2637]" aria-hidden="true" />
                        <span>Mark a Junction</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openExtraCheckpointModal('landmark')}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs font-semibold text-[#17231E] cursor-pointer"
                      >
                        <span>Add Note</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openExtraCheckpointModal('building_entrance')}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs font-semibold text-[#17231E] cursor-pointer"
                      >
                        <Camera className="h-3.5 w-3.5 text-[#39865F]" aria-hidden="true" />
                        <span>Extra Photo</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void syncPendingPoints()}
                        disabled={syncing || unsyncedCount === 0 || !isOnline}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs font-semibold text-[#17231E] disabled:opacity-50 cursor-pointer"
                      >
                        <CloudUpload className="h-3.5 w-3.5 text-[#205A3E]" aria-hidden="true" />
                        <span>
                          {syncing
                            ? 'Syncing...'
                            : unsyncedCount > 0
                              ? `Sync (${unsyncedCount})`
                              : 'All Saved'}
                        </span>
                      </button>
                    </div>

                    {wakeLock.supported ? (
                      <button
                        type="button"
                        onClick={() =>
                          wakeLock.active
                            ? void wakeLock.releaseWakeLock()
                            : void wakeLock.requestWakeLock()
                        }
                        className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[#DCE5DF] bg-[#F3F7F4] px-3 text-xs font-medium text-[#17231E] cursor-pointer"
                      >
                        {wakeLock.active ? (
                          <Lock className="h-3.5 w-3.5 text-[#205A3E]" />
                        ) : (
                          <Unlock className="h-3.5 w-3.5 text-[#61736B]" />
                        )}
                        <span>
                          {wakeLock.active ? 'Screen Awake Enabled' : 'Keep Screen Awake'}
                        </span>
                      </button>
                    ) : null}

                    {/* Expandable Technical GPS Details */}
                    <div className="rounded-md border border-[#DCE5DF] bg-[#F3F7F4] p-2.5">
                      <button
                        type="button"
                        onClick={() => setGpsDetailsOpen((v) => !v)}
                        className="flex w-full items-center justify-between text-xs font-semibold text-[#43554D] cursor-pointer"
                      >
                        <span>GPS Details</span>
                        <span>{gpsDetailsOpen ? 'Hide' : 'Show'}</span>
                      </button>
                      {gpsDetailsOpen ? (
                        <div className="mt-2 space-y-1 text-[11px] font-mono text-[#43554D]">
                          <p>
                            Position:{' '}
                            {gps.currentReading
                              ? `${gps.currentReading.latitude.toFixed(6)}, ${gps.currentReading.longitude.toFixed(6)}`
                              : 'Waiting for GPS'}
                          </p>
                          <p>Recorded track points: {points.length}</p>
                          <p>Waiting to sync: {unsyncedCount}</p>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>

            <DigitalCompassCard
              compact
              gpsCourseDegrees={gps.currentReading?.headingDegrees ?? null}
            />

            {/* Captured Places List */}
            {checkpoints.length > 0 ? (
              <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#61736B]">
                  Places Marked on This Walk ({checkpoints.length})
                </h3>
                <ul className="mt-2.5 space-y-2 text-xs">
                  {checkpoints.map((cp, index) => (
                    <li
                      key={cp.id}
                      className="flex items-center justify-between gap-2 rounded-md bg-[#F3F7F4] px-3 py-2"
                    >
                      <span className="font-semibold text-[#17231E] truncate">
                        {index + 1}. {cp.label}
                      </span>
                      <span className="shrink-0 text-[11px] text-[#43554D]">
                        {cp.checkpoint_type === 'pedestrian_intersection'
                          ? 'Junction'
                          : cp.checkpoint_type === 'landmark'
                            ? 'Note'
                            : 'Place'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          {/* Live Map */}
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
      )}

      {/* ================= STAGE 4: MARK ANOTHER PLACE WHILE WALKING MODAL ================= */}
      {markPlaceOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mark This Place"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
        >
          <form
            onSubmit={handleSavePlaceWhileWalking}
            className="my-6 w-full max-w-lg rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#17231E]">Mark This Place</h2>
                <p className="text-xs text-[#43554D]">
                  Your walking path stays active while you save this building or landmark.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMarkPlaceOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#DCE5DF] cursor-pointer"
                aria-label="Close Mark This Place dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* GPS status strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[#DCE5DF] bg-[#F3F7F4] p-3 text-xs">
              <span>
                {markSummary
                  ? `GPS captured (±${Math.round(markSummary.representativeAccuracyMeters)} m)`
                  : gps.currentReading
                    ? `Using current GPS (±${Math.round(gps.currentReading.accuracyMeters)} m)`
                    : 'Waiting for your location outdoors...'}
              </span>
              <button
                type="button"
                disabled={markSamplingBusy}
                onClick={() => void handleRefreshStopGps()}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-[var(--radius-control)] bg-[#205A3E] px-3 py-1.5 font-semibold text-white cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${markSamplingBusy ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{markSamplingBusy ? 'Reading...' : 'Refresh GPS Position'}</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setMarkMode('new')}
                className={`min-h-[40px] rounded-[var(--radius-control)] border px-2 text-xs font-semibold cursor-pointer ${
                  markMode === 'new'
                    ? 'border-[#205A3E] bg-[#205A3E] text-white'
                    : 'border-[#DCE5DF] bg-[#F3F7F4] text-[#17231E]'
                }`}
              >
                New Place
              </button>
              <button
                type="button"
                onClick={() => setMarkMode('existing')}
                className={`min-h-[40px] rounded-[var(--radius-control)] border px-2 text-xs font-semibold cursor-pointer ${
                  markMode === 'existing'
                    ? 'border-[#205A3E] bg-[#205A3E] text-white'
                    : 'border-[#DCE5DF] bg-[#F3F7F4] text-[#17231E]'
                }`}
              >
                Existing Place
              </button>
              <button
                type="button"
                onClick={() => setMarkMode('academic')}
                className={`min-h-[40px] rounded-[var(--radius-control)] border px-2 text-xs font-semibold cursor-pointer ${
                  markMode === 'academic'
                    ? 'border-[#205A3E] bg-[#205A3E] text-white'
                    : 'border-[#DCE5DF] bg-[#F3F7F4] text-[#17231E]'
                }`}
              >
                Faculty / Dept
              </button>
            </div>

            {markMode === 'existing' ? (
              <div className="space-y-2.5">
                <input
                  type="search"
                  value={markSearch}
                  onChange={(e) => setMarkSearch(e.target.value)}
                  placeholder="Search existing places..."
                  className="min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
                <select
                  required
                  value={markExistingLocationId}
                  onChange={(e) => setMarkExistingLocationId(e.target.value)}
                  className="min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                >
                  <option value="">Choose a place...</option>
                  {filteredMarkLocations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : markMode === 'academic' ? (
              <div className="space-y-3">
                <select
                  required
                  value={markAcademicKey}
                  onChange={(e) => {
                    const key = e.target.value;
                    setMarkAcademicKey(key);
                    const opt = academicOptions.find((o) => o.key === key);
                    if (opt) {
                      setMarkPlaceName(opt.name);
                      setMarkFacultyId(opt.facultyId);
                      setMarkDepartmentId(opt.departmentId);
                    }
                  }}
                  className="min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                >
                  <option value="">Choose Faculty or Department...</option>
                  {academicOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  required
                  value={markPlaceName}
                  onChange={(e) => setMarkPlaceName(e.target.value)}
                  placeholder="Place name *"
                  className="min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#17231E]">
                    Place Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={markPlaceName}
                    onChange={(e) => setMarkPlaceName(e.target.value)}
                    placeholder="e.g. Faculty of Science Block"
                    className="mt-1 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#17231E]">
                    Category *
                  </label>
                  <select
                    required
                    value={markCategoryId}
                    onChange={(e) => setMarkCategoryId(e.target.value)}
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
                    Shared Building (optional)
                  </label>
                  <select
                    value={markParentBuildingId}
                    onChange={(e) => setMarkParentBuildingId(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                  >
                    <option value="">Standalone building</option>
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        Inside {loc.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Floor / Room (optional)
                </label>
                <input
                  type="text"
                  value={markFloorInfo}
                  onChange={(e) => setMarkFloorInfo(e.target.value)}
                  placeholder="e.g. First Floor"
                  className="mt-1 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Entrance Instructions (optional)
                </label>
                <input
                  type="text"
                  value={markEntranceNotes}
                  onChange={(e) => setMarkEntranceNotes(e.target.value)}
                  placeholder="e.g. Front portico entrance"
                  className="mt-1 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>
            </div>

            <PhotoPickerField
              idPrefix="guided-stop-photo"
              label="Place Photo (optional)"
              file={markPhotoFile}
              onFileChange={setMarkPhotoFile}
            />

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMarkPlaceOpen(false)}
                className="min-h-[44px] rounded-[var(--radius-control)] border border-[#DCE5DF] px-4 text-xs font-semibold text-[#17231E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingStopPlace}
                className="min-h-[44px] flex-1 sm:flex-initial rounded-[var(--radius-control)] bg-[#205A3E] px-5 text-xs font-semibold text-white hover:bg-[#184730] disabled:opacity-50 cursor-pointer"
              >
                {savingStopPlace ? 'Saving Place...' : 'Save Place & Continue Walking'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Extra Junction / Note / Photo Modal (from More Options) */}
      {checkpointModal.open ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <form
            onSubmit={handleSaveExtraCheckpoint}
            className="w-full max-w-md rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#17231E]">
                {checkpointModal.type === 'pedestrian_intersection'
                  ? 'Mark a Path Junction'
                  : checkpointModal.type === 'landmark'
                    ? 'Add a Walk Note'
                    : 'Take Additional Photograph'}
              </h2>
              <button
                type="button"
                onClick={() => setCheckpointModal((p) => ({ ...p, open: false }))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DCE5DF] cursor-pointer"
                aria-label="Close dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#17231E]">
                Label *
              </label>
              <input
                type="text"
                required
                value={checkpointModal.label}
                onChange={(e) =>
                  setCheckpointModal((p) => ({ ...p, label: e.target.value }))
                }
                placeholder="e.g. Junction near Main Library"
                className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
              />
            </div>

            <PhotoPickerField
              idPrefix="guided-extra-photo"
              label="Optional Photo"
              file={checkpointPhotoFile}
              onFileChange={setCheckpointPhotoFile}
            />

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
                className="min-h-[42px] rounded-[var(--radius-control)] border border-[#DCE5DF] px-4 text-xs font-semibold text-[#17231E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCheckpoint}
                className="min-h-[42px] rounded-[var(--radius-control)] bg-[#205A3E] px-4 text-xs font-semibold text-white hover:bg-[#184730] cursor-pointer"
              >
                {savingCheckpoint ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </AdminLayout>
  );
}
