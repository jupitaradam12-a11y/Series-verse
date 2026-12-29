/**
 * Optimizes poster images in the browser before uploading to reduce mobile bandwidth
 * and accelerate 50–60 image bulk uploads.
 * Resizes proportionally within maxWidth x maxHeight and prefers AVIF (if supported) then WebP.
 */
export interface OptimizedImageResult {
  file: File;
  originalBytes: number;
  optimizedBytes: number;
  width: number;
  height: number;
  format: string;
}

const MAX_WIDTH = 900;
const MAX_HEIGHT = 1200;
const AVIF_QUALITY = 0.72;
const WEBP_QUALITY = 0.8;

let cachedAvifSupport: boolean | null = null;

async function supportsAvifEncoding(): Promise<boolean> {
  if (cachedAvifSupport !== null) return cachedAvifSupport;
  try {
    const test = document.createElement('canvas');
    test.width = 4;
    test.height = 4;
    const blob = await new Promise<Blob | null>((resolve) =>
      test.toBlob((b) => resolve(b), 'image/avif', AVIF_QUALITY),
    );
    cachedAvifSupport = Boolean(blob && blob.type === 'image/avif');
  } catch {
    cachedAvifSupport = false;
  }
  return cachedAvifSupport;
}

export async function optimizePosterImage(input: File): Promise<OptimizedImageResult> {
  const originalBytes = input.size;

  if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(input.type)) {
    return { file: input, originalBytes, optimizedBytes: originalBytes, width: 0, height: 0, format: input.type };
  }

  try {
    const objectUrl = URL.createObjectURL(input);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image.'));
      el.src = objectUrl;
    });
    URL.revokeObjectURL(objectUrl);

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    let targetW = srcW;
    let targetH = srcH;

    const scale = Math.min(1, MAX_WIDTH / targetW, MAX_HEIGHT / targetH);
    targetW = Math.max(1, Math.round(targetW * scale));
    targetH = Math.max(1, Math.round(targetH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { file: input, originalBytes, optimizedBytes: originalBytes, width: srcW, height: srcH, format: input.type };
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);

    const useAvif = await supportsAvifEncoding();
    const targetMime = useAvif ? 'image/avif' : 'image/webp';
    const quality = useAvif ? AVIF_QUALITY : WEBP_QUALITY;

    let blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), targetMime, quality);
    });

    if (!blob || blob.type !== targetMime) {
      blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((b) => resolve(b), 'image/webp', WEBP_QUALITY);
      });
    }

    if (!blob) {
      return { file: input, originalBytes, optimizedBytes: originalBytes, width: srcW, height: srcH, format: input.type };
    }

    if (blob.size >= originalBytes && scale === 1) {
      return { file: input, originalBytes, optimizedBytes: originalBytes, width: srcW, height: srcH, format: input.type };
    }

    const baseName = input.name.replace(/\.[^.]+$/, '') || 'poster';
    const ext = blob.type === 'image/avif' ? 'avif' : blob.type === 'image/webp' ? 'webp' : 'jpg';
    const optimizedFile = new File([blob], `${baseName}.${ext}`, {
      type: blob.type || 'image/webp',
      lastModified: Date.now(),
    });

    return {
      file: optimizedFile,
      originalBytes,
      optimizedBytes: optimizedFile.size,
      width: targetW,
      height: targetH,
      format: optimizedFile.type,
    };
  } catch {
    return { file: input, originalBytes, optimizedBytes: originalBytes, width: 0, height: 0, format: input.type };
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const THUMB_MAX_WIDTH = 320;
const THUMB_MAX_HEIGHT = 480;

/**
 * Generates a compact WebP thumbnail (max 320x480) for fast mobile catalog grids.
 * Returns null safely if decoding fails or the browser cannot encode thumbnails.
 */
export async function generatePosterThumbnail(input: File): Promise<File | null> {
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(input.type)) {
    return null;
  }
  try {
    const objectUrl = URL.createObjectURL(input);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image for thumbnail.'));
      el.src = objectUrl;
    });
    URL.revokeObjectURL(objectUrl);

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const scale = Math.min(1, THUMB_MAX_WIDTH / srcW, THUMB_MAX_HEIGHT / srcH);
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', 0.72),
    );
    if (!blob) return null;

    const baseName = input.name.replace(/\.[^.]+$/, '') || 'poster';
    return new File([blob], `${baseName}-thumb.webp`, {
      type: blob.type || 'image/webp',
      lastModified: Date.now(),
    });
  } catch {
    return null;
  }
}

/**
 * Computes a SHA-256 hex digest of a file to catch duplicate posters before/during upload.
 */
export async function computeFileSha256(file: File): Promise<string> {
  try {
    if (!globalThis.crypto?.subtle) return `${file.name}:${file.size}:${file.lastModified}`;
    const buffer = await file.arrayBuffer();
    const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return `${file.name}:${file.size}:${file.lastModified}`;
  }
}

