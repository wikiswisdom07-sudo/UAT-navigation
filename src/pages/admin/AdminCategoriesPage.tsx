import { useEffect, useState, type FormEvent } from 'react';
import { Edit3, FolderTree, Plus } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { Button } from '../../components/ui/Button';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  fetchAdminReferenceData,
  saveCategoryAdmin,
} from '../../lib/services/adminDataService';
import type { Database } from '../../lib/supabase/schema.types';
import { slugify } from '../../lib/validation/locationValidation';

type CategoryRow = Database['public']['Tables']['location_categories']['Row'];

export function AdminCategoriesPage() {
  const { membership } = useAdminAuth();
  const canManage =
    membership?.role === 'super_admin' || membership?.role === 'reviewer';

  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [iconIdentifier, setIconIdentifier] = useState('map-pin');
  const [description, setDescription] = useState('');
  const [displayOrder, setDisplayOrder] = useState('10');
  const [isActive, setIsActive] = useState(true);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const ref = await fetchAdminReferenceData();
      setCategories(ref.categories);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load categories.');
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
    setSlug('');
    setIconIdentifier('map-pin');
    setDescription('');
    setDisplayOrder('10');
    setIsActive(true);
  };

  const handleEdit = (cat: CategoryRow) => {
    setEditingId(cat.id);
    setName(cat.name);
    setSlug(cat.slug);
    setIconIdentifier(cat.icon_identifier);
    setDescription(cat.description ?? '');
    setDisplayOrder(String(cat.display_order));
    setIsActive(cat.is_active);
    setError(null);
    setNotice(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManage) return;
    setError(null);
    setNotice(null);

    const finalSlug = slug.trim() || slugify(name);
    const parsedOrder = Number.parseInt(displayOrder, 10);
    if (!name.trim() || !finalSlug) {
      setError('Category name and slug are required.');
      return;
    }

    setSaving(true);
    try {
      await saveCategoryAdmin({
        id: editingId,
        name: name.trim(),
        slug: finalSlug,
        icon_identifier: iconIdentifier.trim() || 'map-pin',
        description: description.trim() || null,
        display_order: Number.isNaN(parsedOrder) ? 10 : parsedOrder,
        is_active: isActive,
      });
      setNotice(editingId ? 'Category updated.' : 'Category created.');
      resetForm();
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save category.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout
      title="Facility Categories"
      subtitle="Organize campus buildings, offices, health services, and landmarks"
    >
      {!canManage ? (
        <div className="mb-4 rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-4 text-xs text-[#43554D]">
          Only Reviewers and Super Administrators can create or edit categories.
        </div>
      ) : null}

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
        {canManage ? (
          <div className="lg:col-span-5">
            <form
              onSubmit={handleSubmit}
              className="rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white p-6 shadow-[var(--shadow-card)] space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FolderTree className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
                  <h2 className="text-base font-bold text-[#17231E]">
                    {editingId ? 'Edit Category' : 'Add Category'}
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
                <label htmlFor="cat-name" className="block text-xs font-semibold text-[#17231E]">
                  Category Name *
                </label>
                <input
                  id="cat-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!editingId) setSlug(slugify(e.target.value));
                  }}
                  placeholder="e.g. Lecture Hall"
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cat-slug" className="block text-xs font-semibold text-[#17231E]">
                    Slug *
                  </label>
                  <input
                    id="cat-slug"
                    type="text"
                    required
                    value={slug}
                    onChange={(e) => setSlug(slugify(e.target.value))}
                    className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="cat-order" className="block text-xs font-semibold text-[#17231E]">
                    Display Order
                  </label>
                  <input
                    id="cat-order"
                    type="number"
                    value={displayOrder}
                    onChange={(e) => setDisplayOrder(e.target.value)}
                    className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="cat-icon" className="block text-xs font-semibold text-[#17231E]">
                  Icon Identifier
                </label>
                <input
                  id="cat-icon"
                  type="text"
                  value={iconIdentifier}
                  onChange={(e) => setIconIdentifier(e.target.value)}
                  placeholder="map-pin, building-2, book-open, heart-pulse"
                  className="mt-1.5 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[#C3D2C8] px-3 text-sm"
                />
              </div>

              <div>
                <label htmlFor="cat-desc" className="block text-xs font-semibold text-[#17231E]">
                  Description
                </label>
                <textarea
                  id="cat-desc"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1.5 w-full rounded-[var(--radius-control)] border border-[#C3D2C8] p-3 text-sm"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-[#17231E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-[#C3D2C8] text-[#205A3E]"
                />
                <span>Active on public directory &amp; map filters</span>
              </label>

              <Button type="submit" variant="primary" size="md" className="w-full" disabled={saving}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{saving ? 'Saving...' : editingId ? 'Save Category' : 'Add Category'}</span>
              </Button>
            </form>
          </div>
        ) : null}

        <div className={canManage ? 'lg:col-span-7' : 'lg:col-span-12'}>
          <div className="overflow-hidden rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white shadow-[var(--shadow-card)]">
            <div className="border-b border-[#DCE5DF] px-5 py-4">
              <h2 className="text-base font-bold text-[#17231E]">
                Configured Categories ({categories.length})
              </h2>
            </div>

            {loading ? (
              <p className="p-6 text-sm text-[#61736B]">Loading categories...</p>
            ) : categories.length === 0 ? (
              <p className="p-6 text-sm text-[#61736B]">No categories found.</p>
            ) : (
              <ul className="divide-y divide-[#DCE5DF]">
                {categories.map((cat) => (
                  <li
                    key={cat.id}
                    className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-[#F3F7F4]/40"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs tabular-nums text-[#61736B]">
                          #{cat.display_order}
                        </span>
                        <p className="text-sm font-bold text-[#17231E]">{cat.name}</p>
                        {!cat.is_active ? (
                          <span className="text-xs font-medium text-[#ED2637]">Inactive</span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs text-[#61736B]">
                        Slug: {cat.slug} · Icon: {cat.icon_identifier}
                      </p>
                    </div>

                    {canManage ? (
                      <button
                        type="button"
                        onClick={() => handleEdit(cat)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#DCE5DF] px-2.5 py-1.5 text-xs font-medium text-[#17231E] hover:border-[#205A3E] cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                    ) : null}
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
