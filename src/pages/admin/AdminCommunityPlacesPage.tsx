import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  EyeOff,
  Globe,
  History,
  MapPin,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Undo2,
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
import {
  COMMUNITY_BOUNDARY_DISCLAIMER,
  buildPolygonGeoJsonFromLatLngs,
  extractEditableVertices,
  isPointInsidePolygon,
  validateBoundaryPolygonGeoJson,
  type LatLngPoint,
} from '../../lib/geospatial/polygonCoverage';
import {
  searchCommunityPlacesByText,
  type CommunityGooglePlaceCandidate,
} from '../../lib/map/googlePlacesService';
import {
  fetchAdminReferenceData,
  fetchSettingsAndCampusAdmin,
} from '../../lib/services/adminDataService';
import {
  createManualCommunityLocation,
  disableCommunityDiscoveryForCampus,
  fetchAdminCommunityBundle,
  publishCoverageBoundary,
  restoreLastValidCoverageBoundary,
  saveCoverageBoundaryDraft,
  upsertCommunityPlaceCuration,
  verifyCoverageBoundary,
  type CommunityPlaceCurationRow,
  type CoverageBoundaryRow,
} from '../../lib/services/communityAdminService';
import type {
  CommunityAccuracyFlag,
  CommunityCurationStatus,
  CoverageAreaScope,
  Database,
} from '../../lib/supabase/schema.types';

type WorkspaceTab = 'boundaries' | 'curation';

type CategoryRow = Database['public']['Tables']['location_categories']['Row'];
type LocationRow = Database['public']['Tables']['campus_locations']['Row'];

function formatAreaLabel(sqMeters: number): string {
  if (sqMeters >= 1_000_000) {
    return `${(sqMeters / 1_000_000).toFixed(2)} km²`;
  }
  return `${Math.round(sqMeters).toLocaleString()} m²`;
}

function getBoundaryStatusStyle(status: string): string {
  switch (status) {
    case 'published':
      return 'border-[#39865F]/40 bg-[#E6EFE9] text-[#205A3E]';
    case 'verified':
      return 'border-[#1D4ED8]/30 bg-blue-50 text-[#1D4ED8]';
    case 'draft':
      return 'border-amber-300 bg-amber-50 text-amber-800';
    default:
      return 'border-[#DCE5DF] bg-[#F3F7F4] text-[#43554D]';
  }
}

