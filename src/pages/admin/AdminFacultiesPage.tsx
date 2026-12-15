import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Compass, Edit3, MapPin, Plus } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { Button } from '../../components/ui/Button';
import {
  fetchAdminReferenceData,
  saveFacultyAdmin,
} from '../../lib/services/adminDataService';
import type { Database, PublicationStatus } from '../../lib/supabase/schema.types';

type CampusRow = Database['public']['Tables']['campuses']['Row'];
type FacultyRow = Database['public']['Tables']['faculties']['Row'];
type LocationRow = Database['public']['Tables']['campus_locations']['Row'];

function getFacultyMappingStatus(linkedLocations: LocationRow[]): {
  label: string;
  toneClass: string;
  primaryLoc: LocationRow | null;
} {
  if (linkedLocations.length === 0) {
    return {
      label: 'Not mapped yet',
      toneClass: 'border-[#ED2637]/30 bg-[#FDECEE] text-[#ED2637]',
      primaryLoc: null,
    };
  }
  const published = linkedLocations.find((l) => l.publication_status === 'published');
  if (published) {
    return {
      label: 'Published on Map',
      toneClass: 'border-[#39865F]/40 bg-[#E6EFE9] text-[#205A3E]',
      primaryLoc: published,
    };
  }
  const withGeometry = linkedLocations.find(
    (l) => (l.latitude !== null && l.longitude !== null) || Boolean(l.parent_location_id),
  );
  if (withGeometry) {
    return {
      label:
        withGeometry.verification_status === 'pending_review'
          ? 'Needs review'
          : 'Location captured',
      toneClass: 'border-[#C3D2C8] bg-[#F3F7F4] text-[#17231E]',
      primaryLoc: withGeometry,
    };
  }
  return {
    label: 'Not mapped yet',
    toneClass: 'border-[#ED2637]/30 bg-[#FDECEE] text-[#ED2637]',
    primaryLoc: linkedLocations[0],
  };
}

