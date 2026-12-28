import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { CheckCircle2, Trash2, Upload, XCircle } from 'lucide-react';
import { api } from '../lib/api';
import { formatBytes, optimizePosterImage } from '../lib/imageOptimizer';
import type { CategoryItem, HomeRowSection } from '../types';

interface QueuedFile {
  id: string;
  file: File;
  previewUrl: string;
  status: 'queued' | 'optimizing' | 'uploading' | 'success' | 'error';
  savedLabel?: string;
  error?: string;
}

interface AdminBulkUploaderProps {
  defaultPlacement: string;
  categories: CategoryItem[];
  onCompleted: () => Promise<void>;
  onNotice: (type: 'success' | 'error', text: string) => void;
}

const MAX_BATCH = 50;
const CHUNK_SIZE = 5;

export function AdminBulkUploader({
  defaultPlacement,
  categories,
  onCompleted,
  onNotice,
}: AdminBulkUploaderProps) {
  const [placement, setPlacement] = useState<string>(defaultPlacement || 'home');
  const [homeCategory, setHomeCategory] = useState<string>(categories[0]?.slug || 'drama');
  const [rowSection, setRowSection] = useState<HomeRowSection>('mixed');
  const [defaultLanguage, setDefaultLanguage] = useState('');
  const [items, setItems] = useState<QueuedFile[]>([]);
  const [running, setRunning] = useState(false);
  const [overallDone, setOverallDone] = useState(0);
  const [overallTotal, setOverallTotal] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setPlacement(defaultPlacement || 'home');
  }, [defaultPlacement]);

  useEffect(() => {
    return () => {
      items.forEach((it) => URL.revokeObjectURL(it.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = '';
    if (selected.length === 0) return;

    const accepted: QueuedFile[] = [];
    let rejectedCount = 0;

    for (const file of selected) {
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type)) {
        rejectedCount++;
        continue;
      }
      if (items.length + accepted.length >= MAX_BATCH) break;
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        status: 'queued',
      });
    }

    if (rejectedCount > 0) {
      onNotice('error', `${rejectedCount} non-image file(s) skipped. Only AVIF, WebP, JPG, and PNG images are allowed.`);
    }
    if (selected.length > MAX_BATCH) {
      onNotice('error', `Queued the first ${MAX_BATCH} images (upload additional batches anytime — no total limit).`);
    }
    setItems((prev) => [...prev, ...accepted]);
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const clearQueue = () => {
    items.forEach((it) => URL.revokeObjectURL(it.previewUrl));
    setItems([]);
    setOverallDone(0);
    setOverallTotal(0);
  };

  const handleUploadAll = async () => {
    const pending = items.filter((i) => i.status === 'queued' || i.status === 'error');
    if (pending.length === 0) return;

    setRunning(true);
    setOverallTotal(pending.length);
    setOverallDone(0);

    let successCount = 0;
    let errorCount = 0;

    for (let offset = 0; offset < pending.length; offset += CHUNK_SIZE) {
      const chunk = pending.slice(offset, offset + CHUNK_SIZE);

      const optimizedPairs: { queueItem: QueuedFile; optimized: File }[] = [];
      for (const qi of chunk) {
        setItems((prev) =>
          prev.map((x) => (x.id === qi.id ? { ...x, status: 'optimizing', error: undefined } : x)),
        );
        const opt = await optimizePosterImage(qi.file);
        const savedLabel = `${formatBytes(opt.originalBytes)} → ${formatBytes(opt.optimizedBytes)}`;
        setItems((prev) =>
          prev.map((x) => (x.id === qi.id ? { ...x, savedLabel, status: 'uploading' } : x)),
        );
        optimizedPairs.push({ queueItem: qi, optimized: opt.file });
      }

      try {
        const res = await api.bulkUploadPosters(
          optimizedPairs.map((p) => p.optimized),
          {
            placement,
            category: placement === 'home' ? homeCategory : placement,
            rowSection: placement === 'home' ? rowSection : 'mixed',
            language: defaultLanguage.trim() || undefined,
          },
        );

        res.results.forEach((result, idx) => {
          const qi = optimizedPairs[idx]?.queueItem;
          if (!qi) return;
          if (result.ok) {
            successCount++;
            setItems((prev) =>
              prev.map((x) => (x.id === qi.id ? { ...x, status: 'success' } : x)),
            );
          } else {
            errorCount++;
            setItems((prev) =>
              prev.map((x) =>
                x.id === qi.id ? { ...x, status: 'error', error: result.error || 'Upload failed' } : x,
              ),
            );
          }
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Batch upload error';
        errorCount += optimizedPairs.length;
        const ids = new Set(optimizedPairs.map((p) => p.queueItem.id));
        setItems((prev) =>
          prev.map((x) => (ids.has(x.id) ? { ...x, status: 'error', error: msg } : x)),
        );
      }

      setOverallDone((prev) => prev + chunk.length);
    }

    setRunning(false);
    await onCompleted();
    if (errorCount === 0) {
      onNotice('success', `Uploaded and optimized ${successCount} poster(s) to ${placement.toUpperCase()}.`);
    } else {
      onNotice('error', `Uploaded ${successCount} poster(s), ${errorCount} failed.`);
    }
  };

  const progressPct = overallTotal > 0 ? Math.min(100, Math.round((overallDone / overallTotal) * 100)) : 0;
  const queuedCount = items.filter((i) => i.status === 'queued' || i.status === 'error').length;

  return (
    <div className="rounded-xl border border-[#D4AF37]/30 bg-[#0B0B0F] p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#F4F2ED]">
            Bulk Poster Uploader
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            Select up to 50 images per batch for the Homepage or any dynamic category. Images auto-resize &amp; compress to AVIF/WebP.
          </p>
        </div>

        <span className="font-mono-tabular text-xs text-[#F5D076]">
          {items.length} / {MAX_BATCH} in batch
        </span>
      </div>

      {/* Upload Options */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="block text-xs text-zinc-300">Target Section</label>
          <select
            value={placement}
            disabled={running}
            onChange={(e) => setPlacement(e.target.value)}
            className="mt-1 h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-xs focus:border-[#D4AF37] focus:outline-none"
          >
            <option value="home">Homepage (50/batch)</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {placement === 'home' ? (
          <>
            <div>
              <label className="block text-xs text-zinc-300">Homepage Row</label>
              <select
                value={rowSection}
                disabled={running}
                onChange={(e) => setRowSection(e.target.value as HomeRowSection)}
                className="mt-1 h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-xs focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="mixed">Main Catalog Grid</option>
                <option value="trending">Trending Now Row</option>
                <option value="latest">Latest Updates Row</option>
                <option value="popular">Popular Series Row</option>
                <option value="recommended">Recommended Row</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-zinc-300">Category Tag</label>
              <select
                value={homeCategory}
                disabled={running}
                onChange={(e) => setHomeCategory(e.target.value)}
                className="mt-1 h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-xs focus:border-[#D4AF37] focus:outline-none"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </>
        ) : null}

        <div>
          <label className="block text-xs text-zinc-300">Optional Language</label>
          <input
            type="text"
            disabled={running}
            value={defaultLanguage}
            onChange={(e) => setDefaultLanguage(e.target.value)}
            placeholder="e.g., Urdu, Korean, Turkish"
            className="mt-1 h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-xs focus:border-[#D4AF37] focus:outline-none"
          />
        </div>
      </div>

      {/* File Drop / Mobile Gallery Picker */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={running || items.length >= MAX_BATCH}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex h-11 items-center gap-2 rounded-md border border-dashed border-[#D4AF37]/55 bg-[#D4AF37]/10 px-5 text-xs font-semibold text-[#F5D076] hover:bg-[#D4AF37]/20 disabled:opacity-40 cursor-pointer"
        >
          <Upload className="h-4 w-4" />
          Select Multiple Images (Gallery / Files)
        </button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/avif,image/webp,image/jpeg,image/png"
          className="hidden"
          onChange={handleSelectFiles}
        />

        {items.length > 0 && (
          <>
            <button
              type="button"
              disabled={running || queuedCount === 0}
              onClick={() => void handleUploadAll()}
              className="inline-flex h-11 items-center gap-2 rounded-md bg-[#D4AF37] px-5 text-xs font-semibold text-[#090805] hover:bg-[#E5C35A] disabled:opacity-40 cursor-pointer"
            >
              {running ? `Uploading ${overallDone}/${overallTotal}...` : `Optimize & Upload (${queuedCount})`}
            </button>
            <button
              type="button"
              disabled={running}
              onClick={clearQueue}
              className="h-11 rounded-md border border-white/15 px-4 text-xs text-zinc-300 hover:bg-white/5 disabled:opacity-40 cursor-pointer"
            >
              Clear Queue
            </button>
          </>
        )}
      </div>

      {overallTotal > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>{running ? 'Optimizing & uploading posters...' : 'Batch upload complete'}</span>
            <span className="font-mono-tabular text-[#F5D076]">
              {overallDone} / {overallTotal} ({progressPct}%)
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full bg-[#D4AF37] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {items.length > 0 && (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 max-h-[380px] overflow-y-auto pr-1">
          {items.map((item) => (
            <div
              key={item.id}
              className={`relative overflow-hidden rounded-md border bg-black ${
                item.status === 'success'
                  ? 'border-emerald-500/60'
                  : item.status === 'error'
                    ? 'border-red-500/60'
                    : item.status === 'uploading' || item.status === 'optimizing'
                      ? 'border-[#D4AF37]'
                      : 'border-white/15'
              }`}
            >
              <div className="aspect-[3/4] w-full">
                <img src={item.previewUrl} alt={item.file.name} className="h-full w-full object-cover" />
              </div>

              <div className="absolute inset-x-0 bottom-0 bg-black/80 px-1.5 py-1 text-[9px] text-zinc-200 truncate">
                {item.status === 'success'
                  ? item.savedLabel || 'Uploaded'
                  : item.status === 'error'
                    ? item.error || 'Error'
                    : item.status === 'optimizing'
                      ? 'Optimizing...'
                      : item.status === 'uploading'
                        ? 'Uploading...'
                        : formatBytes(item.file.size)}
              </div>

              <div className="absolute right-1 top-1">
                {item.status === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 drop-shadow" />
                ) : item.status === 'error' ? (
                  <XCircle className="h-4 w-4 text-red-400 drop-shadow" />
                ) : !running ? (
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    aria-label="Remove from queue"
                    className="rounded bg-black/75 p-0.5 text-zinc-200 hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
