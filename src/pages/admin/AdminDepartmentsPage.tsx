import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Edit3, GraduationCap, Plus } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { Button } from '../../components/ui/Button';
import {
  fetchAdminReferenceData,
  saveDepartmentAdmin,
} from '../../lib/services/adminDataService';
import type { Database, PublicationStatus } from '../../lib/supabase/schema.types';

type CampusRow = Database['public']['Tables']['campuses']['Row'];
type FacultyRow = Database['public']['Tables']['faculties']['Row'];
type DepartmentRow = Database['public']['Tables']['departments']['Row'];

export function AdminDepartmentsPage() {
  const [campuses, setCampuses] = useState<CampusRow[]>([]);
  const [faculties, setFaculties] = useState<FacultyRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [campusId, setCampusId] = useState('');
  const [facultyId, setFacultyId] = useState('');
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
      setDepartments(ref.departments);
      if (!campusId && ref.campuses[0]) {
        setCampusId(ref.campuses[0].id);
      }
      if (!facultyId && ref.faculties[0]) {
        setFacultyId(ref.faculties[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load departments.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const facultyMap = useMemo(
    () => new Map(faculties.map((f) => [f.id, f.name])),
    [faculties],
  );

  const resetForm = () => {
    setEditingId(undefined);
    setName('');
    setAbbreviation('');
    setDescription('');
    setPublicationStatus('draft');
    if (campuses[0]) setCampusId(campuses[0].id);
    if (faculties[0]) setFacultyId(faculties[0].id);
  };

  const handleEdit = (dept: DepartmentRow) => {
    setEditingId(dept.id);
    setCampusId(dept.campus_id);
    setFacultyId(dept.faculty_id);
    setName(dept.name);
    setAbbreviation(dept.abbreviation ?? '');
    setDescription(dept.description ?? '');
    setPublicationStatus(dept.publication_status);
    setError(null);
    setNotice(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (!campusId || !facultyId || !name.trim()) {
      setError('Campus, parent faculty, and department name are required.');
      return;
    }

    const selectedFaculty = faculties.find((f) => f.id === facultyId);
    const resolvedCampusId = selectedFaculty?.campus_id ?? campusId;

    setSaving(true);
    try {
      await saveDepartmentAdmin({
        id: editingId,
        campus_id: resolvedCampusId,
        faculty_id: facultyId,
        name: name.trim(),
        abbreviation: abbreviation.trim() || null,
        description: description.trim() || null,
        publication_status: publicationStatus,
      });
      setNotice(editingId ? 'Department updated.' : 'Department added.');
      resetForm();
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save department.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout
      title="Academic Departments"
      subtitle="Link departments to verified faculties and manage their publication status"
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
                <GraduationCap className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[#17231E]">
                  {editingId ? 'Edit Department' : 'Add Department'}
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

            {faculties.length === 0 && !loading ? (
              <div className="rounded-[var(--radius-control)] border border-[#DCE5DF] bg-[#F3F7F4] p-3 text-xs text-[#43554D]">
                Create at least one Faculty first before adding departments.
              </div>
            ) : null}

            <div>
              <label htmlFor="dept-faculty" className="block text-xs font-semibold text-[#17231E]">
                Parent Faculty *
              </label>
              <select
                id="dept-faculty"
                required
                value={facultyId}
                onChange={(e) => setFacultyId(e.target.value)}
                disabled={faculties.length === 0}
                className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
              >
                {faculties.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="dept-name" className="block text-xs font-semibold text-[#17231E]">
                Department Name *
              </label>
              <input
                id="dept-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Department of Computer Science"
                className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="dept-abbr" className="block text-xs font-semibold text-[#17231E]">
                  Abbreviation
                </label>
                <input
                  id="dept-abbr"
                  type="text"
                  value={abbreviation}
                  onChange={(e) => setAbbreviation(e.target.value)}
                  placeholder="e.g. CSC"
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div>
                <label htmlFor="dept-pub" className="block text-xs font-semibold text-[#17231E]">
                  Status
                </label>
                <select
                  id="dept-pub"
                  value={publicationStatus}
                  onChange={(e) => setPublicationStatus(e.target.value as PublicationStatus)}
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="dept-desc" className="block text-xs font-semibold text-[#17231E]">
                Description
              </label>
              <textarea
                id="dept-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1.5 w-full rounded-[var(--radius-control)] border border-[#C3D2C8] p-3 text-sm"
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              size="md"
              className="w-full"
              disabled={saving || faculties.length === 0}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>
                {saving ? 'Saving...' : editingId ? 'Save Department Changes' : 'Add Department'}
              </span>
            </Button>
          </form>
        </div>

        <div className="lg:col-span-7">
          <div className="overflow-hidden rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white shadow-[var(--shadow-card)]">
            <div className="border-b border-[#DCE5DF] px-5 py-4">
              <h2 className="text-base font-bold text-[#17231E]">
                Recorded Departments ({departments.length})
              </h2>
            </div>

            {loading ? (
              <p className="p-6 text-sm text-[#61736B]">Loading departments...</p>
            ) : departments.length === 0 ? (
              <p className="p-6 text-sm text-[#61736B]">
                No departments recorded yet.
              </p>
            ) : (
              <ul className="divide-y divide-[#DCE5DF]">
                {departments.map((d) => (
                  <li
                    key={d.id}
                    className="flex items-start justify-between gap-4 p-5 hover:bg-[#F3F7F4]/40"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-[#17231E]">{d.name}</p>
                        {d.abbreviation ? (
                          <span className="text-xs font-semibold text-[#39865F]">
                            ({d.abbreviation})
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs text-[#61736B]">
                        {facultyMap.get(d.faculty_id) ?? 'Unknown Faculty'} ·{' '}
                        <span className="font-medium text-[#205A3E]">{d.publication_status}</span>
                      </p>
                      {d.description ? (
                        <p className="mt-1.5 text-xs text-[#43554D] leading-relaxed">
                          {d.description}
                        </p>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleEdit(d)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#DCE5DF] px-2.5 py-1.5 text-xs font-medium text-[#17231E] hover:border-[#205A3E] cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
