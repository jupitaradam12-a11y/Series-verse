export type DramaCategory = string;
export type PosterPlacement = string;
export type HomeRowSection = 'trending' | 'latest' | 'popular' | 'recommended' | 'mixed';

export type RouteKey =
  | 'home'
  | 'category'
  | 'watch-earn'
  | 'membership'
  | 'guidelines'
  | 'about'
  | 'contact'
  | 'chat'
  | 'admin'
  | 'drama';

export type MembershipTier = 'free' | 'golden' | 'diamond';
export type RemovalStatus = 'none' | 'remove_pending' | 'removed' | 'renewed';
export type WhatsAppGroupKey = 'golden_movies' | 'diamond_movies' | 'apps_download';

export interface CategoryItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  kicker: string;
  heroImageUrl: string;
  featuredDramaId: string | null;
  accentHex: string;
  bgHex: string;
  visible: boolean;
  sortOrder: number;
  count?: number;
  createdAt: string;
  updatedAt: string;
}

export interface GuidelineSection {
  id: string;
  code: string;
  title: string;
  body: string;
  bullets: string[];
}

export interface GuidelineFaq {
  id: string;
  question: string;
  answer: string;
}

export interface LanguageGuidelines {
  title: string;
  subtitle: string;
  notice: string;
  sections: GuidelineSection[];
  faqs: GuidelineFaq[];
}

export interface GuidelinesContent {
  urdu: LanguageGuidelines;
  english: LanguageGuidelines;
  updatedAt: string;
}

export interface MembershipHistoryRecord {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  whatsappNumber: string;
  plan: 'golden' | 'diamond';
  activatedAt: string;
  expiredAt: string;
  associatedGroups: WhatsAppGroupKey[];
  removalStatus: Exclude<RemovalStatus, 'none'>;
  removedAt: string | null;
  removedBy: string | null;
  removalNote: string | null;
  renewedAt: string | null;
  renewedIntoPlan: 'golden' | 'diamond' | null;
  renewedExpiresAt: string | null;
}

export type PosterStyle =
  | 'image'
  | 'noir-crimson'
  | 'noir-amber'
  | 'noir-emerald'
  | 'noir-gold'
  | 'noir-slate'
  | 'noir-purple'
  | 'noir-ice'
  | 'noir-bronze'
  | 'noir-blue'
  | 'noir-saffron';

export interface Drama {
  id: string;
  title: string;
  slug: string;
  description: string;
  category: DramaCategory;
  placement: PosterPlacement;
  rowSection: HomeRowSection;
  sortOrder: number;
  language: string;
  season: number | null;
  episodes: number | null;
  year: number | null;
  rating: string;
  featured: boolean;
  trending: boolean;
  posterUrl: string;
  posterStyle?: PosterStyle;
  officialWatchInfo?: string;
  officialWatchUrl?: string;
  thumbnailUrl?: string;
  storageProvider?: 'bundled' | 'local' | 'b2' | 'r2' | 'external';
  storageKey?: string;
  thumbnailKey?: string;
  contentHash?: string;
  createdAt: string;
  updatedAt: string;
}

/** Public community links ONLY (never contains private membership WhatsApp group URLs). */
export interface SocialLinks {
  whatsappUrl: string;
  whatsappEnabled: boolean;
  telegramUrl: string;
  telegramEnabled: boolean;
  updatedAt: string;
}

/** Strictly private membership WhatsApp groups — NEVER returned on public endpoints. */
export interface PrivateWhatsAppGroups {
  goldenMoviesUrl: string;
  goldenMoviesEnabled: boolean;
  diamondMoviesUrl: string;
  diamondMoviesEnabled: boolean;
  appsDownloadUrl: string;
  appsDownloadEnabled: boolean;
  updatedAt: string;
}

export interface MembershipSettings {
  enrollmentEnabled: boolean;
  rewardedAdsEnabled: boolean;
  providerName: string;
  providerAppId: string;
  providerUnitId: string;
  goldenRequiredAds: number; // Fixed 15
  diamondRequiredAds: number; // Fixed 25
  goldenDurationMonths: number; // Fixed 3
  diamondDurationMonths: number; // Fixed 6
  unavailableMessage: string;
  updatedAt: string;
}

export interface MembershipProviderStatus {
  enrollmentEnabled: boolean;
  rewardedAdsEnabled: boolean;
  secretConfigured: boolean;
  readyForLiveRewards: boolean;
  providerName: string;
  providerAppId: string;
  providerUnitId: string;
  goldenRequiredAds: number;
  diamondRequiredAds: number;
  goldenDurationMonths: number;
  diamondDurationMonths: number;
  unavailableMessage: string;
}

