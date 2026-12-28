/**
 * Cloudflare Pages Functions API entry point for SERIESVERSE (`/api/*`).
 *
 * Uses Web Crypto API (`crypto.subtle`) and Cloudflare D1 bindings — zero Node-only modules.
 * This runs on Cloudflare Pages in production, while `server.ts` continues running Express locally
 * and inside AI Studio preview.
 */

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB?: D1Database;
  REWARDED_AD_WEBHOOK_SECRET?: string;
  REWARDED_AD_PROVIDER_NAME?: string;
  REWARDED_AD_APP_ID?: string;
  REWARDED_AD_UNIT_ID?: string;
}

const GOLDEN_REQUIRED_ADS = 15;
const DIAMOND_REQUIRED_ADS = 25;
const GOLDEN_DURATION_MONTHS = 3;
const DIAMOND_DURATION_MONTHS = 6;
const MAX_CLOCK_SKEW_MS = 10 * 60 * 1000;

function addMonthsUtc(baseMs: number, months: number): string {
  const d = new Date(baseMs);
  const originalDay = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  if (d.getUTCDate() < originalDay) {
    d.setUTCDate(0);
  }
  return d.toISOString();
}

function json(data: unknown, status = 200, cacheControl = 'no-store'): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
    },
  });
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return bytes;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function verifyHmacSha256(canonical: string, signatureHex: string, secret: string): Promise<boolean> {
  const normalized = signatureHex.trim().toLowerCase().replace(/^sha256=/, '');
  if (!/^[a-f0-9]{64}$/.test(normalized)) return false;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(canonical));
  return timingSafeEqualBytes(new Uint8Array(sigBuf), hexToBytes(normalized));
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function parseTimestampMs(raw: string): number | null {
  const t = raw.trim();
  if (/^\d{10}$/.test(t)) return Number(t) * 1000;
  if (/^\d{13}$/.test(t)) return Number(t);
  const parsed = Date.parse(t);
  return Number.isFinite(parsed) ? parsed : null;
}

interface SessionRow {
  user_id: string;
  role: 'user' | 'admin';
  email: string;
  expires_at: number;
}

async function getSession(request: Request, db: D1Database): Promise<SessionRow | null> {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const row = await db
    .prepare('SELECT user_id, role, email, expires_at FROM sessions WHERE token_hash = ?')
    .bind(tokenHash)
    .first<SessionRow>();
  if (!row || Date.now() > row.expires_at) return null;
  return row;
}

