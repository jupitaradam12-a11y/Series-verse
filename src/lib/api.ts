import type {
  AdminOverview,
  AuthorizedGroupLinks,
  BulkUploadItemResult,
  CategoryItem,
  ChatMessage,
  ChatThread,
  Drama,
  DramaCategory,
  GuidelinesContent,
  HomeRowSection,
  MembershipAuditLog,
  MembershipHistoryRecord,
  MembershipProviderStatus,
  MembershipSettings,
  MembershipStatusResponse,
  PosterAsset,
  PosterPlacement,
  PrivateWhatsAppGroups,
  PublicUser,
  B2StorageStatus,
  RemovalStatus,
  RewardAdEvent,
  SiteSettings,
  SocialLinks,
  WhatsAppGroupKey,
} from '../types';

// Keep auth tokens strictly in JS memory (never in localStorage or sessionStorage)
let userToken: string | null = null;
let adminToken: string | null = null;

export function setUserToken(token: string | null): void {
  userToken = token;
}

export function getUserToken(): string | null {
  return userToken;
}

export function setAdminToken(token: string | null): void {
  adminToken = token;
}

export function getAdminToken(): string | null {
  return adminToken;
}

async function request<T>(
  url: string,
  options: RequestInit = {},
  authScope: 'none' | 'user' | 'admin' = 'none',
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const token = authScope === 'admin' ? adminToken : authScope === 'user' ? userToken : null;
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`;
    const error = new Error(errMsg) as Error & { status?: number; payload?: unknown };
    error.status = res.status;
    error.payload = data;
    throw error;
  }
  return data as T;
}

export const api = {
  // Public (never contains private membership WhatsApp group URLs)
  getPublicSettings: () =>
    request<{
      settings: SiteSettings;
      socialLinks: SocialLinks;
      providerStatus: MembershipProviderStatus;
      categories: CategoryItem[];
    }>('/api/settings/public'),

  getCategories: () => request<{ categories: CategoryItem[] }>('/api/categories'),

  getGuidelines: () => request<{ guidelines: GuidelinesContent }>('/api/guidelines'),

  getDramas: (params?: {
    placement?: PosterPlacement;
    category?: DramaCategory;
    rowSection?: HomeRowSection;
    search?: string;
    featured?: boolean;
    trending?: boolean;
    limit?: number;
    offset?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params?.placement) sp.set('placement', params.placement);
    if (params?.category) sp.set('category', params.category);
    if (params?.rowSection) sp.set('rowSection', params.rowSection);
    if (params?.search) sp.set('search', params.search);
    if (params?.featured) sp.set('featured', 'true');
    if (params?.trending) sp.set('trending', 'true');
    if (typeof params?.limit === 'number') sp.set('limit', String(params.limit));
    if (typeof params?.offset === 'number') sp.set('offset', String(params.offset));
    const qs = sp.toString();
    return request<{ dramas: Drama[]; total: number }>(`/api/dramas${qs ? `?${qs}` : ''}`);
  },

  getDramaDetail: (slugOrId: string) =>
    request<{ drama: Drama; related: Drama[] }>(`/api/dramas/${encodeURIComponent(slugOrId)}`),

  // User Auth
  register: (payload: { name: string; email: string; password: string; whatsappNumber?: string }) =>
    request<{ token: string; user: PublicUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: PublicUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: (scope: 'user' | 'admin' = 'user') =>
    request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, scope),

  getMe: () => request<{ user: PublicUser }>('/api/auth/me', {}, 'user'),

  // Free Rewarded-Ad Membership (Golden 3m & Diamond 6m)
  getMembershipStatus: () => request<MembershipStatusResponse>('/api/membership/status', {}, 'user'),

  getAuthorizedGroups: () => request<AuthorizedGroupLinks>('/api/membership/groups', {}, 'user'),

  updateWhatsappNumber: (whatsappNumber: string) =>
    request<{ user: PublicUser }>(
      '/api/membership/whatsapp-number',
      { method: 'PUT', body: JSON.stringify({ whatsappNumber }) },
      'user',
    ),

  // User Chat
  getMyChat: () => request<{ thread: ChatThread | null; messages: ChatMessage[] }>('/api/chat/my', {}, 'user'),

  sendChatMessage: (payload: { text: string; dramaRequestTitle?: string }) =>
    request<{ thread: ChatThread; message: ChatMessage }>(
      '/api/chat/my',
      { method: 'POST', body: JSON.stringify(payload) },
      'user',
    ),

  // Admin Auth
  getAdminAuthStatus: () =>
    request<{
      configured: boolean;
      envCredsActive: boolean;
      envEmailRequired: boolean;
      claimed: boolean;
      claimDisabled?: boolean;
      isServerless?: boolean;
    }>('/api/admin/auth/status'),

  claimAdmin: (payload: { email: string; password: string }) =>
    request<{ token: string; admin: { email: string; role: 'admin' } }>('/api/admin/auth/claim', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  loginAdmin: (payload: { email: string; password: string }) =>
    request<{ token: string; admin: { email: string; role: 'admin' } }>('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Admin Protected
  getAdminOverview: () => request<AdminOverview>('/api/admin/overview', {}, 'admin'),

  // Admin Categories
  getAdminCategories: () => request<{ categories: CategoryItem[] }>('/api/admin/categories', {}, 'admin'),

  createCategory: (payload: Partial<CategoryItem>) =>
    request<{ category: CategoryItem }>(
      '/api/admin/categories',
      { method: 'POST', body: JSON.stringify(payload) },
      'admin',
    ),

  updateCategory: (id: string, payload: Partial<CategoryItem>) =>
    request<{ category: CategoryItem }>(
      `/api/admin/categories/${encodeURIComponent(id)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      'admin',
    ),

  deleteCategory: (id: string) =>
    request<{ deleted: CategoryItem }>(
      `/api/admin/categories/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      'admin',
    ),

  reorderCategories: (orderedIds: string[]) =>
    request<{ updated: number }>(
      '/api/admin/categories/reorder',
      { method: 'POST', body: JSON.stringify({ orderedIds }) },
      'admin',
    ),

  // Admin Guidelines (Urdu & English)
  getAdminGuidelines: () => request<{ guidelines: GuidelinesContent }>('/api/admin/guidelines', {}, 'admin'),

  updateAdminGuidelines: (payload: GuidelinesContent) =>
    request<{ guidelines: GuidelinesContent }>(
      '/api/admin/guidelines',
      { method: 'PUT', body: JSON.stringify(payload) },
      'admin',
    ),

  // Backblaze B2 Private Storage Status (admin-only — never includes secret keys)
  getAdminStorageStatus: () =>
    request<{ storage: B2StorageStatus }>('/api/admin/storage/status', {}, 'admin'),

  uploadPosterImage: (file: File, placement?: PosterPlacement) => {
    const fd = new FormData();
    if (placement) fd.append('placement', placement);
    fd.append('poster', file);
    return request<{
      url: string;
      signedUrl?: string;
      key?: string;
      storageKey?: string;
      filename: string;
      size: number;
      storageProvider?: string;
    }>(
      '/api/admin/upload-poster',
      { method: 'POST', body: fd },
      'admin',
    );
  },

  bulkUploadPosters: (
    files: File[],
    meta: {
      placement: PosterPlacement;
      category?: DramaCategory;
      rowSection?: HomeRowSection;
      language?: string;
      thumbnails?: (File | null)[];
    },
  ) => {
    const fd = new FormData();
    fd.append('placement', meta.placement);
    if (meta.category) fd.append('category', meta.category);
    if (meta.rowSection) fd.append('rowSection', meta.rowSection);
    if (meta.language) fd.append('language', meta.language);
    for (const file of files) {
      fd.append('posters', file);
    }
    if (meta.thumbnails) {
      for (const thumb of meta.thumbnails) {
        if (thumb) fd.append('thumbnails', thumb);
      }
    }
    return request<{
      uploadedCount: number;
      failedCount: number;
      duplicateCount?: number;
      results: BulkUploadItemResult[];
    }>(
      '/api/admin/posters/bulk-upload',
      { method: 'POST', body: fd },
      'admin',
    );
  },

  replaceDramaPoster: (id: string, file: File) => {
    const fd = new FormData();
    fd.append('poster', file);
    return request<{ drama: Drama }>(
      `/api/admin/dramas/${encodeURIComponent(id)}/replace-poster`,
      { method: 'POST', body: fd },
      'admin',
    );
  },

  reorderDramas: (orderedIds: string[]) =>
    request<{ updated: number }>(
      '/api/admin/dramas/reorder',
      { method: 'POST', body: JSON.stringify({ orderedIds }) },
      'admin',
    ),

  bulkDeleteDramas: (ids: string[]) =>
    request<{ deletedCount: number }>(
      '/api/admin/dramas/bulk-delete',
      { method: 'POST', body: JSON.stringify({ ids }) },
      'admin',
    ),

  getAdminPosters: () => request<{ posters: PosterAsset[] }>('/api/admin/posters', {}, 'admin'),

  createDrama: (payload: Partial<Drama>) =>
    request<{ drama: Drama }>(
      '/api/admin/dramas',
      { method: 'POST', body: JSON.stringify(payload) },
      'admin',
    ),

  updateDrama: (id: string, payload: Partial<Drama>) =>
    request<{ drama: Drama }>(
      `/api/admin/dramas/${encodeURIComponent(id)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      'admin',
    ),

  deleteDrama: (id: string) =>
    request<{ deleted: Drama }>(
      `/api/admin/dramas/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      'admin',
    ),

  // Public community footer links
  getAdminSocialLinks: () => request<{ socialLinks: SocialLinks }>('/api/admin/social-links', {}, 'admin'),

  updateAdminSocialLinks: (payload: Partial<SocialLinks>) =>
    request<{ socialLinks: SocialLinks }>(
      '/api/admin/social-links',
      { method: 'PUT', body: JSON.stringify(payload) },
      'admin',
    ),

  getAdminSettings: () =>
    request<{ settings: SiteSettings; providerStatus: MembershipProviderStatus }>('/api/admin/settings', {}, 'admin'),

  updateAdminSettings: (payload: Partial<SiteSettings>) =>
    request<{ settings: SiteSettings }>(
      '/api/admin/settings',
      { method: 'PUT', body: JSON.stringify(payload) },
      'admin',
    ),

  // Membership, Private WhatsApp Groups, Reward Events & Audit Logs
  getAdminMembershipUsers: () =>
    request<{ users: PublicUser[]; serverTime: string }>('/api/admin/membership/users', {}, 'admin'),

  revokeMembership: (id: string, reason: string) =>
    request<{ user: PublicUser; auditLog: MembershipAuditLog }>(
      `/api/admin/membership/users/${encodeURIComponent(id)}/revoke`,
      { method: 'POST', body: JSON.stringify({ reason }) },
      'admin',
    ),

  getAdminExpiredMembers: (filters?: {
    status?: RemovalStatus | 'all';
    plan?: 'golden' | 'diamond' | 'all';
    group?: WhatsAppGroupKey | 'all';
    fromDate?: string;
    toDate?: string;
  }) => {
    const sp = new URLSearchParams();
    if (filters?.status && filters.status !== 'all') sp.set('status', filters.status);
    if (filters?.plan && filters.plan !== 'all') sp.set('plan', filters.plan);
    if (filters?.group && filters.group !== 'all') sp.set('group', filters.group);
    if (filters?.fromDate) sp.set('fromDate', filters.fromDate);
    if (filters?.toDate) sp.set('toDate', filters.toDate);
    const qs = sp.toString();
    return request<{
      records: MembershipHistoryRecord[];
      counts: { removePending: number; removed: number; renewed: number; totalExpired: number };
      serverTime: string;
    }>(`/api/admin/membership/expired${qs ? `?${qs}` : ''}`, {}, 'admin');
  },

  markGroupRemoved: (historyId: string, note: string, confirmed: boolean) =>
    request<{ record: MembershipHistoryRecord; user: PublicUser | null; auditLog: MembershipAuditLog }>(
      `/api/admin/membership/expired/${encodeURIComponent(historyId)}/mark-removed`,
      { method: 'POST', body: JSON.stringify({ note, confirmed }) },
      'admin',
    ),

  getAdminRewardEvents: (filter?: 'all' | 'verified' | 'suspicious') => {
    const qs = filter && filter !== 'all' ? `?status=${encodeURIComponent(filter)}` : '';
    return request<{ events: RewardAdEvent[] }>(`/api/admin/membership/events${qs}`, {}, 'admin');
  },

  getAdminAuditLogs: () =>
    request<{ logs: MembershipAuditLog[] }>('/api/admin/membership/audit-logs', {}, 'admin'),

  getAdminPrivateGroups: () =>
    request<{ groups: PrivateWhatsAppGroups }>('/api/admin/membership/groups', {}, 'admin'),

  updateAdminPrivateGroups: (payload: Partial<PrivateWhatsAppGroups>) =>
    request<{ groups: PrivateWhatsAppGroups }>(
      '/api/admin/membership/groups',
      { method: 'PUT', body: JSON.stringify(payload) },
      'admin',
    ),

  getAdminMembershipSettings: () =>
    request<{ settings: MembershipSettings; providerStatus: MembershipProviderStatus }>(
      '/api/admin/membership/settings',
      {},
      'admin',
    ),

  updateAdminMembershipSettings: (payload: Partial<MembershipSettings>) =>
    request<{ settings: MembershipSettings; providerStatus: MembershipProviderStatus }>(
      '/api/admin/membership/settings',
      { method: 'PUT', body: JSON.stringify(payload) },
      'admin',
    ),

  // Admin Chat Inbox
  getAdminChats: () => request<{ threads: ChatThread[] }>('/api/admin/chats', {}, 'admin'),

  getAdminChatThread: (threadId: string) =>
    request<{ thread: ChatThread; messages: ChatMessage[] }>(
      `/api/admin/chats/${encodeURIComponent(threadId)}`,
      {},
      'admin',
    ),

  replyAdminChat: (threadId: string, text: string) =>
    request<{ thread: ChatThread; message: ChatMessage }>(
      `/api/admin/chats/${encodeURIComponent(threadId)}/reply`,
      { method: 'POST', body: JSON.stringify({ text }) },
      'admin',
    ),

  updateAdminChatStatus: (threadId: string, status: 'open' | 'answered' | 'resolved') =>
    request<{ thread: ChatThread }>(
      `/api/admin/chats/${encodeURIComponent(threadId)}/status`,
      { method: 'PUT', body: JSON.stringify({ status }) },
      'admin',
    ),
};
