import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive,
  Camera,
  CheckCircle2,
  Compass,
  Edit3,
  List,
  Map as MapIcon,
  Plus,
  Search,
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
import { getPublishValidationErrors } from '../../lib/validation/locationValidation';
import type { Database } from '../../lib/supabase/schema.types';

type CampusRow = Database['public']['Tables']['campuses']['Row'];
type LocationRow = Database['public']['Tables']['campus_locations']['Row'];
type CategoryRow = Database['public']['Tables']['location_categories']['Row'];
type FacultyRow = Database['public']['Tables']['faculties']['Row'];
type DepartmentRow = Database['public']['Tables']['departments']['Row'];

const PAGE_SIZE = 12;

type SimpleCategoryTab =
  | 'all'
  | 'faculties'
  | 'departments'
  | 'lecture_halls'
  | 'offices'
  | 'services'
  | 'other';

const SIMPLE_CATEGORY_TABS: Array<{ id: SimpleCategoryTab; label: string }> = [
  { id: 'all', label: 'All Places' },
  { id: 'faculties', label: 'Faculties' },
  { id: 'departments', label: 'Departments' },
  { id: 'lecture_halls', label: 'Lecture Halls' },
  { id: 'offices', label: 'Offices' },
  { id: 'services', label: 'Campus Services' },
  { id: 'other', label: 'Other Places' },
];

function classifySimpleCategory(categoryName: string, loc: LocationRow): SimpleCategoryTab {
  const lower = categoryName.toLowerCase();
  if (lower.includes('facult')) return 'faculties';
  if (lower.includes('depart')) return 'departments';
  if (lower.includes('lecture') || lower.includes('hall') || lower.includes('class') || lower.includes('lab')) {
    return 'lecture_halls';
  }
  if (lower.includes('office') || lower.includes('admin') || lower.includes('senate') || lower.includes('registry')) {
    return 'offices';
  }
  if (
    lower.includes('service') ||
    lower.includes('health') ||
    lower.includes('clinic') ||
    lower.includes('library') ||
    lower.includes('hostel') ||
    lower.includes('bank') ||
    lower.includes('cafeteria') ||
    lower.includes('sport') ||
    lower.includes('security') ||
    lower.includes('gate')
  ) {
    return 'services';
  }
  if (loc.department_id) return 'departments';
  if (loc.faculty_id) return 'faculties';
  return 'other';
}

function getFriendlyStatus(loc: LocationRow): {
  label: string;
  toneClass: string;
} {
  if (loc.publication_status === 'archived') {
    return { label: 'Archived', toneClass: 'border-[#DCE5DF] bg-[#F3F7F4] text-[#61736B]' };
  }
  if (loc.publication_status === 'published') {
    return { label: 'Published', toneClass: 'border-[#39865F]/40 bg-[#E6EFE9] text-[#205A3E]' };
  }
  if (loc.latitude === null && loc.longitude === null && !loc.parent_location_id) {
    return { label: 'Needs location', toneClass: 'border-[#ED2637]/30 bg-[#FDECEE] text-[#ED2637]' };
  }
  if (loc.verification_status === 'pending_review' || loc.verification_status === 'verified') {
    return { label: 'Ready for review', toneClass: 'border-[#C3D2C8] bg-[#F3F7F4] text-[#17231E]' };
  }
  return { label: 'Location captured', toneClass: 'border-[#C3D2C8] bg-[#F3F7F4] text-[#17231E]' };
}