export async function onRequest(context: { request: Request; env: Env }): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === '/api/health') {
    return json({ ok: true, brand: 'SERIESVERSE', runtime: 'cloudflare-pages' }, 200, 'public, max-age=15');
  }

  if (!env.DB) {
    return json(
      {
        error:
          'Cloudflare D1 binding (DB) is not configured yet. See CLOUDFLARE_MIGRATION.md for setup steps.',
      },
      503,
    );
  }

  // Public visible categories list
  if (path === '/api/categories' && request.method === 'GET') {
    const { results } = await env.DB.prepare(
      'SELECT * FROM categories WHERE visible = 1 ORDER BY sort_order ASC',
    ).all();
    return json({ categories: results }, 200, 'public, max-age=30, stale-while-revalidate=60');
  }

  // Public bilingual guidelines (Urdu & English)
  if (path === '/api/guidelines' && request.method === 'GET') {
    const row = await env.DB.prepare(
      "SELECT value_json FROM app_config WHERE key = 'guidelines'",
    ).first<{ value_json: string }>();
    return json(
      { guidelines: row ? JSON.parse(row.value_json) : null },
      200,
      'public, max-age=30, stale-while-revalidate=60',
    );
  }

  // Public dramas endpoint with optional filtering & limit/offset pagination
  if (path === '/api/dramas' && request.method === 'GET') {
    const placement = url.searchParams.get('placement');
    const category = url.searchParams.get('category');
    const limitParam = Number(url.searchParams.get('limit') || '0');
    const offsetParam = Math.max(0, Number(url.searchParams.get('offset') || '0') || 0);

    const conditions: string[] = [];
    const binds: unknown[] = [];
    if (placement) {
      conditions.push('placement = ?');
      binds.push(placement);
    }
    if (category) {
      conditions.push('category = ?');
      binds.push(category);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRow = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM dramas ${whereClause}`)
      .bind(...binds)
      .first<{ cnt: number }>();
    const total = Number(countRow?.cnt || 0);

    let sql = `SELECT * FROM dramas ${whereClause} ORDER BY sort_order ASC, created_at DESC`;
    const queryBinds = [...binds];
    if (Number.isFinite(limitParam) && limitParam > 0) {
      sql += ' LIMIT ? OFFSET ?';
      queryBinds.push(Math.min(200, Math.floor(limitParam)), Math.floor(offsetParam));
    }

    const { results } = await env.DB.prepare(sql).bind(...queryBinds).all();
    return json({ dramas: results, total }, 200, 'public, max-age=30, stale-while-revalidate=60');
  }

  // Strictly public settings (never returns private_whatsapp_groups)
  if (path === '/api/settings/public' && request.method === 'GET') {
    const [rows, catRes] = await Promise.all([
      env.DB.prepare(
        "SELECT key, value_json FROM app_config WHERE key IN ('site_settings', 'public_social_links', 'membership_settings')",
      ).all<{ key: string; value_json: string }>(),
      env.DB.prepare('SELECT * FROM categories WHERE visible = 1 ORDER BY sort_order ASC').all(),
    ]);

    const map = new Map(rows.results.map((r) => [r.key, JSON.parse(r.value_json) as Record<string, unknown>]));
    const membershipCfg = map.get('membership_settings') || {};
    const secretConfigured = Boolean((env.REWARDED_AD_WEBHOOK_SECRET || '').trim());

    return json({
      settings: map.get('site_settings') || { siteName: 'SERIESVERSE', tagline: 'Every Series, Every Story.' },
      socialLinks: map.get('public_social_links') || {
        whatsappUrl: '',
        whatsappEnabled: false,
        telegramUrl: '',
        telegramEnabled: false,
      },
      categories: catRes.results,
      providerStatus: {
        enrollmentEnabled: Boolean(membershipCfg.enrollmentEnabled ?? true),
        rewardedAdsEnabled: Boolean(membershipCfg.rewardedAdsEnabled ?? false),
        secretConfigured,
        readyForLiveRewards:
          Boolean(membershipCfg.enrollmentEnabled ?? true) &&
          Boolean(membershipCfg.rewardedAdsEnabled ?? false) &&
          secretConfigured,
        providerName: env.REWARDED_AD_PROVIDER_NAME || membershipCfg.providerName || '',
        providerAppId: env.REWARDED_AD_APP_ID || membershipCfg.providerAppId || '',
        providerUnitId: env.REWARDED_AD_UNIT_ID || membershipCfg.providerUnitId || '',
        goldenRequiredAds: GOLDEN_REQUIRED_ADS,
        diamondRequiredAds: DIAMOND_REQUIRED_ADS,
        goldenDurationMonths: GOLDEN_DURATION_MONTHS,
        diamondDurationMonths: DIAMOND_DURATION_MONTHS,
        unavailableMessage:
          membershipCfg.unavailableMessage ||
          'Live rewarded-ad verification is unavailable until REWARDED_AD_WEBHOOK_SECRET is configured.',
      },
    });
  }

  // Authorized private WhatsApp group links — server clock & tier check
  if (path === '/api/membership/groups' && request.method === 'GET') {
    const session = await getSession(request, env.DB);
    if (!session || session.role !== 'user') {
      return json({ error: 'Authentication required.' }, 401);
    }

    const user = await env.DB.prepare(
      'SELECT membership_tier, membership_expires_at FROM users WHERE id = ?',
    )
      .bind(session.user_id)
      .first<{ membership_tier: string; membership_expires_at: string | null }>();

    if (!user) return json({ error: 'Account not found.' }, 401);

    const expiresMs = user.membership_expires_at ? Date.parse(user.membership_expires_at) : NaN;
    const isActive =
      (user.membership_tier === 'golden' || user.membership_tier === 'diamond') &&
      Number.isFinite(expiresMs) &&
      Date.now() < expiresMs;

    if (!isActive) {
      return json({
        tier: 'free',
        isActive: false,
        goldenMoviesUrl: null,
        diamondMoviesUrl: null,
        appsDownloadUrl: null,
      });
    }

    const cfgRow = await env.DB.prepare(
      "SELECT value_json FROM app_config WHERE key = 'private_whatsapp_groups'",
    ).first<{ value_json: string }>();
    const groups = cfgRow ? (JSON.parse(cfgRow.value_json) as Record<string, unknown>) : {};

    if (user.membership_tier === 'golden') {
      return json({
        tier: 'golden',
        isActive: true,
        goldenMoviesUrl:
          groups.goldenMoviesEnabled && typeof groups.goldenMoviesUrl === 'string' && groups.goldenMoviesUrl
            ? groups.goldenMoviesUrl
            : null,
        diamondMoviesUrl: null,
        appsDownloadUrl: null,
      });
    }

    return json({
      tier: 'diamond',
      isActive: true,
      goldenMoviesUrl: null,
      diamondMoviesUrl:
        groups.diamondMoviesEnabled && typeof groups.diamondMoviesUrl === 'string' && groups.diamondMoviesUrl
          ? groups.diamondMoviesUrl
          : null,
      appsDownloadUrl:
        groups.appsDownloadEnabled && typeof groups.appsDownloadUrl === 'string' && groups.appsDownloadUrl
          ? groups.appsDownloadUrl
          : null,
    });
  }

  // Rewarded-ad SSV callback using Web Crypto HMAC-SHA256
  if (path === '/api/ads/rewarded/callback' && request.method === 'POST') {
    const secret = (env.REWARDED_AD_WEBHOOK_SECRET || '').trim();
    if (!secret) {
      return json({ error: 'Rewarded-ad verification webhook secret is not configured.' }, 503);
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const transactionId = typeof body.transactionId === 'string' ? body.transactionId.trim() : '';
    const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
    const timestamp =
      typeof body.timestamp === 'string' || typeof body.timestamp === 'number'
        ? String(body.timestamp).trim()
        : '';
    const signature = typeof body.signature === 'string' ? body.signature.trim() : '';
    const provider =
      typeof body.provider === 'string' && body.provider.trim()
        ? body.provider.trim()
        : env.REWARDED_AD_PROVIDER_NAME || 'configured-provider';

    if (!transactionId || !userId || !timestamp || !signature) {
      return json({ error: 'Missing required fields.' }, 400);
    }

    const tsMs = parseTimestampMs(timestamp);
    if (tsMs === null || Math.abs(Date.now() - tsMs) > MAX_CLOCK_SKEW_MS) {
      return json({ error: 'Callback timestamp expired or invalid.' }, 403);
    }

    const canonical = `${transactionId}:${userId}:${timestamp}:${provider}`;
    const valid = await verifyHmacSha256(canonical, signature, secret);
    if (!valid) {
      return json({ error: 'Invalid callback signature.' }, 403);
    }

    const existing = await env.DB.prepare(
      "SELECT id FROM reward_events WHERE transaction_id = ? AND status = 'verified'",
    )
      .bind(transactionId)
      .first();
    if (existing) {
      return json({ error: 'Duplicate transactionId detected.' }, 409);
    }

    const user = await env.DB.prepare(
      'SELECT id, email, membership_tier, verified_ad_count, lifetime_verified_ad_count, membership_expires_at FROM users WHERE id = ?',
    )
      .bind(userId)
      .first<{
        id: string;
        email: string;
        membership_tier: string;
        verified_ad_count: number;
        lifetime_verified_ad_count: number;
        membership_expires_at: string | null;
      }>();
    if (!user) return json({ error: 'User not found.' }, 404);

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const hasActivePaidTier =
      (user.membership_tier === 'golden' || user.membership_tier === 'diamond') &&
      Boolean(user.membership_expires_at && nowMs < Date.parse(user.membership_expires_at));
    const justExpired =
      (user.membership_tier === 'golden' || user.membership_tier === 'diamond') &&
      Boolean(user.membership_expires_at && nowMs >= Date.parse(user.membership_expires_at));

    // Never reuse old ads after expiry: reset cycle count to 0 before crediting new ad
    const baseCycleCount = justExpired ? 0 : user.verified_ad_count || 0;
    const newCount = baseCycleCount + 1;
    const newLifetime = (user.lifetime_verified_ad_count || user.verified_ad_count || 0) + 1;
    let nextTier = justExpired ? 'free' : user.membership_tier;
    let expiresAt = justExpired ? user.membership_expires_at : user.membership_expires_at;
    let activatedAt: string | null = null;

    if (newCount >= DIAMOND_REQUIRED_ADS && !(hasActivePaidTier && nextTier === 'diamond')) {
      nextTier = 'diamond';
      activatedAt = nowIso;
      expiresAt = addMonthsUtc(nowMs, DIAMOND_DURATION_MONTHS);
    } else if (
      newCount >= GOLDEN_REQUIRED_ADS &&
      newCount < DIAMOND_REQUIRED_ADS &&
      !hasActivePaidTier
    ) {
      nextTier = 'golden';
      activatedAt = nowIso;
      expiresAt = addMonthsUtc(nowMs, GOLDEN_DURATION_MONTHS);
    }

    await env.DB.prepare(
      `INSERT INTO reward_events
        (id, transaction_id, user_id, user_email, provider, status, reason, event_timestamp, received_at, ip_hint, result_tier_after, result_ad_count_after)
       VALUES (?, ?, ?, ?, ?, 'verified', NULL, ?, ?, ?, ?, ?)`,
    )
      .bind(
        `rew-${crypto.randomUUID()}`,
        transactionId,
        user.id,
        user.email,
        provider,
        new Date(tsMs).toISOString(),
        nowIso,
        request.headers.get('CF-Connecting-IP') || null,
        nextTier,
        newCount,
      )
      .run();

    await env.DB.prepare(
      `UPDATE users
       SET verified_ad_count = ?, lifetime_verified_ad_count = ?, membership_tier = ?,
           membership_activated_at = COALESCE(?, membership_activated_at),
           membership_expires_at = ?,
           removal_status = CASE WHEN ? IS NOT NULL THEN 'renewed' ELSE removal_status END
       WHERE id = ?`,
    )
      .bind(newCount, newLifetime, nextTier, activatedAt, expiresAt, justExpired ? nowIso : null, user.id)
      .run();

    return json({ verified: true, transactionId, verifiedAdCount: newCount, membershipTier: nextTier });
  }

  return json(
    {
      error:
        'Endpoint not implemented in the starter Pages Function adapter yet. Expand functions/api/[[route]].ts or deploy server.ts on a Node runtime (Cloud Run / Railway / Fly.io).',
    },
    501,
  );
}
