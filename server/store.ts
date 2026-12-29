import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AuthorizedGroupLinks,
  CategoryItem,
  ChatMessage,
  ChatThread,
  Drama,
  GuidelinesContent,
  HomeRowSection,
  MembershipAuditLog,
  MembershipHistoryRecord,
  MembershipSettings,
  MembershipTier,
  PosterStyle,
  PrivateWhatsAppGroups,
  PublicUser,
  RemovalStatus,
  RewardAdEvent,
  SiteSettings,
  SocialLinks,
  WhatsAppGroupKey,
} from '../src/types.ts';
import {
  DIAMOND_DURATION_MONTHS,
  DIAMOND_REQUIRED_ADS,
  GOLDEN_DURATION_MONTHS,
  GOLDEN_REQUIRED_ADS,
} from './rewardedAds.ts';
import {
  BUNDLED_POSTERS,
  DEFAULT_CATEGORIES,
  DEFAULT_GUIDELINES,
  SEED_DRAMAS,
} from './seedData.ts';

export { BUNDLED_POSTERS };

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  whatsappNumber: string;
  passwordHash: string;
  role: 'user' | 'admin';
  membershipTier: MembershipTier;
  /** Verified ads in current membership/renewal cycle (reset to 0 when expired/revoked). */
  verifiedAdCount: number;
  /** Total lifetime verified ads across all cycles. */
  lifetimeVerifiedAdCount: number;
  membershipActivatedAt: string | null;
  membershipExpiresAt: string | null;
  lastExpiredPlan: 'golden' | 'diamond' | null;
  removalStatus: RemovalStatus;
  removedAt: string | null;
  removedBy: string | null;
  renewedAt: string | null;
  createdAt: string;
}

export interface DatabaseSchema {
  catalogSeedVersion?: number;
  adminPasswordHash: string | null;
  adminEmail: string | null;
  adminClaimedAt: string | null;
  categories: CategoryItem[];
  guidelines: GuidelinesContent;
  dramas: Drama[];
  users: StoredUser[];
  membershipHistory: MembershipHistoryRecord[];
  privateWhatsAppGroups: PrivateWhatsAppGroups;
  membershipSettings: MembershipSettings;
  rewardEvents: RewardAdEvent[];
  processedAdTxnIds: string[];
  membershipAuditLogs: MembershipAuditLog[];
  chatThreads: ChatThread[];
  chatMessages: ChatMessage[];
  socialLinks: SocialLinks;
  siteSettings: SiteSettings;
}

export const IS_SERVERLESS = Boolean(
  process.env.NETLIFY === 'true' ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.LAMBDA_TASK_ROOT,
);

const BUNDLED_DB_PATH = path.resolve(process.cwd(), 'data', 'nocturne-db.json');
const DATA_DIR = IS_SERVERLESS
  ? path.join(process.env.TMPDIR || '/tmp', 'seriesverse-data')
  : path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'nocturne-db.json');
export const UPLOAD_DIR = IS_SERVERLESS
  ? path.join(process.env.TMPDIR || '/tmp', 'seriesverse-uploads', 'posters')
  : path.resolve(process.cwd(), 'uploads', 'posters');

export interface ExternalStoreAdapter {
  readDbJson: () => Promise<string | null>;
  writeDbJson: (json: string) => Promise<void>;
  readPoster?: (filename: string) => Promise<Buffer | null>;
  writePoster?: (filename: string, buffer: Buffer) => Promise<void>;
  deletePoster?: (filename: string) => Promise<void>;
}

let externalAdapter: ExternalStoreAdapter | null = null;
let dbDirty = false;
const pendingPosterOps: Promise<void>[] = [];

export function setExternalStoreAdapter(adapter: ExternalStoreAdapter | null): void {
  externalAdapter = adapter;
}

export function isDbDirty(): boolean {
  return dbDirty;
}

export function ensureDirectories(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  } catch (err) {
    if (!IS_SERVERLESS) throw err;
    console.warn('Unable to create local scratch directories:', err);
  }
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return resolve(false);
    const [salt, keyHex] = parts;
    if (!salt || !keyHex) return resolve(false);
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return resolve(false);
      try {
        const keyBuf = Buffer.from(keyHex, 'hex');
        if (keyBuf.length !== derivedKey.length) return resolve(false);
        resolve(crypto.timingSafeEqual(keyBuf, derivedKey));
      } catch {
        resolve(false);
      }
    });
  });
}

export function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function generateSlug(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 80);
}

const NOW = new Date().toISOString();

