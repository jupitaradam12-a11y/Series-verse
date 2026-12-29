import crypto from 'node:crypto';

export interface SessionEntry {
  token: string;
  userId: string;
  role: 'user' | 'admin';
  email: string;
  expiresAt: number;
  jti: string;
}

interface TokenPayload {
  uid: string;
  role: 'user' | 'admin';
  email: string;
  iat: number;
  exp: number;
  jti: string;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const TOKEN_VERSION = 'sv1';

// Process-level fallback signing key used only when neither SESSION_SECRET nor ADMIN_PASSWORD is set
const ephemeralFallbackKey = crypto.randomBytes(32);

// In-memory revocation list for active runtime instances (pruned automatically as entries expire)
const revokedJtis = new Map<string, number>();

function getSigningKey(): Buffer {
  const explicitSecret = (process.env.SESSION_SECRET || '').trim();
  if (explicitSecret.length >= 16) {
    return crypto
      .createHmac('sha256', explicitSecret)
      .update('seriesverse-session-signing-v1', 'utf8')
      .digest();
  }
  const adminPassword = (process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSCODE || '').trim();
  if (adminPassword) {
    // Domain-separated key derived server-side so stateless tokens remain valid across
    // serverless cold starts and automatically rotate if ADMIN_PASSWORD is changed.
    return crypto
      .createHmac('sha256', adminPassword)
      .update('seriesverse-session-signing-v1', 'utf8')
      .digest();
  }
  return ephemeralFallbackKey;
}

function pruneRevoked(nowMs: number): void {
  if (revokedJtis.size < 200) return;
  for (const [jti, exp] of revokedJtis) {
    if (nowMs >= exp) revokedJtis.delete(jti);
  }
}

export function createSession(userId: string, role: 'user' | 'admin', email: string): string {
  const nowMs = Date.now();
  const payload: TokenPayload = {
    uid: userId,
    role,
    email,
    iat: nowMs,
    exp: nowMs + SESSION_TTL_MS,
    jti: crypto.randomBytes(16).toString('hex'),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signingInput = `${TOKEN_VERSION}.${encodedPayload}`;
  const sig = crypto
    .createHmac('sha256', getSigningKey())
    .update(signingInput, 'utf8')
    .digest('base64url');
  return `${signingInput}.${sig}`;
}

export function verifySessionToken(token: string): SessionEntry | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [version, encodedPayload, encodedSig] = parts;
  if (version !== TOKEN_VERSION || !encodedPayload || !encodedSig) return null;

  const signingInput = `${version}.${encodedPayload}`;
  const expectedSig = crypto
    .createHmac('sha256', getSigningKey())
    .update(signingInput, 'utf8')
    .digest();

  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(encodedSig, 'base64url');
  } catch {
    return null;
  }

  if (providedSig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(providedSig, expectedSig)) return null;

  let payload: Partial<TokenPayload>;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as Partial<TokenPayload>;
  } catch {
    return null;
  }

  if (
    typeof payload.uid !== 'string' ||
    !payload.uid ||
    (payload.role !== 'user' && payload.role !== 'admin') ||
    typeof payload.email !== 'string' ||
    typeof payload.exp !== 'number' ||
    !Number.isFinite(payload.exp) ||
    typeof payload.jti !== 'string' ||
    !payload.jti
  ) {
    return null;
  }

  const nowMs = Date.now();
  if (nowMs >= payload.exp) return null;
  if (revokedJtis.has(payload.jti)) return null;

  return {
    token,
    userId: payload.uid,
    role: payload.role,
    email: payload.email,
    expiresAt: payload.exp,
    jti: payload.jti,
  };
}

export function revokeSessionToken(token: string): void {
  const entry = verifySessionToken(token);
  if (!entry) return;
  const nowMs = Date.now();
  pruneRevoked(nowMs);
  revokedJtis.set(entry.jti, entry.expiresAt);
}