export function AdminLocationsPage() {
  const { membership, user } = useAdminAuth();
  const canPublish =
    membership?.role === 'super_admin' || membership?.role === 'reviewer';

  const [campuses, setCampuses] = useState<CampusRow[]>([]);
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [faculties, setFaculties] = useState<FacultyRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [selectedMapLocationId, setSelectedMapLocationId] = useState<string | null>(null);
  const [selectedMapPhotoUrl, setSelectedMapPhotoUrl] = useState<string | null>(null);
  const [simpleTab, setSimpleTab] = useState<SimpleCategoryTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [facultyFilter, setFacultyFilter] = useState('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [pubFilter, setPubFilter] = useState('all');
  const [page, setPage] = useState(1);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const ref = await fetchAdminReferenceData();
      setCampuses(ref.campuses);
      setLocations(ref.locations);
      setCategories(ref.categories);
      setFaculties(ref.faculties);
      setDepartments(ref.departments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load campus places.');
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
  const locationNameMap = useMemo(
    () => new Map(locations.map((l) => [l.id, l.name])),
    [locations],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return locations.filter((loc) => {
      const catName = categoryMap.get(loc.category_id) ?? '';
      if (simpleTab !== 'all' && classifySimpleCategory(catName, loc) !== simpleTab) {
        return false;
      }
      if (categoryFilter !== 'all' && loc.category_id !== categoryFilter) return false;
      if (facultyFilter !== 'all' && loc.faculty_id !== facultyFilter) return false;
      if (departmentFilter !== 'all' && loc.department_id !== departmentFilter) return false;
      if (pubFilter !== 'all' && loc.publication_status !== pubFilter) return false;
      if (!q) return true;
      return (
        loc.name.toLowerCase().includes(q) ||
        loc.slug.toLowerCase().includes(q) ||
        loc.alt_names.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [
    locations,
    categoryMap,
    simpleTab,
    searchQuery,
    categoryFilter,
    facultyFilter,
    departmentFilter,
    pubFilter,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [simpleTab, searchQuery, categoryFilter, facultyFilter, departmentFilter, pubFilter]);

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
      setError(err instanceof Error ? err.message : 'Could not archive place.');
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
      verificationStatus: 'verified',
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
          verification_status: 'verified',
          verification_notes: loc.verification_notes,
          publication_status: 'published',
        },
        user.id,
      );
      setNotice(`Published "${loc.name}" so students and visitors can see it on the map.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publication failed.');
    }
  };

  const selectedMapLocation = useMemo(
    () => locations.find((l) => l.id === selectedMapLocationId) ?? null,
    [locations, selectedMapLocationId],
  );

  useEffect(() => {
    let active = true;
    if (!selectedMapLocation) {
      setSelectedMapPhotoUrl(null);
      return;
    }
    void fetchLocationByIdAdmin(selectedMapLocation.id)
      .then((res) => {
        if (active) setSelectedMapPhotoUrl(res.photos[0]?.previewUrl ?? null);
      })
      .catch(() => {
        if (active) setSelectedMapPhotoUrl(null);
      });
    return () => {
      active = false;
    };
  }, [selectedMapLocation]);

  const mapMarkers = filtered
    .filter((l) => l.latitude !== null && l.longitude !== null)
    .map((l) => {
      const cat = categories.find((c) => c.id === l.category_id);
      return {
        id: l.id,
        name: l.name,
        subtitle: cat?.name,
        latitude: l.latitude as number,
        longitude: l.longitude as number,
        isSelected: l.id === selectedMapLocationId,
        isDraft: l.publication_status !== 'published',
        categoryName: cat?.name,
        categorySlug: cat?.slug,
        footprintGeoJson: l.footprint_geojson,
      };
    });

  const verifiedCenter = useMemo(() => {
    const c = campuses[0];
    if (c && c.center_lat !== null && c.center_lng !== null) {
      return { lat: c.center_lat, lng: c.center_lng };
    }
    return null;
  }, [campuses]);

  return (
    <AdminLayout
      title="Campus Places"
      subtitle="Manage buildings, faculties, departments, and offices across Toru-Orua"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-[var(--radius-control)] border border-[#DCE5DF] bg-white p-1">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-3.5 text-xs font-medium cursor-pointer ${
              viewMode === 'list' ? 'bg-[#205A3E] text-white' : 'text-[#43554D]'
            }`}
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" />
            <span>List View</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('map')}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-3.5 text-xs font-medium cursor-pointer ${
              viewMode === 'map' ? 'bg-[#205A3E] text-white' : 'text-[#43554D]'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Map View</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/admin-nav/field-mapping/new"
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#205A3E] bg-[#E6EFE9] px-3.5 py-2 text-xs font-semibold text-[#205A3E] hover:bg-[#DCEAE1]"
          >
            <Compass className="h-4 w-4" aria-hidden="true" />
            <span>Map Outdoors</span>
          </Link>
          <Link to="/admin-nav/locations/new">
            <Button variant="primary" size="sm" className="min-h-[42px]">
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Place</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Simple Category Tabs */}
      <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1">
        {SIMPLE_CATEGORY_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSimpleTab(tab.id)}
            className={`min-h-[38px] shrink-0 rounded-[var(--radius-control)] px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
              simpleTab === tab.id
                ? 'bg-[#205A3E] text-white'
                : 'border border-[#DCE5DF] bg-white text-[#43554D] hover:bg-[#F3F7F4]'
            }`}
          >
            {tab.label}
          </button>
        ))}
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

      {/* Search & Filters */}
      <div className="mt-4 grid grid-cols-1 gap-3 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61736B]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search place name or short code..."
            className="min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] pl-9 pr-3 text-xs focus:border-[#205A3E] focus:outline-none"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter by category"
          className="min-h-[42px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2.5 text-xs"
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
          className="min-h-[42px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2.5 text-xs"
        >
          <option value="all">All Faculties</option>
          {faculties.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>

        <div className="grid grid-cols-2 gap-2">
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            aria-label="Filter by department"
            className="min-h-[42px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2 text-xs"
          >
            <option value="all">All Depts</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={pubFilter}
            onChange={(e) => setPubFilter(e.target.value)}
            aria-label="Filter by publication status"
            className="min-h-[42px] rounded-[var(--radius-control)] border border-[#C3D2C8] px-2 text-xs"
          >
            <option value="all">All Status</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="mt-6 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-8 text-center text-sm text-[#61736B]">
          Loading campus places...
        </div>
      ) : viewMode === 'map' ? (
        <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className={selectedMapLocation ? 'lg:col-span-8' : 'lg:col-span-12'}>
            <CampusMapProviderCanvas
              verifiedCenter={verifiedCenter}
              campusBoundaryGeoJson={campuses[0]?.boundary_geojson ?? null}
              markers={mapMarkers}
              onSelectMarker={(id) => setSelectedMapLocationId(id)}
              fitCoords={mapMarkers.length > 0 ? mapMarkers : null}
              heightClassName="h-[520px]"
            />
          </div>

          {selectedMapLocation ? (
            <aside
              aria-label="Administrator location preview"
              className="lg:col-span-4 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-5 shadow-[var(--shadow-card)] space-y-3 self-start"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#39865F]">
                    {categoryMap.get(selectedMapLocation.category_id) ?? 'Campus Place'}
                    {' · '}
                    {getFriendlyStatus(selectedMapLocation).label}
                  </p>
                  <h2 className="mt-0.5 text-lg font-bold text-[#17231E]">
                    {selectedMapLocation.name}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMapLocationId(null)}
                  className="text-xs font-medium text-[#43554D] hover:underline cursor-pointer"
                >
                  Close
                </button>
              </div>

              {selectedMapPhotoUrl ? (
                <img
                  src={selectedMapPhotoUrl}
                  alt={selectedMapLocation.name}
                  className="aspect-[16/9] w-full rounded-lg object-cover border border-[#DCE5DF]"
                />
              ) : null}

              <p className="text-xs text-[#43554D]">
                {selectedMapLocation.faculty_id
                  ? facultyMap.get(selectedMapLocation.faculty_id)
                  : 'General Campus'}
                {' · '}
                {selectedMapLocation.publication_status}
              </p>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <Link
                  to={`/admin-nav/locations/${selectedMapLocation.id}`}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-[var(--radius-control)] border border-[#DCE5DF] px-3 text-xs font-semibold text-[#17231E] hover:border-[#205A3E]"
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Edit</span>
                </Link>
                <Link
                  to={`/admin-nav/field-mapping/new?locationId=${selectedMapLocation.id}`}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-[var(--radius-control)] border border-[#39865F]/40 bg-[#E6EFE9] px-3 text-xs font-semibold text-[#205A3E]"
                >
                  <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Remap</span>
                </Link>
                <Link
                  to={`/admin-nav/locations/${selectedMapLocation.id}#photos`}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-[var(--radius-control)] border border-[#DCE5DF] px-3 text-xs font-semibold text-[#17231E] hover:border-[#205A3E]"
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Photos</span>
                </Link>
                {canPublish && selectedMapLocation.publication_status !== 'published' ? (
                  <button
                    type="button"
                    onClick={() => void handleQuickPublish(selectedMapLocation)}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-[var(--radius-control)] bg-[#205A3E] px-3 text-xs font-semibold text-white cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Publish</span>
                  </button>
                ) : null}
              </div>
            </aside>
          ) : null}
        </div>
      ) : (
        <div className="mt-6 overflow-hidden rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white shadow-[var(--shadow-card)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#DCE5DF] bg-[#F3F7F4] text-xs font-semibold text-[#43554D]">
                <tr>
                  <th className="px-4 py-3">Place</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Quick Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE5DF]">
                {paginated.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-sm text-[#61736B]">
                      No places match your filters. Try clearing your search or adding a new place.
                    </td>
                  </tr>
                ) : (
                  paginated.map((loc) => {
                    const status = getFriendlyStatus(loc);
                    const hasLocation =
                      (loc.latitude !== null && loc.longitude !== null) ||
                      Boolean(loc.parent_location_id);
                    const parentName = loc.parent_location_id
                      ? locationNameMap.get(loc.parent_location_id)
                      : null;

                    return (
                      <tr key={loc.id} className="hover:bg-[#F3F7F4]/50">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#17231E]">{loc.name}</p>
                          <p className="text-xs text-[#61736B]">
                            {loc.faculty_id ? facultyMap.get(loc.faculty_id) : 'General Campus'}
                            {parentName ? ` · Inside ${parentName}` : ''}
                            {loc.floor_info ? ` · ${loc.floor_info}` : ''}
                            {loc.room_number ? ` · Room ${loc.room_number}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#43554D]">
                          {categoryMap.get(loc.category_id) ?? '—'}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-semibold ${status.toneClass}`}
                          >
                            {status.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <Link
                              to={`/admin-nav/locations/${loc.id}`}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-md border border-[#DCE5DF] px-2.5 py-1.5 text-xs font-medium text-[#17231E] hover:border-[#205A3E]"
                            >
                              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Edit</span>
                            </Link>

                            <Link
                              to={`/admin-nav/field-mapping/new?locationId=${loc.id}`}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-md border border-[#39865F]/40 bg-[#E6EFE9] px-2.5 py-1.5 text-xs font-medium text-[#205A3E] hover:bg-[#DCEAE1]"
                            >
                              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{hasLocation ? 'Remap' : 'Capture Location'}</span>
                            </Link>

                            <Link
                              to={`/admin-nav/locations/${loc.id}#photos`}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-md border border-[#DCE5DF] px-2.5 py-1.5 text-xs font-medium text-[#17231E] hover:border-[#205A3E]"
                            >
                              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Add Photo</span>
                            </Link>

                            {canPublish &&
                            loc.publication_status !== 'published' &&
                            hasLocation ? (
                              <button
                                type="button"
                                onClick={() => void handleQuickPublish(loc)}
                                className="inline-flex min-h-[38px] items-center gap-1 rounded-md bg-[#205A3E] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#184730] cursor-pointer"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Publish</span>
                              </button>
                            ) : null}

                            {loc.publication_status !== 'archived' ? (
                              <button
                                type="button"
                                onClick={() => void handleArchive(loc)}
                                className="inline-flex min-h-[38px] items-center gap-1 rounded-md border border-[#DCE5DF] px-2.5 py-1.5 text-xs font-medium text-[#43554D] hover:border-[#ED2637] hover:text-[#ED2637] cursor-pointer"
                              >
                                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Archive</span>
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 ? (
            <div className="flex items-center justify-between border-t border-[#DCE5DF] px-4 py-3 text-xs text-[#43554D]">
              <span>
                Page {page} of {totalPages} ({filtered.length} places)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="min-h-[36px] rounded-md border border-[#DCE5DF] px-3 py-1 disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="min-h-[36px] rounded-md border border-[#DCE5DF] px-3 py-1 disabled:opacity-40 cursor-pointer"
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