function defaultSiteSettings(): SiteSettings {
  return {
    siteName: 'SERIESVERSE',
    tagline: 'Every Series, Every Story.',
    logoUrl: '',
    heroTitle: 'Citadel of Gold',
    heroSubtitle:
      'Explore curated global web series across horror, comedy, romance, thriller, sci-fi, and regional epics—with free Golden (3 months) & Diamond (6 months) memberships earned through verified rewarded ads.',
    featuredHeroDramaId: 'drm-home-1',
    announcementText: '',
    homeInitialPosters: 50,
    showTrendingRow: true,
    showRecentRow: true,
    showPopularRow: false,
    showLatestRow: false,
    aboutTitle: 'About SERIESVERSE',
    aboutText:
      'SERIESVERSE is a cinematic dark-themed web series discovery platform built for fast browsing across mobile and desktop. Explore curated posters, plot notes, languages, and seasonal metadata across 13 distinct genres—with optional Watch & Earn memberships backed by strict server-side verification.',
    contactEmail: 'support@seriesverse.local',
    contactPhone: '',
    contactWhatsApp: '',
    contactNote:
      'For missing series requests or membership questions, sign in and message us directly inside Chat / Support from the Menu drawer.',
    updatedAt: NOW,
  };
}

function defaultPrivateGroups(): PrivateWhatsAppGroups {
  return {
    goldenMoviesUrl: '',
    goldenMoviesEnabled: false,
    diamondMoviesUrl: '',
    diamondMoviesEnabled: false,
    appsDownloadUrl: '',
    appsDownloadEnabled: false,
    updatedAt: NOW,
  };
}

function defaultMembershipSettings(): MembershipSettings {
  return {
    enrollmentEnabled: true,
    rewardedAdsEnabled: false,
    providerName: '',
    providerAppId: '',
    providerUnitId: '',
    goldenRequiredAds: GOLDEN_REQUIRED_ADS,
    diamondRequiredAds: DIAMOND_REQUIRED_ADS,
    goldenDurationMonths: GOLDEN_DURATION_MONTHS,
    diamondDurationMonths: DIAMOND_DURATION_MONTHS,
    unavailableMessage:
      'Live rewarded-ad verification is currently unavailable until a verified ad network server-side callback (REWARDED_AD_WEBHOOK_SECRET) is configured. No fake or simulated ad credits are issued.',
    updatedAt: NOW,
  };
}

function cloneDefaultCategories(): CategoryItem[] {
  return DEFAULT_CATEGORIES.map((c) => ({ ...c }));
}

function cloneDefaultGuidelines(): GuidelinesContent {
  return JSON.parse(JSON.stringify(DEFAULT_GUIDELINES)) as GuidelinesContent;
}

function defaultDatabase(): DatabaseSchema {
  return {
    catalogSeedVersion: 2,
    adminPasswordHash: null,
    adminEmail: process.env.ADMIN_EMAIL || null,
    adminClaimedAt: null,
    categories: cloneDefaultCategories(),
    guidelines: cloneDefaultGuidelines(),
    dramas: SEED_DRAMAS.map((d) => ({ ...d })),
    users: [],
    membershipHistory: [],
    privateWhatsAppGroups: defaultPrivateGroups(),
    membershipSettings: defaultMembershipSettings(),
    rewardEvents: [],
    processedAdTxnIds: [],
    membershipAuditLogs: [],
    chatThreads: [],
    chatMessages: [],
    socialLinks: {
      whatsappUrl: '',
      whatsappEnabled: false,
      telegramUrl: '',
      telegramEnabled: false,
      updatedAt: NOW,
    },
    siteSettings: defaultSiteSettings(),
  };
}

const VALID_POSTER_STYLES: PosterStyle[] = [
  'image',
  'noir-crimson',
  'noir-amber',
  'noir-emerald',
  'noir-gold',
  'noir-slate',
  'noir-purple',
  'noir-ice',
  'noir-bronze',
  'noir-blue',
  'noir-saffron',
];

