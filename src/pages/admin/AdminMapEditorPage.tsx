import { useEffect, useState, type FormEvent } from 'react';
import { Crosshair, MapPin, Save } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { CampusMapProviderCanvas } from '../../components/map/CampusMapProviderCanvas';
import { Button } from '../../components/ui/Button';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  fetchAdminReferenceData,
  saveLocationAdmin,
} from '../../lib/services/adminDataService';
import type { Database, DataCollectionMethod } from '../../lib/supabase/schema.types';
import { slugify, validateCoordinates } from '../../lib/validation/locationValidation';

type LocationRow = Database['public']['Tables']['campus_locations']['Row'];
type CampusRow = Database['public']['Tables']['campuses']['Row'];
type CategoryRow = Database['public']['Tables']['location_categories']['Row'];

export function AdminMapEditorPage() {
  const { user } = useAdminAuth();
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [campuses, setCampuses] = useState<CampusRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);

  const [targetLocationId, setTargetLocationId] = useState<string>('new');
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
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadData = async () => {
    const ref = await fetchAdminReferenceData();
    setLocations(ref.locations);
    setCampuses(ref.campuses);
    setCategories(ref.categories);
    if (ref.categories[0] && !newCategoryId) {
      setNewCategoryId(ref.categories[0].id);
    }
  };

  useEffect(() => {
    void loadData().catch((err: unknown) =>
      setError(err instanceof Error ? err.message : 'Failed to load map editor data.'),
    );
  }, []);

  const handleSelectExisting = (id: string) => {
    setTargetLocationId(id);
    setError(null);
    setSuccess(null);
    if (id === 'new') {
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
            slug: `${slugify(newName)}-${Date.now().toString(36).slice(-4)}`,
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
    .filter((l) => l.latitude !== null && l.longitude !== null && l.id !== targetLocationId)
    .map((l) => ({
      id: l.id,
      name: l.name,
      latitude: l.latitude as number,
      longitude: l.longitude as number,
      isDraft: l.publication_status !== 'published',
    }));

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
      subtitle="Manual coordinate entry, GPS accuracy inspection, and draft marker placement"
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <CampusMapProviderCanvas
            verifiedCenter={campusCenter}
            markers={existingMarkers}
            onSelectMarker={handleSelectExisting}
            interactiveClickCoordinate
            onMapClickCoordinate={handleMapClick}
            draftPin={draftPin}
            fitCoords={existingMarkers.length > 0 ? existingMarkers : null}
            heightClassName="h-[460px] sm:h-[540px]"
          />
          <p className="mt-2 text-xs text-[#61736B]">
            Click on the map to stage a coordinate, or enter independently verified WGS84
            latitude and longitude on the right. Newly captured positions are always saved as
            Draft until reviewed.
          </p>
        </div>

        <div className="lg:col-span-4">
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
                className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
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
                    className="mt-1.5 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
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
                className="mt-1 min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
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
