import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { B2StorageStatus } from '../src/types.ts';

export const B2_MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB safety limit per poster image
export const B2_ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
export const B2_SIGNED_URL_EXPIRES_SECONDS = 3600; // 1 hour short-lived read-only GET URLs

const REQUIRED_ENV_KEYS = [
  'B2_KEY_ID',
  'B2_APPLICATION_KEY',
  'B2_BUCKET_NAME',
  'B2_S3_ENDPOINT',
  'B2_REGION',
] as const;

interface B2Config {
  keyId: string;
  applicationKey: string;
  bucketName: string;
  endpoint: string;
  region: string;
}

let cachedClient: S3Client | null = null;
let cachedClientFingerprint = '';

function sanitizeS3Endpoint(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return trimmed;
  } catch {
    return '';
  }
}

function readRawB2Env() {
  const keyId = (process.env.B2_KEY_ID || '').trim();
  const applicationKey = (process.env.B2_APPLICATION_KEY || '').trim();
  const bucketName = (process.env.B2_BUCKET_NAME || '').trim();
  const endpointRaw = (process.env.B2_S3_ENDPOINT || '').trim();
  const endpoint = sanitizeS3Endpoint(endpointRaw);
  const region = (process.env.B2_REGION || '').trim();
  return {
    keyId,
    applicationKey,
    bucketName,
    endpointRaw,
    endpoint,
    region,
  };
}

function getMissingEnvVars(): string[] {
  const env = readRawB2Env();
  const missing: string[] = [];
  if (!env.keyId) missing.push('B2_KEY_ID');
  if (!env.applicationKey) missing.push('B2_APPLICATION_KEY');
  if (!env.bucketName) missing.push('B2_BUCKET_NAME');
  if (!env.endpoint) missing.push('B2_S3_ENDPOINT');
  if (!env.region) missing.push('B2_REGION');
  return missing;
}

function getValidatedB2Config(): B2Config | null {
  const missing = getMissingEnvVars();
  if (missing.length > 0) return null;
  const env = readRawB2Env();
  return {
    keyId: env.keyId,
    applicationKey: env.applicationKey,
    bucketName: env.bucketName,
    endpoint: env.endpoint,
    region: env.region,
  };
}

function getS3Client(config: B2Config): S3Client {
  const fingerprint = `${config.endpoint}|${config.region}|${config.keyId}|${config.bucketName}`;
  if (cachedClient && cachedClientFingerprint === fingerprint) {
    return cachedClient;
  }
  cachedClient = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    credentials: {
      accessKeyId: config.keyId,
      secretAccessKey: config.applicationKey,
    },
    forcePathStyle: true,
    // Keep S3-compatible requests and presigned URLs clean for Backblaze B2
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  cachedClientFingerprint = fingerprint;
  return cachedClient;
}

export function isB2Configured(): boolean {
  return getValidatedB2Config() !== null;
}

export function getB2StorageStatus(): B2StorageStatus {
  const env = readRawB2Env();
  const missingVars = getMissingEnvVars();
  const configured = missingVars.length === 0;

  return {
    provider: configured ? 'backblaze-b2' : 'unconfigured',
    configured,
    bucketName: configured ? env.bucketName : '',
    endpoint: configured ? env.endpoint : '',
    region: configured ? env.region : '',
    privateBucket: true,
    signedUrlTtlSeconds: B2_SIGNED_URL_EXPIRES_SECONDS,
    missingVars,
    requiredVars: [...REQUIRED_ENV_KEYS],
    maxFileSizeMb: Math.round(B2_MAX_FILE_SIZE_BYTES / (1024 * 1024)),
    allowedFormats: ['JPG', 'PNG', 'WebP', 'AVIF'],
    freeTierNote:
      'Backblaze B2 free tier includes 10 GB private storage and 1 GB/day free downloads (up to 3x storage free egress via S3-compatible API). Optimize posters before uploading.',
    message: configured
      ? `Backblaze B2 private bucket "${env.bucketName}" (${env.region}) is configured. Posters are stored permanently by object key and delivered via short-lived signed GET URLs.`
      : `Backblaze B2 setup required. Missing server environment variable(s): ${missingVars.join(', ')}. Existing posters remain intact, and new uploads are paused until B2 credentials are configured.`,
  };
}