function migrateDrama(raw: Partial<Drama>, idx: number): Drama {
  const category =
    typeof raw.category === 'string' && raw.category.trim()
      ? raw.category.trim().toLowerCase()
      : 'drama';
  const placement =
    typeof raw.placement === 'string' && raw.placement.trim()
      ? raw.placement.trim().toLowerCase()
      : category;
  const rowSection: HomeRowSection =
    raw.rowSection === 'trending' ||
    raw.rowSection === 'latest' ||
    raw.rowSection === 'popular' ||
    raw.rowSection === 'recommended' ||
    raw.rowSection === 'mixed'
      ? raw.rowSection
      : raw.trending
        ? 'trending'
        : raw.featured
          ? 'popular'
          : 'mixed';
  const posterStyle: PosterStyle =
    raw.posterStyle && VALID_POSTER_STYLES.includes(raw.posterStyle)
      ? raw.posterStyle
      : raw.posterUrl
        ? 'image'
        : 'noir-crimson';

  const storageProvider: Drama['storageProvider'] =
    raw.storageProvider === 'bundled' ||
    raw.storageProvider === 'local' ||
    raw.storageProvider === 'b2' ||
    raw.storageProvider === 'r2' ||
    raw.storageProvider === 'external'
      ? raw.storageProvider
      : undefined;
  const rawPosterUrl = typeof raw.posterUrl === 'string' ? raw.posterUrl : '';
  const rawThumbUrl = typeof raw.thumbnailUrl === 'string' && raw.thumbnailUrl ? raw.thumbnailUrl : undefined;
  const isTempSignedPoster = rawPosterUrl.includes('X-Amz-Signature=') || rawPosterUrl.includes('X-Amz-Algorithm=');
  const isTempSignedThumb = Boolean(
    rawThumbUrl && (rawThumbUrl.includes('X-Amz-Signature=') || rawThumbUrl.includes('X-Amz-Algorithm=')),
  );

  return {
    id: raw.id || `drm-${crypto.randomUUID()}`,
    title: typeof raw.title === 'string' ? raw.title : '',
    slug: raw.slug || `series-${Date.now()}-${idx}`,
    description: typeof raw.description === 'string' ? raw.description : '',
    category,
    placement,
    rowSection,
    sortOrder: typeof raw.sortOrder === 'number' && Number.isFinite(raw.sortOrder) ? raw.sortOrder : idx,
    language: typeof raw.language === 'string' ? raw.language : '',
    season: typeof raw.season === 'number' ? raw.season : null,
    episodes: typeof raw.episodes === 'number' ? raw.episodes : null,
    year: typeof raw.year === 'number' ? raw.year : null,
    rating: typeof raw.rating === 'string' ? raw.rating : '',
    featured: Boolean(raw.featured),
    trending: Boolean(raw.trending),
    posterUrl: storageProvider === 'b2' && isTempSignedPoster ? '' : rawPosterUrl,
    posterStyle,
    officialWatchInfo: typeof raw.officialWatchInfo === 'string' ? raw.officialWatchInfo : '',
    officialWatchUrl: typeof raw.officialWatchUrl === 'string' ? raw.officialWatchUrl : '',
    thumbnailUrl: storageProvider === 'b2' && isTempSignedThumb ? undefined : rawThumbUrl,
    storageProvider,
    storageKey: typeof raw.storageKey === 'string' && raw.storageKey ? raw.storageKey : undefined,
    thumbnailKey: typeof raw.thumbnailKey === 'string' && raw.thumbnailKey ? raw.thumbnailKey : undefined,
    contentHash: typeof raw.contentHash === 'string' && raw.contentHash ? raw.contentHash : undefined,
    createdAt: raw.createdAt || NOW,
    updatedAt: raw.updatedAt || NOW,
  };
}

function migrateUser(raw: Record<string, unknown>): StoredUser {
  const tierRaw = raw.membershipTier;
  const membershipTier: MembershipTier =
    tierRaw === 'golden' || tierRaw === 'diamond' || tierRaw === 'free' ? tierRaw : 'free';
  const verifiedAdCount =
    typeof raw.verifiedAdCount === 'number' && Number.isFinite(raw.verifiedAdCount) && raw.verifiedAdCount >= 0
      ? Math.floor(raw.verifiedAdCount)
      : 0;
  const lifetimeVerifiedAdCount =
    typeof raw.lifetimeVerifiedAdCount === 'number' &&
    Number.isFinite(raw.lifetimeVerifiedAdCount) &&
    raw.lifetimeVerifiedAdCount >= 0
      ? Math.floor(raw.lifetimeVerifiedAdCount)
      : verifiedAdCount;
  const membershipActivatedAt =
    typeof raw.membershipActivatedAt === 'string' && raw.membershipActivatedAt
      ? raw.membershipActivatedAt
      : null;
  const membershipExpiresAt =
    typeof raw.membershipExpiresAt === 'string' && raw.membershipExpiresAt
      ? raw.membershipExpiresAt
      : null;
  const lastExpiredPlan =
    raw.lastExpiredPlan === 'golden' || raw.lastExpiredPlan === 'diamond' ? raw.lastExpiredPlan : null;
  const removalRaw = raw.removalStatus;
  const removalStatus: RemovalStatus =
    removalRaw === 'remove_pending' || removalRaw === 'removed' || removalRaw === 'renewed'
      ? removalRaw
      : 'none';

  return {
    id: typeof raw.id === 'string' ? raw.id : `usr-${crypto.randomUUID()}`,
    name: typeof raw.name === 'string' ? raw.name : 'Member',
    email: typeof raw.email === 'string' ? raw.email.toLowerCase() : '',
    whatsappNumber: typeof raw.whatsappNumber === 'string' ? raw.whatsappNumber : '',
    passwordHash: typeof raw.passwordHash === 'string' ? raw.passwordHash : '',
    role: raw.role === 'admin' ? 'admin' : 'user',
    membershipTier,
    verifiedAdCount,
    lifetimeVerifiedAdCount,
    membershipActivatedAt,
    membershipExpiresAt,
    lastExpiredPlan,
    removalStatus,
    removedAt: typeof raw.removedAt === 'string' ? raw.removedAt : null,
    removedBy: typeof raw.removedBy === 'string' ? raw.removedBy : null,
    renewedAt: typeof raw.renewedAt === 'string' ? raw.renewedAt : null,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : NOW,
  };
}

