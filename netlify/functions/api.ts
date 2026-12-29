import serverless from 'serverless-http';
import { connectLambda, getStore } from '@netlify/blobs';
import { createApiApp } from '../../server/createApiApp.ts';
import {
  flushDbToExternal,
  hydrateDbFromExternal,
  setExternalStoreAdapter,
} from '../../server/store.ts';

const DB_STORE_NAME = 'seriesverse-data';
const DB_BLOB_KEY = 'nocturne-db.json';
const POSTERS_STORE_NAME = 'seriesverse-posters';

const app = createApiApp({ includeApiFallback: true });

const serverlessHandler = serverless(app, {
  binary: ['image/*', 'application/octet-stream'],
});

interface NetlifyEvent {
  path?: string;
  rawUrl?: string;
  httpMethod?: string;
  headers: Record<string, string | undefined>;
  blobs?: string;
  [key: string]: unknown;
}

function normalizeEventPath(event: NetlifyEvent): string {
  const rawPath = typeof event.path === 'string' ? event.path : '/';
  const fnPrefix = '/.netlify/functions/api';
  if (rawPath.startsWith(fnPrefix)) {
    const stripped = rawPath.slice(fnPrefix.length);
    return stripped.startsWith('/') ? stripped : `/${stripped}`;
  }
  return rawPath || '/';
}

function configureBlobsAdapter(event: NetlifyEvent): boolean {
  const hasBlobsContext = Boolean(event.blobs || process.env.NETLIFY_BLOBS_CONTEXT);
  if (!hasBlobsContext) {
    setExternalStoreAdapter(null);
    return false;
  }

  if (event.blobs) {
    try {
      const cleanHeaders: Record<string, string> = {};
      for (const [key, value] of Object.entries(event.headers || {})) {
        if (typeof value === 'string') cleanHeaders[key] = value;
      }
      connectLambda({
        blobs: event.blobs,
        headers: cleanHeaders,
      });
    } catch (err) {
      console.warn('connectLambda failed; continuing with existing Blobs context:', err);
    }
  }

  setExternalStoreAdapter({
    readDbJson: async () => {
      const store = getStore(DB_STORE_NAME);
      const data = await store.get(DB_BLOB_KEY, { type: 'text' });
      return typeof data === 'string' ? data : null;
    },
    writeDbJson: async (json: string) => {
      const store = getStore(DB_STORE_NAME);
      await store.set(DB_BLOB_KEY, json);
    },
    readPoster: async (filename: string) => {
      const store = getStore(POSTERS_STORE_NAME);
      const ab = await store.get(filename, { type: 'arrayBuffer' });
      return ab ? Buffer.from(ab) : null;
    },
    writePoster: async (filename: string, buffer: Buffer) => {
      const store = getStore(POSTERS_STORE_NAME);
      const bytes = new Uint8Array(buffer);
      await store.set(filename, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    },
    deletePoster: async (filename: string) => {
      const store = getStore(POSTERS_STORE_NAME);
      await store.delete(filename);
    },
  });

  return true;
}

export async function handler(event: NetlifyEvent, context: unknown) {
  if (!process.env.NETLIFY) {
    process.env.NETLIFY = 'true';
  }

  const normalizedEvent: NetlifyEvent = {
    ...event,
    path: normalizeEventPath(event),
  };

  configureBlobsAdapter(normalizedEvent);
  await hydrateDbFromExternal();

  const response = await serverlessHandler(
    normalizedEvent as Parameters<typeof serverlessHandler>[0],
    context as Parameters<typeof serverlessHandler>[1],
  );

  await flushDbToExternal();
  return response;
}