function sanitizeSegment(raw: string): string {
  const clean = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return clean || 'uncategorized';
}

export function buildB2ObjectKey(
  placement: string,
  filename: string,
  options?: { isThumbnail?: boolean },
): string {
  const safeFile = filename.replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeFile || safeFile.includes('..')) {
    throw new Error('Invalid poster object filename.');
  }
  const safePlacement = sanitizeSegment(placement);
  const basePrefix =
    safePlacement === 'home' ? 'posters/home' : `posters/categories/${safePlacement}`;
  return options?.isThumbnail ? `${basePrefix}/thumbs/${safeFile}` : `${basePrefix}/${safeFile}`;
}

export function isValidB2ObjectKey(key: string | undefined | null): key is string {
  if (!key || typeof key !== 'string') return false;
  if (!key.startsWith('posters/') || key.includes('..') || key.includes('\\')) return false;
  return /^[a-zA-Z0-9/_\-.]+$/.test(key);
}

/**
 * Detects whether a URL is a temporary AWS/B2 presigned URL so it is never saved permanently in the DB.
 */
export function isPresignedUrl(url: string | undefined | null): boolean {
  if (!url || typeof url !== 'string') return false;
  return url.includes('X-Amz-Signature=') || url.includes('X-Amz-Algorithm=');
}

export async function uploadPosterToB2(input: {
  key: string;
  buffer: Buffer;
  contentType: string;
  sha256?: string;
}): Promise<{ key: string; bucket: string }> {
  const config = getValidatedB2Config();
  if (!config) {
    throw new Error('Backblaze B2 storage is not configured.');
  }
  if (!isValidB2ObjectKey(input.key)) {
    throw new Error('Invalid Backblaze B2 object key.');
  }
  if (!B2_ALLOWED_MIME_TYPES.includes(input.contentType)) {
    throw new Error('Unsupported poster image MIME type.');
  }
  if (input.buffer.length === 0 || input.buffer.length > B2_MAX_FILE_SIZE_BYTES) {
    throw new Error('Poster image size must be between 1 byte and 10 MB.');
  }

  const client = getS3Client(config);
  await client.send(
    new PutObjectCommand({
      Bucket: config.bucketName,
      Key: input.key,
      Body: input.buffer,
      ContentType: input.contentType,
      CacheControl: 'private, max-age=3600',
      Metadata: input.sha256 ? { sha256: input.sha256 } : undefined,
    }),
  );

  return {
    key: input.key,
    bucket: config.bucketName,
  };
}

export async function getSignedPosterUrl(
  key: string,
  expiresInSeconds = B2_SIGNED_URL_EXPIRES_SECONDS,
): Promise<string> {
  const config = getValidatedB2Config();
  if (!config) {
    throw new Error('Backblaze B2 storage is not configured.');
  }
  if (!isValidB2ObjectKey(key)) {
    throw new Error('Invalid Backblaze B2 object key.');
  }

  const safeTtl = Math.max(60, Math.min(86400, Math.floor(expiresInSeconds)));
  const client = getS3Client(config);
  const command = new GetObjectCommand({
    Bucket: config.bucketName,
    Key: key,
  });
  return getSignedUrl(client, command, { expiresIn: safeTtl });
}

export async function getPosterFromB2(
  key: string,
): Promise<{ buffer: Buffer; contentType: string } | null> {
  const config = getValidatedB2Config();
  if (!config || !isValidB2ObjectKey(key)) return null;

  const client = getS3Client(config);
  const res = await client.send(
    new GetObjectCommand({
      Bucket: config.bucketName,
      Key: key,
    }),
  );
  if (!res.Body) return null;
  const bytes = await res.Body.transformToByteArray();
  return {
    buffer: Buffer.from(bytes),
    contentType: res.ContentType || 'image/jpeg',
  };
}

export async function deletePosterFromB2(key: string): Promise<boolean> {
  const config = getValidatedB2Config();
  if (!config || !isValidB2ObjectKey(key)) return false;

  const client = getS3Client(config);
  await client.send(
    new DeleteObjectCommand({
      Bucket: config.bucketName,
      Key: key,
    }),
  );
  return true;
}