function migrateCategories(raw: unknown): CategoryItem[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return cloneDefaultCategories();
  }
  const seen = new Set<string>();
  const valid: CategoryItem[] = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Partial<CategoryItem>;
    const slug = typeof obj.slug === 'string' ? generateSlug(obj.slug) : '';
    if (!slug || seen.has(slug)) return;
    seen.add(slug);
    valid.push({
      id: typeof obj.id === 'string' && obj.id ? obj.id : `cat-${slug}`,
      slug,
      name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : slug,
      description: typeof obj.description === 'string' ? obj.description : '',
      kicker: typeof obj.kicker === 'string' ? obj.kicker : 'Curated Collection',
      heroImageUrl: typeof obj.heroImageUrl === 'string' ? obj.heroImageUrl : '',
      featuredDramaId: typeof obj.featuredDramaId === 'string' ? obj.featuredDramaId : null,
      accentHex: typeof obj.accentHex === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(obj.accentHex) ? obj.accentHex : '#D4AF37',
      bgHex: typeof obj.bgHex === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(obj.bgHex) ? obj.bgHex : '#0B0B0F',
      visible: typeof obj.visible === 'boolean' ? obj.visible : true,
      sortOrder: typeof obj.sortOrder === 'number' && Number.isFinite(obj.sortOrder) ? obj.sortOrder : idx,
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : NOW,
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : NOW,
    });
  });
  return valid.length > 0 ? valid : cloneDefaultCategories();
}

function migrateGuidelines(raw: unknown): GuidelinesContent {
  const fallback = cloneDefaultGuidelines();
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Partial<GuidelinesContent>;
  if (!obj.urdu || !obj.english || !Array.isArray(obj.urdu.sections) || !Array.isArray(obj.english.sections)) {
    return fallback;
  }
  return {
    urdu: {
      title: typeof obj.urdu.title === 'string' ? obj.urdu.title : fallback.urdu.title,
      subtitle: typeof obj.urdu.subtitle === 'string' ? obj.urdu.subtitle : fallback.urdu.subtitle,
      notice: typeof obj.urdu.notice === 'string' ? obj.urdu.notice : fallback.urdu.notice,
      sections: obj.urdu.sections,
      faqs: Array.isArray(obj.urdu.faqs) ? obj.urdu.faqs : fallback.urdu.faqs,
    },
    english: {
      title: typeof obj.english.title === 'string' ? obj.english.title : fallback.english.title,
      subtitle: typeof obj.english.subtitle === 'string' ? obj.english.subtitle : fallback.english.subtitle,
      notice: typeof obj.english.notice === 'string' ? obj.english.notice : fallback.english.notice,
      sections: obj.english.sections,
      faqs: Array.isArray(obj.english.faqs) ? obj.english.faqs : fallback.english.faqs,
    },
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : NOW,
  };
}

let dbCache: DatabaseSchema | null = null;

