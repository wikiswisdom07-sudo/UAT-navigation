import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Camera, CheckCircle2, Compass, DoorOpen, Plus, Star, Trash2, Upload } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { PhotoPickerField } from '../../components/media/PhotoPickerField';
import { Button } from '../../components/ui/Button';
import { ErrorAlert } from '../../components/ui/ErrorAlert';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  addEntranceAdmin,
  deletePhotoAdmin,
  fetchAdminReferenceData,
  fetchLocationByIdAdmin,
  publishCampusPhotoAdmin,
  saveLocationAdmin,
  setPrimaryPhotoAdmin,
  updateEntranceStatusAdmin,
  uploadCampusPhotoAdmin,
} from '../../lib/services/adminDataService';
import type {
  Database,
  DataCollectionMethod,
  EntranceAccessType,
  PhotoType,
  PublicationStatus,
  VerificationStatus,
} from '../../lib/supabase/schema.types';
import {
  getPublishValidationErrors,
  slugify,
  validateCoordinates,
} from '../../lib/validation/locationValidation';

type CampusRow = Database['public']['Tables']['campuses']['Row'];
type FacultyRow = Database['public']['Tables']['faculties']['Row'];
type DepartmentRow = Database['public']['Tables']['departments']['Row'];
type CategoryRow = Database['public']['Tables']['location_categories']['Row'];
type LocationRow = Database['public']['Tables']['campus_locations']['Row'];
type EntranceRow = Database['public']['Tables']['location_entrances']['Row'];
type PhotoRow = Database['public']['Tables']['location_photos']['Row'] & {
  previewUrl: string | null;
};