export function AdminFacultiesPage() {
  const [campuses, setCampuses] = useState<CampusRow[]>([]);
  const [faculties, setFaculties] = useState<FacultyRow[]>([]);
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [campusId, setCampusId] = useState('');
  const [name, setName] = useState('');
  const [abbreviation, setAbbreviation] = useState('');
  const [description, setDescription] = useState('');
  const [publicationStatus, setPublicationStatus] = useState<PublicationStatus>('draft');

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const ref = await fetchAdminReferenceData();
      setCampuses(ref.campuses);
      setFaculties(ref.faculties);
      setLocations(ref.locations);
      if (!campusId && ref.campuses[0]) {
        setCampusId(ref.campuses[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load faculties.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const locationNameMap = useMemo(
    () => new Map(locations.map((l) => [l.id, l.name])),
    [locations],
  );

  const locationsByFaculty = useMemo(() => {
    const map = new Map<string, LocationRow[]>();
    for (const loc of locations) {
      if (!loc.faculty_id || loc.publication_status === 'archived') continue;
      const list = map.get(loc.faculty_id) ?? [];
      list.push(loc);
      map.set(loc.faculty_id, list);
    }
    return map;
  }, [locations]);

  const resetForm = () => {
    setEditingId(undefined);
    setName('');
    setAbbreviation('');
    setDescription('');
    setPublicationStatus('draft');
    if (campuses[0]) {
      setCampusId(campuses[0].id);
    }
  };

  const handleEdit = (faculty: FacultyRow) => {
    setEditingId(faculty.id);
    setCampusId(faculty.campus_id);
    setName(faculty.name);
    setAbbreviation(faculty.abbreviation ?? '');
    setDescription(faculty.description ?? '');
    setPublicationStatus(faculty.publication_status);
    setError(null);
    setNotice(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (!campusId || !name.trim()) {
      setError('Campus and faculty name are required.');
      return;
    }

    setSaving(true);
    try {
      await saveFacultyAdmin({
        id: editingId,
        campus_id: campusId,
        name: name.trim(),
        abbreviation: abbreviation.trim() || null,
        description: description.trim() || null,
        publication_status: publicationStatus,
      });
      setNotice(
        editingId
          ? 'Faculty updated.'
          : 'Faculty added. Use "Capture Its Location" on the right to map it on campus.',
      );
      resetForm();
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save faculty.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout
      title="Faculties"
      subtitle="Add academic faculties, check whether each faculty is mapped, and link it to its campus building"
    >
      {error ? (
        <div
          role="alert"
          className="mb-4 rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3 text-xs text-[#ED2637]"
        >
          {error}
        </div>
      ) : null}

      {notice ? (
        <div className="mb-4 rounded-[var(--radius-control)] border border-[#39865F]/30 bg-[#E6EFE9] p-3 text-xs text-[#205A3E]">
          {notice}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <form
            onSubmit={handleSubmit}
            className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 shadow-[var(--shadow-card)] space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[#17231E]">
                  {editingId ? 'Edit Faculty' : 'Add Faculty'}
                </h2>
              </div>
              {editingId ? (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-medium text-[#205A3E] hover:underline cursor-pointer"
                >
                  Cancel edit
                </button>
              ) : null}
            </div>

            <div>
              <label htmlFor="faculty-campus" className="block text-xs font-semibold text-[#17231E]">
                Campus *
              </label>
              <select
                id="faculty-campus"
                required
                value={campusId}
                onChange={(e) => setCampusId(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
              >
                {campuses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.university_name} — {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="faculty-name" className="block text-xs font-semibold text-[#17231E]">
                Faculty Name *
              </label>
              <input
                id="faculty-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Faculty of Basic and Applied Sciences"
                className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="faculty-abbr" className="block text-xs font-semibold text-[#17231E]">
                  Abbreviation
                </label>
                <input
                  id="faculty-abbr"
                  type="text"
                  value={abbreviation}
                  onChange={(e) => setAbbreviation(e.target.value)}
                  placeholder="e.g. FBAS"
                  className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div>
                <label htmlFor="faculty-pub" className="block text-xs font-semibold text-[#17231E]">
                  Directory Status
                </label>
                <select
                  id="faculty-pub"
                  value={publicationStatus}
                  onChange={(e) => setPublicationStatus(e.target.value as PublicationStatus)}
                  className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="faculty-desc" className="block text-xs font-semibold text-[#17231E]">
                Description
              </label>
              <textarea
                id="faculty-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief overview of programmes or where the faculty is housed"
                className="mt-1.5 w-full rounded-[var(--radius-control)] border border-[#C3D2C8] p-3 text-sm"
              />
            </div>

            <Button type="submit" variant="primary" size="md" className="w-full min-h-[44px]" disabled={saving}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{saving ? 'Saving...' : editingId ? 'Save Faculty Changes' : 'Add Faculty'}</span>
            </Button>
          </form>
        </div>

        <div className="lg:col-span-7">
          <div className="overflow-hidden rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white shadow-[var(--shadow-card)]">
            <div className="border-b border-[#DCE5DF] px-5 py-4">
              <h2 className="text-base font-bold text-[#17231E]">
                Recorded Faculties ({faculties.length})
              </h2>
            </div>

            {loading ? (
              <p className="p-6 text-sm text-[#61736B]">Loading faculties...</p>
            ) : faculties.length === 0 ? (
              <p className="p-6 text-sm text-[#61736B]">
                No faculties have been entered yet. Add verified UAT faculties using the form.
              </p>
            ) : (
              <ul className="divide-y divide-[#DCE5DF]">
                {faculties.map((f) => {
                  const linked = locationsByFaculty.get(f.id) ?? [];
                  const status = getFacultyMappingStatus(linked);
                  const primaryLoc = status.primaryLoc;
                  const parentBuildingName = primaryLoc?.parent_location_id
                    ? locationNameMap.get(primaryLoc.parent_location_id)
                    : null;

                  return (
                    <li
                      key={f.id}
                      className="flex flex-col gap-3 p-5 hover:bg-[#F3F7F4]/40 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-[#17231E]">{f.name}</p>
                          {f.abbreviation ? (
                            <span className="text-xs font-semibold text-[#39865F]">
                              ({f.abbreviation})
                            </span>
                          ) : null}
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${status.toneClass}`}
                          >
                            {status.label}
                          </span>
                        </div>

                        {primaryLoc ? (
                          <p className="flex items-center gap-1.5 text-xs text-[#205A3E]">
                            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              Linked place: <strong>{primaryLoc.name}</strong>
                              {parentBuildingName ? ` (inside ${parentBuildingName})` : ''}
                              {primaryLoc.floor_info ? ` · ${primaryLoc.floor_info}` : ''}
                              {primaryLoc.room_number ? ` · Room ${primaryLoc.room_number}` : ''}
                            </span>
                          </p>
                        ) : (
                          <p className="text-xs text-[#61736B]">
                            No campus building or GPS pin linked yet.
                          </p>
                        )}

                        {f.description ? (
                          <p className="text-xs text-[#43554D] leading-relaxed">
                            {f.description}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Link
                          to={`/admin-nav/field-mapping/new?facultyId=${f.id}`}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#205A3E] bg-[#E6EFE9] px-3 py-1.5 text-xs font-semibold text-[#205A3E] hover:bg-[#DCEAE1]"
                        >
                          <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{primaryLoc ? 'Remap Outdoors' : 'Capture Its Location'}</span>
                        </Link>

                        {primaryLoc ? (
                          <Link
                            to={`/admin-nav/locations/${primaryLoc.id}`}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-md border border-[#DCE5DF] px-2.5 py-1.5 text-xs font-medium text-[#17231E] hover:border-[#205A3E]"
                          >
                            <span>Building / Room</span>
                          </Link>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => handleEdit(f)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-md border border-[#DCE5DF] px-2.5 py-1.5 text-xs font-medium text-[#17231E] hover:border-[#205A3E] cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