export interface SiteSettings {
  siteName: string;
  tagline: string;
  logoUrl: string;
  heroTitle: string;
  heroSubtitle: string;
  featuredHeroDramaId: string | null;
  announcementText: string;
  homeInitialPosters: number;
  showTrendingRow: boolean;
  showRecentRow: boolean;
  showPopularRow: boolean;
  showLatestRow: boolean;
  aboutTitle: string;
  aboutText: string;
  contactEmail: string;
  contactPhone: string;
  contactWhatsApp: string;
  contactNote: string;
  updatedAt: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  whatsappNumber: string;
  role: 'user' | 'admin';
  membershipTier: MembershipTier;
  /** True only while backend clock < membershipExpiresAt and tier is golden/diamond. */
  isActiveMember: boolean;
  isExpired: boolean;
  /** Verified ads completed in the CURRENT membership/renewal cycle (reset on expiry). */
  verifiedAdCount: number;
  /** Total verified ads completed across all cycles (audit reference). */
  lifetimeVerifiedAdCount: number;
  goldenProgress: number;
  diamondProgress: number;
  membershipActivatedAt: string | null;
  membershipExpiresAt: string | null;
  lastExpiredPlan: 'golden' | 'diamond' | null;
  removalStatus: RemovalStatus;
  removedAt: string | null;
  removedBy: string | null;
  renewedAt: string | null;
  createdAt: string;
}

export type RewardEventStatus = 'verified' | 'duplicate' | 'invalid_signature' | 'expired_timestamp' | 'rejected';

export interface RewardAdEvent {
  id: string;
  transactionId: string;
  userId: string;
  userEmail: string;
  provider: string;
  status: RewardEventStatus;
  reason: string | null;
  eventTimestamp: string;
  receivedAt: string;
  ipHint: string | null;
  resultTierAfter: MembershipTier | null;
  resultAdCountAfter: number | null;
}

export interface MembershipAuditLog {
  id: string;
  action:
    | 'auto_activate_golden'
    | 'auto_activate_diamond'
    | 'membership_renewed'
    | 'membership_expired'
    | 'group_removal_confirmed'
    | 'admin_revoke'
    | 'settings_updated'
    | 'groups_updated';
  targetUserId: string | null;
  targetUserEmail: string | null;
  actor: string;
  reason: string;
  previousTier: MembershipTier | null;
  newTier: MembershipTier | null;
  createdAt: string;
}

export interface AuthorizedGroupLinks {
  tier: MembershipTier;
  isActive: boolean;
  goldenMoviesUrl: string | null;
  diamondMoviesUrl: string | null;
  appsDownloadUrl: string | null;
}

export interface MembershipStatusResponse {
  user: PublicUser;
  serverTime: string;
  providerStatus: MembershipProviderStatus;
  recentEvents: RewardAdEvent[];
}

export type ChatMessageStatus = 'sent' | 'read' | 'replied';

export interface ChatMessage {
  id: string;
  threadId: string;
  userId: string;
  userName: string;
  userEmail: string;
  senderRole: 'user' | 'admin';
  text: string;
  dramaRequestTitle: string | null;
  status: ChatMessageStatus;
  createdAt: string;
}

export interface ChatThread {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  lastMessage: string;
  lastMessageAt: string;
  unreadForAdmin: number;
  unreadForUser: number;
  status: 'open' | 'answered' | 'resolved';
}

export interface AdminOverview {
  totalDramas: number;
  featuredDramas: number;
  totalCategories: number;
  placementCounts: Record<string, number>;
  categoryCounts: Record<string, number>;
  totalUsers: number;
  goldenMembers: number;
  diamondMembers: number;
  expiredMembers: number;
  removePendingCount: number;
  removedCount: number;
  renewedCount: number;
  verifiedAdEvents: number;
  suspiciousAdEvents: number;
  unreadThreads: number;
  totalThreads: number;
  providerStatus: MembershipProviderStatus;
}

export interface PosterAsset {
  url: string;
  name: string;
  source: 'bundled' | 'uploaded';
  usedByCount: number;
  sizeBytes?: number;
}

export interface BulkUploadItemResult {
  originalName: string;
  ok: boolean;
  duplicate?: boolean;
  drama?: Drama;
  error?: string;
}

export interface B2StorageStatus {
  provider: 'backblaze-b2' | 'unconfigured';
  configured: boolean;
  bucketName: string;
  endpoint: string;
  region: string;
  privateBucket: boolean;
  signedUrlTtlSeconds: number;
  missingVars: string[];
  requiredVars: string[];
  maxFileSizeMb: number;
  allowedFormats: string[];
  freeTierNote: string;
  message: string;
}