export function AdminLocationFormPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { user, membership } = useAdminAuth();
  const canPublish =
    membership?.role === 'super_admin' || membership?.role === 'reviewer';

  const [campuses, setCampuses] = useState<CampusRow[]>([]);
  const [faculties, setFaculties] = useState<FacultyRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [parentLocations, setParentLocations] = useState<LocationRow[]>([]);
  const [entrances, setEntrances] = useState<EntranceRow[]>([]);
  const [photos, setPhotos] = useState<PhotoRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Location Form Fields
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [campusId, setCampusId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [facultyId, setFacultyId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [parentLocationId, setParentLocationId] = useState('');
  const [altNamesText, setAltNamesText] = useState('');
  const [description, setDescription] = useState('');
  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');
  const [floorInfo, setFloorInfo] = useState('');
  const [roomNumber, setRoomNumber] = useState('');
  const [entranceInstructions, setEntranceInstructions] = useState('');
  const [accessibilityNotes, setAccessibilityNotes] = useState('');
  const [openingHours, setOpeningHours] = useState('');
  const [publicContact, setPublicContact] = useState('');
  const [collectionMethod, setCollectionMethod] = useState<DataCollectionMethod>('manual_entry');
  const [surveyAccuracyMeters, setSurveyAccuracyMeters] = useState<number | null>(null);
  const [provenance, setProvenance] = useState('');
  const [verificationStatus, setVerificationStatus] =
    useState<VerificationStatus>('unverified');
  const [verificationNotes, setVerificationNotes] = useState('');
  const [publicationStatus, setPublicationStatus] =
    useState<PublicationStatus>('draft');

  // Entrance Subform
  const [entranceName, setEntranceName] = useState('');
  const [entranceLat, setEntranceLat] = useState('');
  const [entranceLng, setEntranceLng] = useState('');
  const [entranceDesc, setEntranceDesc] = useState('');
  const [entranceAccessInfo, setEntranceAccessInfo] = useState('');
  const [entranceAccessType, setEntranceAccessType] =
    useState<EntranceAccessType>('public');

  // Photo Subform
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoAltText, setPhotoAltText] = useState('');
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoType, setPhotoType] = useState<PhotoType>('exterior');
  const [photoSource, setPhotoSource] = useState('');
  const [photoAuth, setPhotoAuth] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const reloadEditChildren = async (locationId: string) => {
    const detail = await fetchLocationByIdAdmin(locationId);
    setEntrances(detail.entrances);
    setPhotos(detail.photos);
  };

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const ref = await fetchAdminReferenceData();
        if (!active) return;

        setCampuses(ref.campuses);
        setFaculties(ref.faculties);
        setDepartments(ref.departments);
        setCategories(ref.categories);
        setParentLocations(ref.locations.filter((l) => l.id !== id));

        if (!isEdit) {
          if (ref.campuses[0]) setCampusId(ref.campuses[0].id);
          if (ref.categories[0]) setCategoryId(ref.categories[0].id);
          const qFac = searchParams.get('facultyId');
          const qDept = searchParams.get('departmentId');
          if (qDept) {
            const dept = ref.departments.find((d) => d.id === qDept);
            if (dept) {
              setDepartmentId(dept.id);
              setFacultyId(dept.faculty_id);
              setName(dept.name);
            }
          } else if (qFac) {
            const fac = ref.faculties.find((f) => f.id === qFac);
            if (fac) {
              setFacultyId(fac.id);
              setName(fac.name);
            }
          }
          setLoading(false);
          return;
        }

        if (id) {
          const detail = await fetchLocationByIdAdmin(id);
          if (!active) return;
          if (!detail.location) {
            setError('Location not found.');
            setLoading(false);
            return;
          }

          const loc = detail.location;
          setName(loc.name);
          setSlug(loc.slug);
          setCampusId(loc.campus_id);
          setCategoryId(loc.category_id);
          setFacultyId(loc.faculty_id ?? '');
          setDepartmentId(loc.department_id ?? '');
          setParentLocationId(loc.parent_location_id ?? '');
          setAltNamesText(loc.alt_names.join(', '));
          setDescription(loc.description ?? '');
          setLatInput(loc.latitude !== null ? String(loc.latitude) : '');
          setLngInput(loc.longitude !== null ? String(loc.longitude) : '');
          setFloorInfo(loc.floor_info ?? '');
          setRoomNumber(loc.room_number ?? '');
          setEntranceInstructions(loc.entrance_instructions ?? '');
          setAccessibilityNotes(loc.accessibility_notes ?? '');
          setOpeningHours(loc.opening_hours ?? '');
          setPublicContact(loc.public_contact ?? '');
          setCollectionMethod(loc.collection_method ?? 'manual_entry');
          setSurveyAccuracyMeters(loc.survey_accuracy_meters ?? null);
          setProvenance(loc.coordinate_provenance ?? '');
          setVerificationStatus(loc.verification_status);
          setVerificationNotes(loc.verification_notes ?? '');
          setPublicationStatus(loc.publication_status);
          setEntrances(detail.entrances);
          setPhotos(detail.photos);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load location.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void init();
    return () => {
      active = false;
    };
  }, [id, isEdit]);

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user) return;
    setError(null);
    setSuccessMsg(null);

    const coordCheck = validateCoordinates(latInput, lngInput);
    if (!coordCheck.valid) {
      setError(coordCheck.error ?? 'Invalid coordinates.');
      return;
    }

    const finalSlug = slug.trim() || slugify(name);
    if (!finalSlug) {
      setError('Location name and URL slug are required.');
      return;
    }

    const nextPubStatus: PublicationStatus = canPublish
      ? publicationStatus
      : publicationStatus === 'published'
        ? 'draft'
        : publicationStatus;

    if (nextPubStatus === 'published') {
      const pubErrors = getPublishValidationErrors({
        name,
        campusId,
        categoryId,
        latitude: coordCheck.latitude,
        longitude: coordCheck.longitude,
        parentLocationId: parentLocationId || null,
        verificationStatus,
      });
      if (pubErrors.length > 0) {
        setError(pubErrors.join(' '));
        return;
      }
    }

    setSaving(true);
    try {
      const saved = await saveLocationAdmin(
        {
          id,
          campus_id: campusId,
          category_id: categoryId,
          faculty_id: facultyId || null,
          department_id: departmentId || null,
          parent_location_id: parentLocationId || null,
          name: name.trim(),
          slug: finalSlug,
          alt_names: altNamesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          description: description.trim() || null,
          latitude: coordCheck.latitude,
          longitude: coordCheck.longitude,
          floor_info: floorInfo.trim() || null,
          room_number: roomNumber.trim() || null,
          entrance_instructions: entranceInstructions.trim() || null,
          accessibility_notes: accessibilityNotes.trim() || null,
          opening_hours: openingHours.trim() || null,
          public_contact: publicContact.trim() || null,
          survey_accuracy_meters:
            coordCheck.latitude !== null ? surveyAccuracyMeters : null,
          collection_method: coordCheck.latitude !== null ? collectionMethod : 'parent_building_inherited',
          coordinate_provenance: provenance.trim() || null,
          verification_status: verificationStatus,
          verification_notes: verificationNotes.trim() || null,
          publication_status: nextPubStatus,
        },
        user.id,
      );

      setSuccessMsg('Location saved successfully.');
      if (!isEdit) {
        navigate(`/admin-nav/locations/${saved.id}`, { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save location.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddEntrance = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!id) return;
    setError(null);
    const coord = validateCoordinates(entranceLat, entranceLng);
    if (!coord.valid || coord.latitude === null || coord.longitude === null) {
      setError(coord.error ?? 'Valid entrance latitude and longitude are required.');
      return;
    }

    try {
      await addEntranceAdmin({
        location_id: id,
        entrance_name: entranceName.trim(),
        latitude: coord.latitude,
        longitude: coord.longitude,
        description: entranceDesc.trim() || null,
        accessibility_info: entranceAccessInfo.trim() || null,
        access_type: entranceAccessType,
        verification_status: 'unverified',
      });
      setEntranceName('');
      setEntranceLat('');
      setEntranceLng('');
      setEntranceDesc('');
      setEntranceAccessInfo('');
      await reloadEditChildren(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add entrance.');
    }
  };

  const handleUploadPhoto = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!id || !user || !photoFile) {
      setError('Select a valid photograph file first.');
      return;
    }
    if (!photoAltText.trim() || photoAltText.trim().length < 3) {
      setError('Accessible alternative text (at least 3 characters) is required.');
      return;
    }

    setUploadingPhoto(true);
    setError(null);
    try {
      await uploadCampusPhotoAdmin({
        file: photoFile,
        locationId: id,
        caption: photoCaption,
        altText: photoAltText,
        photoType,
        photographerOrSource: photoSource,
        usageAuthorization: photoAuth,
        uploadedBy: user.id,
      });
      setPhotoFile(null);
      setPhotoCaption('');
      setPhotoAltText('');
      setPhotoSource('');
      setPhotoAuth('');
      await reloadEditChildren(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload photograph.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const filteredDepartments = facultyId
    ? departments.filter((d) => d.faculty_id === facultyId)
    : departments;

  return (
    <AdminLayout
      title={isEdit ? 'Edit Campus Location' : 'Add Campus Location'}
      subtitle="Validated facility record, indoor hierarchy, entrances, and photographs"
    >
      <Link
        to="/admin-nav/locations"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#205A3E] hover:underline underline-offset-4"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Back to Locations</span>
      </Link>

      {error ? (
        <ErrorAlert error={error} onDismiss={() => setError(null)} className="mt-4" />
      ) : null}

      {successMsg ? (
        <div className="mt-4 rounded-[var(--radius-control)] border border-[#39865F]/30 bg-[#E6EFE9] p-3 text-xs text-[#205A3E]">
          {successMsg}
        </div>
      ) : null}

      {loading ? (
        <div className="mt-6 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8 text-sm text-[#61736B]">
          Loading form...
        </div>
      ) : (
        <div className="mt-6 space-y-8">
          <form
            onSubmit={handleSave}
            className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 shadow-[var(--shadow-card)] space-y-6"
          >
            <h2 className="text-base font-bold text-[#17231E]">Facility Details</h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Location Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!isEdit) setSlug(slugify(e.target.value));
                  }}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  URL Slug *
                </label>
                <input
                  type="text"
                  required
                  value={slug}
                  onChange={(e) => setSlug(slugify(e.target.value))}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">Campus *</label>
                <select
                  required
                  value={campusId}
                  onChange={(e) => setCampusId(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                >
                  {campuses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.university_name} — {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Category *
                </label>
                <select
                  required
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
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
                  value={facultyId}
                  onChange={(e) => {
                    setFacultyId(e.target.value);
                    setDepartmentId('');
                  }}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                >
                  <option value="">None / Non-faculty</option>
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
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                >
                  <option value="">None</option>
                  {filteredDepartments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#17231E]">
                  Parent Building (for indoor classrooms, offices, or labs)
                </label>
                <select
                  value={parentLocationId}
                  onChange={(e) => setParentLocationId(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                >
                  <option value="">Standalone building / outdoor facility</option>
                  {parentLocations.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 rounded-[var(--radius-control)] border border-[#DCE5DF] bg-[#F3F7F4] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#17231E]">
                      Map Position
                    </p>
                    <p className="text-[11px] text-[#43554D]">
                      {latInput && lngInput
                        ? 'Coordinates captured. Use Guided Campus Mapping to capture or walk paths automatically.'
                        : parentLocationId
                          ? 'Located inside the selected parent building.'
                          : 'No outdoor map point captured yet.'}
                    </p>
                  </div>
                  {isEdit && id ? (
                    <Link
                      to={`/admin-nav/field-mapping/new?locationId=${id}`}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-control)] bg-[#205A3E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#184730]"
                    >
                      <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Capture Location Outdoors</span>
                    </Link>
                  ) : null}
                </div>

                <details>
                  <summary className="cursor-pointer text-xs font-semibold text-[#205A3E]">
                    Advanced Coordinates &amp; GIS Metadata (optional)
                  </summary>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-[#17231E]">
                        Latitude (WGS84, optional if indoor)
                      </label>
                      <input
                        type="text"
                        value={latInput}
                        onChange={(e) => setLatInput(e.target.value)}
                        placeholder="e.g. 5.10025"
                        className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#17231E]">
                        Longitude (WGS84, optional if indoor)
                      </label>
                      <input
                        type="text"
                        value={lngInput}
                        onChange={(e) => setLngInput(e.target.value)}
                        placeholder="e.g. 6.06491"
                        className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-sm"
                      />
                    </div>
                  </div>
                </details>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Floor (if indoor)
                </label>
                <input
                  type="text"
                  value={floorInfo}
                  onChange={(e) => setFloorInfo(e.target.value)}
                  placeholder="e.g. First Floor"
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Room Number (if indoor)
                </label>
                <input
                  type="text"
                  value={roomNumber}
                  onChange={(e) => setRoomNumber(e.target.value)}
                  placeholder="e.g. Room 204"
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#17231E]">
                  Alternative Names / Abbreviations (comma-separated)
                </label>
                <input
                  type="text"
                  value={altNamesText}
                  onChange={(e) => setAltNamesText(e.target.value)}
                  placeholder="e.g. Senate, Central Admin"
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#17231E]">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1.5 w-full rounded-[var(--radius-control)] border border-[#C3D2C8] p-3 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#17231E]">
                  Entrance Instructions
                </label>
                <textarea
                  rows={2}
                  value={entranceInstructions}
                  onChange={(e) => setEntranceInstructions(e.target.value)}
                  className="mt-1.5 w-full rounded-[var(--radius-control)] border border-[#C3D2C8] p-3 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#17231E]">
                  Accessibility Notes
                </label>
                <input
                  type="text"
                  value={accessibilityNotes}
                  onChange={(e) => setAccessibilityNotes(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Opening Hours (only if verified)
                </label>
                <input
                  type="text"
                  value={openingHours}
                  onChange={(e) => setOpeningHours(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Public Contact (only if authorized)
                </label>
                <input
                  type="text"
                  value={publicContact}
                  onChange={(e) => setPublicContact(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Coordinate Collection Method
                </label>
                <select
                  value={collectionMethod}
                  onChange={(e) =>
                    setCollectionMethod(e.target.value as DataCollectionMethod)
                  }
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                >
                  <option value="manual_entry">Manual Field Entry</option>
                  <option value="field_gps">Device GPS Measurement</option>
                  <option value="campus_plan">Authorized Campus Plan</option>
                  <option value="parent_building_inherited">Inherited from Parent Building</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Coordinate Provenance / Survey Note
                </label>
                <input
                  type="text"
                  value={provenance}
                  onChange={(e) => setProvenance(e.target.value)}
                  placeholder="How and when coordinates were verified"
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Verification Status
                </label>
                <select
                  value={verificationStatus}
                  onChange={(e) =>
                    setVerificationStatus(e.target.value as VerificationStatus)
                  }
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                >
                  <option value="unverified">Unverified</option>
                  <option value="pending_review">Pending Review</option>
                  <option value="verified">Verified</option>
                  <option value="needs_correction">Needs Correction</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17231E]">
                  Publication Status
                </label>
                <select
                  value={publicationStatus}
                  onChange={(e) =>
                    setPublicationStatus(e.target.value as PublicationStatus)
                  }
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                >
                  <option value="draft">Draft</option>
                  {canPublish ? <option value="published">Published</option> : null}
                  <option value="archived">Archived</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#17231E]">
                  Verification Notes
                </label>
                <input
                  type="text"
                  value={verificationNotes}
                  onChange={(e) => setVerificationNotes(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" variant="primary" size="md" disabled={saving}>
                {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Draft Location'}
              </Button>
            </div>
          </form>

          {/* Entrances & Photographs (only when editing an existing location) */}
          {isEdit && id ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Entrances Section */}
              <div className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 shadow-[var(--shadow-card)] space-y-5">
                <div className="flex items-center gap-2">
                  <DoorOpen className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
                  <h2 className="text-base font-bold text-[#17231E]">
                    Building Entrances ({entrances.length})
                  </h2>
                </div>

                {entrances.length > 0 ? (
                  <ul className="divide-y divide-[#DCE5DF]">
                    {entrances.map((ent) => (
                      <li key={ent.id} className="py-3 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-[#17231E]">
                            {ent.entrance_name}
                          </span>
                          <span className="text-[#39865F]">
                            {ent.access_type} · {ent.verification_status}
                          </span>
                        </div>
                        <p className="text-[#43554D] tabular-nums">
                          {ent.latitude.toFixed(6)}, {ent.longitude.toFixed(6)}
                        </p>
                        {canPublish && ent.verification_status !== 'verified' ? (
                          <button
                            type="button"
                            onClick={() =>
                              void updateEntranceStatusAdmin(
                                ent.id,
                                'verified',
                                ent.access_type,
                              )
                                .then(() => reloadEditChildren(id))
                                .catch((err: unknown) =>
                                  setError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Could not verify entrance.',
                                  ),
                                )
                            }
                            className="mt-1 inline-flex items-center gap-1 font-semibold text-[#205A3E] hover:underline cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Mark Entrance Verified</span>
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#61736B]">No entrances added yet.</p>
                )}

                <form
                  onSubmit={handleAddEntrance}
                  className="border-t border-[#DCE5DF] pt-4 space-y-3"
                >
                  <p className="text-xs font-semibold text-[#17231E]">Add Entrance</p>
                  <input
                    type="text"
                    required
                    value={entranceName}
                    onChange={(e) => setEntranceName(e.target.value)}
                    placeholder="Entrance name (e.g. Main South Portico)"
                    className="min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={entranceLat}
                      onChange={(e) => setEntranceLat(e.target.value)}
                      placeholder="Latitude"
                      className="min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={entranceLng}
                      onChange={(e) => setEntranceLng(e.target.value)}
                      placeholder="Longitude"
                      className="min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                    />
                  </div>
                  <input
                    type="text"
                    value={entranceDesc}
                    onChange={(e) => setEntranceDesc(e.target.value)}
                    placeholder="Entrance description (optional)"
                    className="min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={entranceAccessInfo}
                      onChange={(e) => setEntranceAccessInfo(e.target.value)}
                      placeholder="Accessibility info"
                      className="min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                    />
                    <select
                      value={entranceAccessType}
                      onChange={(e) =>
                        setEntranceAccessType(e.target.value as EntranceAccessType)
                      }
                      className="min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2 text-xs"
                    >
                      <option value="public">Public Entrance</option>
                      <option value="restricted">Restricted Entrance</option>
                    </select>
                  </div>
                  <Button type="submit" variant="outline" size="sm">
                    <Plus className="h-3.5 w-3.5" />
                    <span>Save Entrance</span>
                  </Button>
                </form>
              </div>

              {/* Photographs Section */}
              <div
                id="photos"
                className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 shadow-[var(--shadow-card)] space-y-5"
              >
                <div className="flex items-center gap-2">
                  <Camera className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
                  <h2 className="text-base font-bold text-[#17231E]">
                    Building Photographs ({photos.length})
                  </h2>
                </div>

                {photos.length > 0 ? (
                  <ul className="space-y-3">
                    {photos.map((photo) => (
                      <li
                        key={photo.id}
                        className="flex items-start gap-3 rounded-lg border border-[#DCE5DF] p-3"
                      >
                        {photo.previewUrl ? (
                          <img
                            src={photo.previewUrl}
                            alt={photo.alt_text}
                            className="h-16 w-24 rounded object-cover shrink-0"
                          />
                        ) : null}
                        <div className="min-w-0 flex-1 text-xs">
                          <p className="font-semibold text-[#17231E] truncate">
                            {photo.caption ?? photo.alt_text}
                          </p>
                          <p className="text-[#61736B]">
                            {photo.photo_type} · {photo.publication_status}
                            {photo.is_primary ? ' · Primary' : ''}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {!photo.is_primary ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void setPrimaryPhotoAdmin(id, photo.id)
                                    .then(() => reloadEditChildren(id))
                                    .catch((err: unknown) =>
                                      setError(
                                        err instanceof Error
                                          ? err.message
                                          : 'Could not set primary photograph.',
                                      ),
                                    )
                                }
                                className="inline-flex items-center gap-1 text-[#205A3E] font-medium hover:underline cursor-pointer"
                              >
                                <Star className="h-3 w-3" />
                                <span>Set Primary</span>
                              </button>
                            ) : null}

                            {canPublish && photo.publication_status !== 'published' ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void publishCampusPhotoAdmin(photo)
                                    .then(() => reloadEditChildren(id))
                                    .catch((err: unknown) =>
                                      setError(
                                        err instanceof Error
                                          ? err.message
                                          : 'Could not publish photograph.',
                                      ),
                                    )
                                }
                                className="inline-flex items-center gap-1 text-[#39865F] font-semibold hover:underline cursor-pointer"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                <span>Publish Photo</span>
                              </button>
                            ) : null}

                            <button
                              type="button"
                              onClick={() =>
                                void deletePhotoAdmin(photo)
                                  .then(() => reloadEditChildren(id))
                                  .catch((err: unknown) =>
                                    setError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Could not remove photograph.',
                                    ),
                                  )
                              }
                              className="inline-flex items-center gap-1 text-[#ED2637] hover:underline cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Remove</span>
                            </button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#61736B]">No photographs uploaded yet.</p>
                )}

                <form
                  onSubmit={handleUploadPhoto}
                  className="border-t border-[#DCE5DF] pt-4 space-y-3"
                >
                  <PhotoPickerField
                    label="Add Place Photograph (EXIF metadata stripped automatically)"
                    file={photoFile}
                    onFileChange={setPhotoFile}
                    disabled={uploadingPhoto}
                    compact
                  />
                  <input
                    type="text"
                    required
                    value={photoAltText}
                    onChange={(e) => setPhotoAltText(e.target.value)}
                    placeholder="Accessible description (e.g. Front view of building) *"
                    className="min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={photoCaption}
                      onChange={(e) => setPhotoCaption(e.target.value)}
                      placeholder="Caption (optional)"
                      className="min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                    />
                    <select
                      value={photoType}
                      onChange={(e) => setPhotoType(e.target.value as PhotoType)}
                      className="min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2 text-xs"
                    >
                      <option value="exterior">Exterior</option>
                      <option value="entrance">Entrance</option>
                      <option value="interior">Interior</option>
                      <option value="landmark">Landmark</option>
                      <option value="signage">Signage</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={photoSource}
                      onChange={(e) => setPhotoSource(e.target.value)}
                      placeholder="Photographer / source"
                      className="min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                    />
                    <input
                      type="text"
                      value={photoAuth}
                      onChange={(e) => setPhotoAuth(e.target.value)}
                      placeholder="Usage authorization note"
                      className="min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-xs"
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="secondary"
                    size="sm"
                    disabled={uploadingPhoto}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploadingPhoto ? 'Uploading...' : 'Upload Draft Photo'}</span>
                  </Button>
                </form>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </AdminLayout>
  );
}