function parseAndMigrateRawDb(raw: string): { db: DatabaseSchema; migrated: boolean } {
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  const base = defaultDatabase();
  const prevVersion = typeof parsed.catalogSeedVersion === 'number' ? parsed.catalogSeedVersion : 1;
  let migrated = prevVersion < 2;

      const rawSettings = (parsed.siteSettings || {}) as Record<string, unknown>;
      const mergedSettings: SiteSettings = {
        siteName:
          typeof rawSettings.siteName === 'string' && rawSettings.siteName
            ? rawSettings.siteName === 'Nocturne'
              ? 'SERIESVERSE'
              : rawSettings.siteName
            : base.siteSettings.siteName,
        tagline:
          typeof rawSettings.tagline === 'string' && rawSettings.tagline
            ? rawSettings.tagline
            : base.siteSettings.tagline,
        logoUrl: typeof rawSettings.logoUrl === 'string' ? rawSettings.logoUrl : '',
        heroTitle:
          typeof rawSettings.heroTitle === 'string' && rawSettings.heroTitle
            ? rawSettings.heroTitle === 'Stories Carved in Shadow and Light'
              ? base.siteSettings.heroTitle
              : rawSettings.heroTitle
            : base.siteSettings.heroTitle,
        heroSubtitle:
          typeof rawSettings.heroSubtitle === 'string' && rawSettings.heroSubtitle
            ? rawSettings.heroSubtitle
                .replace(
                  /with one-time PKR \d+ lifetime membership\.?/i,
                  'with free Golden (3 months) & Diamond (6 months) memberships earned through verified rewarded ads.',
                )
                .replace(
                  /with free Golden & Diamond annual memberships earned through verified rewarded ads\.?/i,
                  'with free Golden (3 months) & Diamond (6 months) memberships earned through verified rewarded ads.',
                )
            : base.siteSettings.heroSubtitle,
        featuredHeroDramaId:
          typeof rawSettings.featuredHeroDramaId === 'string'
            ? rawSettings.featuredHeroDramaId
            : base.siteSettings.featuredHeroDramaId,
        announcementText: typeof rawSettings.announcementText === 'string' ? rawSettings.announcementText : '',
        homeInitialPosters:
          typeof rawSettings.homeInitialPosters === 'number' &&
          Number.isFinite(rawSettings.homeInitialPosters) &&
          rawSettings.homeInitialPosters >= 12 &&
          rawSettings.homeInitialPosters <= 120
            ? Math.round(rawSettings.homeInitialPosters)
            : 50,
        showTrendingRow:
          typeof rawSettings.showTrendingRow === 'boolean'
            ? rawSettings.showTrendingRow
            : base.siteSettings.showTrendingRow,
        showRecentRow:
          typeof rawSettings.showRecentRow === 'boolean'
            ? rawSettings.showRecentRow
            : base.siteSettings.showRecentRow,
        showPopularRow:
          typeof rawSettings.showPopularRow === 'boolean'
            ? rawSettings.showPopularRow
            : base.siteSettings.showPopularRow,
        showLatestRow:
          typeof rawSettings.showLatestRow === 'boolean'
            ? rawSettings.showLatestRow
            : base.siteSettings.showLatestRow,
        aboutTitle:
          typeof rawSettings.aboutTitle === 'string' && rawSettings.aboutTitle.trim()
            ? rawSettings.aboutTitle
            : base.siteSettings.aboutTitle,
        aboutText:
          typeof rawSettings.aboutText === 'string' && rawSettings.aboutText.trim()
            ? rawSettings.aboutText
            : base.siteSettings.aboutText,
        contactEmail:
          typeof rawSettings.contactEmail === 'string'
            ? rawSettings.contactEmail
            : base.siteSettings.contactEmail,
        contactPhone:
          typeof rawSettings.contactPhone === 'string'
            ? rawSettings.contactPhone
            : base.siteSettings.contactPhone,
        contactWhatsApp:
          typeof rawSettings.contactWhatsApp === 'string'
            ? rawSettings.contactWhatsApp
            : base.siteSettings.contactWhatsApp,
        contactNote:
          typeof rawSettings.contactNote === 'string'
            ? rawSettings.contactNote
            : base.siteSettings.contactNote,
        updatedAt: typeof rawSettings.updatedAt === 'string' ? rawSettings.updatedAt : NOW,
      };

      const migratedDramas = Array.isArray(parsed.dramas)
        ? (parsed.dramas as Partial<Drama>[]).map((d, i) => migrateDrama(d, i))
        : base.dramas;

      // Upgrade v1 databases cleanly to v2 50-poster OTT catalog while preserving all existing records
      if (prevVersion < 2) {
        const existingIds = new Set(migratedDramas.map((d) => d.id));
        const existingSlugs = new Set(migratedDramas.map((d) => d.slug));
        for (const seed of SEED_DRAMAS) {
          if (!existingIds.has(seed.id) && !existingSlugs.has(seed.slug)) {
            migratedDramas.push({ ...seed });
            existingIds.add(seed.id);
            existingSlugs.add(seed.slug);
          }
        }
      }

      const migratedUsers = Array.isArray(parsed.users)
        ? (parsed.users as Record<string, unknown>[]).map((u) => migrateUser(u))
        : [];

      const rawPrivateGroups = (parsed.privateWhatsAppGroups || {}) as Partial<PrivateWhatsAppGroups>;
      const rawMembershipSettings = (parsed.membershipSettings || {}) as Partial<MembershipSettings>;
      const rawSocialLinks = (parsed.socialLinks || {}) as Partial<SocialLinks>;

      const migratedDb: DatabaseSchema = {
        catalogSeedVersion: 2,
        adminPasswordHash:
          typeof parsed.adminPasswordHash === 'string' ? parsed.adminPasswordHash : null,
        adminEmail:
          typeof parsed.adminEmail === 'string' ? parsed.adminEmail : process.env.ADMIN_EMAIL || null,
        adminClaimedAt: typeof parsed.adminClaimedAt === 'string' ? parsed.adminClaimedAt : null,
        categories: migrateCategories(parsed.categories),
        guidelines: migrateGuidelines(parsed.guidelines),
        dramas: migratedDramas,
        users: migratedUsers,
        membershipHistory: Array.isArray(parsed.membershipHistory)
          ? (parsed.membershipHistory as MembershipHistoryRecord[])
          : [],
        privateWhatsAppGroups: {
          ...base.privateWhatsAppGroups,
          ...rawPrivateGroups,
        },
        membershipSettings: {
          ...base.membershipSettings,
          ...rawMembershipSettings,
          goldenRequiredAds: GOLDEN_REQUIRED_ADS,
          diamondRequiredAds: DIAMOND_REQUIRED_ADS,
          goldenDurationMonths: GOLDEN_DURATION_MONTHS,
          diamondDurationMonths: DIAMOND_DURATION_MONTHS,
        },
        rewardEvents: Array.isArray(parsed.rewardEvents)
          ? (parsed.rewardEvents as RewardAdEvent[])
          : [],
        processedAdTxnIds: Array.isArray(parsed.processedAdTxnIds)
          ? (parsed.processedAdTxnIds as string[])
          : [],
        membershipAuditLogs: Array.isArray(parsed.membershipAuditLogs)
          ? (parsed.membershipAuditLogs as MembershipAuditLog[])
          : [],
        chatThreads: Array.isArray(parsed.chatThreads) ? (parsed.chatThreads as ChatThread[]) : [],
        chatMessages: Array.isArray(parsed.chatMessages) ? (parsed.chatMessages as ChatMessage[]) : [],
        socialLinks: {
          ...base.socialLinks,
          ...rawSocialLinks,
        },
        siteSettings: mergedSettings,
      };
  if (!Array.isArray(parsed.categories) || !parsed.guidelines) {
    migrated = true;
  }
  return { db: migratedDb, migrated };
}

