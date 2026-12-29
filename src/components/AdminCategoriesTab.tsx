import { useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import { api } from '../lib/api';
import type { CategoryItem, Drama } from '../types';

interface AdminCategoriesTabProps {
  categories: CategoryItem[];
  dramas: Drama[];
  onRefresh: () => Promise<void>;
  onJumpToBulkUpload: (slug: string) => void;
  onNotice: (type: 'success' | 'error', text: string) => void;
}

const EMPTY_FORM = {
  name: '',
  slug: '',
  kicker: 'Curated Collection',
  description: '',
  accentHex: '#D4AF37',
  bgHex: '#0B0B0F',
  heroImageUrl: '',
  featuredDramaId: '',
  visible: true,
};

export function AdminCategoriesTab({
  categories,
  dramas,
  onRefresh,
  onJumpToBulkUpload,
  onNotice,
}: AdminCategoriesTabProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setCreating(true);
  };

  const openEdit = (cat: CategoryItem) => {
    setCreating(false);
    setEditingId(cat.id);
    setForm({
      name: cat.name,
      slug: cat.slug,
      kicker: cat.kicker || '',
      description: cat.description || '',
      accentHex: cat.accentHex || '#D4AF37',
      bgHex: cat.bgHex || '#0B0B0F',
      heroImageUrl: cat.heroImageUrl || '',
      featuredDramaId: cat.featuredDramaId || '',
      visible: cat.visible,
    });
  };

  const closeModal = () => {
    setCreating(false);
    setEditingId(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        slug: form.slug.trim() || form.name.trim(),
        kicker: form.kicker.trim(),
        description: form.description.trim(),
        accentHex: form.accentHex,
        bgHex: form.bgHex,
        heroImageUrl: form.heroImageUrl.trim(),
        featuredDramaId: form.featuredDramaId || null,
        visible: form.visible,
      };
      if (editingId) {
        await api.updateCategory(editingId, payload);
        onNotice('success', `Updated category "${payload.name}".`);
      } else {
        await api.createCategory(payload);
        onNotice('success', `Created category "${payload.name}".`);
      }
      closeModal();
      await onRefresh();
    } catch (err) {
      onNotice('error', err instanceof Error ? err.message : 'Unable to save category.');
    } finally {
      setBusy(false);
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= categories.length) return;
    const next = [...categories];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    try {
      await api.reorderCategories(next.map((c) => c.id));
      await onRefresh();
      onNotice('success', 'Category order updated.');
    } catch (err) {
      onNotice('error', err instanceof Error ? err.message : 'Reorder failed.');
    }
  };

  const handleToggleVisibility = async (cat: CategoryItem) => {
    try {
      await api.updateCategory(cat.id, { visible: !cat.visible });
      await onRefresh();
      onNotice('success', `${cat.name} is now ${!cat.visible ? 'visible' : 'hidden'} in menu.`);
    } catch (err) {
      onNotice('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDelete = async (cat: CategoryItem) => {
    try {
      await api.deleteCategory(cat.id);
      await onRefresh();
      onNotice('success', `Deleted category "${cat.name}". Existing posters were safely reassigned.`);
    } catch (err) {
      onNotice('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const photoDramas = dramas.filter((d) => Boolean(d.posterUrl));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
            Dynamic Navigation
          </p>
          <h1 className="font-display mt-1 text-3xl font-semibold text-[#F4F2ED]">
            Category Management
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Add, edit, reorder, hide, or remove categories. Changes immediately update the Menu drawer, routes, and Bulk Uploader.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-md bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#060608] hover:bg-[#E5C158] cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Add Category
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {categories.map((cat, idx) => (
          <div
            key={cat.id}
            className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#0B0B0F] p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: cat.accentHex }}
                  />
                  <h2 className="truncate text-sm font-semibold text-[#F4F2ED]">
                    {cat.name}
                  </h2>
                </div>
                <p className="mt-0.5 font-mono-tabular text-[11px] text-zinc-500">
                  /{cat.slug} · {cat.count ?? 0} posters
                </p>
              </div>
              <span
                className={`text-[10px] font-semibold uppercase tracking-wider shrink-0 ${
                  cat.visible ? 'text-emerald-400' : 'text-zinc-500'
                }`}
              >
                {cat.visible ? 'Visible' : 'Hidden'}
              </span>
            </div>

            {cat.description && (
              <p className="text-xs leading-relaxed text-zinc-400 line-clamp-2">
                {cat.description}
              </p>
            )}

            <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => void handleMove(idx, -1)}
                  title="Move up"
                  className="rounded p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-25 cursor-pointer"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === categories.length - 1}
                  onClick={() => void handleMove(idx, 1)}
                  title="Move down"
                  className="rounded p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-25 cursor-pointer"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleVisibility(cat)}
                  title={cat.visible ? 'Hide from Menu' : 'Show in Menu'}
                  className="rounded p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  {cat.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </button>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onJumpToBulkUpload(cat.slug)}
                  title="Upload posters to this category (custom quantity)"
                  className="inline-flex items-center gap-1 rounded border border-[#D4AF37]/30 px-2 py-1 text-[10px] font-semibold text-[#F5D076] hover:bg-[#D4AF37]/15 cursor-pointer"
                >
                  <Upload className="h-3 w-3" />
                  Upload
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(cat)}
                  title="Edit category"
                  className="rounded p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={categories.length <= 1}
                  onClick={() => void handleDelete(cat)}
                  title="Delete category"
                  className="rounded p-1.5 text-zinc-400 hover:bg-red-500/20 hover:text-red-300 disabled:opacity-25 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Create / Edit Modal */}
      {(creating || editingId) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-white/15 bg-[#0B0B0F] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold text-[#F4F2ED]">
                {editingId ? 'Edit Category' : 'Add Category'}
              </h2>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close"
                className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-zinc-300">Category Name</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g., Documentary"
                  className="mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-3 text-xs focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-300">URL Slug</label>
                <input
                  type="text"
                  value={form.slug}
                  onChange={(e) => setForm({ ...form, slug: e.target.value })}
                  placeholder="auto-generated if blank"
                  className="mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-3 text-xs font-mono-tabular focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-zinc-300">Short Kicker</label>
              <input
                type="text"
                value={form.kicker}
                onChange={(e) => setForm({ ...form, kicker: e.target.value })}
                placeholder="e.g., Curated Collection"
                className="mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-3 text-xs focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-300">Description</label>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="mt-1 w-full rounded border border-white/10 bg-[#060608] p-2.5 text-xs focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-300">Accent Color</label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    value={form.accentHex}
                    onChange={(e) => setForm({ ...form, accentHex: e.target.value })}
                    className="h-9 w-12 rounded border border-white/10 bg-[#060608] cursor-pointer"
                  />
                  <input
                    type="text"
                    value={form.accentHex}
                    onChange={(e) => setForm({ ...form, accentHex: e.target.value })}
                    className="h-9 flex-1 rounded border border-white/10 bg-[#060608] px-2.5 font-mono-tabular text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-zinc-300">Background Tint</label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    value={form.bgHex}
                    onChange={(e) => setForm({ ...form, bgHex: e.target.value })}
                    className="h-9 w-12 rounded border border-white/10 bg-[#060608] cursor-pointer"
                  />
                  <input
                    type="text"
                    value={form.bgHex}
                    onChange={(e) => setForm({ ...form, bgHex: e.target.value })}
                    className="h-9 flex-1 rounded border border-white/10 bg-[#060608] px-2.5 font-mono-tabular text-xs"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs text-zinc-300">Featured Banner Poster (optional)</label>
              <select
                value={form.featuredDramaId}
                onChange={(e) => setForm({ ...form, featuredDramaId: e.target.value })}
                className="mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-2.5 text-xs"
              >
                <option value="">Auto-select first poster with image</option>
                {photoDramas.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title || d.slug} ({d.category})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-zinc-300">Custom Hero Image URL (optional)</label>
              <input
                type="text"
                value={form.heroImageUrl}
                onChange={(e) => setForm({ ...form, heroImageUrl: e.target.value })}
                placeholder="/src/assets/images/... or https://..."
                className="mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-3 text-xs focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={form.visible}
                onChange={(e) => setForm({ ...form, visible: e.target.checked })}
                className="accent-[#D4AF37]"
              />
              Visible inside Menu drawer and sitemap
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={closeModal}
                className="rounded-md border border-white/15 px-4 py-2 text-xs text-zinc-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-md bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#060608] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Saving...' : editingId ? 'Save Category' : 'Create Category'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
