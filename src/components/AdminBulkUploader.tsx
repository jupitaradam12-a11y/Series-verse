import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  computeFileSha256,
  formatBytes,
  generatePosterThumbnail,
  optimizePosterImage,
} from '../lib/imageOptimizer';
import type { B2StorageStatus, CategoryItem, HomeRowSection } from '../types';

interface QueuedFile {
  id: string;
  file: File;
  previewUrl: string;
  hash: string;
  status: 'queued' | 'optimizing' | 'uploading' | 'success' | 'duplicate' | 'error';
  savedLabel?: string;
  error?: string;
}

interface AdminBulkUploaderProps {
  defaultPlacement: string;
  categories: CategoryItem[];
  /** When true, locks target placement to the currently open category/homepage so posters never mix. */
  lockPlacement?: boolean;
  onCompleted: () => Promise<void>;
  onNotice: (type: 'success' | 'error', text: string) => void;
}

const QUANTITY_PRESETS = [10, 20, 30, 50, 100];
const CONCURRENCY = 3;
const MAX_SINGLE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB per poster
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];

export function AdminBulkUploader({
  defaultPlacement,
  categories,
  lockPlacement = false,
  onCompleted,
  onNotice,
}: AdminBulkUploaderProps) {
  const [placement, setPlacement] = useState<string>(defaultPlacement || 'home');
  const [homeCategory, setHomeCategory] = useState<string>(categories[0]?.slug || 'drama');
  const [rowSection, setRowSection] = useState<HomeRowSection>('mixed');
  const [defaultLanguage, setDefaultLanguage] = useState('');
  const [targetQuantity, setTargetQuantity] = useState<number>(50);
  const [customQtyText, setCustomQtyText] = useState<string>('50');

  const [storageStatus, setStorageStatus] = useState<B2StorageStatus | null>(null);
  const [loadingStorage, setLoadingStorage] = useState<boolean>(true);

  const [items, setItems] = useState<QueuedFile[]>([]);
  const [running, setRunning] = useState(false);
  const [overallDone, setOverallDone] = useState(0);
  const [overallTotal, setOverallTotal] = useState(0);
  const [lastSummary, setLastSummary] = useState<{
    uploaded: number;
    failed: number;
    duplicates: number;
    targetLabel: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const replacingItemIdRef = useRef<string | null>(null);
  const itemsRef = useRef<QueuedFile[]>([]);
  itemsRef.current = items;

  useEffect(() => {
    setPlacement(defaultPlacement || 'home');
  }, [defaultPlacement]);

  const loadStorageStatus = useCallback(async () => {
    setLoadingStorage(true);
    try {
      const res = await api.getAdminStorageStatus();
      setStorageStatus(res.storage);
    } catch {
      setStorageStatus(null);
    } finally {
      setLoadingStorage(false);
    }
  }, []);

  useEffect(() => {
    void loadStorageStatus();
  }, [loadStorageStatus]);

  useEffect(() => {
    return () => {
      itemsRef.current.forEach((it) => URL.revokeObjectURL(it.previewUrl));
    };
  }, []);

  const targetCategoryObj = categories.find((c) => c.slug === placement);
  const targetLabel =
    placement === 'home' ? 'Homepage' : targetCategoryObj?.name || placement;

  const applyQuantity = (raw: number) => {
    const clamped = Math.max(1, Math.min(500, Math.round(raw || 1)));
    setTargetQuantity(clamped);
    setCustomQtyText(String(clamped));
  };

  const handleSelectFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = '';
    if (selected.length === 0) return;

    const existingHashes = new Set(itemsRef.current.map((i) => i.hash).filter(Boolean));
    const accepted: QueuedFile[] = [];
    let rejectedType = 0;
    let rejectedSize = 0;
    let skippedDupes = 0;

    for (const file of selected) {
      if (!ALLOWED_MIME.includes(file.type)) {
        rejectedType++;
        continue;
      }
      if (file.size === 0 || file.size > MAX_SINGLE_FILE_BYTES) {
        rejectedSize++;
        continue;
      }
      const hash = await computeFileSha256(file);
      if (existingHashes.has(hash)) {
        skippedDupes++;
        continue;
      }
      existingHashes.add(hash);
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        hash,
        status: 'queued',
      });
    }

    if (accepted.length > 0) {
      setLastSummary(null);
      setItems((prev) => [...prev, ...accepted]);
    }

    const warnings: string[] = [];
    if (rejectedType > 0) {
      warnings.push(`${rejectedType} unsupported file(s) skipped (JPG, PNG, WebP, AVIF only).`);
    }
    if (rejectedSize > 0) {
      warnings.push(`${rejectedSize} file(s) exceeded the 10 MB limit.`);
    }
    if (skippedDupes > 0) {
      warnings.push(`${skippedDupes} duplicate image(s) skipped automatically.`);
    }
    if (warnings.length > 0) {
      onNotice('error', warnings.join(' '));
    }
  };

  const triggerReplaceItem = (id: string) => {
    replacingItemIdRef.current = id;
    replaceInputRef.current?.click();
  };

  const handleReplaceQueuedFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetId = replacingItemIdRef.current;
    replacingItemIdRef.current = null;
    if (!file || !targetId) return;

    if (!ALLOWED_MIME.includes(file.type)) {
      onNotice('error', 'Only JPG, PNG, WebP, and AVIF poster images are allowed.');
      return;
    }
    if (file.size === 0 || file.size > MAX_SINGLE_FILE_BYTES) {
      onNotice('error', 'Selected replacement image must be under 10 MB.');
      return;
    }

    const hash = await computeFileSha256(file);
    const dupExists = itemsRef.current.some((x) => x.id !== targetId && x.hash === hash);
    if (dupExists) {
      onNotice('error', 'That exact image is already in the upload queue.');
      return;
    }

    const nextPreview = URL.createObjectURL(file);
    setItems((prev) =>
      prev.map((x) => {
        if (x.id !== targetId) return x;
        URL.revokeObjectURL(x.previewUrl);
        return {
          ...x,
          file,
          previewUrl: nextPreview,
          hash,
          status: 'queued',
          savedLabel: undefined,
          error: undefined,
        };
      }),
    );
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
    setLastSummary(null);
  };

  const runBatchUpload = async (onlyFailed: boolean) => {
    const pending = itemsRef.current.filter((i) =>
      onlyFailed ? i.status === 'error' : i.status === 'queued' || i.status === 'error',
    );
    if (pending.length === 0) return;

    if (!storageStatus?.configured) {
      onNotice(
        'error',
        storageStatus?.message ||
          'Backblaze B2 is not configured yet. Configure B2 environment variables before uploading new posters.',
      );
      return;
    }

    setRunning(true);
    setLastSummary(null);
    setOverallTotal(pending.length);
    setOverallDone(0);

    let successCount = 0;
    let failCount = 0;
    let duplicateCount = 0;
    let cursor = 0;

    const uploadSingleItem = async (qi: QueuedFile) => {
      setItems((prev) =>
        prev.map((x) => (x.id === qi.id ? { ...x, status: 'optimizing', error: undefined } : x)),
      );

      const [opt, thumb] = await Promise.all([
        optimizePosterImage(qi.file),
        generatePosterThumbnail(qi.file),
      ]);
      const savedLabel = `${formatBytes(opt.originalBytes)} → ${formatBytes(opt.optimizedBytes)}`;

      setItems((prev) =>
        prev.map((x) => (x.id === qi.id ? { ...x, savedLabel, status: 'uploading' } : x)),
      );

      try {
        const res = await api.bulkUploadPosters([opt.file], {
          placement,
          category: placement === 'home' ? homeCategory : placement,
          rowSection: placement === 'home' ? rowSection : 'mixed',
          language: defaultLanguage.trim() || undefined,
          thumbnails: thumb ? [thumb] : undefined,
        });

        const result = res.results[0];
        if (result?.ok) {
          successCount++;
          setItems((prev) =>
            prev.map((x) => (x.id === qi.id ? { ...x, status: 'success', error: undefined } : x)),
          );
        } else if (result?.duplicate) {
          duplicateCount++;
          setItems((prev) =>
            prev.map((x) =>
              x.id === qi.id
                ? { ...x, status: 'duplicate', error: result.error || 'Duplicate poster skipped' }
                : x,
            ),
          );
        } else {
          failCount++;
          setItems((prev) =>
            prev.map((x) =>
              x.id === qi.id
                ? { ...x, status: 'error', error: result?.error || 'Upload failed' }
                : x,
            ),
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network error during upload.';
        failCount++;
        setItems((prev) =>
          prev.map((x) => (x.id === qi.id ? { ...x, status: 'error', error: msg } : x)),
        );
      } finally {
        setOverallDone((prev) => prev + 1);
      }
    };

    const workers = Array.from({ length: Math.min(CONCURRENCY, pending.length) }, async () => {
      while (cursor < pending.length) {
        const idx = cursor++;
        await uploadSingleItem(pending[idx]);
      }
    });

    await Promise.all(workers);
    setRunning(false);

    if (successCount > 0) {
      await onCompleted();
    }

    setLastSummary({
      uploaded: successCount,
      failed: failCount,
      duplicates: duplicateCount,
      targetLabel,
    });

    if (failCount === 0 && duplicateCount === 0) {
      onNotice('success', `Uploaded ${successCount} poster(s) to ${targetLabel}.`);
    } else if (failCount === 0) {
      onNotice(
        'success',
        `Uploaded ${successCount} poster(s) to ${targetLabel} (${duplicateCount} duplicate(s) skipped).`,
      );
    } else {
      onNotice(
        'error',
        `Uploaded ${successCount}, failed ${failCount}${duplicateCount > 0 ? `, ${duplicateCount} duplicate(s) skipped` : ''}. Use Retry Failed Uploads to try again.`,
      );
    }
  };

  const progressPct = overallTotal > 0 ? Math.min(100, Math.round((overallDone / overallTotal) * 100)) : 0;
  const pendingCount = items.filter((i) => i.status === 'queued' || i.status === 'error').length;
  const succeededCount = items.filter((i) => i.status === 'success').length;
  const failedCount = items.filter((i) => i.status === 'error').length;
  const duplicateCount = items.filter((i) => i.status === 'duplicate').length;
  const b2Ready = Boolean(storageStatus?.configured);

  return (
    <div className="rounded-xl border border-[#D4AF37]/30 bg-[#0B0B0F] p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#F4F2ED]">
            Dynamic Bulk Poster Uploader
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            Destination:{' '}
            <span className="font-semibold text-[#F5D076]">{targetLabel}</span>
            {lockPlacement ? ' (isolated category collection)' : ' — choose any category or Homepage'}.
            Supports JPG, PNG, WebP, and AVIF with auto-optimization and WebP thumbnails.
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs font-mono-tabular">
          <span className="text-zinc-400">
            Selected:{' '}
            <span className="font-semibold text-[#F5D076]">{items.length}</span>
            {' / '}
            <span className="text-zinc-300">{targetQuantity} target</span>
          </span>
        </div>
      </div>

      {/* Honest Backblaze B2 Private Storage Status Banner */}
      {loadingStorage ? (
        <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#060608] px-4 py-3 text-xs text-zinc-400">
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#D4AF37]" />
          Checking Backblaze B2 storage configuration...
        </div>
      ) : b2Ready ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/[0.07] px-4 py-3 text-xs">
          <div className="flex items-start gap-2.5 text-emerald-200">
            <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              <p className="font-semibold">
                Backblaze B2 Connected — Private Bucket: <span className="font-mono-tabular">{storageStatus?.bucketName}</span>
              </p>
              <p className="mt-0.5 text-[11px] text-emerald-200/80">
                Region: <span className="font-mono-tabular">{storageStatus?.region}</span> · Dynamic signed GET URLs ({Math.round((storageStatus?.signedUrlTtlSeconds || 3600) / 60)}m TTL) · Max {storageStatus?.maxFileSizeMb} MB/image · Existing posters preserved untouched.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadStorageStatus()}
            className="rounded border border-emerald-500/30 px-2.5 py-1 text-[11px] text-emerald-200 hover:bg-emerald-500/15 cursor-pointer"
          >
            Refresh
          </button>
        </div>
      ) : (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/[0.08] px-4 py-3.5 text-xs text-amber-100 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div>
                <p className="font-semibold text-amber-200">
                  Backblaze B2 Setup Required — New Uploads Paused
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-amber-100/85">
                  Configure these server-side environment variables before uploading new posters to your private Backblaze B2 bucket (existing posters remain safe and visible):
                </p>
                <p className="mt-1.5 font-mono-tabular text-[11px] text-amber-200">
                  {(storageStatus?.missingVars || [
                    'B2_KEY_ID',
                    'B2_APPLICATION_KEY',
                    'B2_BUCKET_NAME',
                    'B2_S3_ENDPOINT',
                    'B2_REGION',
                  ]).join(' · ')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadStorageStatus()}
              className="shrink-0 rounded border border-amber-400/35 px-2.5 py-1 text-[11px] text-amber-200 hover:bg-amber-400/15 cursor-pointer"
            >
              Recheck
            </button>
          </div>
          <p className="pl-6 text-[10px] text-amber-100/70">
            {storageStatus?.freeTierNote ||
              'Private B2 bucket delivery via short-lived signed GET URLs generated dynamically by the server. Max 10 MB per image.'}
          </p>
        </div>
      )}

      {/* Custom Quantity Selector (no hardcoded 50-slot cap) */}
      <div className="rounded-lg border border-white/[0.08] bg-[#060608] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-zinc-200">Custom Poster Quantity</p>
            <p className="text-[11px] text-zinc-500">
              Select a preset or enter any custom quantity (uploads run in controlled batches of {CONCURRENCY} parallel requests).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {QUANTITY_PRESETS.map((qty) => (
              <button
                key={qty}
                type="button"
                disabled={running}
                onClick={() => applyQuantity(qty)}
                className={`rounded-md px-3 py-1.5 font-mono-tabular text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                  targetQuantity === qty
                    ? 'bg-[#D4AF37] text-[#090805]'
                    : 'border border-white/10 bg-[#0B0B0F] text-zinc-300 hover:border-[#D4AF37]/40 hover:text-white'
                }`}
              >
                {qty}
              </button>
            ))}
            <input
              type="number"
              min={1}
              max={500}
              disabled={running}
              aria-label="Custom poster quantity"
              value={customQtyText}
              onChange={(e) => {
                setCustomQtyText(e.target.value);
                const parsed = Number(e.target.value);
                if (Number.isFinite(parsed) && parsed >= 1) {
                  setTargetQuantity(Math.min(500, Math.round(parsed)));
                }
              }}
              onBlur={() => applyQuantity(Number(customQtyText))}
              className="font-mono-tabular h-8 w-20 rounded-md border border-white/15 bg-[#0B0B0F] px-2.5 text-center text-xs text-[#F4F2ED] focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
        </div>
        {items.length > targetQuantity && (
          <p className="text-[11px] text-amber-300">
            Note: You selected {items.length} images (above your {targetQuantity} target). All {items.length} queued images will be uploaded when you click UPLOAD ALL POSTERS, or remove any you do not need.
          </p>
        )}
      </div>

      {/* Upload Target Options */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="block text-xs text-zinc-300">Target Section</label>
          <select
            value={placement}
            disabled={running || lockPlacement}
            onChange={(e) => setPlacement(e.target.value)}
            className="mt-1 h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-xs focus:border-[#D4AF37] focus:outline-none disabled:opacity-65"
          >
            <option value="home">Homepage</option>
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

      {/* Picker + Main Action Buttons */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={running}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex h-11 items-center gap-2 rounded-md border border-dashed border-[#D4AF37]/55 bg-[#D4AF37]/10 px-5 text-xs font-semibold text-[#F5D076] hover:bg-[#D4AF37]/20 disabled:opacity-40 cursor-pointer"
        >
          <Upload className="h-4 w-4" />
          Select Multiple Images
        </button>

        {/* Hidden inputs for multi-select (gallery/desktop) and single-item replace */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/avif"
          className="hidden"
          onChange={(e) => void handleSelectFiles(e)}
        />
        <input
          ref={replaceInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          className="hidden"
          onChange={(e) => void handleReplaceQueuedFile(e)}
        />

        {items.length > 0 && (
          <>
            <button
              type="button"
              disabled={running || pendingCount === 0 || !b2Ready}
              onClick={() => void runBatchUpload(false)}
              title={!b2Ready ? 'Configure Backblaze B2 credentials first' : 'Upload all queued posters'}
              className="inline-flex h-11 items-center gap-2 rounded-md bg-[#D4AF37] px-6 text-xs font-bold tracking-wide text-[#090805] hover:bg-[#E5C35A] disabled:opacity-40 cursor-pointer"
            >
              {running
                ? `UPLOADING ${overallDone}/${overallTotal} (${progressPct}%)`
                : `UPLOAD ALL POSTERS (${pendingCount})`}
            </button>

            {failedCount > 0 && !running && b2Ready && (
              <button
                type="button"
                onClick={() => void runBatchUpload(true)}
                className="inline-flex h-11 items-center gap-1.5 rounded-md border border-red-400/50 bg-red-500/15 px-4 text-xs font-semibold text-red-200 hover:bg-red-500/25 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retry Failed Uploads ({failedCount})
              </button>
            )}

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

      {/* Live Stats Strip */}
      {items.length > 0 && (
        <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono-tabular text-zinc-400">
          <span>
            Total Selected: <strong className="text-zinc-200">{items.length}</strong>
          </span>
          <span>
            Succeeded: <strong className="text-emerald-400">{succeededCount}</strong>
          </span>
          <span>
            Failed: <strong className="text-red-400">{failedCount}</strong>
          </span>
          {duplicateCount > 0 && (
            <span>
              Duplicates Skipped: <strong className="text-amber-300">{duplicateCount}</strong>
            </span>
          )}
        </div>
      )}

      {/* Progress Bar */}
      {overallTotal > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>
              {running
                ? `Optimizing & uploading to ${targetLabel} (${CONCURRENCY} parallel)...`
                : 'Batch processing finished'}
            </span>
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

      {/* Completion Summary */}
      {lastSummary && !running && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs ${
            lastSummary.failed > 0
              ? 'border-red-500/35 bg-red-500/10 text-red-200'
              : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
          }`}
        >
          <strong>Upload complete for {lastSummary.targetLabel}:</strong> {lastSummary.uploaded} succeeded,{' '}
          {lastSummary.failed} failed
          {lastSummary.duplicates > 0 ? `, ${lastSummary.duplicates} duplicate(s) skipped` : ''}.
        </div>
      )}

      {/* Selected Image Previews with Remove & Replace */}
      {items.length > 0 && (
        <div className="grid max-h-[420px] grid-cols-3 gap-3 overflow-y-auto pr-1 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8">
          {items.map((item) => (
            <div
              key={item.id}
              className={`relative overflow-hidden rounded-md border bg-black ${
                item.status === 'success'
                  ? 'border-emerald-500/60'
                  : item.status === 'error'
                    ? 'border-red-500/60'
                    : item.status === 'duplicate'
                      ? 'border-amber-500/60'
                      : item.status === 'uploading' || item.status === 'optimizing'
                        ? 'border-[#D4AF37]'
                        : 'border-white/15'
              }`}
            >
              <div className="aspect-[3/4] w-full">
                <img
                  src={item.previewUrl}
                  alt={item.file.name}
                  className="h-full w-full object-cover"
                />
              </div>

              <div
                title={item.error || item.file.name}
                className="absolute inset-x-0 bottom-0 truncate bg-black/85 px-1.5 py-1 text-[9px] text-zinc-200"
              >
                {item.status === 'success'
                  ? item.savedLabel || 'Uploaded'
                  : item.status === 'error'
                    ? item.error || 'Failed'
                    : item.status === 'duplicate'
                      ? 'Duplicate'
                      : item.status === 'optimizing'
                        ? 'Optimizing...'
                        : item.status === 'uploading'
                          ? 'Uploading...'
                          : formatBytes(item.file.size)}
              </div>

              <div className="absolute right-1 top-1 flex items-center gap-1">
                {item.status === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 drop-shadow" />
                ) : !running ? (
                  <>
                    <button
                      type="button"
                      onClick={() => triggerReplaceItem(item.id)}
                      aria-label="Replace selected image"
                      title="Replace image"
                      className="rounded bg-black/80 p-0.5 text-zinc-200 hover:text-[#F5D076] cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      aria-label="Remove from queue"
                      title="Remove image"
                      className="rounded bg-black/80 p-0.5 text-zinc-200 hover:text-red-300 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </>
                ) : item.status === 'error' ? (
                  <XCircle className="h-4 w-4 text-red-400 drop-shadow" />
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
