import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, CheckCircle2, Edit3, List, Map as MapIcon, Plus, Search } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { CampusMapProviderCanvas } from '../../components/map/CampusMapProviderCanvas';
import { Button } from '../../components/ui/Button';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  fetchAdminReferenceData,
  saveLocationAdmin,
} from '../../lib/services/adminDataService';
import { getPublishValidationErrors } from '../../lib/validation/locationValidation';
import type { Database } from '../../lib/supabase/schema.types';

type LocationRow = Database['public']['Tables']['campus_locations']['Row'];
type CategoryRow = Database['public']['Tables']['location_categories']['Row'];
type FacultyRow = Database['public']['Tables']['faculties']['Row'];
type DepartmentRow = Database['public']['Tables']['departments']['Row'];

const PAGE_SIZE = 10;

export function AdminLocationsPage() {
  const { membership, user } = useAdminAuth();
  const canPublish =
    membership?.role === 'super_admin' || membership?.role === 'reviewer';

  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [faculties, setFaculties] = useState<FacultyRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [facultyFilter, setFacultyFilter] = useState('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [pubFilter, setPubFilter] = useState('all');
  const [verFilter, setVerFilter] = useState('all');
  const [page, setPage] = useState(1);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const ref = await fetchAdminReferenceData();
      setLocations(ref.locations);
      setCategories(ref.categories);
      setFaculties(ref.faculties);
      setDepartments(ref.departments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load locations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );
  const facultyMap = useMemo(
    () => new Map(faculties.map((f) => [f.id, f.name])),
    [faculties],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return locations.filter((loc) => {
      if (categoryFilter !== 'all' && loc.category_id !== categoryFilter) return false;
      if (facultyFilter !== 'all' && loc.faculty_id !== facultyFilter) return false;
      if (departmentFilter !== 'all' && loc.department_id !== departmentFilter) return false;
      if (pubFilter !== 'all' && loc.publication_status !== pubFilter) return false;
      if (verFilter !== 'all' && loc.verification_status !== verFilter) return false;
      if (!q) return true;
      return (
        loc.name.toLowerCase().includes(q) ||
        loc.slug.toLowerCase().includes(q) ||
        loc.alt_names.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [
    locations,
    searchQuery,
    categoryFilter,
    facultyFilter,
    departmentFilter,
    pubFilter,
    verFilter,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, categoryFilter, facultyFilter, departmentFilter, pubFilter, verFilter]);

  const handleArchive = async (loc: LocationRow) => {
    if (!user) return;
    setError(null);
    setNotice(null);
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
          verification_status: loc.verification_status,
          verification_notes: loc.verification_notes,
          publication_status: 'archived',
        },
        user.id,
      );
      setNotice(`Archived "${loc.name}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not archive location.');
    }
  };

  const handleQuickPublish = async (loc: LocationRow) => {
    if (!user || !canPublish) return;
    setError(null);
    setNotice(null);

    const validationErrors = getPublishValidationErrors({
      name: loc.name,
      campusId: loc.campus_id,
      categoryId: loc.category_id,
      latitude: loc.latitude,
      longitude: loc.longitude,
      parentLocationId: loc.parent_location_id,
      verificationStatus: loc.verification_status,
    });

    if (validationErrors.length > 0) {
      setError(validationErrors.join(' '));
      return;
    }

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
          verification_status: loc.verification_status,
          verification_notes: loc.verification_notes,
          publication_status: 'published',
        },
        user.id,
      );
      setNotice(`Published "${loc.name}" to the public directory.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publication failed.');
    }
  };

  const mapMarkers = filtered
    .filter((l) => l.latitude !== null && l.longitude !== null)
    .map((l) => ({
      id: l.id,
      name: l.name,
      latitude: l.latitude as number,
      longitude: l.longitude as number,
      isDraft: l.publication_status !== 'published',
    }));

  return (
    <AdminLayout
      title="Campus Locations"
      subtitle="Search, filter, edit, verify, and archive campus buildings and facilities"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex rounded-[var(--radius-control)] border border-[#DCE5DF] bg-white p-1">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-xs font-medium cursor-pointer ${
              viewMode === 'list' ? 'bg-[#205A3E] text-white' : 'text-[#43554D]'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            <span>List View</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('map')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-xs font-medium cursor-pointer ${
              viewMode === 'map' ? 'bg-[#205A3E] text-white' : 'text-[#43554D]'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" />
            <span>Map View</span>
          </button>
        </div>

        <Link to="/admin-nav/locations/new">
          <Button variant="primary" size="sm">
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Location</span>
          </Button>
        </Link>
      </div>

      {error ? (
        <div className="mt-4 rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3 text-xs text-[#ED2637]">
          {error}
        </div>
      ) : null}

      {notice ? (
        <div className="mt-4 rounded-[var(--radius-control)] border border-[#39865F]/30 bg-[#E6EFE9] p-3 text-xs text-[#205A3E]">
          {notice}
        </div>
      ) : null}

      {/* Filter Bar */}
      <div className="mt-5 grid grid-cols-1 gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61736B]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, slug, alt names..."
            className="min-h-[40px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] pl-9 pr-3 text-xs focus:border-[#205A3E] focus:outline-none"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter by category"
          className="min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2.5 text-xs"
        >
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={facultyFilter}
          onChange={(e) => setFacultyFilter(e.target.value)}
          aria-label="Filter by faculty"
          className="min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2.5 text-xs"
        >
          <option value="all">All Faculties</option>
          {faculties.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>

        <select
          value={departmentFilter}
          onChange={(e) => setDepartmentFilter(e.target.value)}
          aria-label="Filter by department"
          className="min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2.5 text-xs"
        >
          <option value="all">All Departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>

        <div className="grid grid-cols-2 gap-2">
          <select
            value={pubFilter}
            onChange={(e) => setPubFilter(e.target.value)}
            aria-label="Filter by publication status"
            className="min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2 text-xs"
          >
            <option value="all">All Pub</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </select>

          <select
            value={verFilter}
            onChange={(e) => setVerFilter(e.target.value)}
            aria-label="Filter by verification status"
            className="min-h-[40px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2 text-xs"
          >
            <option value="all">All Verif</option>
            <option value="unverified">Unverified</option>
            <option value="pending_review">Pending</option>
            <option value="verified">Verified</option>
            <option value="needs_correction">Needs Fix</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="mt-6 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8 text-center text-sm text-[#61736B]">
          Loading campus locations...
        </div>
      ) : viewMode === 'map' ? (
        <div className="mt-6">
          <CampusMapProviderCanvas
            verifiedCenter={null}
            markers={mapMarkers}
            heightClassName="h-[480px]"
          />
        </div>
      ) : (
        <div className="mt-6 overflow-hidden rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white shadow-[var(--shadow-card)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#DCE5DF] bg-[#F3F7F4] text-xs font-semibold text-[#43554D]">
                <tr>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Coordinates</th>
                  <th className="px-4 py-3">Verification</th>
                  <th className="px-4 py-3">Publication</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE5DF]">
                {paginated.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-[#61736B]">
                      No locations match your filters.
                    </td>
                  </tr>
                ) : (
                  paginated.map((loc) => (
                    <tr key={loc.id} className="hover:bg-[#F3F7F4]/50">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#17231E]">{loc.name}</p>
                        <p className="text-xs text-[#61736B]">
                          {loc.faculty_id ? facultyMap.get(loc.faculty_id) : 'General Campus'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#43554D]">
                        {categoryMap.get(loc.category_id) ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums text-[#43554D]">
                        {loc.latitude !== null && loc.longitude !== null
                          ? `${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}`
                          : loc.parent_location_id
                            ? 'Inherited (Indoor)'
                            : 'Not set'}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-[#17231E]">
                        {loc.verification_status}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-[#205A3E]">
                        {loc.publication_status}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            to={`/admin-nav/locations/${loc.id}`}
                            className="inline-flex items-center gap-1 rounded-md border border-[#DCE5DF] px-2.5 py-1.5 text-xs font-medium text-[#17231E] hover:border-[#205A3E]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </Link>

                          {canPublish && loc.publication_status !== 'published' ? (
                            <button
                              type="button"
                              onClick={() => void handleQuickPublish(loc)}
                              className="inline-flex items-center gap-1 rounded-md bg-[#205A3E] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#184730] cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Publish</span>
                            </button>
                          ) : null}

                          {loc.publication_status !== 'archived' ? (
                            <button
                              type="button"
                              onClick={() => void handleArchive(loc)}
                              className="inline-flex items-center gap-1 rounded-md border border-[#DCE5DF] px-2.5 py-1.5 text-xs font-medium text-[#43554D] hover:border-[#ED2637] hover:text-[#ED2637] cursor-pointer"
                            >
                              <Archive className="h-3.5 w-3.5" />
                              <span>Archive</span>
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 ? (
            <div className="flex items-center justify-between border-t border-[#DCE5DF] px-4 py-3 text-xs text-[#43554D]">
              <span>
                Page {page} of {totalPages} ({filtered.length} total)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-md border border-[#DCE5DF] px-3 py-1 disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-md border border-[#DCE5DF] px-3 py-1 disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </AdminLayout>
  );
}
