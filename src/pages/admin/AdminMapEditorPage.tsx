import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera,
  CheckCircle2,
  Compass,
  Crosshair,
  Edit3,
  MapPin,
  Save,
  X,
} from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { CampusMapProviderCanvas } from '../../components/map/CampusMapProviderCanvas';
import { Button } from '../../components/ui/Button';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  fetchAdminReferenceData,
  fetchLocationByIdAdmin,
  saveLocationAdmin,
} from '../../lib/services/adminDataService';
import type { Database, DataCollectionMethod } from '../../lib/supabase/schema.types';
import {
  buildUniqueLocationSlug,
  getPublishValidationErrors,
  validateCoordinates,
} from '../../lib/validation/locationValidation';

type LocationRow = Database['public']['Tables']['campus_locations']['Row'];
type CampusRow = Database['public']['Tables']['campuses']['Row'];
type CategoryRow = Database['public']['Tables']['location_categories']['Row'];
type FacultyRow = Database['public']['Tables']['faculties']['Row'];
type DepartmentRow = Database['public']['Tables']['departments']['Row'];

export function AdminMapEditorPage() {
  const { user, membership } = useAdminAuth();
  const canPublish =
    membership?.role === 'super_admin' || membership?.role === 'reviewer';

  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [campuses, setCampuses] = useState<CampusRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [faculties, setFaculties] = useState<FacultyRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);

  const [targetLocationId, setTargetLocationId] = useState<string>('new');
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [newName, setNewName] = useState('');
  const [newCategoryId, setNewCategoryId] = useState('');
  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');
  const [gpsAccuracyMeters, setGpsAccuracyMeters] = useState<number | null>(null);
  const [collectionMethod, setCollectionMethod] =
    useState<DataCollectionMethod>('manual_entry');
  const [provenance, setProvenance] = useState('');

  const [capturingGps, setCapturingGps] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadData = async () => {
    const ref = await fetchAdminReferenceData();
    setLocations(ref.locations);
    setCampuses(ref.campuses);
    setCategories(ref.categories);
    setFaculties(ref.faculties);
    setDepartments(ref.departments);
    if (ref.categories[0] && !newCategoryId) {
      setNewCategoryId(ref.categories[0].id);
    }
  };

  useEffect(() => {
    void loadData().catch((err: unknown) =>
      setError(err instanceof Error ? err.message : 'Failed to load map editor data.'),
    );
  }, []);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );
  const facultyMap = useMemo(
    () => new Map(faculties.map((f) => [f.id, f.name])),
    [faculties],
  );
  const departmentMap = useMemo(
    () => new Map(departments.map((d) => [d.id, d.name])),
    [departments],
  );

  const selectedLocation = useMemo(
    () => locations.find((l) => l.id === targetLocationId) ?? null,
    [locations, targetLocationId],
  );

  useEffect(() => {
    let active = true;
    if (!selectedLocation) {
      setPreviewPhotoUrl(null);
      return;
    }
    setPreviewLoading(true);
    void fetchLocationByIdAdmin(selectedLocation.id)
      .then((res) => {
        if (!active) return;
        setPreviewPhotoUrl(res.photos[0]?.previewUrl ?? null);
      })
      .catch(() => {
        if (active) setPreviewPhotoUrl(null);
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedLocation]);

  const handleSelectExisting = (id: string) => {
    setTargetLocationId(id);
    setError(null);
    setSuccess(null);
    if (id === 'new') {
      setLatInput('');
      setLngInput('');
      setGpsAccuracyMeters(null);
      setProvenance('');
      return;
    }
    const loc = locations.find((l) => l.id === id);
    if (loc) {
      setLatInput(loc.latitude !== null ? String(loc.latitude) : '');
      setLngInput(loc.longitude !== null ? String(loc.longitude) : '');
      setGpsAccuracyMeters(loc.survey_accuracy_meters);
      setCollectionMethod(loc.collection_method ?? 'manual_entry');
      setProvenance(loc.coordinate_provenance ?? '');
    }
  };

  const handleUseDeviceGps = () => {
    setError(null);
    setSuccess(null);

    if (!('geolocation' in navigator)) {
      setError('Device geolocation is not available in this browser. Enter verified coordinates manually.');
      return;
    }

    setCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCapturingGps(false);
        setLatInput(position.coords.latitude.toFixed(7));
        setLngInput(position.coords.longitude.toFixed(7));
        setGpsAccuracyMeters(Number(position.coords.accuracy.toFixed(2)));
        setCollectionMethod('field_gps');
        setProvenance(
          `Captured via browser GPS on ${new Date().toISOString()} (reported accuracy: ${position.coords.accuracy.toFixed(1)} m).`,
        );
      },
      (geoErr) => {
        setCapturingGps(false);
        setError(
          `Could not read device GPS (${geoErr.message}). No coordinates were invented—enter verified coordinates manually.`,
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  };

  const handleMapClick = (lat: number, lng: number) => {
    setLatInput(String(lat));
    setLngInput(String(lng));
    setGpsAccuracyMeters(null);
    setCollectionMethod('manual_entry');
    if (!provenance) {
      setProvenance('Marker positioned manually on basemap; requires field verification.');
    }
  };

  const handleQuickPublish = async (loc: LocationRow) => {
    if (!user || !canPublish) return;
    setError(null);
    setSuccess(null);

    const validationErrors = getPublishValidationErrors({
      name: loc.name,
      campusId: loc.campus_id,
      categoryId: loc.category_id,
      latitude: loc.latitude,
      longitude: loc.longitude,
      parentLocationId: loc.parent_location_id,
      verificationStatus: 'verified',
    });

    if (validationErrors.length > 0) {
      setError(validationErrors.join(' '));
      return;
    }

    setPublishingId(loc.id);
    try {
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
          verification_notes: loc.verification_notes,
          publication_status: 'published',
        },
        user.id,
      );
      setSuccess(`Published "${loc.name}" on the public campus map.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publication failed.');
    } finally {
      setPublishingId(null);
    }
  };

  const handleSaveDraftCoordinates = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user) return;
    setError(null);
    setSuccess(null);

    const coordCheck = validateCoordinates(latInput, lngInput);
    if (!coordCheck.valid || coordCheck.latitude === null || coordCheck.longitude === null) {
      setError(coordCheck.error ?? 'Valid latitude and longitude are required.');
      return;
    }

    if (!provenance.trim()) {
      setError('Record how these coordinates were obtained (coordinate provenance).');
      return;
    }

    setSaving(true);
    try {
      if (targetLocationId === 'new') {
        if (!newName.trim() || !campuses[0] || !newCategoryId) {
          setError('Location name, campus, and category are required for a new draft.');
          setSaving(false);
          return;
        }
        const created = await saveLocationAdmin(
          {
            campus_id: campuses[0].id,
            category_id: newCategoryId,
            faculty_id: null,
            department_id: null,
            parent_location_id: null,
            name: newName.trim(),
            slug: buildUniqueLocationSlug(newName),
            alt_names: [],
            description: null,
            latitude: coordCheck.latitude,
            longitude: coordCheck.longitude,
            floor_info: null,
            room_number: null,
            entrance_instructions: null,
            accessibility_notes: null,
            opening_hours: null,
            public_contact: null,
            survey_accuracy_meters: gpsAccuracyMeters,
            collection_method: collectionMethod,
            coordinate_provenance: provenance.trim(),
            verification_status: 'pending_review',
            verification_notes: null,
            publication_status: 'draft',
          },
          user.id,
        );
        setSuccess(`Saved "${created.name}" as a Draft awaiting review.`);
        setNewName('');
        await loadData();
        setTargetLocationId(created.id);
      } else {
        const existing = locations.find((l) => l.id === targetLocationId);
        if (!existing) throw new Error('Selected location not found.');

        await saveLocationAdmin(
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
            latitude: coordCheck.latitude,
            longitude: coordCheck.longitude,
            floor_info: existing.floor_info,
            room_number: existing.room_number,
            entrance_instructions: existing.entrance_instructions,
            accessibility_notes: existing.accessibility_notes,
            opening_hours: existing.opening_hours,
            public_contact: existing.public_contact,
            survey_accuracy_meters: gpsAccuracyMeters,
            collection_method: collectionMethod,
            coordinate_provenance: provenance.trim(),
            verification_status: 'pending_review',
            verification_notes: existing.verification_notes,
            publication_status: 'draft',
          },
          user.id,
        );
        setSuccess(
          `Updated coordinates for "${existing.name}" and saved as Draft for verification.`,
        );
        await loadData();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save coordinates.');
    } finally {
      setSaving(false);
    }
  };

  const parsedDraft = validateCoordinates(latInput, lngInput);
  const draftPin =
    parsedDraft.valid && parsedDraft.latitude !== null && parsedDraft.longitude !== null
      ? { lat: parsedDraft.latitude, lng: parsedDraft.longitude }
      : null;

  const existingMarkers = locations
    .filter((l) => l.latitude !== null && l.longitude !== null)
    .map((l) => {
      const cat = categoryMap.get(l.category_id);
      return {
        id: l.id,
        name: l.name,
        subtitle: cat?.name,
        latitude: l.latitude as number,
        longitude: l.longitude as number,
        isSelected: l.id === targetLocationId,
        isDraft: l.publication_status !== 'published',
        categoryName: cat?.name,
        categorySlug: cat?.slug,
        footprintGeoJson: l.footprint_geojson,
      };
    });

  const campusCenter =
    campuses[0]?.center_lat !== null &&
    campuses[0]?.center_lat !== undefined &&
    campuses[0]?.center_lng !== null &&
    campuses[0]?.center_lng !== undefined
      ? { lat: campuses[0].center_lat, lng: campuses[0].center_lng }
      : null;

  return (
    <AdminLayout
      title="Geographical Map Editor"
      subtitle="Interactive campus map preview, draft & published marker inspection, and coordinate capture"
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-3">
          <CampusMapProviderCanvas
            verifiedCenter={campusCenter}
            campusBoundaryGeoJson={campuses[0]?.boundary_geojson ?? null}
            markers={existingMarkers}
            onSelectMarker={handleSelectExisting}
            interactiveClickCoordinate
            onMapClickCoordinate={handleMapClick}
            draftPin={draftPin}
            fitCoords={existingMarkers.length > 0 ? existingMarkers : null}
            heightClassName="h-[460px] sm:h-[580px]"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#43554D]">
            <span>
              Click any marker to inspect its admin preview card, or click anywhere on the map to stage coordinates.
            </span>
            <span className="tabular-nums text-[#61736B]">
              Published &amp; Draft pins displayed ({existingMarkers.length} mapped)
            </span>
          </div>
        </div>

        <div className="lg:col-span-4 space-y-4">
          {/* Administrator Location Preview Card (when an existing marker is selected) */}
          {selectedLocation ? (
            <section
              aria-label="Administrator location preview"
              className="rounded-[var(--radius-card)] border border-[#205A3E]/30 bg-white p-4 shadow-[var(--shadow-card)] space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-[#39865F]">
                    {categoryMap.get(selectedLocation.category_id)?.name ?? 'Campus Place'}
                    {' · '}
                    <span
                      className={
                        selectedLocation.publication_status === 'published'
                          ? 'text-[#205A3E]'
                          : 'text-[#ED2637]'
                      }
                    >
                      {selectedLocation.publication_status === 'published'
                        ? 'Published'
                        : selectedLocation.publication_status === 'archived'
                          ? 'Archived'
                          : 'Draft'}
                    </span>
                  </p>
                  <h2 className="mt-0.5 text-base font-bold text-[#17231E] truncate">
                    {selectedLocation.name}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => handleSelectExisting('new')}
                  aria-label="Clear selected marker"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#43554D] hover:bg-[#F3F7F4] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {previewLoading ? (
                <div className="h-24 rounded-lg bg-[#F3F7F4] flex items-center justify-center text-xs text-[#61736B]">
                  Loading photo preview...
                </div>
              ) : previewPhotoUrl ? (
                <img
                  src={previewPhotoUrl}
                  alt={selectedLocation.name}
                  className="aspect-[16/9] w-full rounded-lg object-cover border border-[#DCE5DF]"
                />
              ) : null}

              <div className="space-y-1 text-xs text-[#43554D]">
                {selectedLocation.faculty_id || selectedLocation.department_id ? (
                  <p>
                    {[
                      selectedLocation.faculty_id
                        ? facultyMap.get(selectedLocation.faculty_id)
                        : null,
                      selectedLocation.department_id
                        ? departmentMap.get(selectedLocation.department_id)
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                ) : null}
                <p>
                  Mapping status:{' '}
                  <strong className="text-[#17231E]">
                    {selectedLocation.latitude !== null && selectedLocation.longitude !== null
                      ? `Mapped (${selectedLocation.verification_status.replace('_', ' ')})`
                      : 'Needs outdoor coordinates'}
                  </strong>
                </p>
                <p className="text-[11px] text-[#61736B]">
                  Clicking preview does not alter the live published record unless you explicitly save changes below.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <Link
                  to={`/admin-nav/locations/${selectedLocation.id}`}
                  className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-[var(--radius-control)] border border-[#DCE5DF] px-2.5 text-xs font-semibold text-[#17231E] hover:border-[#205A3E]"
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Edit Place</span>
                </Link>
                <Link
                  to={`/admin-nav/field-mapping/new?locationId=${selectedLocation.id}`}
                  className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-[var(--radius-control)] border border-[#39865F]/40 bg-[#E6EFE9] px-2.5 text-xs font-semibold text-[#205A3E]"
                >
                  <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Capture GPS</span>
                </Link>
                <Link
                  to={`/admin-nav/locations/${selectedLocation.id}#photos`}
                  className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-[var(--radius-control)] border border-[#DCE5DF] px-2.5 text-xs font-semibold text-[#17231E] hover:border-[#205A3E]"
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add / Edit Photo</span>
                </Link>
                {canPublish &&
                selectedLocation.publication_status !== 'published' &&
                (selectedLocation.latitude !== null || selectedLocation.parent_location_id) ? (
                  <button
                    type="button"
                    disabled={publishingId === selectedLocation.id}
                    onClick={() => void handleQuickPublish(selectedLocation)}
                    className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-[var(--radius-control)] bg-[#205A3E] px-2.5 text-xs font-semibold text-white hover:bg-[#184730] cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {publishingId === selectedLocation.id ? 'Publishing...' : 'Publish'}
                    </span>
                  </button>
                ) : (
                  <Link
                    to={`/admin-nav/locations/${selectedLocation.id}`}
                    className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-[var(--radius-control)] border border-[#DCE5DF] px-2.5 text-xs font-semibold text-[#205A3E]"
                  >
                    <span>Review Status</span>
                  </Link>
                )}
              </div>
            </section>
          ) : null}

          <form
            onSubmit={handleSaveDraftCoordinates}
            className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] space-y-4"
          >
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-[#ED2637]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#17231E]">
                Capture &amp; Assign Coordinates
              </h2>
            </div>

            {error ? (
              <div className="rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3 text-xs text-[#ED2637]">
                {error}
              </div>
            ) : null}

            {success ? (
              <div className="rounded-[var(--radius-control)] border border-[#39865F]/30 bg-[#E6EFE9] p-3 text-xs text-[#205A3E]">
                {success}
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-semibold text-[#17231E]">
                Target Facility
              </label>
              <select
                value={targetLocationId}
                onChange={(e) => handleSelectExisting(e.target.value)}
                className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs bg-white"
              >
                <option value="new">+ Create New Draft Facility</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name} ({loc.publication_status})
                  </option>
                ))}
              </select>
            </div>

            {targetLocationId === 'new' ? (
              <>
                <div>
                  <label className="block text-xs font-semibold text-[#17231E]">
                    New Facility Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Faculty of Science Block"
                    className="mt-1.5 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#17231E]">
                    Category *
                  </label>
                  <select
                    value={newCategoryId}
                    onChange={(e) => setNewCategoryId(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs bg-white"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : null}

            <div className="pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleUseDeviceGps}
                disabled={capturingGps}
                className="w-full"
              >
                <Crosshair className="h-3.5 w-3.5 text-[#ED2637]" />
                <span>{capturingGps ? 'Reading GPS...' : 'Use Device GPS Position'}</span>
              </Button>
            </div>

            {gpsAccuracyMeters !== null ? (
              <div
                className={`rounded-[var(--radius-control)] p-2.5 text-xs ${
                  gpsAccuracyMeters > 25
                    ? 'border border-[#ED2637]/30 bg-[#FDECEE] text-[#ED2637]'
                    : 'border border-[#39865F]/30 bg-[#E6EFE9] text-[#205A3E]'
                }`}
              >
                Reported GPS accuracy: <strong>{gpsAccuracyMeters} m</strong>
                {gpsAccuracyMeters > 25
                  ? ' — Low accuracy reading. Verify outdoors before publishing.'
                  : ' — Acceptable reading; still requires review before publishing.'}
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Latitude *
                </label>
                <input
                  type="text"
                  required
                  value={latInput}
                  onChange={(e) => setLatInput(e.target.value)}
                  placeholder="5.10025"
                  className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Longitude *
                </label>
                <input
                  type="text"
                  required
                  value={lngInput}
                  onChange={(e) => setLngInput(e.target.value)}
                  placeholder="6.06491"
                  className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#17231E]">
                Collection Method
              </label>
              <select
                value={collectionMethod}
                onChange={(e) =>
                  setCollectionMethod(e.target.value as DataCollectionMethod)
                }
                className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs bg-white"
              >
                <option value="manual_entry">Manual Field Entry</option>
                <option value="field_gps">Device GPS Measurement</option>
                <option value="campus_plan">Authorized Campus Plan</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#17231E]">
                Coordinate Provenance *
              </label>
              <textarea
                rows={2}
                required
                value={provenance}
                onChange={(e) => setProvenance(e.target.value)}
                placeholder="Describe source (e.g. Handheld GPS standing at main entrance)"
                className="mt-1 w-full rounded-[var(--radius-control)] border border-[#C3D2C8] p-2.5 text-xs"
              />
            </div>

            <Button type="submit" variant="primary" size="md" className="w-full" disabled={saving}>
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving Draft...' : 'Save Coordinates as Draft'}</span>
            </Button>
          </form>
        </div>
      </div>
    </AdminLayout>
  );
}