export function AdminCommunityPlacesPage() {
  const { membership } = useAdminAuth();
  const canPublishAndModerate =
    membership?.role === 'super_admin' || membership?.role === 'reviewer';

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('boundaries');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [campusId, setCampusId] = useState<string>('');
  const [verifiedCenter, setVerifiedCenter] = useState<{ lat: number; lng: number } | null>(
    null,
  );
  const [mapProviderMode, setMapProviderMode] = useState<MapProviderMode>('leaflet_osm');
  const [boundaries, setBoundaries] = useState<CoverageBoundaryRow[]>([]);
  const [curations, setCurations] = useState<CommunityPlaceCurationRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [globalDiscoveryEnabled, setGlobalDiscoveryEnabled] = useState(true);

  // Boundary Editor State
  const [editingScope, setEditingScope] = useState<CoverageAreaScope>('community');
  const [editingBoundaryId, setEditingBoundaryId] = useState<string | null>(null);
  const [boundaryName, setBoundaryName] = useState(
    'Toru-Orua Community Operational Area',
  );
  const [boundaryDescription, setBoundaryDescription] = useState('');
  const [verificationNotes, setVerificationNotes] = useState('');
  const [draftVertices, setDraftVertices] = useState<LatLngPoint[]>([]);
  const [geoJsonText, setGeoJsonText] = useState('');
  const [drawOnMapEnabled, setDrawOnMapEnabled] = useState(true);

  // Google Places Search & Curation State
  const [placeSearchInput, setPlaceSearchInput] = useState('');
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [searchCandidates, setSearchCandidates] = useState<CommunityGooglePlaceCandidate[]>(
    [],
  );
  const [selectedCandidate, setSelectedCandidate] =
    useState<CommunityGooglePlaceCandidate | null>(null);
  const [curationPlaceId, setCurationPlaceId] = useState('');
  const [curationLabel, setCurationLabel] = useState('');
  const [curationStatus, setCurationStatus] = useState<CommunityCurationStatus>('none');
  const [curationVerified, setCurationVerified] = useState(false);
  const [curationFlag, setCurationFlag] = useState<CommunityAccuracyFlag>('none');
  const [curationFlagDetails, setCurationFlagDetails] = useState('');
  const [curationAdminNotes, setCurationAdminNotes] = useState('');
  const [curationDuplicateId, setCurationDuplicateId] = useState('');

  // Manual Community Place State
  const [manualName, setManualName] = useState('');
  const [manualCategoryId, setManualCategoryId] = useState('');
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');
  const [manualDescription, setManualDescription] = useState('');
  const [manualContact, setManualContact] = useState('');
  const [manualHours, setManualHours] = useState('');
  const [manualGooglePlaceId, setManualGooglePlaceId] = useState('');
  const [manualPublishNow, setManualPublishNow] = useState(false);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [commRes, refRes, settingsRes] = await Promise.all([
        fetchAdminCommunityBundle(),
        fetchAdminReferenceData(),
        fetchSettingsAndCampusAdmin(),
      ]);

      if (commRes.error) {
        setError(commRes.error);
      }

      const activeCampus = settingsRes.campus ?? refRes.campuses[0] ?? null;
      setCampusId(commRes.campusId ?? activeCampus?.id ?? '');
      if (activeCampus?.center_lat !== null && activeCampus?.center_lng !== null && activeCampus) {
        setVerifiedCenter({
          lat: Number(activeCampus.center_lat),
          lng: Number(activeCampus.center_lng),
        });
      }
      setBoundaries(commRes.boundaries);
      setCurations(commRes.curations);
      setGlobalDiscoveryEnabled(commRes.communityDiscoverySettingEnabled);
      setCategories(refRes.categories);
      setLocations(refRes.locations);
      if (refRes.categories.length > 0 && !manualCategoryId) {
        setManualCategoryId(refRes.categories[0].id);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load community coverage and moderation workspace.',
      );
    } finally {
      setLoading(false);
    }
  }, [manualCategoryId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const publishedCampusBoundary = useMemo(
    () =>
      boundaries.find((b) => b.area_scope === 'campus' && b.status === 'published') ??
      null,
    [boundaries],
  );

  const publishedCommunityBoundary = useMemo(
    () =>
      boundaries.find((b) => b.area_scope === 'community' && b.status === 'published') ??
      null,
    [boundaries],
  );

  const scopedBoundaries = useMemo(
    () => boundaries.filter((b) => b.area_scope === editingScope),
    [boundaries, editingScope],
  );

  // Sync GeoJSON text whenever drawn vertices change
  const updateFromVertices = (nextVertices: LatLngPoint[]) => {
    setDraftVertices(nextVertices);
    if (nextVertices.length >= 3) {
      const poly = buildPolygonGeoJsonFromLatLngs(nextVertices);
      setGeoJsonText(JSON.stringify(poly, null, 2));
    } else if (nextVertices.length === 0) {
      setGeoJsonText('');
    }
  };

  const handleLoadBoundaryIntoEditor = (row: CoverageBoundaryRow) => {
    setEditingScope(row.area_scope);
    setEditingBoundaryId(row.status === 'draft' ? row.id : null);
    setBoundaryName(
      row.status === 'draft' ? row.boundary_name : `${row.boundary_name} (Revision)`,
    );
    setBoundaryDescription(row.description ?? '');
    setVerificationNotes(row.verification_notes ?? '');
    const verts = extractEditableVertices(row.boundary_geojson);
    setDraftVertices(verts);
    setGeoJsonText(JSON.stringify(row.boundary_geojson, null, 2));
    setNotice(
      row.status === 'draft'
        ? `Loaded draft "${row.boundary_name}" into the polygon editor.`
        : `Loaded geometry from v${row.version_number} (${row.status}) as a new editable draft.`,
    );
  };

  const parsedGeoJsonValidation = useMemo(() => {
    if (geoJsonText.trim()) {
      try {
        const obj = JSON.parse(geoJsonText);
        return validateBoundaryPolygonGeoJson(obj);
      } catch {
        return {
          valid: false,
          normalizedPolygon: null,
          errors: ['GeoJSON text is not valid JSON syntax.'],
          warnings: [],
          vertexCount: 0,
          approximateAreaSqMeters: 0,
          bounds: null,
        };
      }
    }
    if (draftVertices.length > 0) {
      return validateBoundaryPolygonGeoJson(
        buildPolygonGeoJsonFromLatLngs(draftVertices),
      );
    }
    return null;
  }, [geoJsonText, draftVertices]);

  const handleSaveDraftBoundary = async () => {
    if (!campusId || !canPublishAndModerate) return;
    setError(null);
    setNotice(null);

    if (!parsedGeoJsonValidation?.valid || !parsedGeoJsonValidation.normalizedPolygon) {
      setError(
        parsedGeoJsonValidation?.errors[0] ??
          'Draw at least 3 non-intersecting polygon vertices on the map or paste valid GeoJSON.',
      );
      return;
    }

    setBusy(true);
    const res = await saveCoverageBoundaryDraft({
      campusId,
      areaScope: editingScope,
      boundaryName,
      description: boundaryDescription,
      boundaryGeoJson: parsedGeoJsonValidation.normalizedPolygon,
      existingDraftId: editingBoundaryId,
      existingBoundaries: boundaries,
    });
    setBusy(false);

    if (!res.ok || !res.data) {
      setError(res.error ?? 'Could not save boundary draft.');
      return;
    }
    setEditingBoundaryId(res.data.id);
    setNotice(
      `Saved ${editingScope === 'community' ? 'Toru-Orua Community' : 'UAT Campus'} boundary draft v${res.data.version_number}. Verify it before publishing.`,
    );
    await loadWorkspace();
  };

  const handleVerifyBoundary = async (boundaryId: string) => {
    if (!canPublishAndModerate) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await verifyCoverageBoundary(boundaryId, verificationNotes);
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Verification failed.');
      return;
    }
    setNotice('Boundary polygon verified cleanly and is ready for publication.');
    await loadWorkspace();
  };

  const handlePublishBoundary = async (boundaryId: string) => {
    if (!canPublishAndModerate) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await publishCoverageBoundary(boundaryId, true);
    setBusy(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Publication failed.');
      return;
    }
    setEditingBoundaryId(null);
    setNotice(
      `Published "${res.data.boundary_name}" (v${res.data.version_number}). Public search & discovery now enforce this exact polygon.`,
    );
    await loadWorkspace();
  };

  const handleDisableCommunityDiscovery = async () => {
    if (!campusId || !canPublishAndModerate) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await disableCommunityDiscoveryForCampus(campusId);
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Could not disable community discovery.');
      return;
    }
    setNotice(
      'Community Google Places discovery is now disabled. UAT campus search and walking navigation remain unaffected.',
    );
    await loadWorkspace();
  };

  const handleRestorePreviousBoundary = async () => {
    if (!campusId || !canPublishAndModerate) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await restoreLastValidCoverageBoundary(campusId, editingScope);
    setBusy(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? 'No earlier valid boundary snapshot is available.');
      return;
    }
    setNotice(
      `Restored previous valid boundary "${res.data.boundary_name}" (v${res.data.version_number}).`,
    );
    await loadWorkspace();
  };

  const handleSearchGooglePlacesPreview = async (
    event?: FormEvent<HTMLFormElement>,
    overrideQuery?: string,
  ) => {
    event?.preventDefault();
    const query = (overrideQuery ?? placeSearchInput).trim();
    if (query.length < 2) return;

    setError(null);
    setNotice(null);
    if (!APP_ENV_CONFIG.googleMaps.isConfigured) {
      setError(
        'Optional VITE_GOOGLE_MAPS_API_KEY is not configured. Configure a Google Maps key with Places API (New) to preview Google community places.',
      );
      return;
    }

    const activeBoundary = publishedCommunityBoundary ?? boundaries.find((b) => b.area_scope === 'community');
    if (!activeBoundary) {
      setError(
        'Create and save a Toru-Orua Community Operational Boundary draft first so Places search has geographic bounds.',
      );
      return;
    }

    setSearchingPlaces(true);
    const res = await searchCommunityPlacesByText(query, {
      boundary: activeBoundary,
      globalDiscoveryEnabled: true,
      curations,
      campusLocations: [],
      allowOutsidePreview: true,
      maxResults: 12,
    });
    setSearchingPlaces(false);

    if (!res.ok) {
      setError(res.blockedReason ?? 'Google Places search failed.');
      setSearchCandidates([]);
      return;
    }

    setSearchCandidates(res.items);
    if (res.items.length === 0) {
      setNotice('No Google Places candidates returned near the boundary.');
    }
  };

  const handleSelectCandidateForModeration = (candidate: CommunityGooglePlaceCandidate) => {
    setSelectedCandidate(candidate);
    setCurationPlaceId(candidate.placeId);
    setCurationLabel(candidate.curation?.display_label ?? candidate.name);
    setCurationStatus(candidate.curation?.curation_status ?? 'none');
    setCurationVerified(Boolean(candidate.curation?.is_verified_by_uat));
    setCurationFlag(candidate.curation?.accuracy_flag ?? 'none');
    setCurationFlagDetails(candidate.curation?.flag_details ?? '');
    setCurationAdminNotes(candidate.curation?.admin_notes ?? '');
    setCurationDuplicateId(candidate.curation?.duplicate_campus_location_id ?? '');
  };

  const handleSelectExistingCuration = (row: CommunityPlaceCurationRow) => {
    setSelectedCandidate(null);
    setCurationPlaceId(row.google_place_id);
    setCurationLabel(row.display_label ?? '');
    setCurationStatus(row.curation_status);
    setCurationVerified(row.is_verified_by_uat);
    setCurationFlag(row.accuracy_flag);
    setCurationFlagDetails(row.flag_details ?? '');
    setCurationAdminNotes(row.admin_notes ?? '');
    setCurationDuplicateId(row.duplicate_campus_location_id ?? '');
  };

  const handleSaveCuration = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!campusId || !canPublishAndModerate) return;
    setBusy(true);
    setError(null);
    setNotice(null);

    const res = await upsertCommunityPlaceCuration({
      campusId,
      googlePlaceId: curationPlaceId,
      displayLabel: curationLabel,
      curationStatus,
      isVerifiedByUat: curationVerified,
      adminNotes: curationAdminNotes,
      accuracyFlag: curationFlag,
      flagDetails: curationFlagDetails,
      duplicateCampusLocationId: curationDuplicateId || null,
    });
    setBusy(false);

    if (!res.ok) {
      setError(res.error ?? 'Failed to save moderation rule.');
      return;
    }

    setNotice(
      `Saved moderation rule for Google Place "${curationLabel || curationPlaceId}". Only the Place ID and UAT metadata were persisted.`,
    );
    await loadWorkspace();
  };

  const handleCreateManualCommunityPlace = async (
    event: FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (!campusId) return;
    setError(null);
    setNotice(null);

    const latNum = Number(manualLat);
    const lngNum = Number(manualLng);
    const res = await createManualCommunityLocation({
      campusId,
      categoryId: manualCategoryId,
      name: manualName,
      description: manualDescription,
      latitude: latNum,
      longitude: lngNum,
      publicContact: manualContact,
      openingHours: manualHours,
      googlePlaceId: manualGooglePlaceId || null,
      communityBoundaryGeoJson: publishedCommunityBoundary?.boundary_geojson ?? null,
      publishImmediately: canPublishAndModerate && manualPublishNow,
    });

    if (!res.ok) {
      setError(res.error ?? 'Could not save community place.');
      return;
    }

    setManualName('');
    setManualDescription('');
    setManualContact('');
    setManualHours('');
    setManualGooglePlaceId('');
    setNotice(
      canPublishAndModerate && manualPublishNow
        ? 'Verified community location published to public map & directory.'
        : 'Community location submitted for reviewer verification.',
    );
    await loadWorkspace();
  };

  const mapMarkers: MapMarkerItem[] = useMemo(() => {
    const uatMarkers: MapMarkerItem[] = locations
      .filter((loc) => loc.latitude !== null && loc.longitude !== null)
      .map((loc) => ({
        id: loc.id,
        name: loc.name,
        latitude: Number(loc.latitude),
        longitude: Number(loc.longitude),
        categoryName: loc.coverage_scope === 'community' ? 'Community' : 'Campus',
        isNearby: loc.coverage_scope === 'community',
        sourceProvider: 'uat',
      }));

    if (!mapProviderMode.startsWith('google_')) {
      return uatMarkers;
    }

    const googleMarkers: MapMarkerItem[] = searchCandidates.map((c) => ({
      id: `gplace:${c.placeId}`,
      name: c.name,
      latitude: c.latitude,
      longitude: c.longitude,
      isSelected: selectedCandidate?.placeId === c.placeId,
      isNearby: true,
      sourceProvider: 'google_places',
    }));

    return [...uatMarkers, ...googleMarkers];
  }, [locations, mapProviderMode, searchCandidates, selectedCandidate]);

  const manualCoordsInsideBoundary = useMemo(() => {
    const latNum = Number(manualLat);
    const lngNum = Number(manualLng);
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return null;
    if (!publishedCommunityBoundary?.boundary_geojson) return null;
    return isPointInsidePolygon(
      latNum,
      lngNum,
      publishedCommunityBoundary.boundary_geojson,
    );
  }, [manualLat, manualLng, publishedCommunityBoundary]);

  return (
    <AdminLayout
      title="Community Places & Coverage Boundaries"
      subtitle="Define Toru-Orua operational coverage, preview bounded Google Places results, and moderate community listings"
    >
      {error ? <ErrorAlert error={error} className="mb-4" /> : null}

      {notice ? (
        <div className="mb-4 rounded-[var(--radius-control)] border border-[#39865F]/30 bg-[#E6EFE9] p-3 text-xs text-[#205A3E]">
          {notice}
        </div>
      ) : null}

      {/* Mandatory Boundary Disclaimer & Readiness Summary */}
      <div className="mb-5 grid grid-cols-1 gap-3 lg:grid-cols-3">
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 shadow-[var(--shadow-card)]">
          <p className="text-xs font-semibold text-[#205A3E]">
            UAT Campus Primary Boundary
          </p>
          <p className="mt-1 text-sm font-bold text-[#17231E]">
            {publishedCampusBoundary
              ? `${publishedCampusBoundary.boundary_name} (v${publishedCampusBoundary.version_number})`
              : 'Not published yet'}
          </p>
          <p className="mt-1 text-xs text-[#61736B]">
            {publishedCampusBoundary
              ? 'Primary university campus service polygon is active.'
              : 'Define or sync the main university campus boundary below.'}
          </p>
        </div>

        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 shadow-[var(--shadow-card)]">
          <p className="text-xs font-semibold text-[#1D4ED8]">
            Toru-Orua Community Operational Area
          </p>
          <p className="mt-1 text-sm font-bold text-[#17231E]">
            {publishedCommunityBoundary
              ? publishedCommunityBoundary.is_discovery_enabled && globalDiscoveryEnabled
                ? `Active (v${publishedCommunityBoundary.version_number})`
                : 'Published · Discovery Paused'
              : 'Disabled — Awaiting Verified Polygon'}
          </p>
          <p className="mt-1 text-xs text-[#61736B]">
            {COMMUNITY_BOUNDARY_DISCLAIMER}
          </p>
        </div>

        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 shadow-[var(--shadow-card)]">
          <p className="text-xs font-semibold text-[#43554D]">
            Google Places API (New) &amp; Moderation
          </p>
          <p className="mt-1 text-sm font-bold text-[#17231E]">
            {APP_ENV_CONFIG.googleMaps.isConfigured
              ? `${curations.length} curated place rule(s)`
              : 'Optional Google Key Unset'}
          </p>
          <p className="mt-1 text-xs text-[#61736B]">
            Zero Google photos, reviews, ratings, or scraped attributes are stored in Supabase.
          </p>
        </div>
      </div>

      {/* Workspace Tabs */}
      <div
        role="tablist"
        aria-label="Community management workspace sections"
        className="mb-5 inline-flex rounded-[var(--radius-control)] border border-[#DCE5DF] bg-white p-1 shadow-sm"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'boundaries'}
          onClick={() => setActiveTab('boundaries')}
          className={`min-h-[40px] rounded-md px-4 text-xs font-semibold whitespace-nowrap cursor-pointer ${
            activeTab === 'boundaries'
              ? 'bg-[#205A3E] text-white'
              : 'text-[#43554D] hover:bg-[#F3F7F4]'
          }`}
        >
          1. Coverage Boundaries ({boundaries.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'curation'}
          onClick={() => setActiveTab('curation')}
          className={`min-h-[40px] rounded-md px-4 text-xs font-semibold whitespace-nowrap cursor-pointer ${
            activeTab === 'curation'
              ? 'bg-[#205A3E] text-white'
              : 'text-[#43554D] hover:bg-[#F3F7F4]'
          }`}
        >
          2. Places Moderation &amp; Manual Entry ({curations.length})
        </button>
      </div>

      {loading ? (
        <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8 text-sm text-[#61736B]">
          Loading geographical coverage boundaries and moderation records...
        </div>
      ) : activeTab === 'boundaries' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Interactive Polygon Map Editor */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 shadow-[var(--shadow-card)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#17231E]">
                    Interactive Coverage Polygon Editor
                  </h2>
                  <p className="text-xs text-[#61736B]">
                    Click points on the map (or switch to Google Satellite) to trace vertices. First vertex is red; edges close automatically.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDrawOnMapEnabled((v) => !v)}
                    className={`min-h-[36px] rounded-[var(--radius-control)] border px-3 text-xs font-semibold cursor-pointer ${
                      drawOnMapEnabled
                        ? 'border-[#205A3E] bg-[#E6EFE9] text-[#205A3E]'
                        : 'border-[#DCE5DF] bg-white text-[#43554D]'
                    }`}
                  >
                    {drawOnMapEnabled ? 'Click-to-Draw: ON' : 'Click-to-Draw: OFF'}
                  </button>
                  <button
                    type="button"
                    disabled={draftVertices.length === 0}
                    onClick={() => updateFromVertices(draftVertices.slice(0, -1))}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-[var(--radius-control)] border border-[#DCE5DF] bg-white px-2.5 text-xs font-medium text-[#17231E] hover:bg-[#F3F7F4] disabled:opacity-45 cursor-pointer"
                  >
                    <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    disabled={draftVertices.length === 0 && !geoJsonText}
                    onClick={() => {
                      setEditingBoundaryId(null);
                      updateFromVertices([]);
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-[var(--radius-control)] border border-[#DCE5DF] bg-white px-2.5 text-xs font-medium text-[#ED2637] hover:bg-[#FDECEE] disabled:opacity-45 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                </div>
              </div>

              <CampusMapProviderCanvas
                verifiedCenter={verifiedCenter}
                defaultZoom={15}
                markers={mapMarkers}
                campusBoundaryGeoJson={publishedCampusBoundary?.boundary_geojson ?? null}
                communityBoundaryGeoJson={
                  publishedCommunityBoundary?.boundary_geojson ?? null
                }
                draftBoundaryVertices={draftVertices}
                providerMode={mapProviderMode}
                onProviderModeChange={setMapProviderMode}
                interactiveClickCoordinate={drawOnMapEnabled}
                onMapClickCoordinate={(lat, lng) => {
                  if (!drawOnMapEnabled) return;
                  updateFromVertices([...draftVertices, { lat, lng }]);
                }}
                heightClassName="h-[420px]"
              />

              {/* Validation Feedback */}
              {parsedGeoJsonValidation ? (
                parsedGeoJsonValidation.valid ? (
                  <div className="rounded-[var(--radius-control)] border border-[#39865F]/30 bg-[#E6EFE9] p-3 text-xs text-[#205A3E] space-y-1">
                    <p className="font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        Valid closed polygon · {parsedGeoJsonValidation.vertexCount} vertices ·{' '}
                        {formatAreaLabel(parsedGeoJsonValidation.approximateAreaSqMeters)}
                      </span>
                    </p>
                    {parsedGeoJsonValidation.warnings.map((w, i) => (
                      <p key={i} className="text-amber-800 font-medium">
                        Warning: {w}
                      </p>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3 text-xs text-[#ED2637]">
                    <p className="font-bold">Polygon Validation Error</p>
                    <p className="mt-0.5">{parsedGeoJsonValidation.errors[0]}</p>
                  </div>
                )
              ) : (
                <div className="rounded-[var(--radius-control)] border border-[#DCE5DF] bg-[#F3F7F4] p-3 text-xs text-[#43554D]">
                  Click at least 3 corners around the boundary on the map, or paste a verified WGS84 GeoJSON Polygon on the right.
                </div>
              )}
            </div>
          </div>

          {/* Boundary Metadata, Lifecycle Actions & Version History */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#17231E]">
                  Boundary Configuration &amp; Lifecycle
                </h2>
                {!canPublishAndModerate ? (
                  <span className="text-[11px] font-medium text-[#61736B]">
                    Reviewer / Super Admin edit only
                  </span>
                ) : null}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Coverage Area Scope
                </label>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingScope('community');
                      setEditingBoundaryId(null);
                      setBoundaryName('Toru-Orua Community Operational Area');
                    }}
                    className={`min-h-[40px] rounded-[var(--radius-control)] border px-3 text-xs font-semibold cursor-pointer ${
                      editingScope === 'community'
                        ? 'border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]'
                        : 'border-[#DCE5DF] bg-white text-[#43554D]'
                    }`}
                  >
                    Toru-Orua Community
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingScope('campus');
                      setEditingBoundaryId(null);
                      setBoundaryName('UAT Main Campus Primary Boundary');
                    }}
                    className={`min-h-[40px] rounded-[var(--radius-control)] border px-3 text-xs font-semibold cursor-pointer ${
                      editingScope === 'campus'
                        ? 'border-[#205A3E] bg-[#E6EFE9] text-[#205A3E]'
                        : 'border-[#DCE5DF] bg-white text-[#43554D]'
                    }`}
                  >
                    UAT Campus Primary
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="boundary-name-input"
                  className="block text-xs font-semibold text-[#17231E]"
                >
                  Boundary Label
                </label>
                <input
                  id="boundary-name-input"
                  type="text"
                  disabled={!canPublishAndModerate}
                  value={boundaryName}
                  onChange={(e) => setBoundaryName(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs disabled:bg-[#F3F7F4]"
                />
              </div>

              <div>
                <label
                  htmlFor="boundary-desc-input"
                  className="block text-xs font-semibold text-[#17231E]"
                >
                  Operational Notes (optional)
                </label>
                <input
                  id="boundary-desc-input"
                  type="text"
                  disabled={!canPublishAndModerate}
                  value={boundaryDescription}
                  onChange={(e) => setBoundaryDescription(e.target.value)}
                  placeholder="e.g., Operational student corridor around UAT Toru-Orua"
                  className="mt-1.5 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs disabled:bg-[#F3F7F4]"
                />
              </div>

              <div>
                <label
                  htmlFor="boundary-geojson-textarea"
                  className="block text-xs font-semibold text-[#17231E]"
                >
                  GeoJSON Polygon (WGS84 `[lng, lat]`)
                </label>
                <textarea
                  id="boundary-geojson-textarea"
                  rows={6}
                  disabled={!canPublishAndModerate}
                  value={geoJsonText}
                  onChange={(e) => {
                    setGeoJsonText(e.target.value);
                    try {
                      const obj = JSON.parse(e.target.value);
                      const verts = extractEditableVertices(obj);
                      if (verts.length > 0) setDraftVertices(verts);
                    } catch {
                      // Wait for complete JSON
                    }
                  }}
                  placeholder='{"type":"Polygon","coordinates":[[[lng,lat],...]]}'
                  className="mt-1.5 w-full rounded-[var(--radius-control)] border border-[#C3D2C8] p-2.5 font-mono text-[11px] disabled:bg-[#F3F7F4]"
                />
              </div>

              {canPublishAndModerate ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={busy || !parsedGeoJsonValidation?.valid}
                    onClick={() => void handleSaveDraftBoundary()}
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{editingBoundaryId ? 'Update Draft' : 'Save Draft'}</span>
                  </Button>

                  {editingScope === 'community' &&
                  publishedCommunityBoundary?.is_discovery_enabled ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleDisableCommunityDiscovery()}
                    >
                      <EyeOff className="h-3.5 w-3.5 text-[#ED2637]" aria-hidden="true" />
                      <span>Disable Discovery</span>
                    </Button>
                  ) : null}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleRestorePreviousBoundary()}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Restore Last Valid</span>
                  </Button>
                </div>
              ) : null}
            </div>

            {/* Boundary Snapshots & Lifecycle Table */}
            <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] space-y-3">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
                <h3 className="text-sm font-bold text-[#17231E]">
                  {editingScope === 'community'
                    ? 'Community Boundary Revisions'
                    : 'Campus Boundary Revisions'}
                </h3>
              </div>

              {canPublishAndModerate ? (
                <input
                  type="text"
                  value={verificationNotes}
                  onChange={(e) => setVerificationNotes(e.target.value)}
                  placeholder="Optional verification / audit note before verifying..."
                  className="min-h-[36px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                />
              ) : null}

              {scopedBoundaries.length === 0 ? (
                <p className="text-xs text-[#61736B]">
                  No saved revisions yet for this coverage scope.
                </p>
              ) : (
                <ul className="space-y-2">
                  {scopedBoundaries.map((b) => (
                    <li
                      key={b.id}
                      className="rounded-[var(--radius-control)] border border-[#DCE5DF] bg-[#F3F7F4]/60 p-3 text-xs space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-[#17231E]">
                            {b.boundary_name} · v{b.version_number}
                          </p>
                          <p className="text-[11px] text-[#61736B]">
                            Updated {new Date(b.updated_at).toLocaleString()}
                          </p>
                        </div>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase ${getBoundaryStatusStyle(
                            b.status,
                          )}`}
                        >
                          {b.status}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleLoadBoundaryIntoEditor(b)}
                          className="min-h-[32px] rounded-md border border-[#C3D2C8] bg-white px-2.5 text-[11px] font-semibold text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer"
                        >
                          Load in Editor
                        </button>

                        {canPublishAndModerate && b.status === 'draft' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleVerifyBoundary(b.id)}
                            className="min-h-[32px] rounded-md border border-[#1D4ED8] bg-blue-50 px-2.5 text-[11px] font-semibold text-[#1D4ED8] hover:bg-blue-100 cursor-pointer"
                          >
                            Verify Polygon
                          </button>
                        ) : null}

                        {canPublishAndModerate &&
                        (b.status === 'verified' ||
                          (b.status === 'published' && !b.is_discovery_enabled) ||
                          b.status === 'archived') ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handlePublishBoundary(b.id)}
                            className="min-h-[32px] rounded-md bg-[#205A3E] px-2.5 text-[11px] font-semibold text-white hover:bg-[#184730] cursor-pointer"
                          >
                            {b.status === 'published'
                              ? 'Re-enable Discovery'
                              : 'Publish Active'}
                          </button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Google Places Bounded Preview + Moderation Form */}
          <div className="lg:col-span-7 space-y-5">
            <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] space-y-4">
              <div>
                <h2 className="text-sm font-bold text-[#17231E]">
                  Test Bounded Google Places Discovery &amp; Moderate Results
                </h2>
                <p className="mt-0.5 text-xs text-[#61736B]">
                  Search Google Places API (New) near your boundary to verify containment, mark UAT verification, feature, hide, flag inaccuracies, or link duplicate campus records.
                </p>
              </div>

              <form
                onSubmit={(e) => void handleSearchGooglePlacesPreview(e)}
                className="flex flex-wrap gap-2"
              >
                <div className="relative flex-1 min-w-[220px]">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61736B]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={placeSearchInput}
                    onChange={(e) => setPlaceSearchInput(e.target.value)}
                    placeholder="Search Toru-Orua places on Google Maps..."
                    className="min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] pl-9 pr-3 text-xs"
                  />
                </div>
                <Button type="submit" variant="primary" size="sm" disabled={searchingPlaces}>
                  {searchingPlaces ? 'Searching...' : 'Search Places'}
                </Button>
              </form>

              {/* Neutral search test examples — strictly query helpers, NOT database rows */}
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#61736B]">
                <span>Example search queries:</span>
                {['University of Africa Staff Lodge', 'HEZZA'].map((sampleQuery) => (
                  <button
                    key={sampleQuery}
                    type="button"
                    onClick={() => {
                      setPlaceSearchInput(sampleQuery);
                      void handleSearchGooglePlacesPreview(undefined, sampleQuery);
                    }}
                    className="rounded-md border border-[#DCE5DF] bg-[#F3F7F4] px-2.5 py-1 font-medium text-[#17231E] hover:bg-[#E6EFE9] cursor-pointer"
                  >
                    {sampleQuery}
                  </button>
                ))}
              </div>

              {searchCandidates.length > 0 ? (
                <ul className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                  {searchCandidates.map((cand) => (
                    <li key={cand.placeId}>
                      <button
                        type="button"
                        onClick={() => handleSelectCandidateForModeration(cand)}
                        className={`flex w-full items-center justify-between gap-3 rounded-[var(--radius-control)] border p-3 text-left text-xs transition-colors cursor-pointer ${
                          selectedCandidate?.placeId === cand.placeId
                            ? 'border-[#1D4ED8] bg-blue-50/60'
                            : 'border-[#DCE5DF] bg-white hover:bg-[#F3F7F4]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-[#17231E] truncate">
                            {cand.name}
                          </p>
                          <p className="text-[11px] text-[#61736B] truncate">
                            {cand.formattedAddress ?? `${cand.latitude}, ${cand.longitude}`}
                          </p>
                          <p className="mt-0.5 font-mono text-[10px] text-[#43554D] truncate">
                            ID: {cand.placeId}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                            cand.insideApprovedBoundary
                              ? 'border-[#39865F]/40 bg-[#E6EFE9] text-[#205A3E]'
                              : 'border-[#ED2637]/30 bg-[#FDECEE] text-[#ED2637]'
                          }`}
                        >
                          {cand.insideApprovedBoundary
                            ? 'Inside Boundary'
                            : 'Outside Boundary'}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            {/* Moderation Rule Editor (ToS-Compliant: ID + metadata only) */}
            <form
              onSubmit={(e) => void handleSaveCuration(e)}
              className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] space-y-4"
            >
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
                <h2 className="text-sm font-bold text-[#17231E]">
                  Place Moderation &amp; Duplicate Linking
                </h2>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#17231E]">
                    Google Place ID
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!canPublishAndModerate}
                    value={curationPlaceId}
                    onChange={(e) => setCurationPlaceId(e.target.value)}
                    placeholder="Select from search above or paste Place ID"
                    className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 font-mono text-xs disabled:bg-[#F3F7F4]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#17231E]">
                    Admin Reference Label (Optional)
                  </label>
                  <input
                    type="text"
                    disabled={!canPublishAndModerate}
                    value={curationLabel}
                    onChange={(e) => setCurationLabel(e.target.value)}
                    placeholder="Short label for admin list only"
                    className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs disabled:bg-[#F3F7F4]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#17231E]">
                    Visibility / Curation Status
                  </label>
                  <select
                    disabled={!canPublishAndModerate}
                    value={curationStatus}
                    onChange={(e) =>
                      setCurationStatus(e.target.value as CommunityCurationStatus)
                    }
                    className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs disabled:bg-[#F3F7F4]"
                  >
                    <option value="none">Default (Shown when in boundary)</option>
                    <option value="featured">Featured (Prioritized in community results)</option>
                    <option value="hidden">Hidden (Excluded from public search)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#17231E]">
                    Accuracy Flag
                  </label>
                  <select
                    disabled={!canPublishAndModerate}
                    value={curationFlag}
                    onChange={(e) =>
                      setCurationFlag(e.target.value as CommunityAccuracyFlag)
                    }
                    className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs disabled:bg-[#F3F7F4]"
                  >
                    <option value="none">None (Accurate)</option>
                    <option value="inaccurate">Inaccurate Pin / Name</option>
                    <option value="outdated">Outdated Information</option>
                    <option value="outside_boundary">Outside Toru-Orua Coverage</option>
                    <option value="closed">Permanently Closed</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#17231E]">
                    Duplicate Link to Verified UAT Location (Optional)
                  </label>
                  <select
                    disabled={!canPublishAndModerate}
                    value={curationDuplicateId}
                    onChange={(e) => setCurationDuplicateId(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs disabled:bg-[#F3F7F4]"
                  >
                    <option value="">No duplicate link (Show Google community entry)</option>
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name} ({loc.coverage_scope})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#17231E]">
                    <input
                      type="checkbox"
                      disabled={!canPublishAndModerate}
                      checked={curationVerified}
                      onChange={(e) => setCurationVerified(e.target.checked)}
                      className="h-4 w-4 rounded border-[#C3D2C8] text-[#205A3E]"
                    />
                    <span>
                      Mark as <strong>UAT Navigate — Verified Community Location</strong>
                    </span>
                  </label>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#17231E]">
                    UAT-Authored Student &amp; Visitor Note
                  </label>
                  <textarea
                    rows={2}
                    disabled={!canPublishAndModerate}
                    value={curationAdminNotes}
                    onChange={(e) => setCurationAdminNotes(e.target.value)}
                    placeholder="Helpful guidance authored by UAT staff (never copy Google reviews/hours)."
                    className="mt-1 w-full rounded-[var(--radius-control)] border border-[#C3D2C8] p-2.5 text-xs disabled:bg-[#F3F7F4]"
                  />
                </div>

                {curationFlag !== 'none' ? (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-[#17231E]">
                      Flag Explanation
                    </label>
                    <input
                      type="text"
                      disabled={!canPublishAndModerate}
                      value={curationFlagDetails}
                      onChange={(e) => setCurationFlagDetails(e.target.value)}
                      placeholder="Describe what users should know about this notice..."
                      className="mt-1 min-h-[38px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                    />
                  </div>
                ) : null}
              </div>

              {canPublishAndModerate ? (
                <div className="flex justify-end">
                  <Button type="submit" variant="primary" size="sm" disabled={busy}>
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Save Moderation Rule</span>
                  </Button>
                </div>
              ) : null}
            </form>
          </div>

          {/* Right: Existing Curation Rules + Manual Missing Community Place Entry */}
          <div className="lg:col-span-5 space-y-5">
            <form
              onSubmit={(e) => void handleCreateManualCommunityPlace(e)}
              className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] space-y-4"
            >
              <div className="flex items-center gap-2">
                <Plus className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
                <div>
                  <h2 className="text-sm font-bold text-[#17231E]">
                    Add Missing Toru-Orua Community Place
                  </h2>
                  <p className="text-[11px] text-[#61736B]">
                    Adds a verified UAT-owned community place inside your approved boundary (`coverage_scope = community`).
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#17231E]">
                    Place Name
                  </label>
                  <input
                    type="text"
                    required
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder="e.g., Community Landmark or Student Lodge"
                    className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#17231E]">
                    Category
                  </label>
                  <select
                    value={manualCategoryId}
                    onChange={(e) => setManualCategoryId(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#17231E]">
                      Latitude (WGS84)
                    </label>
                    <input
                      type="text"
                      required
                      value={manualLat}
                      onChange={(e) => setManualLat(e.target.value)}
                      placeholder="e.g., 5.1075000"
                      className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#17231E]">
                      Longitude (WGS84)
                    </label>
                    <input
                      type="text"
                      required
                      value={manualLng}
                      onChange={(e) => setManualLng(e.target.value)}
                      placeholder="e.g., 6.1355000"
                      className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs tabular-nums"
                    />
                  </div>
                </div>

                {manualCoordsInsideBoundary === false ? (
                  <div className="flex items-start gap-2 rounded-lg border border-[#ED2637]/30 bg-[#FDECEE] p-2.5 text-xs text-[#ED2637]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      These coordinates fall outside the published Toru-Orua community polygon and will be rejected on save.
                    </span>
                  </div>
                ) : manualCoordsInsideBoundary === true ? (
                  <p className="text-[11px] font-semibold text-[#205A3E]">
                    Coordinates verified inside the approved Toru-Orua boundary.
                  </p>
                ) : null}

                <div>
                  <label className="block text-xs font-semibold text-[#17231E]">
                    Description
                  </label>
                  <textarea
                    rows={2}
                    value={manualDescription}
                    onChange={(e) => setManualDescription(e.target.value)}
                    className="mt-1 w-full rounded-[var(--radius-control)] border border-[#C3D2C8] p-2.5 text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#17231E]">
                      Hours (optional)
                    </label>
                    <input
                      type="text"
                      value={manualHours}
                      onChange={(e) => setManualHours(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#17231E]">
                      Contact (optional)
                    </label>
                    <input
                      type="text"
                      value={manualContact}
                      onChange={(e) => setManualContact(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#17231E]">
                    Linked Google Place ID (optional)
                  </label>
                  <input
                    type="text"
                    value={manualGooglePlaceId}
                    onChange={(e) => setManualGooglePlaceId(e.target.value)}
                    placeholder="Prevents duplicate Google listings for this spot"
                    className="mt-1 min-h-[38px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 font-mono text-xs"
                  />
                </div>

                {canPublishAndModerate ? (
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#17231E]">
                    <input
                      type="checkbox"
                      checked={manualPublishNow}
                      onChange={(e) => setManualPublishNow(e.target.checked)}
                      className="h-4 w-4 rounded border-[#C3D2C8] text-[#205A3E]"
                    />
                    <span>Verify and publish immediately</span>
                  </label>
                ) : null}

                <div className="flex justify-end">
                  <Button type="submit" variant="primary" size="sm" disabled={busy}>
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Save Community Place</span>
                  </Button>
                </div>
              </div>
            </form>

            {/* Saved Curations List */}
            <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] space-y-3">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                <h3 className="text-sm font-bold text-[#17231E]">
                  Saved Community Moderation Rules ({curations.length})
                </h3>
              </div>

              {curations.length === 0 ? (
                <p className="text-xs text-[#61736B]">
                  No Google Places moderation overrides recorded yet.
                </p>
              ) : (
                <ul className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                  {curations.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectExistingCuration(c)}
                        className="w-full rounded-[var(--radius-control)] border border-[#DCE5DF] bg-[#F3F7F4]/60 p-3 text-left text-xs hover:bg-[#E6EFE9]/50 cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#17231E] truncate">
                            {c.display_label ?? c.google_place_id}
                          </span>
                          <span className="rounded border border-[#C3D2C8] bg-white px-2 py-0.5 text-[10px] font-semibold uppercase text-[#43554D]">
                            {c.curation_status}
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono text-[10px] text-[#61736B] truncate">
                          {c.google_place_id}
                          {c.is_verified_by_uat ? ' · UAT Verified' : ''}
                          {c.accuracy_flag !== 'none' ? ` · Flag: ${c.accuracy_flag}` : ''}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
