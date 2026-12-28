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