function loadDb(): DatabaseSchema {
  ensureDirectories();
  if (dbCache) return dbCache;

  const candidatePaths = IS_SERVERLESS && DB_PATH !== BUNDLED_DB_PATH
    ? [DB_PATH, BUNDLED_DB_PATH]
    : [DB_PATH];

  for (const candidate of candidatePaths) {
    if (fs.existsSync(candidate)) {
      try {
        const raw = fs.readFileSync(candidate, 'utf8');
        const { db, migrated } = parseAndMigrateRawDb(raw);
        dbCache = db;
        if (migrated) {
          saveDb(dbCache);
        }
        return dbCache;
      } catch (err) {
        console.error(`Failed to read database file at ${candidate}:`, err);
      }
    }
  }

  dbCache = defaultDatabase();
  if (!IS_SERVERLESS) {
    saveDb(dbCache);
  }
  return dbCache;
}

export async function hydrateDbFromExternal(): Promise<void> {
  if (!externalAdapter) {
    loadDb();
    return;
  }
  try {
    const raw = await externalAdapter.readDbJson();
    if (raw) {
      const { db, migrated } = parseAndMigrateRawDb(raw);
      dbCache = db;
      dbDirty = migrated;
      return;
    }
  } catch (err) {
    console.error('Failed to hydrate database from external store:', err);
  }
  // No DB in external store yet — seed from bundled DB or defaults and persist on next flush
  dbCache = null;
  loadDb();
  dbDirty = true;
}

