import { useEffect, useState, type FormEvent } from 'react';
import { Building2, Edit3, Plus } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { Button } from '../../components/ui/Button';
import {
  fetchAdminReferenceData,
  saveFacultyAdmin,
} from '../../lib/services/adminDataService';
import type { Database, PublicationStatus } from '../../lib/supabase/schema.types';

type CampusRow = Database['public']['Tables']['campuses']['Row'];
type FacultyRow = Database['public']['Tables']['faculties']['Row'];

export function AdminFacultiesPage() {
  const [campuses, setCampuses] = useState<CampusRow[]>([]);
  const [faculties, setFaculties] = useState<FacultyRow[]>([]);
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
      setNotice(editingId ? 'Faculty updated.' : 'Faculty added.');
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
      subtitle="Manage verified academic faculties at the University of Africa, Toru-Orua"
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
                className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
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
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div>
                <label htmlFor="faculty-pub" className="block text-xs font-semibold text-[#17231E]">
                  Status
                </label>
                <select
                  id="faculty-pub"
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
              <label htmlFor="faculty-desc" className="block text-xs font-semibold text-[#17231E]">
                Description
              </label>
              <textarea
                id="faculty-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief overview of programmes or location on campus"
                className="mt-1.5 w-full rounded-[var(--radius-control)] border border-[#C3D2C8] p-3 text-sm"
              />
            </div>

            <Button type="submit" variant="primary" size="md" className="w-full" disabled={saving}>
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
                {faculties.map((f) => (
                  <li
                    key={f.id}
                    className="flex items-start justify-between gap-4 p-5 hover:bg-[#F3F7F4]/40"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-[#17231E]">{f.name}</p>
                        {f.abbreviation ? (
                          <span className="text-xs font-semibold text-[#39865F]">
                            ({f.abbreviation})
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs text-[#61736B]">
                        Status: <span className="font-medium text-[#205A3E]">{f.publication_status}</span>
                      </p>
                      {f.description ? (
                        <p className="mt-1.5 text-xs text-[#43554D] leading-relaxed">
                          {f.description}
                        </p>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleEdit(f)}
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
