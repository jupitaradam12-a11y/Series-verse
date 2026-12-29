import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import multer from 'multer';
import type {
  AdminOverview,
  BulkUploadItemResult,
  CategoryItem,
  ChatMessage,
  Drama,
  GuidelineFaq,
  GuidelineSection,
  GuidelinesContent,
  HomeRowSection,
  MembershipTier,
  PosterAsset,
  RewardAdEvent,
  RewardEventStatus,
} from '../src/types.ts';
import {
  BUNDLED_POSTERS,
  IS_SERVERLESS,
  UPLOAD_DIR,
  appendAuditLog,
  computeAuthorizedGroupLinks,
  computePublicUser,
  defaultPosterStyleForCategory,
  ensureDirectories,
  generateSlug,
  getCategoriesWithCounts,
  getDb,
  groupsForPlan,
  hashPassword,
  queuePosterSave,
  readPosterFromExternal,
  safeEqualString,
  safeRemoveUnusedUploadedPoster,
  saveDb,
  syncExpiredMemberships,
  verifyPassword,
} from './store.ts';
import {
  DIAMOND_DURATION_MONTHS,
  DIAMOND_REQUIRED_ADS,
  GOLDEN_DURATION_MONTHS,
  GOLDEN_REQUIRED_ADS,
  addMonthsUtc,
  getMembershipProviderStatus,
  getRewardedAdWebhookSecret,
  verifyRewardWebhookSignature,
} from './rewardedAds.ts';
import {
  createSession,
  revokeSessionToken,
  verifySessionToken,
  type SessionEntry,
} from './sessions.ts';
import {
  buildB2ObjectKey,
  deletePosterFromB2,
  getB2StorageStatus,
  getSignedPosterUrl,
  isB2Configured,
  isPresignedUrl,
  isValidB2ObjectKey,
  uploadPosterToB2,
} from './b2Storage.ts';

ensureDirectories();

const PORT = Number(process.env.PORT || 3000);
function isNetlifyRuntime(): boolean {
  return process.env.NETLIFY === 'true';
}

function getBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token || null;
}

function getSessionFromReq(req: Request): SessionEntry | null {
  const token = getBearerToken(req);
  if (!token) return null;
  return verifySessionToken(token);
}

interface AuthedRequest extends Request {
  session?: SessionEntry;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const session = getSessionFromReq(req);
  if (!session) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  req.session = session;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  const session = getSessionFromReq(req);
  if (!session || session.role !== 'admin') {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  req.session = session;
  next();
}

function noStore(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  next();
}

function sanitizeWhatsappNumber(raw: unknown): { valid: boolean; value: string } {
  if (raw === undefined || raw === null) return { valid: true, value: '' };
  if (typeof raw !== 'string') return { valid: false, value: '' };
  const stripped = raw.trim().replace(/[\s\-().]/g, '');
  if (!stripped) return { valid: true, value: '' };
  if (!/^\+?\d{7,15}$/.test(stripped)) {
    return { valid: false, value: '' };
  }
  return { valid: true, value: stripped };
}

function sanitizeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function sanitizePosterUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/src/assets/images/') || trimmed.startsWith('/uploads/posters/')) {
    if (trimmed.includes('..')) return '';
    return trimmed;
  }
  return sanitizeHttpUrl(trimmed);
}

// Verify file magic bytes for poster image uploads (AVIF, WebP, JPEG, PNG — strictly no video!)
function detectImageExtension(buffer: Buffer): '.jpg' | '.png' | '.webp' | '.avif' | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return '.jpg';
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return '.png';
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return '.webp';
  }
  if (
    buffer.subarray(4, 8).toString('ascii') === 'ftyp' &&
    ['avif', 'avis'].includes(buffer.subarray(8, 12).toString('ascii'))
  ) {
    return '.avif';
  }
  return null;
}

const posterFileFilter: multer.Options['fileFilter'] = (_req, file, cb) => {
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
  if (!allowed.includes(file.mimetype)) {
    cb(new Error('Only AVIF, WebP, JPG, and PNG poster images are allowed. Video uploads are disabled.'));
    return;
  }
  cb(null, true);
};

const uploadSinglePoster = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: posterFileFilter,
});

// Allows uploading up to 60 optimized poster images in a single batch
const uploadBulkPosters = multer({
  storage: multer.memoryStorage(),
  limits: { files: 60, fileSize: 10 * 1024 * 1024 },
  fileFilter: posterFileFilter,
});

const VALID_ROWS: HomeRowSection[] = ['trending', 'latest', 'popular', 'recommended', 'mixed'];

function normalizeSlugToken(val: unknown): string {
  if (typeof val !== 'string') return '';
  return generateSlug(val);
}

function isValidCategorySlug(db: ReturnType<typeof getDb>, val: unknown): val is string {
  const slug = normalizeSlugToken(val);
  if (!slug) return false;
  return db.categories.some((c) => c.slug === slug);
}

function isValidPlacementSlug(db: ReturnType<typeof getDb>, val: unknown): val is string {
  const slug = normalizeSlugToken(val);
  if (!slug) return false;
  return slug === 'home' || db.categories.some((c) => c.slug === slug);
}

function isValidRowSection(val: unknown): val is HomeRowSection {
  return typeof val === 'string' && VALID_ROWS.includes(val as HomeRowSection);
}

function sanitizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(trimmed) ? trimmed : fallback;
}

function sanitizeGuidelinesSections(raw: unknown): GuidelineSection[] | null {
  if (!Array.isArray(raw)) return null;
  const clean: GuidelineSection[] = [];
  raw.slice(0, 20).forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 140) : '';
    const body = typeof obj.body === 'string' ? obj.body.trim().slice(0, 1200) : '';
    const code = typeof obj.code === 'string' && obj.code.trim() ? obj.code.trim().slice(0, 6) : String.fromCharCode(65 + idx);
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 40) : `sec-${idx}-${Date.now()}`;
    const bullets = Array.isArray(obj.bullets)
      ? obj.bullets
          .map((b) => (typeof b === 'string' ? b.trim().slice(0, 400) : ''))
          .filter(Boolean)
          .slice(0, 20)
      : [];
    if (title || body) {
      clean.push({ id, code, title, body, bullets });
    }
  });
  return clean;
}

function sanitizeGuidelinesFaqs(raw: unknown): GuidelineFaq[] | null {
  if (!Array.isArray(raw)) return null;
  const clean: GuidelineFaq[] = [];
  raw.slice(0, 40).forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const question = typeof obj.question === 'string' ? obj.question.trim().slice(0, 300) : '';
    const answer = typeof obj.answer === 'string' ? obj.answer.trim().slice(0, 1000) : '';
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 40) : `faq-${idx}-${Date.now()}`;
    if (question && answer) {
      clean.push({ id, question, answer });
    }
  });
  return clean;
}

function getEnvAdminCredentials(): { email: string; password: string } | null {
  const password = (process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSCODE || '').trim();
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (!password) return null;
  return { email, password };
}

function getAppBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured.startsWith('http')) return configured.replace(/\/$/, '');
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function sortDramas(list: Drama[]): Drama[] {
  return [...list].sort((a, b) => {
    const orderDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

function saveValidatedPosterBuffer(buffer: Buffer): { url: string; filename: string } | null {
  const ext = detectImageExtension(buffer);
  if (!ext) return null;
  const filename = `poster_${Date.now()}_${crypto.randomBytes(5).toString('hex')}${ext}`;
  const targetPath = path.resolve(UPLOAD_DIR, filename);
  if (!targetPath.startsWith(UPLOAD_DIR + path.sep)) return null;
  try {
    ensureDirectories();
    fs.writeFileSync(targetPath, buffer);
  } catch (err) {
    if (!IS_SERVERLESS) throw err;
  }
  queuePosterSave(filename, buffer);
  return { url: `/uploads/posters/${filename}`, filename };
}

function mimeTypeForPosterFilename(filename: string): string {
  if (filename.endsWith('.png')) return 'image/png';
  if (filename.endsWith('.webp')) return 'image/webp';
  if (filename.endsWith('.avif')) return 'image/avif';
  return 'image/jpeg';
}

function contentHashSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function respondB2NotConfigured(res: Response): void {
  const status = getB2StorageStatus();
  res.status(503).json({
    error: status.message,
    code: 'B2_NOT_CONFIGURED',
    missingVars: status.missingVars,
  });
}

async function cleanupUnusedB2Object(db: ReturnType<typeof getDb>, key?: string | null): Promise<void> {
  if (!key || !isValidB2ObjectKey(key) || !isB2Configured()) return;
  const stillReferenced = db.dramas.some(
    (d) => d.storageKey === key || d.thumbnailKey === key,
  );
  if (stillReferenced) return;
  try {
    await deletePosterFromB2(key);
  } catch (err) {
    console.warn(`Unable to delete unused B2 object ${key}:`, err);
  }
}

/**
 * Returns a shallow clone of a Drama with fresh short-lived signed GET URLs generated
 * dynamically on the server for private Backblaze B2 objects.
 * Never mutates the stored DB record and never saves temporary signed URLs to the DB.
 */
async function hydrateDramaMedia(drama: Drama): Promise<Drama> {
  if (drama.storageProvider !== 'b2' || !isValidB2ObjectKey(drama.storageKey)) {
    return drama;
  }
  if (!isB2Configured()) {
    return {
      ...drama,
      posterUrl: isPresignedUrl(drama.posterUrl) ? '' : drama.posterUrl,
      thumbnailUrl: isPresignedUrl(drama.thumbnailUrl) ? undefined : drama.thumbnailUrl,
    };
  }
  try {
    const posterUrl = await getSignedPosterUrl(drama.storageKey);
    const thumbnailUrl = isValidB2ObjectKey(drama.thumbnailKey)
      ? await getSignedPosterUrl(drama.thumbnailKey)
      : undefined;
    return {
      ...drama,
      posterUrl,
      thumbnailUrl,
    };
  } catch (err) {
    console.warn(`Unable to sign Backblaze B2 poster URL for ${drama.id}:`, err);
    return {
      ...drama,
      posterUrl: '',
      thumbnailUrl: undefined,
    };
  }
}

async function hydrateDramasMedia(list: Drama[]): Promise<Drama[]> {
  return Promise.all(list.map((d) => hydrateDramaMedia(d)));
}

function logRewardEvent(
  status: RewardEventStatus,
  fields: {
    transactionId: string;
    userId: string;
    userEmail: string;
    provider: string;
    reason: string | null;
    eventTimestamp: string;
    ipHint: string | null;
    resultTierAfter: MembershipTier | null;
    resultAdCountAfter: number | null;
  },
): RewardAdEvent {
  const db = getDb();
  const event: RewardAdEvent = {
    id: `rew-${crypto.randomUUID()}`,
    transactionId: fields.transactionId,
    userId: fields.userId,
    userEmail: fields.userEmail,
    provider: fields.provider,
    status,
    reason: fields.reason,
    eventTimestamp: fields.eventTimestamp,
    receivedAt: new Date().toISOString(),
    ipHint: fields.ipHint,
    resultTierAfter: fields.resultTierAfter,
    resultAdCountAfter: fields.resultAdCountAfter,
  };
  db.rewardEvents.unshift(event);
  if (db.rewardEvents.length > 2000) {
    db.rewardEvents = db.rewardEvents.slice(0, 2000);
  }
  return event;
}

function getClientIpHint(req: Request): string | null {
  const forwarded = req.headers['x-forwarded-for'];
  const raw = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.socket.remoteAddress || '';
  if (!raw) return null;
  return raw.slice(0, 48);
}

export interface CreateApiAppOptions {
  /** Mount the catch-all /api 404 handler. Defaults to true. */
  includeApiFallback?: boolean;
}

export function createApiApp(options: CreateApiAppOptions = {}): express.Express {
  const { includeApiFallback = true } = options;
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Apply strict no-store cache control to all sensitive/authenticated API namespaces
  app.use(['/api/auth', '/api/membership', '/api/ads', '/api/admin', '/api/chat'], noStore);

  // Serve uploaded poster images strictly confined to UPLOAD_DIR (with external Blob fallback on serverless)
  app.get('/uploads/posters/:filename', async (req, res) => {
    const rawName = path.basename(req.params.filename || '');
    if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp|avif)$/.test(rawName)) {
      res.status(400).json({ error: 'Invalid poster filename.' });
      return;
    }
    const resolved = path.resolve(UPLOAD_DIR, rawName);
    if (resolved.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.sendFile(resolved);
      return;
    }
    const externalBuffer = await readPosterFromExternal(rawName);
    if (externalBuffer) {
      res.setHeader('Content-Type', mimeTypeForPosterFilename(rawName));
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.send(externalBuffer);
      return;
    }
    res.status(404).json({ error: 'Poster image not found.' });
  });

  // SEO Endpoints
  app.get('/robots.txt', (req, res) => {
    const base = getAppBaseUrl(req);
    res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nSitemap: ${base}/sitemap.xml\n`);
  });

  app.get('/sitemap.xml', (req, res) => {
    const base = getAppBaseUrl(req);
    const db = getDb();
    const visibleCategories = getCategoriesWithCounts(db, false);
    const urls = [
      '/',
      '/watch-earn',
      '/membership',
      '/guidelines',
      '/about',
      '/contact',
      '/chat',
      ...visibleCategories.map((c) => `/${c.slug}`),
      ...db.dramas.map((d) => `/series/${d.slug}`),
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u) => `  <url><loc>${base}${u}</loc><changefreq>weekly</changefreq></url>`)
      .join('\n')}\n</urlset>`;
    res.type('application/xml').send(xml);
  });

  // ---------------- PUBLIC ROUTES ----------------

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, brand: 'SERIESVERSE' });
  });

  // Public categories list (visible sorted categories with counts)
  app.get('/api/categories', (_req, res) => {
    const db = getDb();
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.json({ categories: getCategoriesWithCounts(db, false) });
  });

  // Public bilingual guidelines (Urdu & English)
  app.get('/api/guidelines', (_req, res) => {
    const db = getDb();
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.json({ guidelines: db.guidelines });
  });

  // Public settings: STRICTLY excludes privateWhatsAppGroups URLs
  app.get('/api/settings/public', (_req, res) => {
    const db = getDb();
    const publicSocialLinks = {
      whatsappUrl: db.socialLinks.whatsappEnabled ? db.socialLinks.whatsappUrl : '',
      whatsappEnabled: db.socialLinks.whatsappEnabled && Boolean(db.socialLinks.whatsappUrl),
      telegramUrl: db.socialLinks.telegramEnabled ? db.socialLinks.telegramUrl : '',
      telegramEnabled: db.socialLinks.telegramEnabled && Boolean(db.socialLinks.telegramUrl),
      updatedAt: db.socialLinks.updatedAt,
    };
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      settings: db.siteSettings,
      socialLinks: publicSocialLinks,
      providerStatus: getMembershipProviderStatus(db.membershipSettings),
      categories: getCategoriesWithCounts(db, false),
    });
  });

  app.get('/api/dramas', async (req, res) => {
    const db = getDb();
    let list = [...db.dramas];
    const placement = req.query.placement;
    const category = req.query.category;
    const rowSection = req.query.rowSection;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const featured = req.query.featured === 'true';
    const trending = req.query.trending === 'true';
    const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : NaN;
    const offsetRaw = typeof req.query.offset === 'string' ? Number(req.query.offset) : 0;

    if (typeof placement === 'string' && placement.trim()) {
      const pSlug = normalizeSlugToken(placement);
      list = list.filter((d) => d.placement === pSlug);
    }
    if (typeof category === 'string' && category.trim()) {
      const cSlug = normalizeSlugToken(category);
      list = list.filter((d) => d.category === cSlug);
    }
    if (typeof rowSection === 'string' && isValidRowSection(rowSection)) {
      list = list.filter((d) => d.rowSection === rowSection);
    }
    if (featured) list = list.filter((d) => d.featured);
    if (trending) list = list.filter((d) => d.trending);
    if (search) {
      list = list.filter(
        (d) =>
          (d.title && d.title.toLowerCase().includes(search)) ||
          (d.description && d.description.toLowerCase().includes(search)) ||
          (d.language && d.language.toLowerCase().includes(search)) ||
          d.category.toLowerCase().includes(search) ||
          d.placement.toLowerCase().includes(search),
      );
    }

    const sorted = sortDramas(list);
    const total = sorted.length;
    const safeOffset = Number.isFinite(offsetRaw) && offsetRaw >= 0 ? Math.floor(offsetRaw) : 0;
    const paged =
      Number.isFinite(limitRaw) && limitRaw > 0
        ? sorted.slice(safeOffset, safeOffset + Math.min(200, Math.floor(limitRaw)))
        : safeOffset > 0
          ? sorted.slice(safeOffset)
          : sorted;

    const hydrated = await hydrateDramasMedia(paged);
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.json({ dramas: hydrated, total });
  });

  app.get('/api/dramas/:slugOrId', async (req, res) => {
    const db = getDb();
    const target = req.params.slugOrId;
    const drama = db.dramas.find((d) => d.slug === target || d.id === target);
    if (!drama) {
      res.status(404).json({ error: 'Series entry not found.' });
      return;
    }
    const related = sortDramas(
      db.dramas.filter(
        (d) => d.id !== drama.id && (d.category === drama.category || d.placement === drama.placement),
      ),
    ).slice(0, 12);
    const [hydratedDrama, hydratedRelated] = await Promise.all([
      hydrateDramaMedia(drama),
      hydrateDramasMedia(related),
    ]);
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.json({ drama: hydratedDrama, related: hydratedRelated });
  });

  // ---------------- USER AUTH ROUTES ----------------

  app.post('/api/auth/register', async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 120) : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const waCheck = sanitizeWhatsappNumber(req.body?.whatsappNumber);

    if (!name || name.length < 2) {
      res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!waCheck.valid) {
      res.status(400).json({
        error: 'Enter a valid WhatsApp number with country code (7–15 digits, e.g. +923001234567).',
      });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }

    const db = getDb();
    if (db.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = await hashPassword(password);
    const now = new Date().toISOString();
    const newUser = {
      id: `usr-${crypto.randomUUID()}`,
      name,
      email,
      whatsappNumber: waCheck.value,
      passwordHash,
      role: 'user' as const,
      membershipTier: 'free' as const,
      verifiedAdCount: 0,
      lifetimeVerifiedAdCount: 0,
      membershipActivatedAt: null,
      membershipExpiresAt: null,
      lastExpiredPlan: null,
      removalStatus: 'none' as const,
      removedAt: null,
      removedBy: null,
      renewedAt: null,
      createdAt: now,
    };

    db.users.unshift(newUser);
    saveDb(db);

    const token = createSession(newUser.id, 'user', newUser.email);
    res.status(201).json({ token, user: computePublicUser(newUser) });
  });

  app.post('/api/auth/login', async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const db = getDb();
    syncExpiredMemberships(db);
    const user = db.users.find((u) => u.email === email);
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = createSession(user.id, user.role, user.email);
    res.json({ token, user: computePublicUser(user) });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const session = req.session!;
    if (session.role === 'admin') {
      res.json({
        user: {
          id: 'admin',
          name: 'Administrator',
          email: session.email,
          whatsappNumber: '',
          role: 'admin',
          membershipTier: 'free' as const,
          isActiveMember: false,
          isExpired: false,
          verifiedAdCount: 0,
          lifetimeVerifiedAdCount: 0,
          goldenProgress: 0,
          diamondProgress: 0,
          membershipActivatedAt: null,
          membershipExpiresAt: null,
          lastExpiredPlan: null,
          removalStatus: 'none' as const,
          removedAt: null,
          removedBy: null,
          renewedAt: null,
          createdAt: new Date().toISOString(),
        },
      });
      return;
    }
    const db = getDb();
    const nowMs = Date.now();
    syncExpiredMemberships(db, nowMs);
    const user = db.users.find((u) => u.id === session.userId);
    if (!user) {
      res.status(401).json({ error: 'Session expired.' });
      return;
    }
    res.json({ user: computePublicUser(user, nowMs) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = getBearerToken(req);
    if (token) revokeSessionToken(token);
    res.json({ ok: true });
  });

  // ---------------- FREE REWARDED-AD MEMBERSHIP ROUTES ----------------

  app.get('/api/membership/status', requireAuth, (req: AuthedRequest, res) => {
    const session = req.session!;
    const db = getDb();
    const nowMs = Date.now();
    syncExpiredMemberships(db, nowMs);
    const serverTime = new Date(nowMs).toISOString();
    const providerStatus = getMembershipProviderStatus(db.membershipSettings);

    if (session.role === 'admin') {
      res.json({
        user: {
          id: 'admin',
          name: 'Administrator',
          email: session.email,
          whatsappNumber: '',
          role: 'admin',
          membershipTier: 'free' as const,
          isActiveMember: false,
          isExpired: false,
          verifiedAdCount: 0,
          lifetimeVerifiedAdCount: 0,
          goldenProgress: 0,
          diamondProgress: 0,
          membershipActivatedAt: null,
          membershipExpiresAt: null,
          lastExpiredPlan: null,
          removalStatus: 'none' as const,
          removedAt: null,
          removedBy: null,
          renewedAt: null,
          createdAt: serverTime,
        },
        serverTime,
        providerStatus,
        recentEvents: [],
      });
      return;
    }

    const user = db.users.find((u) => u.id === session.userId);
    if (!user) {
      res.status(401).json({ error: 'Account not found.' });
      return;
    }

    const recentEvents = db.rewardEvents
      .filter((ev) => ev.userId === user.id && ev.status === 'verified')
      .slice(0, 25);

    res.json({
      user: computePublicUser(user, nowMs),
      serverTime,
      providerStatus,
      recentEvents,
    });
  });

  // Allow members to register or update their WhatsApp number for group verification & expiry tracking
  app.put('/api/membership/whatsapp-number', requireAuth, (req: AuthedRequest, res) => {
    const session = req.session!;
    if (session.role === 'admin') {
      res.status(400).json({ error: 'Use a member account to register a WhatsApp number.' });
      return;
    }
    const waCheck = sanitizeWhatsappNumber(req.body?.whatsappNumber);
    if (!waCheck.valid || !waCheck.value) {
      res.status(400).json({
        error: 'Enter a valid WhatsApp number with country code (7–15 digits, e.g. +923001234567).',
      });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === session.userId);
    if (!user) {
      res.status(401).json({ error: 'Account not found.' });
      return;
    }
    user.whatsappNumber = waCheck.value;
    // Keep any pending removal record synchronized so admin sees the latest registered number
    for (const h of db.membershipHistory) {
      if (h.userId === user.id && h.removalStatus === 'remove_pending') {
        h.whatsappNumber = waCheck.value;
      }
    }
    saveDb(db);
    res.json({ user: computePublicUser(user) });
  });

  // Strictly enforces tier & expiry on the backend clock before returning ANY private WhatsApp URL
  app.get('/api/membership/groups', requireAuth, (req: AuthedRequest, res) => {
    const session = req.session!;
    if (session.role === 'admin') {
      res.status(403).json({ error: 'Use a member account to access member group links.' });
      return;
    }
    const db = getDb();
    const nowMs = Date.now();
    syncExpiredMemberships(db, nowMs);
    const user = db.users.find((u) => u.id === session.userId);
    if (!user) {
      res.status(401).json({ error: 'Account not found.' });
      return;
    }

    const links = computeAuthorizedGroupLinks(user, db.privateWhatsAppGroups, nowMs);
    res.json(links);
  });

  // Server-Side Verification (SSV) webhook callback for genuine rewarded ad providers
  // Zero client-side increment endpoint exists; rewards are credited ONLY via verified HMAC-SHA256 callback
  app.post('/api/ads/rewarded/callback', (req, res) => {
    const db = getDb();
    const providerStatus = getMembershipProviderStatus(db.membershipSettings);

    if (!providerStatus.readyForLiveRewards) {
      res.status(503).json({
        error:
          !providerStatus.secretConfigured
            ? 'Rewarded-ad verification webhook secret is not configured.'
            : !providerStatus.enrollmentEnabled
              ? 'Membership enrollment is temporarily disabled by an administrator.'
              : 'Rewarded-ad verification is currently disabled.',
      });
      return;
    }

    const secret = getRewardedAdWebhookSecret();
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const transactionId =
      typeof body.transactionId === 'string' ? body.transactionId.trim().slice(0, 128) : '';
    const userId = typeof body.userId === 'string' ? body.userId.trim().slice(0, 128) : '';
    const timestamp =
      typeof body.timestamp === 'string' || typeof body.timestamp === 'number'
        ? String(body.timestamp).trim().slice(0, 64)
        : '';
    const signature = typeof body.signature === 'string' ? body.signature.trim() : '';
    const provider =
      typeof body.provider === 'string' && body.provider.trim()
        ? body.provider.trim().slice(0, 64)
        : providerStatus.providerName || 'configured-provider';

    const ipHint = getClientIpHint(req);

    if (!transactionId || !userId || !timestamp || !signature) {
      res.status(400).json({ error: 'Missing required fields: transactionId, userId, timestamp, signature.' });
      return;
    }

    const user = db.users.find((u) => u.id === userId);
    const verification = verifyRewardWebhookSignature(
      { transactionId, userId, timestamp, provider },
      signature,
      secret,
      Date.now(),
    );

    if (!verification.valid) {
      const evStatus: RewardEventStatus =
        verification.failure === 'expired_timestamp' ? 'expired_timestamp' : 'invalid_signature';
      logRewardEvent(evStatus, {
        transactionId,
        userId,
        userEmail: user?.email || 'unknown',
        provider,
        reason:
          verification.failure === 'expired_timestamp'
            ? 'Callback timestamp outside allowed ±10 minute replay window.'
            : verification.failure === 'invalid_timestamp'
              ? 'Malformed callback timestamp.'
              : 'HMAC-SHA256 signature verification failed.',
        eventTimestamp: verification.eventTimestampIso || timestamp,
        ipHint,
        resultTierAfter: user?.membershipTier || null,
        resultAdCountAfter: user?.verifiedAdCount ?? null,
      });
      saveDb(db);
      res.status(403).json({
        error:
          verification.failure === 'expired_timestamp'
            ? 'Reward callback timestamp is expired or invalid.'
            : 'Invalid rewarded-ad callback signature.',
      });
      return;
    }

    if (!user) {
      logRewardEvent('rejected', {
        transactionId,
        userId,
        userEmail: 'unknown',
        provider,
        reason: 'Target user account does not exist.',
        eventTimestamp: verification.eventTimestampIso!,
        ipHint,
        resultTierAfter: null,
        resultAdCountAfter: null,
      });
      saveDb(db);
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    if (db.processedAdTxnIds.includes(transactionId)) {
      logRewardEvent('duplicate', {
        transactionId,
        userId: user.id,
        userEmail: user.email,
        provider,
        reason: 'Duplicate transactionId blocked to prevent replay credit.',
        eventTimestamp: verification.eventTimestampIso!,
        ipHint,
        resultTierAfter: user.membershipTier,
        resultAdCountAfter: user.verifiedAdCount,
      });
      saveDb(db);
      res.status(409).json({ error: 'Duplicate transactionId detected and rejected.' });
      return;
    }

    // Genuine verified reward — sync any expired membership first so old ads are never reused!
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    syncExpiredMemberships(db, nowMs);
    const prevState = computePublicUser(user, nowMs);
    const prevTier: MembershipTier = prevState.membershipTier;

    user.verifiedAdCount = (user.verifiedAdCount || 0) + 1;
    user.lifetimeVerifiedAdCount = (user.lifetimeVerifiedAdCount || 0) + 1;
    db.processedAdTxnIds.push(transactionId);

    const goldenExpiresIso = addMonthsUtc(nowMs, GOLDEN_DURATION_MONTHS);
    const diamondExpiresIso = addMonthsUtc(nowMs, DIAMOND_DURATION_MONTHS);
    let activatedTier: MembershipTier | null = null;
    let wasRenewal = false;

    const finalizeRenewalIfApplicable = (targetTier: 'golden' | 'diamond', expiresIso: string) => {
      const isRenewal =
        !prevState.isActiveMember &&
        (user.removalStatus === 'remove_pending' ||
          user.removalStatus === 'removed' ||
          user.lastExpiredPlan !== null);
      if (!isRenewal) return false;
      const latestOpenHistory = db.membershipHistory.find(
        (h) => h.userId === user.id && h.removalStatus !== 'renewed',
      );
      if (latestOpenHistory) {
        latestOpenHistory.removalStatus = 'renewed';
        latestOpenHistory.renewedAt = nowIso;
        latestOpenHistory.renewedIntoPlan = targetTier;
        latestOpenHistory.renewedExpiresAt = expiresIso;
      }
      user.removalStatus = 'renewed';
      user.renewedAt = nowIso;
      return true;
    };

    // Milestone 1: 15 newly verified ads -> GOLDEN PLAN (3 months) if currently free/expired
    if (user.verifiedAdCount >= GOLDEN_REQUIRED_ADS && user.verifiedAdCount < DIAMOND_REQUIRED_ADS) {
      if (!prevState.isActiveMember) {
        wasRenewal = finalizeRenewalIfApplicable('golden', goldenExpiresIso);
        user.membershipTier = 'golden';
        user.membershipActivatedAt = nowIso;
        user.membershipExpiresAt = goldenExpiresIso;
        activatedTier = 'golden';
        appendAuditLog(db, {
          action: wasRenewal ? 'membership_renewed' : 'auto_activate_golden',
          targetUserId: user.id,
          targetUserEmail: user.email,
          actor: `ssv:${provider}`,
          reason: wasRenewal
            ? `Renewed GOLDEN (3 months) after ${user.verifiedAdCount}/${GOLDEN_REQUIRED_ADS} newly verified ads. Previous plan: ${user.lastExpiredPlan || prevTier}.`
            : `Reached ${user.verifiedAdCount}/${GOLDEN_REQUIRED_ADS} verified rewarded ads (3-month Golden).`,
          previousTier: wasRenewal ? user.lastExpiredPlan || prevTier : prevTier,
          newTier: 'golden',
        });
      }
    }

    // Milestone 2: 25 verified ads -> DIAMOND PLAN (6 months) — direct entry or active Golden upgrade
    if (user.verifiedAdCount >= DIAMOND_REQUIRED_ADS) {
      const currentIsActiveDiamond =
        prevState.isActiveMember && prevState.membershipTier === 'diamond';
      if (!currentIsActiveDiamond) {
        wasRenewal = finalizeRenewalIfApplicable('diamond', diamondExpiresIso);
        user.membershipTier = 'diamond';
        user.membershipActivatedAt = nowIso;
        user.membershipExpiresAt = diamondExpiresIso;
        activatedTier = 'diamond';
        appendAuditLog(db, {
          action: wasRenewal ? 'membership_renewed' : 'auto_activate_diamond',
          targetUserId: user.id,
          targetUserEmail: user.email,
          actor: `ssv:${provider}`,
          reason: wasRenewal
            ? `Renewed DIAMOND (6 months) after ${user.verifiedAdCount}/${DIAMOND_REQUIRED_ADS} newly verified ads. Previous plan: ${user.lastExpiredPlan || prevTier}.`
            : `Reached ${user.verifiedAdCount}/${DIAMOND_REQUIRED_ADS} verified rewarded ads (6-month Diamond).`,
          previousTier: wasRenewal ? user.lastExpiredPlan || prevTier : prevTier,
          newTier: 'diamond',
        });
      }
    }

    const updatedPub = computePublicUser(user, nowMs);
    logRewardEvent('verified', {
      transactionId,
      userId: user.id,
      userEmail: user.email,
      provider,
      reason: activatedTier
        ? `Verified reward ${wasRenewal ? 'renewed' : 'triggered'} ${activatedTier} (${activatedTier === 'diamond' ? `${DIAMOND_DURATION_MONTHS}-month` : `${GOLDEN_DURATION_MONTHS}-month`}) membership.`
        : null,
      eventTimestamp: verification.eventTimestampIso!,
      ipHint,
      resultTierAfter: updatedPub.membershipTier,
      resultAdCountAfter: updatedPub.verifiedAdCount,
    });
    saveDb(db);

    res.status(200).json({
      verified: true,
      transactionId,
      activatedTier,
      renewed: wasRenewal,
      user: updatedPub,
    });
  });

  // ---------------- USER CHAT ROUTES ----------------

  app.get('/api/chat/my', requireAuth, (req: AuthedRequest, res) => {
    const session = req.session!;
    const db = getDb();
    const thread = db.chatThreads.find((t) => t.userId === session.userId) || null;
    if (!thread) {
      res.json({ thread: null, messages: [] });
      return;
    }
    if (thread.unreadForUser > 0) {
      thread.unreadForUser = 0;
      saveDb(db);
    }
    const messages = db.chatMessages
      .filter((m) => m.threadId === thread.id)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    res.json({ thread, messages });
  });

  app.post('/api/chat/my', requireAuth, (req: AuthedRequest, res) => {
    const session = req.session!;
    if (session.role === 'admin') {
      res.status(400).json({ error: 'Administrators reply from the Admin Dashboard chat inbox.' });
      return;
    }
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 1000) : '';
    const dramaRequestTitle =
      typeof req.body?.dramaRequestTitle === 'string' && req.body.dramaRequestTitle.trim()
        ? req.body.dramaRequestTitle.trim().slice(0, 120)
        : null;

    if (!text && !dramaRequestTitle) {
      res.status(400).json({ error: 'Please type a message or enter a series title request.' });
      return;
    }

    const db = getDb();
    const user = db.users.find((u) => u.id === session.userId);
    if (!user) {
      res.status(401).json({ error: 'Account not found.' });
      return;
    }

    const now = new Date().toISOString();
    let thread = db.chatThreads.find((t) => t.userId === user.id);
    if (!thread) {
      thread = {
        id: `thr-${crypto.randomUUID()}`,
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        lastMessage: text || `Series Request: ${dramaRequestTitle}`,
        lastMessageAt: now,
        unreadForAdmin: 1,
        unreadForUser: 0,
        status: 'open',
      };
      db.chatThreads.unshift(thread);
    } else {
      thread.lastMessage = text || `Series Request: ${dramaRequestTitle}`;
      thread.lastMessageAt = now;
      thread.unreadForAdmin += 1;
      thread.status = 'open';
    }

    const msg: ChatMessage = {
      id: `msg-${crypto.randomUUID()}`,
      threadId: thread.id,
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      senderRole: 'user',
      text: text || `Requesting series: ${dramaRequestTitle}`,
      dramaRequestTitle,
      status: 'sent',
      createdAt: now,
    };
    db.chatMessages.push(msg);
    saveDb(db);

    res.status(201).json({ thread, message: msg });
  });

  // ---------------- ADMIN AUTH ROUTES ----------------

  app.get('/api/admin/auth/status', (_req, res) => {
    const db = getDb();
    const envCreds = getEnvAdminCredentials();
    const claimed = Boolean(db.adminPasswordHash);
    const claimDisabled = Boolean(envCreds) || claimed || isNetlifyRuntime();
    res.json({
      configured: Boolean(envCreds) || claimed,
      envCredsActive: Boolean(envCreds),
      envEmailRequired: Boolean(envCreds?.email),
      claimed,
      claimDisabled,
      isServerless: IS_SERVERLESS || isNetlifyRuntime(),
    });
  });

  // First-run setup route — permanently disabled once claimed, when ADMIN_PASSWORD env is configured, or on Netlify
  app.post('/api/admin/auth/claim', async (req, res) => {
    if (getEnvAdminCredentials()) {
      res.status(403).json({ error: 'Admin credentials are managed via server environment variables.' });
      return;
    }
    if (isNetlifyRuntime()) {
      res.status(403).json({
        error:
          'First-run browser setup is disabled on Netlify. Set ADMIN_EMAIL and ADMIN_PASSWORD in Netlify Site Configuration → Environment variables and redeploy.',
      });
      return;
    }
    const db = getDb();
    if (db.adminPasswordHash) {
      res.status(403).json({ error: 'Admin access has already been claimed. Please sign in.' });
      return;
    }
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 120) : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Enter a valid administrator email.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Admin password must be at least 8 characters.' });
      return;
    }

    db.adminPasswordHash = await hashPassword(password);
    db.adminEmail = email;
    db.adminClaimedAt = new Date().toISOString();
    saveDb(db);

    const token = createSession('admin', 'admin', email);
    res.status(201).json({ token, admin: { email, role: 'admin' } });
  });

  app.post('/api/admin/auth/login', async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!password) {
      res.status(400).json({ error: 'Admin password is required.' });
      return;
    }

    const envCreds = getEnvAdminCredentials();
    const db = getDb();

    if (envCreds) {
      if (envCreds.email && !safeEqualString(email, envCreds.email)) {
        res.status(401).json({ error: 'Invalid administrator email or password.' });
        return;
      }
      if (!safeEqualString(password, envCreds.password)) {
        res.status(401).json({ error: 'Invalid administrator email or password.' });
        return;
      }
      const adminEmail = envCreds.email || email || db.adminEmail || 'admin@seriesverse.local';
      const token = createSession('admin', 'admin', adminEmail);
      res.json({ token, admin: { email: adminEmail, role: 'admin' } });
      return;
    }

    if (isNetlifyRuntime()) {
      res.status(503).json({
        error:
          'ADMIN_PASSWORD is not configured in Netlify Environment Variables. Add ADMIN_EMAIL and ADMIN_PASSWORD in Netlify Site Configuration and trigger a redeploy.',
      });
      return;
    }

    if (!db.adminPasswordHash) {
      res.status(403).json({ error: 'No administrator credentials configured yet. Complete initial setup.' });
      return;
    }
    if (db.adminEmail && email && !safeEqualString(email, db.adminEmail.toLowerCase())) {
      res.status(401).json({ error: 'Invalid administrator email or password.' });
      return;
    }

    const matches = await verifyPassword(password, db.adminPasswordHash);
    if (!matches) {
      res.status(401).json({ error: 'Invalid administrator email or password.' });
      return;
    }

    const adminEmail = db.adminEmail || email || 'admin@seriesverse.local';
    const token = createSession('admin', 'admin', adminEmail);
    res.json({ token, admin: { email: adminEmail, role: 'admin' } });
  });

  // ---------------- PROTECTED ADMIN ROUTES ----------------

  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const db = getDb();
    const nowMs = Date.now();
    syncExpiredMemberships(db, nowMs);
    const categoryCounts: Record<string, number> = {};
    const placementCounts: Record<string, number> = { home: 0 };

    for (const c of db.categories) {
      categoryCounts[c.slug] = 0;
      placementCounts[c.slug] = 0;
    }

    for (const d of db.dramas) {
      categoryCounts[d.category] = (categoryCounts[d.category] || 0) + 1;
      placementCounts[d.placement] = (placementCounts[d.placement] || 0) + 1;
    }

    let goldenMembers = 0;
    let diamondMembers = 0;
    for (const u of db.users) {
      const pub = computePublicUser(u, nowMs);
      if (pub.isActiveMember && pub.membershipTier === 'golden') goldenMembers++;
      else if (pub.isActiveMember && pub.membershipTier === 'diamond') diamondMembers++;
    }

    const removePendingCount = db.membershipHistory.filter(
      (h) => h.removalStatus === 'remove_pending',
    ).length;
    const removedCount = db.membershipHistory.filter((h) => h.removalStatus === 'removed').length;
    const renewedCount = db.membershipHistory.filter((h) => h.removalStatus === 'renewed').length;
    const expiredMembers = removePendingCount + removedCount;

    const verifiedAdEvents = db.rewardEvents.filter((e) => e.status === 'verified').length;
    const suspiciousAdEvents = db.rewardEvents.filter((e) => e.status !== 'verified').length;

    const overview: AdminOverview = {
      totalDramas: db.dramas.length,
      featuredDramas: db.dramas.filter((d) => d.featured).length,
      totalCategories: db.categories.length,
      placementCounts,
      categoryCounts,
      totalUsers: db.users.length,
      goldenMembers,
      diamondMembers,
      expiredMembers,
      removePendingCount,
      removedCount,
      renewedCount,
      verifiedAdEvents,
      suspiciousAdEvents,
      unreadThreads: db.chatThreads.filter((t) => t.unreadForAdmin > 0).length,
      totalThreads: db.chatThreads.length,
      providerStatus: getMembershipProviderStatus(db.membershipSettings),
    };
    res.json(overview);
  });

  // -------- ADMIN CATEGORY MANAGEMENT --------

  app.get('/api/admin/categories', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ categories: getCategoriesWithCounts(db, true) });
  });

  app.post('/api/admin/categories', requireAdmin, (req, res) => {
    const db = getDb();
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 60) : '';
    const rawSlug = typeof req.body?.slug === 'string' && req.body.slug.trim() ? req.body.slug : name;
    const slug = normalizeSlugToken(rawSlug);
    if (!name || !slug) {
      res.status(400).json({ error: 'Enter a valid category name and slug.' });
      return;
    }
    const reserved = new Set(['home', 'admin', 'chat', 'membership', 'watch-earn', 'guidelines', 'about', 'contact', 'series', 'drama', 'api', 'uploads']);
    if (reserved.has(slug)) {
      res.status(400).json({ error: `The slug "${slug}" is reserved by the platform.` });
      return;
    }
    if (db.categories.some((c) => c.slug === slug)) {
      res.status(409).json({ error: `A category with slug "${slug}" already exists.` });
      return;
    }

    const now = new Date().toISOString();
    const nextOrder =
      db.categories.length > 0 ? Math.max(...db.categories.map((c) => c.sortOrder ?? 0)) + 1 : 0;

    const category: CategoryItem = {
      id: `cat-${crypto.randomUUID()}`,
      slug,
      name,
      description: typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 300) : '',
      kicker: typeof req.body?.kicker === 'string' ? req.body.kicker.trim().slice(0, 50) : 'Curated Collection',
      heroImageUrl: sanitizePosterUrl(req.body?.heroImageUrl),
      featuredDramaId: typeof req.body?.featuredDramaId === 'string' && req.body.featuredDramaId.trim() ? req.body.featuredDramaId.trim() : null,
      accentHex: sanitizeHexColor(req.body?.accentHex, '#D4AF37'),
      bgHex: sanitizeHexColor(req.body?.bgHex, '#0B0B0F'),
      visible: typeof req.body?.visible === 'boolean' ? req.body.visible : true,
      sortOrder: nextOrder,
      createdAt: now,
      updatedAt: now,
    };

    db.categories.push(category);
    saveDb(db);
    res.status(201).json({ category: { ...category, count: 0 } });
  });

  app.put('/api/admin/categories/:id', requireAdmin, (req, res) => {
    const db = getDb();
    const category = db.categories.find((c) => c.id === req.params.id);
    if (!category) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }

    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      category.name = req.body.name.trim().slice(0, 60);
    }
    if (typeof req.body?.slug === 'string' && req.body.slug.trim()) {
      const nextSlug = normalizeSlugToken(req.body.slug);
      const reserved = new Set(['home', 'admin', 'chat', 'membership', 'watch-earn', 'guidelines', 'about', 'contact', 'series', 'drama', 'api', 'uploads']);
      if (nextSlug && !reserved.has(nextSlug) && !db.categories.some((c) => c.slug === nextSlug && c.id !== category.id)) {
        const oldSlug = category.slug;
        category.slug = nextSlug;
        // Keep associated dramas aligned with renamed category slug
        for (const d of db.dramas) {
          if (d.category === oldSlug) d.category = nextSlug;
          if (d.placement === oldSlug) d.placement = nextSlug;
        }
      }
    }
    if (typeof req.body?.description === 'string') {
      category.description = req.body.description.trim().slice(0, 300);
    }
    if (typeof req.body?.kicker === 'string') {
      category.kicker = req.body.kicker.trim().slice(0, 50);
    }
    if (req.body?.heroImageUrl !== undefined) {
      category.heroImageUrl = sanitizePosterUrl(req.body.heroImageUrl);
    }
    if (req.body?.featuredDramaId !== undefined) {
      category.featuredDramaId =
        typeof req.body.featuredDramaId === 'string' && req.body.featuredDramaId.trim()
          ? req.body.featuredDramaId.trim()
          : null;
    }
    if (req.body?.accentHex !== undefined) {
      category.accentHex = sanitizeHexColor(req.body.accentHex, category.accentHex);
    }
    if (req.body?.bgHex !== undefined) {
      category.bgHex = sanitizeHexColor(req.body.bgHex, category.bgHex);
    }
    if (typeof req.body?.visible === 'boolean') {
      category.visible = req.body.visible;
    }
    if (typeof req.body?.sortOrder === 'number' && Number.isFinite(req.body.sortOrder)) {
      category.sortOrder = Math.round(req.body.sortOrder);
    }
    category.updatedAt = new Date().toISOString();
    saveDb(db);
    const enriched = getCategoriesWithCounts(db, true).find((c) => c.id === category.id) || category;
    res.json({ category: enriched });
  });

  app.post('/api/admin/categories/reorder', requireAdmin, (req, res) => {
    const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : [];
    const db = getDb();
    const orderMap = new Map<string, number>();
    orderedIds.forEach((id: unknown, idx: number) => {
      if (typeof id === 'string') orderMap.set(id, idx);
    });
    const now = new Date().toISOString();
    let updated = 0;
    for (const c of db.categories) {
      if (orderMap.has(c.id)) {
        c.sortOrder = orderMap.get(c.id)!;
        c.updatedAt = now;
        updated++;
      }
    }
    if (updated > 0) saveDb(db);
    res.json({ updated });
  });

  app.delete('/api/admin/categories/:id', requireAdmin, (req, res) => {
    const db = getDb();
    if (db.categories.length <= 1) {
      res.status(400).json({ error: 'At least one category must remain in the catalog.' });
      return;
    }
    const index = db.categories.findIndex((c) => c.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    const [removed] = db.categories.splice(index, 1);
    const fallbackSlug = db.categories[0].slug;
    // Reassign orphaned posters safely instead of silently deleting them
    for (const d of db.dramas) {
      if (d.category === removed.slug) d.category = fallbackSlug;
      if (d.placement === removed.slug) d.placement = 'home';
    }
    saveDb(db);
    res.json({ deleted: removed });
  });

  // -------- ADMIN GUIDELINES MANAGEMENT (URDU & ENGLISH) --------

  app.get('/api/admin/guidelines', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ guidelines: db.guidelines });
  });

  app.put('/api/admin/guidelines', requireAdmin, (req, res) => {
    const db = getDb();
    const body = req.body as Partial<GuidelinesContent>;
    const nextUrdu = body.urdu;
    const nextEnglish = body.english;
    if (!nextUrdu || !nextEnglish) {
      res.status(400).json({ error: 'Both Urdu and English guidelines objects are required.' });
      return;
    }

    const urduSections = sanitizeGuidelinesSections(nextUrdu.sections);
    const urduFaqs = sanitizeGuidelinesFaqs(nextUrdu.faqs);
    const engSections = sanitizeGuidelinesSections(nextEnglish.sections);
    const engFaqs = sanitizeGuidelinesFaqs(nextEnglish.faqs);

    if (!urduSections || !urduFaqs || !engSections || !engFaqs) {
      res.status(400).json({ error: 'Invalid guidelines sections or FAQs format.' });
      return;
    }

    db.guidelines = {
      urdu: {
        title: typeof nextUrdu.title === 'string' && nextUrdu.title.trim() ? nextUrdu.title.trim().slice(0, 120) : db.guidelines.urdu.title,
        subtitle: typeof nextUrdu.subtitle === 'string' ? nextUrdu.subtitle.trim().slice(0, 300) : db.guidelines.urdu.subtitle,
        notice: typeof nextUrdu.notice === 'string' ? nextUrdu.notice.trim().slice(0, 500) : db.guidelines.urdu.notice,
        sections: urduSections,
        faqs: urduFaqs,
      },
      english: {
        title: typeof nextEnglish.title === 'string' && nextEnglish.title.trim() ? nextEnglish.title.trim().slice(0, 120) : db.guidelines.english.title,
        subtitle: typeof nextEnglish.subtitle === 'string' ? nextEnglish.subtitle.trim().slice(0, 300) : db.guidelines.english.subtitle,
        notice: typeof nextEnglish.notice === 'string' ? nextEnglish.notice.trim().slice(0, 500) : db.guidelines.english.notice,
        sections: engSections,
        faqs: engFaqs,
      },
      updatedAt: new Date().toISOString(),
    };
    saveDb(db);
    res.json({ guidelines: db.guidelines });
  });

  // Storage Status (Admin-only — never exposes B2 key ID or application key)
  app.get('/api/admin/storage/status', requireAdmin, (_req, res) => {
    res.json({ storage: getB2StorageStatus() });
  });

  // Single Poster Upload (Backblaze B2 private bucket — returns honest 503 if B2 is not configured)
  app.post('/api/admin/upload-poster', requireAdmin, (req, res) => {
    if (!isB2Configured()) {
      respondB2NotConfigured(res);
      return;
    }
    uploadSinglePoster.single('poster')(req, res, async (err: unknown) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Poster upload failed.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'Select an AVIF, WebP, JPG, or PNG image file to upload.' });
        return;
      }
      const ext = detectImageExtension(req.file.buffer);
      if (!ext) {
        res.status(400).json({ error: 'File contents are not a valid AVIF, WebP, JPG, or PNG image.' });
        return;
      }
      const db = getDb();
      const rawPlacement = typeof req.body?.placement === 'string' ? req.body.placement : 'home';
      const placement = isValidPlacementSlug(db, rawPlacement) ? normalizeSlugToken(rawPlacement) : 'home';
      const sha256 = contentHashSha256(req.file.buffer);
      const filename = `poster_${Date.now()}_${crypto.randomBytes(5).toString('hex')}${ext}`;
      const key = buildB2ObjectKey(placement, filename);
      try {
        const uploaded = await uploadPosterToB2({
          key,
          buffer: req.file.buffer,
          contentType: mimeTypeForPosterFilename(filename),
          sha256,
        });
        const signedUrl = await getSignedPosterUrl(uploaded.key);
        res.status(201).json({
          url: signedUrl,
          signedUrl,
          key: uploaded.key,
          storageKey: uploaded.key,
          filename,
          size: req.file.size,
          sha256,
          storageProvider: 'b2',
        });
      } catch (uploadErr) {
        res.status(502).json({
          error: uploadErr instanceof Error ? uploadErr.message : 'Backblaze B2 upload failed.',
        });
      }
    });
  });

  // Bulk Poster Upload (Supports any custom quantity via chunked client requests; Backblaze B2 private bucket)
  app.post('/api/admin/posters/bulk-upload', requireAdmin, (req, res) => {
    if (!isB2Configured()) {
      respondB2NotConfigured(res);
      return;
    }
    uploadBulkPosters.fields([
      { name: 'posters', maxCount: 60 },
      { name: 'thumbnails', maxCount: 60 },
    ])(req, res, async (err: unknown) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Bulk upload failed.' });
        return;
      }
      const fieldMap =
        req.files && !Array.isArray(req.files)
          ? (req.files as Record<string, Express.Multer.File[]>)
          : {};
      const files = Array.isArray(req.files) ? req.files : fieldMap.posters || [];
      const thumbFiles = fieldMap.thumbnails || [];
      if (files.length === 0) {
        res.status(400).json({ error: 'Select at least one AVIF, WebP, JPG, or PNG poster image.' });
        return;
      }

      const db = getDb();
      const rawPlacement = req.body?.placement;
      const placement = isValidPlacementSlug(db, rawPlacement) ? normalizeSlugToken(rawPlacement) : 'home';
      const rawCategory = req.body?.category;
      const defaultCategory =
        placement !== 'home'
          ? placement
          : isValidCategorySlug(db, rawCategory)
            ? normalizeSlugToken(rawCategory)
            : db.categories[0]?.slug || 'drama';
      const rawRowSection = req.body?.rowSection;
      const rowSection: HomeRowSection = isValidRowSection(rawRowSection) ? rawRowSection : 'mixed';
      const language =
        typeof req.body?.language === 'string' ? req.body.language.trim().slice(0, 50) : '';

      const existingInPlacement = db.dramas.filter((d) => d.placement === placement);
      const existingHashes = new Set(
        existingInPlacement
          .map((d) => d.contentHash)
          .filter((h): h is string => typeof h === 'string' && h.length > 0),
      );
      let nextOrder =
        existingInPlacement.length > 0
          ? Math.max(...existingInPlacement.map((d) => d.sortOrder ?? 0)) + 1
          : 0;

      const results: BulkUploadItemResult[] = [];
      const createdDramas: Drama[] = [];
      const now = new Date().toISOString();

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const ext = detectImageExtension(file.buffer);
        if (!ext) {
          results.push({
            originalName: file.originalname,
            ok: false,
            error: 'Invalid image header (only AVIF, WebP, JPG, PNG allowed).',
          });
          continue;
        }

        const sha256 = contentHashSha256(file.buffer);
        if (existingHashes.has(sha256)) {
          results.push({
            originalName: file.originalname,
            ok: false,
            duplicate: true,
            error: 'Duplicate poster already exists in this section.',
          });
          continue;
        }

        const filename = `poster_${Date.now()}_${crypto.randomBytes(5).toString('hex')}${ext}`;
        const key = buildB2ObjectKey(placement, filename);
        try {
          const uploaded = await uploadPosterToB2({
            key,
            buffer: file.buffer,
            contentType: mimeTypeForPosterFilename(filename),
            sha256,
          });

          let thumbnailKey: string | undefined;
          const thumbFile = thumbFiles[i];
          if (thumbFile && thumbFile.buffer) {
            const thumbExt = detectImageExtension(thumbFile.buffer);
            if (thumbExt) {
              const thumbName = `thumb_${filename.replace(/\.[^.]+$/, '')}${thumbExt}`;
              const tKey = buildB2ObjectKey(placement, thumbName, { isThumbnail: true });
              const uploadedThumb = await uploadPosterToB2({
                key: tKey,
                buffer: thumbFile.buffer,
                contentType: mimeTypeForPosterFilename(thumbName),
              });
              thumbnailKey = uploadedThumb.key;
            }
          }

          // Store ONLY permanent object keys in the DB — never temporary signed URLs!
          const slug = `series-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
          const entry: Drama = {
            id: `drm-${crypto.randomUUID()}`,
            title: '',
            slug,
            description: '',
            category: defaultCategory,
            placement,
            rowSection,
            sortOrder: nextOrder++,
            language,
            season: null,
            episodes: null,
            year: null,
            rating: '',
            featured: rowSection === 'popular' || rowSection === 'recommended',
            trending: rowSection === 'trending',
            posterUrl: '',
            posterStyle: 'image',
            storageProvider: 'b2',
            storageKey: uploaded.key,
            thumbnailKey,
            contentHash: sha256,
            createdAt: now,
            updatedAt: now,
          };

          db.dramas.push(entry);
          createdDramas.push(entry);
          existingHashes.add(sha256);
          const hydratedEntry = await hydrateDramaMedia(entry);
          results.push({ originalName: file.originalname, ok: true, drama: hydratedEntry });
        } catch (uploadErr) {
          results.push({
            originalName: file.originalname,
            ok: false,
            error: uploadErr instanceof Error ? uploadErr.message : 'Backblaze B2 upload failed.',
          });
        }
      }

      if (createdDramas.length > 0) {
        saveDb(db);
      }

      res.status(createdDramas.length > 0 || results.some((r) => !r.ok) ? 201 : 200).json({
        uploadedCount: createdDramas.length,
        failedCount: results.filter((r) => !r.ok && !r.duplicate).length,
        duplicateCount: results.filter((r) => r.duplicate).length,
        results,
      });
    });
  });

  // Replace poster image for an existing drama/poster entry (Backblaze B2 private bucket)
  app.post('/api/admin/dramas/:id/replace-poster', requireAdmin, (req, res) => {
    if (!isB2Configured()) {
      respondB2NotConfigured(res);
      return;
    }
    uploadSinglePoster.single('poster')(req, res, async (err: unknown) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Poster replacement failed.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'Select a replacement AVIF, WebP, JPG, or PNG poster image.' });
        return;
      }
      const db = getDb();
      const drama = db.dramas.find((d) => d.id === req.params.id);
      if (!drama) {
        res.status(404).json({ error: 'Poster entry not found.' });
        return;
      }
      const ext = detectImageExtension(req.file.buffer);
      if (!ext) {
        res.status(400).json({ error: 'File contents are not a valid AVIF, WebP, JPG, or PNG image.' });
        return;
      }
      const sha256 = contentHashSha256(req.file.buffer);
      const filename = `poster_${Date.now()}_${crypto.randomBytes(5).toString('hex')}${ext}`;
      const key = buildB2ObjectKey(drama.placement || drama.category || 'home', filename);
      try {
        const uploaded = await uploadPosterToB2({
          key,
          buffer: req.file.buffer,
          contentType: mimeTypeForPosterFilename(filename),
          sha256,
        });
        const oldUrl = drama.posterUrl;
        const oldStorageKey = drama.storageKey;
        const oldThumbKey = drama.thumbnailKey;
        const wasB2 = drama.storageProvider === 'b2';

        // Store permanent object key only — signed URL generated on read/response
        drama.posterUrl = '';
        drama.posterStyle = 'image';
        drama.storageProvider = 'b2';
        drama.storageKey = uploaded.key;
        drama.thumbnailUrl = undefined;
        drama.thumbnailKey = undefined;
        drama.contentHash = sha256;
        drama.updatedAt = new Date().toISOString();
        saveDb(db);

        safeRemoveUnusedUploadedPoster(db, oldUrl);
        if (wasB2) {
          await cleanupUnusedB2Object(db, oldStorageKey);
          await cleanupUnusedB2Object(db, oldThumbKey);
        }

        res.json({ drama: await hydrateDramaMedia(drama) });
      } catch (uploadErr) {
        res.status(502).json({
          error: uploadErr instanceof Error ? uploadErr.message : 'Backblaze B2 replacement upload failed.',
        });
      }
    });
  });

  // Persist explicit sort order for posters inside a section
  app.post('/api/admin/dramas/reorder', requireAdmin, (req, res) => {
    const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : [];
    const db = getDb();
    const orderMap = new Map<string, number>();
    orderedIds.forEach((id: unknown, idx: number) => {
      if (typeof id === 'string') orderMap.set(id, idx);
    });
    const now = new Date().toISOString();
    let updated = 0;
    for (const d of db.dramas) {
      if (orderMap.has(d.id)) {
        d.sortOrder = orderMap.get(d.id)!;
        d.updatedAt = now;
        updated++;
      }
    }
    if (updated > 0) saveDb(db);
    res.json({ updated });
  });

  // Bulk delete selected poster entries
  app.post('/api/admin/dramas/bulk-delete', requireAdmin, async (req, res) => {
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids.filter((id: unknown): id is string => typeof id === 'string')
      : [];
    if (ids.length === 0) {
      res.status(400).json({ error: 'No posters selected for deletion.' });
      return;
    }
    const idSet = new Set(ids);
    const db = getDb();
    const removedItems: {
      url: string;
      storageProvider?: Drama['storageProvider'];
      storageKey?: string;
      thumbnailKey?: string;
    }[] = [];
    db.dramas = db.dramas.filter((d) => {
      if (idSet.has(d.id)) {
        removedItems.push({
          url: d.posterUrl,
          storageProvider: d.storageProvider,
          storageKey: d.storageKey,
          thumbnailKey: d.thumbnailKey,
        });
        return false;
      }
      return true;
    });
    saveDb(db);
    for (const item of removedItems) {
      safeRemoveUnusedUploadedPoster(db, item.url);
      if (item.storageProvider === 'b2') {
        await cleanupUnusedB2Object(db, item.storageKey);
        await cleanupUnusedB2Object(db, item.thumbnailKey);
      }
    }
    res.json({ deletedCount: removedItems.length });
  });

  app.get('/api/admin/posters', requireAdmin, (_req, res) => {
    const db = getDb();
    const assets: PosterAsset[] = BUNDLED_POSTERS.map((p) => ({
      url: p.url,
      name: p.name,
      source: 'bundled',
      usedByCount: db.dramas.filter((d) => d.posterUrl === p.url).length,
    }));

    if (fs.existsSync(UPLOAD_DIR)) {
      const files = fs.readdirSync(UPLOAD_DIR);
      for (const file of files) {
        if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp|avif)$/.test(file)) continue;
        const url = `/uploads/posters/${file}`;
        let sizeBytes: number | undefined;
        try {
          sizeBytes = fs.statSync(path.join(UPLOAD_DIR, file)).size;
        } catch {
          // ignore
        }
        assets.push({
          url,
          name: file,
          source: 'uploaded',
          usedByCount: db.dramas.filter((d) => d.posterUrl === url).length,
          sizeBytes,
        });
      }
    }
    res.json({ posters: assets });
  });

  // Drama / Series CRUD
  app.post('/api/admin/dramas', requireAdmin, async (req, res) => {
    const db = getDb();
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 1200) : '';
    const rawPlacement = req.body?.placement;
    const rawCategory = req.body?.category;
    const placement = isValidPlacementSlug(db, rawPlacement)
      ? normalizeSlugToken(rawPlacement)
      : isValidCategorySlug(db, rawCategory)
        ? normalizeSlugToken(rawCategory)
        : 'home';
    const category = isValidCategorySlug(db, rawCategory)
      ? normalizeSlugToken(rawCategory)
      : placement !== 'home'
        ? placement
        : db.categories[0]?.slug || 'drama';
    const rowSection: HomeRowSection = isValidRowSection(req.body?.rowSection)
      ? req.body.rowSection
      : 'mixed';
    const language = typeof req.body?.language === 'string' ? req.body.language.trim().slice(0, 50) : '';
    const season = req.body?.season ? Math.max(1, Math.min(50, Number(req.body.season))) : null;
    const episodes = req.body?.episodes ? Math.max(1, Math.min(500, Number(req.body.episodes))) : null;
    const year = req.body?.year ? Math.max(1980, Math.min(2035, Number(req.body.year))) : null;
    const rating = typeof req.body?.rating === 'string' ? req.body.rating.trim().slice(0, 10) : '';
    const featured = Boolean(req.body?.featured);
    const trending = Boolean(req.body?.trending);
    const providedStorageKey =
      typeof req.body?.storageKey === 'string' && isValidB2ObjectKey(req.body.storageKey)
        ? req.body.storageKey
        : undefined;
    const rawPosterUrl = sanitizePosterUrl(req.body?.posterUrl);
    const posterUrl = providedStorageKey || isPresignedUrl(rawPosterUrl) ? '' : rawPosterUrl;
    const officialWatchInfo =
      typeof req.body?.officialWatchInfo === 'string' ? req.body.officialWatchInfo.trim().slice(0, 400) : '';
    const officialWatchUrl = sanitizeHttpUrl(req.body?.officialWatchUrl);

    if (!title && !posterUrl && !providedStorageKey) {
      res.status(400).json({ error: 'Upload a poster image or provide an optional title.' });
      return;
    }

    let slug = (title ? generateSlug(title) : '') || `series-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    if (db.dramas.some((d) => d.slug === slug)) {
      slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
    }

    const existingInPlacement = db.dramas.filter((d) => d.placement === placement);
    const nextOrder =
      existingInPlacement.length > 0
        ? Math.max(...existingInPlacement.map((d) => d.sortOrder ?? 0)) + 1
        : 0;

    const now = new Date().toISOString();
    const drama: Drama = {
      id: `drm-${crypto.randomUUID()}`,
      title,
      slug,
      description,
      category,
      placement,
      rowSection,
      sortOrder: nextOrder,
      language,
      season,
      episodes,
      year,
      rating,
      featured,
      trending,
      posterUrl,
      posterStyle: posterUrl || providedStorageKey ? 'image' : defaultPosterStyleForCategory(category),
      storageProvider: providedStorageKey ? 'b2' : undefined,
      storageKey: providedStorageKey,
      officialWatchInfo,
      officialWatchUrl,
      createdAt: now,
      updatedAt: now,
    };

    db.dramas.unshift(drama);
    saveDb(db);
    res.status(201).json({ drama: await hydrateDramaMedia(drama) });
  });

  app.put('/api/admin/dramas/:id', requireAdmin, async (req, res) => {
    const db = getDb();
    const drama = db.dramas.find((d) => d.id === req.params.id);
    if (!drama) {
      res.status(404).json({ error: 'Entry not found.' });
      return;
    }

    if (typeof req.body?.title === 'string') {
      drama.title = req.body.title.trim().slice(0, 120);
    }
    if (typeof req.body?.description === 'string') {
      drama.description = req.body.description.trim().slice(0, 1200);
    }
    if (isValidPlacementSlug(db, req.body?.placement)) {
      drama.placement = normalizeSlugToken(req.body.placement);
    }
    if (isValidCategorySlug(db, req.body?.category)) {
      drama.category = normalizeSlugToken(req.body.category);
    }
    if (isValidRowSection(req.body?.rowSection)) {
      drama.rowSection = req.body.rowSection;
    }
    if (typeof req.body?.language === 'string') {
      drama.language = req.body.language.trim().slice(0, 50);
    }
    if (req.body?.season !== undefined) {
      drama.season = req.body.season === null || req.body.season === '' ? null : Math.max(1, Math.min(50, Number(req.body.season) || 1));
    }
    if (req.body?.episodes !== undefined) {
      drama.episodes = req.body.episodes === null || req.body.episodes === '' ? null : Math.max(1, Math.min(500, Number(req.body.episodes) || 1));
    }
    if (req.body?.year !== undefined) {
      drama.year = req.body.year === null || req.body.year === '' ? null : Math.max(1980, Math.min(2035, Number(req.body.year) || 2026));
    }
    if (typeof req.body?.rating === 'string') {
      drama.rating = req.body.rating.trim().slice(0, 10);
    }
    if (typeof req.body?.featured === 'boolean') {
      drama.featured = req.body.featured;
    }
    if (typeof req.body?.trending === 'boolean') {
      drama.trending = req.body.trending;
    }
    if (typeof req.body?.sortOrder === 'number' && Number.isFinite(req.body.sortOrder)) {
      drama.sortOrder = Math.round(req.body.sortOrder);
    }
    if (typeof req.body?.officialWatchInfo === 'string') {
      drama.officialWatchInfo = req.body.officialWatchInfo.trim().slice(0, 400);
    }
    if (req.body?.officialWatchUrl !== undefined) {
      const cleanedWatchUrl = sanitizeHttpUrl(req.body.officialWatchUrl);
      if (req.body.officialWatchUrl && !cleanedWatchUrl) {
        res.status(400).json({ error: 'Official viewing URL must be a valid https:// or http:// link.' });
        return;
      }
      drama.officialWatchUrl = cleanedWatchUrl;
    }
    if (req.body?.posterUrl !== undefined) {
      const rawPosterUrl = typeof req.body.posterUrl === 'string' ? req.body.posterUrl : '';
      // Never persist temporary presigned URLs or wipe an existing B2 object key during metadata edits
      if (!(drama.storageProvider === 'b2' && isPresignedUrl(rawPosterUrl))) {
        const cleaned = sanitizePosterUrl(rawPosterUrl);
        if (!isPresignedUrl(cleaned)) {
          const oldUrl = drama.posterUrl;
          const oldStorageKey = drama.storageKey;
          const oldThumbKey = drama.thumbnailKey;
          const wasB2 = drama.storageProvider === 'b2';
          drama.posterUrl = cleaned;
          drama.posterStyle = cleaned ? 'image' : defaultPosterStyleForCategory(drama.category);
          if (cleaned) {
            drama.storageProvider = undefined;
            drama.storageKey = undefined;
            drama.thumbnailKey = undefined;
          }
          if (oldUrl !== cleaned) safeRemoveUnusedUploadedPoster(db, oldUrl);
          if (wasB2 && cleaned) {
            await cleanupUnusedB2Object(db, oldStorageKey);
            await cleanupUnusedB2Object(db, oldThumbKey);
          }
        }
      }
    }

    drama.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ drama: await hydrateDramaMedia(drama) });
  });

  app.delete('/api/admin/dramas/:id', requireAdmin, async (req, res) => {
    const db = getDb();
    const index = db.dramas.findIndex((d) => d.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Entry not found.' });
      return;
    }
    const [removed] = db.dramas.splice(index, 1);
    saveDb(db);
    safeRemoveUnusedUploadedPoster(db, removed.posterUrl);
    if (removed.storageProvider === 'b2') {
      await cleanupUnusedB2Object(db, removed.storageKey);
      await cleanupUnusedB2Object(db, removed.thumbnailKey);
    }
    res.json({ deleted: removed });
  });

  // Public Community Links (WhatsApp & Telegram footer links — strictly separate from private membership groups)
  app.get('/api/admin/social-links', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ socialLinks: db.socialLinks });
  });

  app.put('/api/admin/social-links', requireAdmin, (req, res) => {
    const db = getDb();
    const whatsappUrl = sanitizeHttpUrl(req.body?.whatsappUrl);
    const telegramUrl = sanitizeHttpUrl(req.body?.telegramUrl);
    const whatsappEnabled = Boolean(req.body?.whatsappEnabled) && Boolean(whatsappUrl);
    const telegramEnabled = Boolean(req.body?.telegramEnabled) && Boolean(telegramUrl);

    if (req.body?.whatsappUrl && !whatsappUrl) {
      res.status(400).json({ error: 'WhatsApp link must be a valid https:// or http:// URL.' });
      return;
    }
    if (req.body?.telegramUrl && !telegramUrl) {
      res.status(400).json({ error: 'Telegram link must be a valid https:// or http:// URL.' });
      return;
    }

    db.socialLinks = {
      whatsappUrl,
      whatsappEnabled,
      telegramUrl,
      telegramEnabled,
      updatedAt: new Date().toISOString(),
    };
    saveDb(db);
    res.json({ socialLinks: db.socialLinks });
  });

  // Website Settings
  app.get('/api/admin/settings', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({
      settings: db.siteSettings,
      providerStatus: getMembershipProviderStatus(db.membershipSettings),
    });
  });

  app.put('/api/admin/settings', requireAdmin, (req, res) => {
    const db = getDb();
    if (typeof req.body?.siteName === 'string' && req.body.siteName.trim()) {
      db.siteSettings.siteName = req.body.siteName.trim().slice(0, 40);
    }
    if (typeof req.body?.tagline === 'string') {
      db.siteSettings.tagline = req.body.tagline.trim().slice(0, 120);
    }
    if (req.body?.logoUrl !== undefined) {
      db.siteSettings.logoUrl = sanitizePosterUrl(req.body.logoUrl);
    }
    if (typeof req.body?.heroTitle === 'string' && req.body.heroTitle.trim()) {
      db.siteSettings.heroTitle = req.body.heroTitle.trim().slice(0, 120);
    }
    if (typeof req.body?.heroSubtitle === 'string' && req.body.heroSubtitle.trim()) {
      db.siteSettings.heroSubtitle = req.body.heroSubtitle.trim().slice(0, 360);
    }
    if (req.body?.featuredHeroDramaId !== undefined) {
      db.siteSettings.featuredHeroDramaId =
        typeof req.body.featuredHeroDramaId === 'string' && req.body.featuredHeroDramaId.trim()
          ? req.body.featuredHeroDramaId.trim()
          : null;
    }
    if (typeof req.body?.announcementText === 'string') {
      db.siteSettings.announcementText = req.body.announcementText.trim().slice(0, 180);
    }
    if (typeof req.body?.homeInitialPosters === 'number' && Number.isFinite(req.body.homeInitialPosters)) {
      db.siteSettings.homeInitialPosters = Math.max(12, Math.min(120, Math.round(req.body.homeInitialPosters)));
    }
    if (typeof req.body?.showTrendingRow === 'boolean') {
      db.siteSettings.showTrendingRow = req.body.showTrendingRow;
    }
    if (typeof req.body?.showRecentRow === 'boolean') {
      db.siteSettings.showRecentRow = req.body.showRecentRow;
    }
    if (typeof req.body?.showPopularRow === 'boolean') {
      db.siteSettings.showPopularRow = req.body.showPopularRow;
    }
    if (typeof req.body?.showLatestRow === 'boolean') {
      db.siteSettings.showLatestRow = req.body.showLatestRow;
    }
    if (typeof req.body?.aboutTitle === 'string' && req.body.aboutTitle.trim()) {
      db.siteSettings.aboutTitle = req.body.aboutTitle.trim().slice(0, 100);
    }
    if (typeof req.body?.aboutText === 'string') {
      db.siteSettings.aboutText = req.body.aboutText.trim().slice(0, 2000);
    }
    if (typeof req.body?.contactEmail === 'string') {
      db.siteSettings.contactEmail = req.body.contactEmail.trim().slice(0, 120);
    }
    if (typeof req.body?.contactPhone === 'string') {
      db.siteSettings.contactPhone = req.body.contactPhone.trim().slice(0, 40);
    }
    if (typeof req.body?.contactWhatsApp === 'string') {
      db.siteSettings.contactWhatsApp = sanitizeHttpUrl(req.body.contactWhatsApp);
    }
    if (typeof req.body?.contactNote === 'string') {
      db.siteSettings.contactNote = req.body.contactNote.trim().slice(0, 500);
    }
    db.siteSettings.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ settings: db.siteSettings });
  });

  // -------- ADMIN MEMBERSHIP, PRIVATE GROUPS, REWARD EVENTS & AUDIT --------

  app.get('/api/admin/membership/users', requireAdmin, (_req, res) => {
    const db = getDb();
    const nowMs = Date.now();
    syncExpiredMemberships(db, nowMs);
    const users = db.users
      .map((u) => computePublicUser(u, nowMs))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    res.json({ users, serverTime: new Date(nowMs).toISOString() });
  });

  // Expired Members Lifecycle Management (REMOVE PENDING / REMOVED / RENEWED)
  app.get('/api/admin/membership/expired', requireAdmin, (req, res) => {
    const db = getDb();
    const nowMs = Date.now();
    syncExpiredMemberships(db, nowMs);

    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : 'all';
    const planFilter = typeof req.query.plan === 'string' ? req.query.plan.trim() : 'all';
    const groupFilter = typeof req.query.group === 'string' ? req.query.group.trim() : 'all';
    const fromDate = typeof req.query.fromDate === 'string' ? req.query.fromDate.trim() : '';
    const toDate = typeof req.query.toDate === 'string' ? req.query.toDate.trim() : '';

    const counts = {
      removePending: db.membershipHistory.filter((h) => h.removalStatus === 'remove_pending').length,
      removed: db.membershipHistory.filter((h) => h.removalStatus === 'removed').length,
      renewed: db.membershipHistory.filter((h) => h.removalStatus === 'renewed').length,
      totalExpired: 0,
    };
    counts.totalExpired = counts.removePending + counts.removed;

    let records = [...db.membershipHistory];

    if (
      statusFilter === 'remove_pending' ||
      statusFilter === 'removed' ||
      statusFilter === 'renewed'
    ) {
      records = records.filter((h) => h.removalStatus === statusFilter);
    }

    if (planFilter === 'golden' || planFilter === 'diamond') {
      records = records.filter((h) => h.plan === planFilter);
    }

    if (
      groupFilter === 'golden_movies' ||
      groupFilter === 'diamond_movies' ||
      groupFilter === 'apps_download'
    ) {
      records = records.filter((h) => h.associatedGroups.includes(groupFilter));
    }

    if (fromDate) {
      const fromMs = Date.parse(`${fromDate}T00:00:00.000Z`);
      if (Number.isFinite(fromMs)) {
        records = records.filter((h) => Date.parse(h.expiredAt) >= fromMs);
      }
    }

    if (toDate) {
      const toMs = Date.parse(`${toDate}T23:59:59.999Z`);
      if (Number.isFinite(toMs)) {
        records = records.filter((h) => Date.parse(h.expiredAt) <= toMs);
      }
    }

    records.sort((a, b) => Date.parse(b.expiredAt) - Date.parse(a.expiredAt));

    res.json({
      records,
      counts,
      serverTime: new Date(nowMs).toISOString(),
    });
  });

  // Explicit admin confirmation after manually removing a user from WhatsApp group(s)
  app.post('/api/admin/membership/expired/:historyId/mark-removed', requireAdmin, (req: AuthedRequest, res) => {
    if (req.body?.confirmed !== true) {
      res.status(400).json({
        error: 'Explicit confirmation is required before marking a member as removed from WhatsApp.',
      });
      return;
    }

    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 300) : '';
    const db = getDb();
    syncExpiredMemberships(db);
    const record = db.membershipHistory.find((h) => h.id === req.params.historyId);
    if (!record) {
      res.status(404).json({ error: 'Expired membership record not found.' });
      return;
    }
    if (record.removalStatus === 'renewed') {
      res.status(409).json({ error: 'This member has already renewed and cannot be marked removed.' });
      return;
    }
    if (record.removalStatus === 'removed') {
      res.status(409).json({ error: 'This record is already marked as removed.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const actor = req.session!.email;
    record.removalStatus = 'removed';
    record.removedAt = nowIso;
    record.removedBy = actor;
    record.removalNote = note || null;

    const user = db.users.find((u) => u.id === record.userId);
    if (user && !computePublicUser(user).isActiveMember && user.removalStatus !== 'renewed') {
      user.removalStatus = 'removed';
      user.removedAt = nowIso;
      user.removedBy = actor;
    }

    const auditLog = appendAuditLog(db, {
      action: 'group_removal_confirmed',
      targetUserId: record.userId,
      targetUserEmail: record.userEmail,
      actor,
      reason: `Confirmed manual WhatsApp removal from [${record.associatedGroups.join(', ')}] (WA: ${record.whatsappNumber || 'not provided'}).${note ? ` Note: ${note}` : ''}`,
      previousTier: record.plan,
      newTier: 'free',
    });

    saveDb(db);
    res.json({
      record,
      user: user ? computePublicUser(user) : null,
      auditLog,
    });
  });

  // Manual revoke requires an explicit reason, queues WhatsApp removal if active, and writes an audit log entry
  app.post('/api/admin/membership/users/:id/revoke', requireAdmin, (req: AuthedRequest, res) => {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
    if (reason.length < 5) {
      res.status(400).json({ error: 'Please provide a revocation reason (minimum 5 characters).' });
      return;
    }

    const db = getDb();
    const nowIso = new Date().toISOString();
    const user = db.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'Member account not found.' });
      return;
    }

    const prevTier = computePublicUser(user).membershipTier;
    const prevActivatedAt = user.membershipActivatedAt || nowIso;
    user.membershipTier = 'free';
    user.membershipActivatedAt = null;
    user.membershipExpiresAt = null;
    user.verifiedAdCount = 0;

    if (prevTier === 'golden' || prevTier === 'diamond') {
      user.lastExpiredPlan = prevTier;
      user.removalStatus = 'remove_pending';
      user.removedAt = null;
      user.removedBy = null;
      db.membershipHistory.unshift({
        id: `hist-${crypto.randomUUID()}`,
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        whatsappNumber: user.whatsappNumber || '',
        plan: prevTier,
        activatedAt: prevActivatedAt,
        expiredAt: nowIso,
        associatedGroups: groupsForPlan(prevTier),
        removalStatus: 'remove_pending',
        removedAt: null,
        removedBy: null,
        removalNote: null,
        renewedAt: null,
        renewedIntoPlan: null,
        renewedExpiresAt: null,
      });
    }

    const auditLog = appendAuditLog(db, {
      action: 'admin_revoke',
      targetUserId: user.id,
      targetUserEmail: user.email,
      actor: req.session!.email,
      reason,
      previousTier: prevTier,
      newTier: 'free',
    });

    saveDb(db);
    res.json({ user: computePublicUser(user), auditLog });
  });

  app.get('/api/admin/membership/events', requireAdmin, (req, res) => {
    const db = getDb();
    const filter = typeof req.query.status === 'string' ? req.query.status : 'all';
    let events = [...db.rewardEvents];
    if (filter === 'verified') {
      events = events.filter((e) => e.status === 'verified');
    } else if (filter === 'suspicious') {
      events = events.filter((e) => e.status !== 'verified');
    }
    res.json({ events });
  });

  app.get('/api/admin/membership/audit-logs', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ logs: db.membershipAuditLogs });
  });

  // Separate Private Membership WhatsApp Groups (Admin-only!)
  app.get('/api/admin/membership/groups', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ groups: db.privateWhatsAppGroups });
  });

  app.put('/api/admin/membership/groups', requireAdmin, (req: AuthedRequest, res) => {
    const db = getDb();
    const goldenMoviesUrl = sanitizeHttpUrl(req.body?.goldenMoviesUrl);
    const diamondMoviesUrl = sanitizeHttpUrl(req.body?.diamondMoviesUrl);
    const appsDownloadUrl = sanitizeHttpUrl(req.body?.appsDownloadUrl);

    if (req.body?.goldenMoviesUrl && !goldenMoviesUrl) {
      res.status(400).json({ error: 'Golden Movies Group URL must be a valid https:// or http:// link.' });
      return;
    }
    if (req.body?.diamondMoviesUrl && !diamondMoviesUrl) {
      res.status(400).json({ error: 'Diamond Movies Group URL must be a valid https:// or http:// link.' });
      return;
    }
    if (req.body?.appsDownloadUrl && !appsDownloadUrl) {
      res.status(400).json({ error: 'Apps Download Group URL must be a valid https:// or http:// link.' });
      return;
    }

    db.privateWhatsAppGroups = {
      goldenMoviesUrl,
      goldenMoviesEnabled: Boolean(req.body?.goldenMoviesEnabled) && Boolean(goldenMoviesUrl),
      diamondMoviesUrl,
      diamondMoviesEnabled: Boolean(req.body?.diamondMoviesEnabled) && Boolean(diamondMoviesUrl),
      appsDownloadUrl,
      appsDownloadEnabled: Boolean(req.body?.appsDownloadEnabled) && Boolean(appsDownloadUrl),
      updatedAt: new Date().toISOString(),
    };

    appendAuditLog(db, {
      action: 'groups_updated',
      targetUserId: null,
      targetUserEmail: null,
      actor: req.session!.email,
      reason: 'Updated private membership WhatsApp group URLs and enable toggles.',
      previousTier: null,
      newTier: null,
    });

    saveDb(db);
    res.json({ groups: db.privateWhatsAppGroups });
  });

  // Rewarded-Ad Provider Settings
  app.get('/api/admin/membership/settings', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({
      settings: db.membershipSettings,
      providerStatus: getMembershipProviderStatus(db.membershipSettings),
    });
  });

  app.put('/api/admin/membership/settings', requireAdmin, (req: AuthedRequest, res) => {
    const db = getDb();
    if (typeof req.body?.enrollmentEnabled === 'boolean') {
      db.membershipSettings.enrollmentEnabled = req.body.enrollmentEnabled;
    }
    if (typeof req.body?.rewardedAdsEnabled === 'boolean') {
      db.membershipSettings.rewardedAdsEnabled = req.body.rewardedAdsEnabled;
    }
    if (typeof req.body?.providerName === 'string') {
      db.membershipSettings.providerName = req.body.providerName.trim().slice(0, 80);
    }
    if (typeof req.body?.providerAppId === 'string') {
      db.membershipSettings.providerAppId = req.body.providerAppId.trim().slice(0, 120);
    }
    if (typeof req.body?.providerUnitId === 'string') {
      db.membershipSettings.providerUnitId = req.body.providerUnitId.trim().slice(0, 120);
    }
    if (typeof req.body?.unavailableMessage === 'string' && req.body.unavailableMessage.trim()) {
      db.membershipSettings.unavailableMessage = req.body.unavailableMessage.trim().slice(0, 400);
    }
    db.membershipSettings.updatedAt = new Date().toISOString();

    appendAuditLog(db, {
      action: 'settings_updated',
      targetUserId: null,
      targetUserEmail: null,
      actor: req.session!.email,
      reason: `Updated membership settings (enrollment=${db.membershipSettings.enrollmentEnabled}, rewardedAds=${db.membershipSettings.rewardedAdsEnabled}).`,
      previousTier: null,
      newTier: null,
    });

    saveDb(db);
    res.json({
      settings: db.membershipSettings,
      providerStatus: getMembershipProviderStatus(db.membershipSettings),
    });
  });

  // Admin Chat Inbox
  app.get('/api/admin/chats', requireAdmin, (_req, res) => {
    const db = getDb();
    const threads = [...db.chatThreads].sort(
      (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime(),
    );
    res.json({ threads });
  });

  app.get('/api/admin/chats/:threadId', requireAdmin, (req, res) => {
    const db = getDb();
    const thread = db.chatThreads.find((t) => t.id === req.params.threadId);
    if (!thread) {
      res.status(404).json({ error: 'Conversation thread not found.' });
      return;
    }
    if (thread.unreadForAdmin > 0) {
      thread.unreadForAdmin = 0;
      saveDb(db);
    }
    const messages = db.chatMessages
      .filter((m) => m.threadId === thread.id)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    res.json({ thread, messages });
  });

  app.post('/api/admin/chats/:threadId/reply', requireAdmin, (req: AuthedRequest, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 1200) : '';
    if (!text) {
      res.status(400).json({ error: 'Reply message cannot be empty.' });
      return;
    }

    const db = getDb();
    const thread = db.chatThreads.find((t) => t.id === req.params.threadId);
    if (!thread) {
      res.status(404).json({ error: 'Conversation thread not found.' });
      return;
    }

    const now = new Date().toISOString();
    const msg: ChatMessage = {
      id: `msg-${crypto.randomUUID()}`,
      threadId: thread.id,
      userId: 'admin',
      userName: 'SERIESVERSE Admin',
      userEmail: req.session!.email,
      senderRole: 'admin',
      text,
      dramaRequestTitle: null,
      status: 'replied',
      createdAt: now,
    };

    for (const prev of db.chatMessages) {
      if (prev.threadId === thread.id && prev.senderRole === 'user' && prev.status !== 'replied') {
        prev.status = 'replied';
      }
    }

    db.chatMessages.push(msg);
    thread.lastMessage = text;
    thread.lastMessageAt = now;
    thread.unreadForUser += 1;
    thread.unreadForAdmin = 0;
    thread.status = 'answered';
    saveDb(db);

    res.status(201).json({ thread, message: msg });
  });

  app.put('/api/admin/chats/:threadId/status', requireAdmin, (req, res) => {
    const db = getDb();
    const thread = db.chatThreads.find((t) => t.id === req.params.threadId);
    if (!thread) {
      res.status(404).json({ error: 'Conversation thread not found.' });
      return;
    }
    const status = req.body?.status;
    if (status === 'open' || status === 'answered' || status === 'resolved') {
      thread.status = status;
      saveDb(db);
    }
    res.json({ thread });
  });

  if (includeApiFallback) {
    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'API endpoint not found.' });
    });
  }

  return app;
}