export async function flushDbToExternal(): Promise<void> {
  if (pendingPosterOps.length > 0) {
    const ops = pendingPosterOps.splice(0, pendingPosterOps.length);
    await Promise.allSettled(ops);
  }
  if (!externalAdapter || !dbDirty || !dbCache) return;
  const serialized = JSON.stringify(dbCache, null, 2);
  await externalAdapter.writeDbJson(serialized);
  dbDirty = false;
}

export function saveDb(next: DatabaseSchema): void {
  ensureDirectories();
  dbCache = next;
  dbDirty = true;
  try {
    const tmpPath = `${DB_PATH}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2), 'utf8');
    fs.renameSync(tmpPath, DB_PATH);
  } catch (err) {
    if (!externalAdapter) {
      console.error('Failed to persist database to disk:', err);
    }
  }
}

export function queuePosterSave(filename: string, buffer: Buffer): void {
  if (!externalAdapter?.writePoster) return;
  const task = externalAdapter.writePoster(filename, buffer).catch((err) => {
    console.error(`Failed to persist poster ${filename} to external store:`, err);
  });
  pendingPosterOps.push(task);
}

export async function readPosterFromExternal(filename: string): Promise<Buffer | null> {
  if (!externalAdapter?.readPoster) return null;
  try {
    return await externalAdapter.readPoster(filename);
  } catch (err) {
    console.error(`Failed to read poster ${filename} from external store:`, err);
    return null;
  }
}

export function getDb(): DatabaseSchema {
  return loadDb();
}

export function resetDbCacheForTests(): void {
  dbCache = null;
}

export function groupsForPlan(plan: 'golden' | 'diamond'): WhatsAppGroupKey[] {
  return plan === 'diamond' ? ['diamond_movies', 'apps_download'] : ['golden_movies'];
}

export function getCategoriesWithCounts(db: DatabaseSchema, includeHidden = false): CategoryItem[] {
  const counts = new Map<string, number>();
  for (const d of db.dramas) {
    const key = d.placement === 'home' ? d.category : d.placement;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...db.categories]
    .filter((c) => includeHidden || c.visible)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map((c) => ({ ...c, count: counts.get(c.slug) || 0 }));
}

export function defaultPosterStyleForCategory(slug: string): PosterStyle {
  switch (slug) {
    case 'horror':
    case 'action':
    case 'chinese-series':
      return 'noir-crimson';
    case 'comedy':
      return 'noir-amber';
    case 'romance':
      return 'noir-emerald';
    case 'mystery':
      return 'noir-purple';
    case 'sci-fi':
      return 'noir-ice';
    case 'fantasy':
      return 'noir-gold';
    case 'turkish-series':
      return 'noir-bronze';
    case 'korean-series':
      return 'noir-blue';
    case 'indian-series':
      return 'noir-saffron';
    default:
      return 'noir-slate';
  }
}

export function syncExpiredMemberships(db: DatabaseSchema, nowMs = Date.now()): number {
  let transitioned = 0;
  for (const user of db.users) {
    if (user.membershipTier !== 'golden' && user.membershipTier !== 'diamond') continue;
    const expiresMs = user.membershipExpiresAt ? Date.parse(user.membershipExpiresAt) : NaN;
    if (!Number.isFinite(expiresMs) || nowMs < expiresMs) continue;

    const expiredPlan = user.membershipTier;
    const expiredAt = user.membershipExpiresAt!;
    const activatedAt = user.membershipActivatedAt || expiredAt;

    const historyRecord: MembershipHistoryRecord = {
      id: `hist-${crypto.randomUUID()}`,
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      whatsappNumber: user.whatsappNumber || '',
      plan: expiredPlan,
      activatedAt,
      expiredAt,
      associatedGroups: groupsForPlan(expiredPlan),
      removalStatus: 'remove_pending',
      removedAt: null,
      removedBy: null,
      removalNote: null,
      renewedAt: null,
      renewedIntoPlan: null,
      renewedExpiresAt: null,
    };

    db.membershipHistory.unshift(historyRecord);

    user.lastExpiredPlan = expiredPlan;
    user.membershipTier = 'free';
    user.verifiedAdCount = 0;
    user.removalStatus = 'remove_pending';
    user.removedAt = null;
    user.removedBy = null;

    appendAuditLog(db, {
      action: 'membership_expired',
      targetUserId: user.id,
      targetUserEmail: user.email,
      actor: 'system:expiry-clock',
      reason: `${expiredPlan.toUpperCase()} membership expired at ${expiredAt}. Moved to REMOVE PENDING and reset renewal ad counter to 0.`,
      previousTier: expiredPlan,
      newTier: 'free',
    });

    transitioned++;
  }

  if (transitioned > 0) {
    saveDb(db);
  }
  return transitioned;
}

export function computePublicUser(user: StoredUser, nowMs = Date.now()): PublicUser {
  const expiresMs = user.membershipExpiresAt ? Date.parse(user.membershipExpiresAt) : null;
  const hasTier = user.membershipTier === 'golden' || user.membershipTier === 'diamond';
  const isPastExpiry = Boolean(expiresMs !== null && Number.isFinite(expiresMs) && nowMs >= expiresMs);
  const isActiveMember = Boolean(hasTier && expiresMs !== null && Number.isFinite(expiresMs) && nowMs < expiresMs);
  const isExpired = Boolean(
    !isActiveMember &&
      ((hasTier && isPastExpiry) ||
        user.removalStatus === 'remove_pending' ||
        user.removalStatus === 'removed'),
  );

  const count = Math.max(0, user.verifiedAdCount || 0);

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    whatsappNumber: user.whatsappNumber || '',
    role: user.role,
    membershipTier: isActiveMember ? user.membershipTier : 'free',
    isActiveMember,
    isExpired,
    verifiedAdCount: count,
    lifetimeVerifiedAdCount: Math.max(count, user.lifetimeVerifiedAdCount || 0),
    goldenProgress: Math.min(count, GOLDEN_REQUIRED_ADS),
    diamondProgress: Math.min(count, DIAMOND_REQUIRED_ADS),
    membershipActivatedAt: user.membershipActivatedAt,
    membershipExpiresAt: user.membershipExpiresAt,
    lastExpiredPlan: user.lastExpiredPlan,
    removalStatus: isExpired && user.removalStatus === 'none' ? 'remove_pending' : user.removalStatus,
    removedAt: user.removedAt,
    removedBy: user.removedBy,
    renewedAt: user.renewedAt,
    createdAt: user.createdAt,
  };
}

export function computeAuthorizedGroupLinks(
  user: StoredUser,
  groups: PrivateWhatsAppGroups,
  nowMs = Date.now(),
): AuthorizedGroupLinks {
  const pub = computePublicUser(user, nowMs);

  if (!pub.isActiveMember) {
    return {
      tier: pub.membershipTier,
      isActive: false,
      goldenMoviesUrl: null,
      diamondMoviesUrl: null,
      appsDownloadUrl: null,
    };
  }

  if (pub.membershipTier === 'golden') {
    return {
      tier: 'golden',
      isActive: true,
      goldenMoviesUrl: groups.goldenMoviesEnabled && groups.goldenMoviesUrl ? groups.goldenMoviesUrl : null,
      diamondMoviesUrl: null,
      appsDownloadUrl: null,
    };
  }

  if (pub.membershipTier === 'diamond') {
    return {
      tier: 'diamond',
      isActive: true,
      goldenMoviesUrl: null,
      diamondMoviesUrl: groups.diamondMoviesEnabled && groups.diamondMoviesUrl ? groups.diamondMoviesUrl : null,
      appsDownloadUrl: groups.appsDownloadEnabled && groups.appsDownloadUrl ? groups.appsDownloadUrl : null,
    };
  }

  return {
    tier: 'free',
    isActive: false,
    goldenMoviesUrl: null,
    diamondMoviesUrl: null,
    appsDownloadUrl: null,
  };
}

export function appendAuditLog(
  db: DatabaseSchema,
  entry: Omit<MembershipAuditLog, 'id' | 'createdAt'>,
): MembershipAuditLog {
  const record: MembershipAuditLog = {
    id: `aud-${crypto.randomUUID()}`,
    ...entry,
    createdAt: new Date().toISOString(),
  };
  db.membershipAuditLogs.unshift(record);
  if (db.membershipAuditLogs.length > 500) {
    db.membershipAuditLogs = db.membershipAuditLogs.slice(0, 500);
  }
  return record;
}

export function safeRemoveUnusedUploadedPoster(db: DatabaseSchema, posterUrl: string): void {
  if (!posterUrl || !posterUrl.startsWith('/uploads/posters/')) return;
  const stillUsed = db.dramas.some((d) => d.posterUrl === posterUrl);
  if (stillUsed) return;
  const filename = path.basename(posterUrl);
  if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp|avif)$/.test(filename)) return;
  const resolved = path.resolve(UPLOAD_DIR, filename);
  if (resolved.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
    try {
      fs.unlinkSync(resolved);
    } catch {
      // ignore unlink error
    }
  }
  if (externalAdapter?.deletePoster) {
    const task = externalAdapter.deletePoster(filename).catch(() => {
      // ignore external delete error
    });
    pendingPosterOps.push(task);
  }
}
