import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  FolderOpen,
  Home,
  LayoutDashboard,
  Link2,
  Lock,
  LogOut,
  MessageSquare,
  Pencil,
  RefreshCw,
  RotateCcw,
  Send,
  Settings,
  ShieldAlert,
  Star,
  Trash2,
  Upload,
  UserX,
  X,
} from 'lucide-react';
import { api, getAdminToken, setAdminToken } from '../lib/api';
import { optimizePosterImage } from '../lib/imageOptimizer';
import type {
  AdminOverview,
  CategoryItem,
  ChatMessage,
  ChatThread,
  Drama,
  HomeRowSection,
  MembershipAuditLog,
  MembershipHistoryRecord,
  MembershipProviderStatus,
  MembershipSettings,
  PrivateWhatsAppGroups,
  PublicUser,
  RemovalStatus,
  RewardAdEvent,
  SiteSettings,
  SocialLinks,
  WhatsAppGroupKey,
} from '../types';
import { AdminBulkUploader } from './AdminBulkUploader';
import { AdminCategoriesTab } from './AdminCategoriesTab';
import { AdminGuidelinesTab } from './AdminGuidelinesTab';

type AdminTab =
  | 'overview'
  | 'categories'
  | 'posters'
  | 'bulk-upload'
  | 'guidelines'
  | 'membership'
  | 'expired'
  | 'reward-audit'
  | 'social'
  | 'chats'
  | 'settings';

interface AdminDashboardProps {
  onCatalogChanged: () => Promise<void>;
  onExit: () => void;
}

const TABS: { key: AdminTab; label: string; icon: typeof LayoutDashboard }[] = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'categories', label: 'Categories', icon: FolderOpen },
  { key: 'posters', label: 'Posters Manager', icon: Home },
  { key: 'bulk-upload', label: 'Bulk Upload', icon: Upload },
  { key: 'guidelines', label: 'Guidelines (UR / EN)', icon: BookOpen },
  { key: 'membership', label: 'Membership & Groups', icon: Crown },
  { key: 'expired', label: 'Expired Members', icon: UserX },
  { key: 'reward-audit', label: 'Reward Events & Audit', icon: ShieldAlert },
  { key: 'social', label: 'Public Social Links', icon: Link2 },
  { key: 'chats', label: 'Chat Inbox', icon: MessageSquare },
  { key: 'settings', label: 'Site Settings', icon: Settings },
];

const GROUP_LABELS: Record<WhatsAppGroupKey, string> = {
  golden_movies: 'Golden Movies Group',
  diamond_movies: 'Diamond Movies Group',
  apps_download: 'Apps Download Group',
};

const REMOVAL_STATUS_LABELS: Record<RemovalStatus, string> = {
  none: '—',
  remove_pending: 'Remove Pending',
  removed: 'Removed',
  renewed: 'Renewed',
};

export function AdminDashboard({ onCatalogChanged, onExit }: AdminDashboardProps) {
  const [authStatus, setAuthStatus] = useState<{
    configured: boolean;
    envCredsActive: boolean;
    envEmailRequired: boolean;
    claimed: boolean;
    claimDisabled?: boolean;
    isServerless?: boolean;
  } | null>(null);
  const [authenticated, setAuthenticated] = useState<boolean>(Boolean(getAdminToken()));
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [managedSection, setManagedSection] = useState<string>('home');
  const [bulkDefaultSlug, setBulkDefaultSlug] = useState<string>('home');
  const [dramas, setDramas] = useState<Drama[]>([]);
  const [socialLinks, setSocialLinks] = useState<SocialLinks>({
    whatsappUrl: '',
    whatsappEnabled: false,
    telegramUrl: '',
    telegramEnabled: false,
    updatedAt: '',
  });
  const [privateGroups, setPrivateGroups] = useState<PrivateWhatsAppGroups>({
    goldenMoviesUrl: '',
    goldenMoviesEnabled: false,
    diamondMoviesUrl: '',
    diamondMoviesEnabled: false,
    appsDownloadUrl: '',
    appsDownloadEnabled: false,
    updatedAt: '',
  });
  const [membershipSettings, setMembershipSettings] = useState<MembershipSettings>({
    enrollmentEnabled: true,
    rewardedAdsEnabled: false,
    providerName: '',
    providerAppId: '',
    providerUnitId: '',
    goldenRequiredAds: 15,
    diamondRequiredAds: 25,
    goldenDurationMonths: 3,
    diamondDurationMonths: 6,
    unavailableMessage: '',
    updatedAt: '',
  });
  const [providerStatus, setProviderStatus] = useState<MembershipProviderStatus | null>(null);
  const [members, setMembers] = useState<PublicUser[]>([]);
  const [expiredRecords, setExpiredRecords] = useState<MembershipHistoryRecord[]>([]);
  const [expiredCounts, setExpiredCounts] = useState({
    removePending: 0,
    removed: 0,
    renewed: 0,
    totalExpired: 0,
  });
  const [expiredStatusTab, setExpiredStatusTab] = useState<'remove_pending' | 'removed' | 'renewed'>(
    'remove_pending',
  );
  const [expiredPlanFilter, setExpiredPlanFilter] = useState<'all' | 'golden' | 'diamond'>('all');
  const [expiredGroupFilter, setExpiredGroupFilter] = useState<'all' | WhatsAppGroupKey>('all');
  const [expiredFromDate, setExpiredFromDate] = useState('');
  const [expiredToDate, setExpiredToDate] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [rewardEvents, setRewardEvents] = useState<RewardAdEvent[]>([]);
  const [eventFilter, setEventFilter] = useState<'all' | 'verified' | 'suspicious'>('all');
  const [auditLogs, setAuditLogs] = useState<MembershipAuditLog[]>([]);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [threadMessages, setThreadMessages] = useState<ChatMessage[]>([]);
  const [replyText, setReplyText] = useState('');
  const [settings, setSettings] = useState<SiteSettings | null>(null);

  // Poster manager selection, reordering, optional edit drawer, revoke & mark-removed modals
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingDrama, setEditingDrama] = useState<Drama | null>(null);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<PublicUser | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [revoking, setRevoking] = useState(false);

  const [removeTarget, setRemoveTarget] = useState<MembershipHistoryRecord | null>(null);
  const [removeNote, setRemoveNote] = useState('');
  const [removeConfirmed, setRemoveConfirmed] = useState(false);
  const [markingRemoved, setMarkingRemoved] = useState(false);

  const flash = useCallback((type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  useEffect(() => {
    api
      .getAdminAuthStatus()
      .then((res) => setAuthStatus(res))
      .catch(() => setAuthError('Unable to reach server authentication status.'));
  }, []);

  const loadAllAdminData = useCallback(async () => {
    if (!getAdminToken()) return;
    try {
      const [ov, catRes, dr, sl, pg, ms, mb, exp, ev, al, ch, st] = await Promise.all([
        api.getAdminOverview(),
        api.getAdminCategories(),
        api.getDramas(),
        api.getAdminSocialLinks(),
        api.getAdminPrivateGroups(),
        api.getAdminMembershipSettings(),
        api.getAdminMembershipUsers(),
        api.getAdminExpiredMembers({
          status: expiredStatusTab,
          plan: expiredPlanFilter,
          group: expiredGroupFilter,
          fromDate: expiredFromDate || undefined,
          toDate: expiredToDate || undefined,
        }),
        api.getAdminRewardEvents(eventFilter),
        api.getAdminAuditLogs(),
        api.getAdminChats(),
        api.getAdminSettings(),
      ]);
      setOverview(ov);
      setCategories(catRes.categories || []);
      setDramas(dr.dramas);
      setSocialLinks(sl.socialLinks);
      setPrivateGroups(pg.groups);
      setMembershipSettings(ms.settings);
      setProviderStatus(ms.providerStatus);
      setMembers(mb.users);
      setExpiredRecords(exp.records);
      setExpiredCounts(exp.counts);
      setRewardEvents(ev.events);
      setAuditLogs(al.logs);
      setThreads(ch.threads);
      setSettings(st.settings);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401 || status === 403) {
        setAdminToken(null);
        setAuthenticated(false);
      } else {
        flash('error', err instanceof Error ? err.message : 'Failed to load dashboard data.');
      }
    }
  }, [
    flash,
    eventFilter,
    expiredStatusTab,
    expiredPlanFilter,
    expiredGroupFilter,
    expiredFromDate,
    expiredToDate,
  ]);

  useEffect(() => {
    if (authenticated) {
      void loadAllAdminData();
    }
  }, [authenticated, loadAllAdminData]);

  // Clear selection when switching poster tabs
  useEffect(() => {
    setSelectedIds([]);
  }, [tab]);

  const handleClaimOrLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const isClaimFlow = Boolean(authStatus && !authStatus.configured && !authStatus.claimDisabled);
      const res = isClaimFlow
        ? await api.claimAdmin({ email: loginEmail, password: loginPassword })
        : await api.loginAdmin({ email: loginEmail, password: loginPassword });
      setAdminToken(res.token);
      setAuthenticated(true);
      setLoginPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      await api.logout('admin');
    } catch {
      // ignore
    }
    setAdminToken(null);
    setAuthenticated(false);
    onExit();
  };

  const activePlacement: string | null = tab === 'posters' ? managedSection : null;

  const placementItems = activePlacement
    ? activePlacement === 'all'
      ? dramas
      : dramas.filter((d) => d.placement === activePlacement)
    : [];

  const handleReplacePosterFile = async (id: string, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type)) {
      flash('error', 'Only AVIF, WebP, JPG, or PNG poster images are allowed.');
      return;
    }
    setReplacingId(id);
    try {
      const opt = await optimizePosterImage(file);
      await api.replaceDramaPoster(id, opt.file);
      await loadAllAdminData();
      await onCatalogChanged();
      flash('success', 'Poster image replaced and optimized.');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to replace poster.');
    } finally {
      setReplacingId(null);
    }
  };

  const handleMovePoster = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= placementItems.length) return;
    const reordered = [...placementItems];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    try {
      await api.reorderDramas(reordered.map((d) => d.id));
      await loadAllAdminData();
      await onCatalogChanged();
      flash('success', 'Poster order updated.');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Reorder failed.');
    }
  };

  const handleDeletePoster = async (id: string) => {
    try {
      await api.deleteDrama(id);
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      await loadAllAdminData();
      await onCatalogChanged();
      flash('success', 'Poster deleted.');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleSetHeroBanner = async (dramaId: string) => {
    try {
      await api.updateAdminSettings({ featuredHeroDramaId: dramaId });
      await loadAllAdminData();
      await onCatalogChanged();
      flash('success', 'Homepage hero banner updated.');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to update hero banner.');
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    try {
      const res = await api.bulkDeleteDramas(selectedIds);
      setSelectedIds([]);
      await loadAllAdminData();
      await onCatalogChanged();
      flash('success', `Deleted ${res.deletedCount} selected poster(s).`);
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Bulk delete failed.');
    }
  };

  const handleSaveOptionalDetails = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingDrama) return;
    try {
      await api.updateDrama(editingDrama.id, {
        title: editingDrama.title,
        description: editingDrama.description,
        category: editingDrama.category,
        placement: editingDrama.placement,
        rowSection: editingDrama.rowSection,
        language: editingDrama.language,
        season: editingDrama.season,
        episodes: editingDrama.episodes,
        year: editingDrama.year,
        rating: editingDrama.rating,
        featured: editingDrama.featured,
        trending: editingDrama.trending,
        officialWatchInfo: editingDrama.officialWatchInfo || '',
        officialWatchUrl: editingDrama.officialWatchUrl || '',
      });
      setEditingDrama(null);
      await loadAllAdminData();
      await onCatalogChanged();
      flash('success', 'Poster details updated.');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleSaveSocialLinks = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.updateAdminSocialLinks(socialLinks);
      await loadAllAdminData();
      await onCatalogChanged();
      flash('success', 'WhatsApp & Telegram links updated live on SERIESVERSE.');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to save social links.');
    }
  };

  const handleSavePrivateGroups = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.updateAdminPrivateGroups(privateGroups);
      await loadAllAdminData();
      flash('success', 'Private membership WhatsApp group URLs saved securely.');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to save private group URLs.');
    }
  };

  const handleSaveMembershipSettings = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.updateAdminMembershipSettings(membershipSettings);
      await loadAllAdminData();
      await onCatalogChanged();
      flash('success', 'Membership & rewarded-ad settings saved.');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to save membership settings.');
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    try {
      await api.updateAdminSettings(settings);
      await loadAllAdminData();
      await onCatalogChanged();
      flash('success', 'Website settings saved.');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to save settings.');
    }
  };

  const handleOpenThread = async (threadId: string) => {
    setSelectedThreadId(threadId);
    try {
      const res = await api.getAdminChatThread(threadId);
      setThreadMessages(res.messages);
      await loadAllAdminData();
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to load messages.');
    }
  };

  const handleReplyChat = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedThreadId || !replyText.trim()) return;
    try {
      const res = await api.replyAdminChat(selectedThreadId, replyText.trim());
      setThreadMessages((prev) => [...prev, res.message]);
      setReplyText('');
      await loadAllAdminData();
      flash('success', 'Reply sent.');
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Reply failed.');
    }
  };

  const handleConfirmRevoke = async (e: FormEvent) => {
    e.preventDefault();
    if (!revokeTarget || revokeReason.trim().length < 5) {
      flash('error', 'Enter a revocation reason (minimum 5 characters).');
      return;
    }
    setRevoking(true);
    try {
      await api.revokeMembership(revokeTarget.id, revokeReason.trim());
      setRevokeTarget(null);
      setRevokeReason('');
      await loadAllAdminData();
      flash('success', `Membership revoked and queued for WhatsApp removal for ${revokeTarget.name}.`);
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to revoke membership.');
    } finally {
      setRevoking(false);
    }
  };

  const handleCopyText = async (key: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      flash('error', 'Unable to copy to clipboard on this browser.');
    }
  };

  const handleConfirmMarkRemoved = async (e: FormEvent) => {
    e.preventDefault();
    if (!removeTarget || !removeConfirmed) {
      flash('error', 'Confirm that you have manually removed this member from WhatsApp first.');
      return;
    }
    setMarkingRemoved(true);
    try {
      await api.markGroupRemoved(removeTarget.id, removeNote.trim(), true);
      setRemoveTarget(null);
      setRemoveNote('');
      setRemoveConfirmed(false);
      await loadAllAdminData();
      flash('success', `Recorded manual WhatsApp removal for ${removeTarget.userName}.`);
    } catch (err) {
      flash('error', err instanceof Error ? err.message : 'Failed to confirm removal.');
    } finally {
      setMarkingRemoved(false);
    }
  };

  const getPrivateGroupUrl = (groupKey: WhatsAppGroupKey): string => {
    if (groupKey === 'golden_movies') return privateGroups.goldenMoviesUrl;
    if (groupKey === 'diamond_movies') return privateGroups.diamondMoviesUrl;
    return privateGroups.appsDownloadUrl;
  };

  // ---------------- LOGIN / INITIAL SETUP ----------------
  if (!authenticated) {
    const isClaimFlow = Boolean(authStatus && !authStatus.configured && !authStatus.claimDisabled);
    const needsEnvConfig = Boolean(authStatus && !authStatus.configured && authStatus.claimDisabled);
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-[#060608] px-4 py-16">
        <div className="mx-auto max-w-md rounded-xl border border-white/10 bg-[#0B0B0F] p-7">
          <p className="text-xs font-semibold tracking-[0.2em] uppercase text-[#D4AF37]">
            Protected Area
          </p>
          <h1 className="font-display mt-2 text-3xl font-semibold text-[#F4F2ED]">
            {isClaimFlow ? 'Initial Admin Setup' : 'SERIESVERSE Admin Login'}
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-zinc-400">
            {needsEnvConfig
              ? 'Server administrator credentials are not configured yet. Add ADMIN_EMAIL and ADMIN_PASSWORD in Netlify Site Configuration → Environment variables and trigger a redeploy.'
              : isClaimFlow
                ? 'No administrator credentials are set yet. Configure ADMIN_EMAIL and ADMIN_PASSWORD in Settings → Secrets, or claim this console once below.'
                : 'Sign in with your administrator email and password configured via secure server environment variables.'}
          </p>

          <form onSubmit={handleClaimOrLogin} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-email" className="block text-xs font-medium text-zinc-300">
                Admin Email
              </label>
              <input
                id="admin-email"
                type="email"
                required={!authStatus?.envCredsActive || authStatus.envEmailRequired}
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="admin@seriesverse.com"
                className="mt-1.5 h-11 w-full rounded-md border border-white/10 bg-[#060608] px-3.5 text-sm text-[#F4F2ED] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-xs font-medium text-zinc-300">
                Admin Password
              </label>
              <input
                id="admin-password"
                type="password"
                required
                minLength={authStatus?.envCredsActive ? 1 : 8}
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Enter password"
                className="mt-1.5 h-11 w-full rounded-md border border-white/10 bg-[#060608] px-3.5 text-sm text-[#F4F2ED] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            {authError && (
              <p role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="w-full rounded-md bg-[#D4AF37] py-2.5 text-sm font-semibold text-[#090805] hover:bg-[#E5C35A] disabled:opacity-50 cursor-pointer"
            >
              {authBusy ? 'Verifying...' : isClaimFlow ? 'Claim & Open Dashboard' : 'Sign In to Console'}
            </button>
          </form>

          {authStatus?.envCredsActive && (
            <p className="mt-4 text-[11px] text-zinc-500">
              Verified against server environment secrets (<span className="font-mono-tabular">ADMIN_EMAIL</span> / <span className="font-mono-tabular">ADMIN_PASSWORD</span>).
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#060608] text-[#F4F2ED]">
      <div className="mx-auto grid max-w-[1440px] grid-cols-1 lg:grid-cols-[240px_1fr]">
        {/* Sidebar */}
        <aside className="border-b border-white/[0.08] bg-[#08080C] p-4 lg:min-h-[calc(100vh-4rem)] lg:border-b-0 lg:border-r">
          <div className="mb-5 px-2">
            <p className="text-xs font-semibold tracking-[0.16em] uppercase text-[#D4AF37]">
              SERIESVERSE Admin
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500">Every Series, Every Story.</p>
          </div>

          <nav className="flex gap-1 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
            {TABS.map((item) => {
              const Icon = item.icon;
              const isActive = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#D4AF37]/15 text-[#F5D076]'
                      : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.key === 'expired' && overview && overview.removePendingCount > 0 && (
                    <span className="ml-auto font-mono-tabular text-[11px] font-semibold text-amber-300">
                      {overview.removePendingCount}
                    </span>
                  )}
                  {item.key === 'chats' && overview && overview.unreadThreads > 0 && (
                    <span className="ml-auto font-mono-tabular text-[11px] text-[#C084FC]">
                      {overview.unreadThreads}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="mt-6 border-t border-white/[0.08] pt-4 hidden lg:block">
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-zinc-400 hover:bg-white/[0.04] hover:text-red-300 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </aside>

        {/* Main Panel */}
        <main className="p-5 sm:p-7 lg:p-8 min-w-0">
          {notice && (
            <div
              role="status"
              className={`mb-6 rounded-md border px-4 py-2.5 text-xs ${
                notice.type === 'success'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                  : 'border-red-500/35 bg-red-500/10 text-red-200'
              }`}
            >
              {notice.text}
            </div>
          )}

          {/* OVERVIEW */}
          {tab === 'overview' && overview && (
            <div className="space-y-8">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
                <h1 className="font-display text-3xl font-semibold">Dashboard Overview</h1>
                <button
                  type="button"
                  onClick={() => setTab('bulk-upload')}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#090805] hover:bg-[#E5C35A] cursor-pointer"
                >
                  <Upload className="h-4 w-4" />
                  Bulk Upload Posters
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                {[
                  { label: 'Total Series', value: overview.totalDramas, target: 'posters' as AdminTab, section: 'all' },
                  { label: 'Homepage Posters', value: overview.placementCounts.home || 0, target: 'posters' as AdminTab, section: 'home' },
                  { label: 'Dynamic Categories', value: overview.totalCategories || categories.length, target: 'categories' as AdminTab, section: '' },
                  { label: 'Featured Series', value: overview.featuredDramas, target: 'settings' as AdminTab, section: '' },
                ].map((stat) => (
                  <button
                    key={stat.label}
                    type="button"
                    onClick={() => {
                      if (stat.section) setManagedSection(stat.section);
                      setTab(stat.target);
                    }}
                    className="rounded-lg border border-white/[0.08] bg-[#0B0B0F] p-5 text-left hover:border-[#D4AF37]/40 transition-colors cursor-pointer"
                  >
                    <p className="text-xs text-zinc-400">{stat.label}</p>
                    <p className="font-mono-tabular mt-2 text-3xl font-semibold text-[#F4F2ED]">{stat.value}</p>
                    <p className="mt-1 text-[11px] text-[#D4AF37]">Manage →</p>
                  </button>
                ))}
              </div>

              <div>
                <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">
                  Membership Lifecycle Summary
                </h2>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
                  <button
                    type="button"
                    onClick={() => setTab('membership')}
                    className="rounded-lg border border-[#D4AF37]/25 bg-[#0B0B0F] p-4 text-left hover:border-[#D4AF37]/60 transition-colors cursor-pointer"
                  >
                    <p className="text-[11px] text-zinc-400">Active Golden Members</p>
                    <p className="font-mono-tabular mt-1.5 text-2xl font-semibold text-[#F5D076]">
                      {overview.goldenMembers}
                    </p>
                    <p className="mt-1 text-[10px] text-zinc-500">15 ads · 3 mo</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('membership')}
                    className="rounded-lg border border-sky-400/25 bg-[#0B0B0F] p-4 text-left hover:border-sky-400/60 transition-colors cursor-pointer"
                  >
                    <p className="text-[11px] text-zinc-400">Active Diamond Members</p>
                    <p className="font-mono-tabular mt-1.5 text-2xl font-semibold text-sky-300">
                      {overview.diamondMembers}
                    </p>
                    <p className="mt-1 text-[10px] text-zinc-500">25 ads · 6 mo</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('expired')}
                    className="rounded-lg border border-red-500/25 bg-[#0B0B0F] p-4 text-left hover:border-red-400/60 transition-colors cursor-pointer"
                  >
                    <p className="text-[11px] text-zinc-400">Expired Members</p>
                    <p className="font-mono-tabular mt-1.5 text-2xl font-semibold text-red-300">
                      {overview.expiredMembers}
                    </p>
                    <p className="mt-1 text-[10px] text-zinc-500">Pending + removed</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExpiredStatusTab('remove_pending');
                      setTab('expired');
                    }}
                    className="rounded-lg border border-amber-500/30 bg-[#0B0B0F] p-4 text-left hover:border-amber-400/60 transition-colors cursor-pointer"
                  >
                    <p className="text-[11px] text-zinc-400">Remove Pending</p>
                    <p className="font-mono-tabular mt-1.5 text-2xl font-semibold text-amber-300">
                      {overview.removePendingCount}
                    </p>
                    <p className="mt-1 text-[10px] text-amber-200/70">Action needed →</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExpiredStatusTab('removed');
                      setTab('expired');
                    }}
                    className="rounded-lg border border-white/[0.1] bg-[#0B0B0F] p-4 text-left hover:border-white/30 transition-colors cursor-pointer"
                  >
                    <p className="text-[11px] text-zinc-400">Removed Members</p>
                    <p className="font-mono-tabular mt-1.5 text-2xl font-semibold text-zinc-200">
                      {overview.removedCount}
                    </p>
                    <p className="mt-1 text-[10px] text-zinc-500">Confirmed in WA</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExpiredStatusTab('renewed');
                      setTab('expired');
                    }}
                    className="rounded-lg border border-emerald-500/25 bg-[#0B0B0F] p-4 text-left hover:border-emerald-400/60 transition-colors cursor-pointer"
                  >
                    <p className="text-[11px] text-zinc-400">Renewed Members</p>
                    <p className="font-mono-tabular mt-1.5 text-2xl font-semibold text-emerald-300">
                      {overview.renewedCount}
                    </p>
                    <p className="mt-1 text-[10px] text-zinc-500">New cycle active</p>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-white/[0.08] bg-[#0B0B0F] p-5">
                  <p className="text-xs text-zinc-400">Verified Ad Events</p>
                  <p className="font-mono-tabular mt-2 text-2xl font-semibold text-emerald-300">
                    {overview.verifiedAdEvents}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500">
                    {overview.suspiciousAdEvents} flagged / duplicate
                  </p>
                </div>
                <div className="rounded-lg border border-white/[0.08] bg-[#0B0B0F] p-5">
                  <p className="text-xs text-zinc-400">Chat Inbox</p>
                  <p className="font-mono-tabular mt-2 text-2xl font-semibold">{overview.totalThreads}</p>
                  <p className="mt-1 text-[11px] text-[#C084FC]">{overview.unreadThreads} unread</p>
                </div>
              </div>
            </div>
          )}

          {/* DYNAMIC CATEGORY MANAGEMENT TAB */}
          {tab === 'categories' && (
            <AdminCategoriesTab
              categories={categories}
              dramas={dramas}
              onRefresh={async () => {
                await loadAllAdminData();
                await onCatalogChanged();
              }}
              onJumpToBulkUpload={(slug) => {
                setBulkDefaultSlug(slug);
                setTab('bulk-upload');
              }}
              onNotice={flash}
            />
          )}

          {/* BILINGUAL GUIDELINES EDITOR (URDU / ENGLISH) */}
          {tab === 'guidelines' && <AdminGuidelinesTab onNotice={flash} />}

          {/* DEDICATED BULK UPLOAD TAB */}
          {tab === 'bulk-upload' && (
            <div className="space-y-6">
              <div className="border-b border-white/[0.08] pb-4">
                <h1 className="font-display text-3xl font-semibold">Bulk Image Upload</h1>
                <p className="mt-1 text-xs text-zinc-400">
                  Choose any custom quantity (10, 20, 30, 50, 100+) for Homepage or any category. New uploads use Backblaze B2 private storage when configured.
                </p>
              </div>
              <AdminBulkUploader
                defaultPlacement={bulkDefaultSlug}
                categories={categories}
                onCompleted={async () => {
                  await loadAllAdminData();
                  await onCatalogChanged();
                }}
                onNotice={flash}
              />
            </div>
          )}

          {/* UNIFIED DYNAMIC POSTERS MANAGER */}
          {activePlacement && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D4AF37]/30 pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
                    Catalog Poster Manager
                  </p>
                  <h1 className="font-display mt-1 text-3xl font-semibold">
                    {activePlacement === 'all'
                      ? 'All Catalog Posters'
                      : activePlacement === 'home'
                        ? 'Homepage Mixed Posters'
                        : categories.find((c) => c.slug === activePlacement)?.name || activePlacement}
                  </h1>
                  <p className="mt-1 text-xs text-zinc-400">
                    {placementItems.length} posters currently displayed in this view.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={managedSection}
                    onChange={(e) => {
                      setManagedSection(e.target.value);
                      setSelectedIds([]);
                    }}
                    className="h-9 rounded-md border border-white/15 bg-[#0B0B0F] px-3 text-xs text-zinc-200 focus:border-[#D4AF37] focus:outline-none"
                  >
                    <option value="home">Homepage Posters</option>
                    <option value="all">All Posters ({dramas.length})</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.slug}>
                        {c.name} ({c.count ?? 0})
                      </option>
                    ))}
                  </select>

                  {selectedIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleBulkDelete()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-red-500/40 bg-red-500/15 px-3.5 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/25 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete Selected ({selectedIds.length})
                    </button>
                  )}
                </div>
              </div>

              <AdminBulkUploader
                defaultPlacement={activePlacement === 'all' ? 'home' : activePlacement}
                lockPlacement={activePlacement !== 'all'}
                categories={categories}
                onCompleted={async () => {
                  await loadAllAdminData();
                  await onCatalogChanged();
                }}
                onNotice={flash}
              />

              {/* Managed Poster Grid with Sort, Replace, Optional Edit, Delete */}
              {placementItems.length === 0 ? (
                <div className="rounded-lg border border-white/[0.08] bg-[#0B0B0F] p-10 text-center text-xs text-zinc-500">
                  No posters in this section yet. Select multiple images above to upload your first batch.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                  {placementItems.map((item, idx) => {
                    const checked = selectedIds.includes(item.id);
                    return (
                      <div
                        key={item.id}
                        className={`overflow-hidden rounded-lg border bg-[#0B0B0F] ${
                          checked ? 'border-[#D4AF37]' : 'border-white/[0.09]'
                        }`}
                      >
                        <div className="relative aspect-[3/4] w-full bg-black">
                          {item.posterUrl ? (
                            <img
                              src={item.posterUrl}
                              alt={item.title || `Poster #${idx + 1}`}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center p-3 text-center text-xs text-zinc-500">
                              {item.title || 'No image'}
                            </div>
                          )}

                          <label className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded bg-black/75 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                setSelectedIds((prev) =>
                                  e.target.checked
                                    ? [...prev, item.id]
                                    : prev.filter((x) => x !== item.id),
                                );
                              }}
                              className="accent-[#D4AF37]"
                            />
                          </label>

                          <span className="font-mono-tabular absolute right-2 top-2 rounded bg-black/75 px-1.5 py-0.5 text-[10px] text-zinc-300">
                            #{idx + 1}
                          </span>
                        </div>

                        <div className="p-2.5 space-y-2">
                          <p className="truncate text-xs font-medium text-zinc-200">
                            {item.title || 'Poster-only entry'}
                          </p>
                          {activePlacement === 'home' && (
                            <p className="text-[10px] capitalize text-zinc-500">
                              Row: {item.rowSection}
                            </p>
                          )}

                          <div className="flex items-center justify-between gap-1 pt-1 border-t border-white/[0.06]">
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => void handleMovePoster(idx, -1)}
                                aria-label="Move earlier"
                                className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-25 cursor-pointer"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === placementItems.length - 1}
                                onClick={() => void handleMovePoster(idx, 1)}
                                aria-label="Move later"
                                className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-25 cursor-pointer"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            <div className="flex items-center gap-0.5">
                              {activePlacement === 'home' && item.posterUrl && (
                                <button
                                  type="button"
                                  onClick={() => void handleSetHeroBanner(item.id)}
                                  title={
                                    settings?.featuredHeroDramaId === item.id
                                      ? 'Current Homepage Hero Banner'
                                      : 'Set as Homepage Hero Banner'
                                  }
                                  className={`rounded p-1 cursor-pointer ${
                                    settings?.featuredHeroDramaId === item.id
                                      ? 'text-[#D4AF37]'
                                      : 'text-zinc-400 hover:bg-[#D4AF37]/20 hover:text-[#F5D076]'
                                  }`}
                                >
                                  <Star
                                    className={`h-3.5 w-3.5 ${
                                      settings?.featuredHeroDramaId === item.id ? 'fill-[#D4AF37]' : ''
                                    }`}
                                  />
                                </button>
                              )}
                              <label
                                title="Replace poster image"
                                className="rounded p-1 text-zinc-400 hover:bg-[#D4AF37]/20 hover:text-[#F5D076] cursor-pointer"
                              >
                                <RefreshCw className={`h-3.5 w-3.5 ${replacingId === item.id ? 'animate-spin' : ''}`} />
                                <input
                                  type="file"
                                  accept="image/avif,image/webp,image/jpeg,image/png"
                                  className="hidden"
                                  onChange={(e) => void handleReplacePosterFile(item.id, e)}
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => setEditingDrama(item)}
                                title="Edit optional details"
                                className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeletePoster(item.id)}
                                title="Delete poster"
                                className="rounded p-1 text-zinc-400 hover:bg-red-500/20 hover:text-red-300 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* PUBLIC SOCIAL LINKS (STRICTLY SEPARATE FROM PRIVATE MEMBERSHIP GROUPS) */}
          {tab === 'social' && (
            <div className="max-w-2xl space-y-6">
              <div className="border-b border-white/[0.08] pb-4">
                <h1 className="font-display text-3xl font-semibold">Public Community Links</h1>
                <p className="mt-1 text-xs text-zinc-400">
                  Displayed publicly in the website footer. Do NOT paste private Golden, Diamond, or Apps Download group URLs here — manage those inside Membership &amp; Groups.
                </p>
              </div>
              <form onSubmit={handleSaveSocialLinks} className="rounded-lg border border-white/[0.08] bg-[#0B0B0F] p-6 space-y-6">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-emerald-300">WhatsApp Group URL</label>
                    <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={socialLinks.whatsappEnabled}
                        onChange={(e) => setSocialLinks({ ...socialLinks, whatsappEnabled: e.target.checked })}
                        className="accent-emerald-500"
                      />
                      Enabled
                    </label>
                  </div>
                  <input
                    type="url"
                    value={socialLinks.whatsappUrl}
                    onChange={(e) => setSocialLinks({ ...socialLinks, whatsappUrl: e.target.value })}
                    placeholder="https://chat.whatsapp.com/..."
                    className="h-11 w-full rounded-md border border-white/10 bg-[#060608] px-3.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-sky-300">Telegram Group URL</label>
                    <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={socialLinks.telegramEnabled}
                        onChange={(e) => setSocialLinks({ ...socialLinks, telegramEnabled: e.target.checked })}
                        className="accent-sky-400"
                      />
                      Enabled
                    </label>
                  </div>
                  <input
                    type="url"
                    value={socialLinks.telegramUrl}
                    onChange={(e) => setSocialLinks({ ...socialLinks, telegramUrl: e.target.value })}
                    placeholder="https://t.me/..."
                    className="h-11 w-full rounded-md border border-white/10 bg-[#060608] px-3.5 text-sm focus:border-sky-400 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  className="rounded-md bg-[#D4AF37] px-5 py-2.5 text-xs font-semibold text-[#090805] hover:bg-[#E5C35A] cursor-pointer"
                >
                  Save Social Links
                </button>
              </form>
            </div>
          )}

          {/* MEMBERSHIP, PRIVATE WHATSAPP GROUPS & REWARDED-AD SETTINGS */}
          {tab === 'membership' && (
            <div className="space-y-8">
              <div className="border-b border-white/[0.08] pb-4">
                <h1 className="font-display text-3xl font-semibold">
                  Membership &amp; Private WhatsApp Groups
                </h1>
                <p className="mt-1 text-xs text-zinc-400">
                  Manage private Golden &amp; Diamond WhatsApp group links, rewarded-ad verification settings, and member access. Private group URLs are never exposed on public endpoints.
                </p>
              </div>

              {/* 3 Private WhatsApp Group Links */}
              <form
                onSubmit={handleSavePrivateGroups}
                className="rounded-xl border border-[#D4AF37]/25 bg-[#0B0B0F] p-6 space-y-5"
              >
                <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] pb-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-[#F4F2ED]">
                      <Lock className="h-4 w-4 text-[#D4AF37]" />
                      Private Membership WhatsApp Groups
                    </h2>
                    <p className="mt-1 text-xs text-zinc-400">
                      Protected server-side: Free/expired users get zero links. Golden gets Golden Movies only. Diamond gets Diamond Movies &amp; Apps Download.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-[#F5D076]">Golden Movies Group</label>
                      <label className="flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={privateGroups.goldenMoviesEnabled}
                          onChange={(e) =>
                            setPrivateGroups({ ...privateGroups, goldenMoviesEnabled: e.target.checked })
                          }
                          className="accent-[#D4AF37]"
                        />
                        Enabled
                      </label>
                    </div>
                    <input
                      type="url"
                      value={privateGroups.goldenMoviesUrl}
                      onChange={(e) =>
                        setPrivateGroups({ ...privateGroups, goldenMoviesUrl: e.target.value })
                      }
                      placeholder="https://chat.whatsapp.com/..."
                      className="h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-xs focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-sky-300">Diamond Movies Group</label>
                      <label className="flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={privateGroups.diamondMoviesEnabled}
                          onChange={(e) =>
                            setPrivateGroups({ ...privateGroups, diamondMoviesEnabled: e.target.checked })
                          }
                          className="accent-sky-400"
                        />
                        Enabled
                      </label>
                    </div>
                    <input
                      type="url"
                      value={privateGroups.diamondMoviesUrl}
                      onChange={(e) =>
                        setPrivateGroups({ ...privateGroups, diamondMoviesUrl: e.target.value })
                      }
                      placeholder="https://chat.whatsapp.com/..."
                      className="h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-xs focus:border-sky-400 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-sky-200">Apps Download Group</label>
                      <label className="flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={privateGroups.appsDownloadEnabled}
                          onChange={(e) =>
                            setPrivateGroups({ ...privateGroups, appsDownloadEnabled: e.target.checked })
                          }
                          className="accent-sky-300"
                        />
                        Enabled
                      </label>
                    </div>
                    <input
                      type="url"
                      value={privateGroups.appsDownloadUrl}
                      onChange={(e) =>
                        setPrivateGroups({ ...privateGroups, appsDownloadUrl: e.target.value })
                      }
                      placeholder="https://chat.whatsapp.com/..."
                      className="h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-xs focus:border-sky-300 focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="rounded-md bg-[#D4AF37] px-5 py-2.5 text-xs font-semibold text-[#090805] hover:bg-[#E5C35A] cursor-pointer"
                >
                  Save Private Group Links
                </button>
              </form>

              {/* Rewarded-Ad Provider Settings */}
              <form
                onSubmit={handleSaveMembershipSettings}
                className="rounded-xl border border-white/[0.08] bg-[#0B0B0F] p-6 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[#F4F2ED]">
                      Rewarded-Ad Provider Configuration (SSV)
                    </h2>
                    <p className="mt-1 text-xs text-zinc-400">
                      Requires server secret <span className="font-mono-tabular text-zinc-300">REWARDED_AD_WEBHOOK_SECRET</span> for HMAC-SHA256 verification.
                    </p>
                  </div>
                  <span
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                      providerStatus?.secretConfigured
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-200 border border-amber-500/30'
                    }`}
                  >
                    {providerStatus?.secretConfigured ? 'Webhook Secret Set' : 'Secret Not Set (Safely Disabled)'}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                  <label className="flex items-center gap-2.5 rounded-md border border-white/10 bg-black/40 p-3.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={membershipSettings.enrollmentEnabled}
                      onChange={(e) =>
                        setMembershipSettings({
                          ...membershipSettings,
                          enrollmentEnabled: e.target.checked,
                        })
                      }
                      className="accent-[#D4AF37]"
                    />
                    Enable Membership Enrollment
                  </label>
                  <label className="flex items-center gap-2.5 rounded-md border border-white/10 bg-black/40 p-3.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={membershipSettings.rewardedAdsEnabled}
                      onChange={(e) =>
                        setMembershipSettings({
                          ...membershipSettings,
                          rewardedAdsEnabled: e.target.checked,
                        })
                      }
                      className="accent-[#D4AF37]"
                    />
                    Accept Verified Rewarded-Ad Callbacks
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
                  <div>
                    <label className="block text-zinc-300">Ad Provider Name</label>
                    <input
                      type="text"
                      value={membershipSettings.providerName}
                      onChange={(e) =>
                        setMembershipSettings({ ...membershipSettings, providerName: e.target.value })
                      }
                      placeholder="e.g., Google AdMob / AppLovin"
                      className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#060608] px-3 focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-zinc-300">Provider App ID</label>
                    <input
                      type="text"
                      value={membershipSettings.providerAppId}
                      onChange={(e) =>
                        setMembershipSettings({ ...membershipSettings, providerAppId: e.target.value })
                      }
                      placeholder="Optional public App ID"
                      className="font-mono-tabular mt-1 h-9 w-full rounded-md border border-white/10 bg-[#060608] px-3 focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-zinc-300">Rewarded Ad Unit ID</label>
                    <input
                      type="text"
                      value={membershipSettings.providerUnitId}
                      onChange={(e) =>
                        setMembershipSettings({ ...membershipSettings, providerUnitId: e.target.value })
                      }
                      placeholder="Optional public Unit ID"
                      className="font-mono-tabular mt-1 h-9 w-full rounded-md border border-white/10 bg-[#060608] px-3 focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-zinc-300">Message Shown When Rewarded Ads Are Unavailable</label>
                  <textarea
                    rows={2}
                    value={membershipSettings.unavailableMessage}
                    onChange={(e) =>
                      setMembershipSettings({
                        ...membershipSettings,
                        unavailableMessage: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-md border border-white/10 bg-[#060608] p-3 text-xs focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  className="rounded-md bg-[#D4AF37] px-5 py-2.5 text-xs font-semibold text-[#090805] hover:bg-[#E5C35A] cursor-pointer"
                >
                  Save Rewarded-Ad Settings
                </button>
              </form>

              {/* Members Table */}
              <div className="space-y-3">
                <h2 className="font-display text-2xl font-semibold">Registered Members</h2>
                <div className="overflow-x-auto rounded-lg border border-white/[0.08] bg-[#0B0B0F]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/[0.08] text-zinc-400">
                      <tr>
                        <th className="px-4 py-3 font-medium">Member</th>
                        <th className="px-4 py-3 font-medium">WhatsApp #</th>
                        <th className="px-4 py-3 font-medium">Tier / Status</th>
                        <th className="px-4 py-3 font-medium">Cycle Ads (G / D)</th>
                        <th className="px-4 py-3 font-medium">Expires</th>
                        <th className="px-4 py-3 font-medium">Removal Status</th>
                        <th className="px-4 py-3 font-medium text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {members.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-zinc-500">
                            No registered members yet.
                          </td>
                        </tr>
                      ) : (
                        members.map((m) => (
                          <tr key={m.id}>
                            <td className="px-4 py-3">
                              <p className="font-medium text-[#F4F2ED]">{m.name}</p>
                              <p className="text-[11px] text-zinc-500">{m.email}</p>
                            </td>
                            <td className="px-4 py-3 font-mono-tabular text-zinc-300">
                              {m.whatsappNumber || <span className="text-zinc-600">Not set</span>}
                            </td>
                            <td className="px-4 py-3">
                              {m.isActiveMember && m.membershipTier === 'diamond' ? (
                                <span className="text-sky-300 font-semibold">Diamond (6 mo)</span>
                              ) : m.isActiveMember && m.membershipTier === 'golden' ? (
                                <span className="text-[#F5D076] font-semibold">Golden (3 mo)</span>
                              ) : m.isExpired ? (
                                <span className="text-red-300">Expired</span>
                              ) : (
                                <span className="text-zinc-500">Free</span>
                              )}
                            </td>
                            <td className="px-4 py-3 font-mono-tabular text-zinc-300">
                              {m.goldenProgress}/15 · {m.diamondProgress}/25
                              {m.lifetimeVerifiedAdCount > m.verifiedAdCount && (
                                <span className="block text-[10px] text-zinc-500">
                                  Lifetime: {m.lifetimeVerifiedAdCount}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 font-mono-tabular text-zinc-400">
                              {m.membershipExpiresAt
                                ? new Date(m.membershipExpiresAt).toLocaleDateString()
                                : '—'}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={
                                  m.removalStatus === 'remove_pending'
                                    ? 'text-amber-300 font-medium'
                                    : m.removalStatus === 'removed'
                                      ? 'text-zinc-400'
                                      : m.removalStatus === 'renewed'
                                        ? 'text-emerald-300 font-medium'
                                        : 'text-zinc-600'
                                }
                              >
                                {REMOVAL_STATUS_LABELS[m.removalStatus]}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              {m.isActiveMember ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRevokeTarget(m);
                                    setRevokeReason('');
                                  }}
                                  className="text-xs text-red-300 hover:underline cursor-pointer"
                                >
                                  Revoke
                                </button>
                              ) : (
                                <span className="text-zinc-600">—</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* EXPIRED MEMBERS LIFECYCLE MANAGEMENT */}
          {tab === 'expired' && (
            <div className="space-y-6">
              <div className="border-b border-white/[0.08] pb-4">
                <h1 className="font-display text-3xl font-semibold">Expired Members</h1>
                <p className="mt-1 text-xs text-zinc-400">
                  Manage expired Golden (3-month) &amp; Diamond (6-month) memberships, track manual WhatsApp group removals, and review renewals.
                </p>
              </div>

              {/* Honest Admin-Assisted Removal Notice */}
              <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/[0.08] p-4 text-xs leading-relaxed text-amber-100">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <div>
                  <p className="font-semibold text-amber-200">
                    Manual WhatsApp Removal Workflow Required
                  </p>
                  <p className="mt-1 text-amber-100/85">
                    When a membership expires, website access to private invite links is blocked immediately and the member appears in <strong>REMOVE PENDING</strong>. Removing access on the website does <strong>not</strong> automatically remove anyone from a WhatsApp group. Copy their registered WhatsApp number, open the relevant group, remove them manually inside WhatsApp, then return and confirm <strong>Mark as Removed</strong>.
                  </p>
                </div>
              </div>

              {/* Summary Counters */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-red-500/25 bg-[#0B0B0F] p-4">
                  <p className="text-[11px] text-zinc-400">Total Expired</p>
                  <p className="font-mono-tabular mt-1 text-2xl font-semibold text-red-300">
                    {expiredCounts.totalExpired}
                  </p>
                </div>
                <div className="rounded-lg border border-amber-500/30 bg-[#0B0B0F] p-4">
                  <p className="text-[11px] text-zinc-400">Remove Pending</p>
                  <p className="font-mono-tabular mt-1 text-2xl font-semibold text-amber-300">
                    {expiredCounts.removePending}
                  </p>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#0B0B0F] p-4">
                  <p className="text-[11px] text-zinc-400">Removed</p>
                  <p className="font-mono-tabular mt-1 text-2xl font-semibold text-zinc-200">
                    {expiredCounts.removed}
                  </p>
                </div>
                <div className="rounded-lg border border-emerald-500/25 bg-[#0B0B0F] p-4">
                  <p className="text-[11px] text-zinc-400">Renewed</p>
                  <p className="font-mono-tabular mt-1 text-2xl font-semibold text-emerald-300">
                    {expiredCounts.renewed}
                  </p>
                </div>
              </div>

              {/* 3 Status Sections */}
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    {
                      key: 'remove_pending' as const,
                      label: 'REMOVE PENDING',
                      count: expiredCounts.removePending,
                      icon: Clock,
                      activeCls: 'border-amber-400/60 bg-amber-500/15 text-amber-200',
                    },
                    {
                      key: 'removed' as const,
                      label: 'REMOVED',
                      count: expiredCounts.removed,
                      icon: CheckCircle2,
                      activeCls: 'border-zinc-300/40 bg-white/10 text-zinc-100',
                    },
                    {
                      key: 'renewed' as const,
                      label: 'RENEWED',
                      count: expiredCounts.renewed,
                      icon: RotateCcw,
                      activeCls: 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200',
                    },
                  ]
                ).map((s) => {
                  const Icon = s.icon;
                  const active = expiredStatusTab === s.key;
                  return (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => setExpiredStatusTab(s.key)}
                      className={`inline-flex items-center gap-2 rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? s.activeCls
                          : 'border-white/10 bg-[#0B0B0F] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {s.label}
                      <span className="font-mono-tabular opacity-85">({s.count})</span>
                    </button>
                  );
                })}
              </div>

              {/* Filters: Plan, WhatsApp Group, Expiry Date Range */}
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-white/[0.08] bg-[#0B0B0F] p-4 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label className="block text-[11px] text-zinc-400">Plan</label>
                  <select
                    value={expiredPlanFilter}
                    onChange={(e) =>
                      setExpiredPlanFilter(e.target.value as 'all' | 'golden' | 'diamond')
                    }
                    className="mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-2.5 text-xs focus:border-[#D4AF37] focus:outline-none"
                  >
                    <option value="all">All Plans</option>
                    <option value="golden">Golden (3 mo)</option>
                    <option value="diamond">Diamond (6 mo)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400">WhatsApp Group</label>
                  <select
                    value={expiredGroupFilter}
                    onChange={(e) =>
                      setExpiredGroupFilter(e.target.value as 'all' | WhatsAppGroupKey)
                    }
                    className="mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-2.5 text-xs focus:border-[#D4AF37] focus:outline-none"
                  >
                    <option value="all">All Groups</option>
                    <option value="golden_movies">Golden Movies Group</option>
                    <option value="diamond_movies">Diamond Movies Group</option>
                    <option value="apps_download">Apps Download Group</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400">Expiry From</label>
                  <input
                    type="date"
                    value={expiredFromDate}
                    onChange={(e) => setExpiredFromDate(e.target.value)}
                    className="mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-2.5 text-xs focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400">Expiry To</label>
                  <input
                    type="date"
                    value={expiredToDate}
                    onChange={(e) => setExpiredToDate(e.target.value)}
                    className="mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-2.5 text-xs focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => {
                      setExpiredPlanFilter('all');
                      setExpiredGroupFilter('all');
                      setExpiredFromDate('');
                      setExpiredToDate('');
                    }}
                    className="h-9 w-full rounded border border-white/15 bg-white/[0.03] px-3 text-xs text-zinc-300 hover:bg-white/[0.07] cursor-pointer"
                  >
                    Reset Filters
                  </button>
                </div>
              </div>

              {/* Records List (Responsive Cards for Mobile + Full Metadata) */}
              {expiredRecords.length === 0 ? (
                <div className="rounded-lg border border-white/[0.08] bg-[#0B0B0F] p-10 text-center text-xs text-zinc-500">
                  No records match the selected status and filters.
                </div>
              ) : (
                <div className="space-y-3">
                  {expiredRecords.map((rec) => (
                    <article
                      key={rec.id}
                      className="rounded-xl border border-white/[0.09] bg-[#0B0B0F] p-4 sm:p-5"
                    >
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                        <div className="min-w-0 flex-1 space-y-3">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <h3 className="text-sm font-semibold text-[#F4F2ED]">{rec.userName}</h3>
                            <span className="text-xs text-zinc-400">{rec.userEmail}</span>
                            <span
                              className={`text-xs font-semibold uppercase tracking-wider ${
                                rec.plan === 'diamond' ? 'text-sky-300' : 'text-[#F5D076]'
                              }`}
                            >
                              {rec.plan} ({rec.plan === 'diamond' ? '6 mo' : '3 mo'})
                            </span>
                            <span
                              className={`text-xs font-medium ${
                                rec.removalStatus === 'remove_pending'
                                  ? 'text-amber-300'
                                  : rec.removalStatus === 'renewed'
                                    ? 'text-emerald-300'
                                    : 'text-zinc-400'
                              }`}
                            >
                              · {REMOVAL_STATUS_LABELS[rec.removalStatus]}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 xl:grid-cols-4">
                            <div>
                              <p className="text-[11px] text-zinc-500">Registered WhatsApp Number</p>
                              <div className="mt-0.5 flex items-center gap-2">
                                <span className="font-mono-tabular font-medium text-zinc-200">
                                  {rec.whatsappNumber || 'Not registered'}
                                </span>
                                {rec.whatsappNumber && (
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyText(rec.id, rec.whatsappNumber)}
                                    title="Copy WhatsApp number"
                                    className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-white/10 cursor-pointer"
                                  >
                                    {copiedKey === rec.id ? (
                                      <>
                                        <Check className="h-3 w-3 text-emerald-300" />
                                        Copied
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3 w-3" />
                                        Copy
                                      </>
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>

                            <div>
                              <p className="text-[11px] text-zinc-500">Activation Date</p>
                              <p className="font-mono-tabular mt-0.5 text-zinc-300">
                                {new Date(rec.activatedAt).toLocaleDateString()}
                              </p>
                            </div>

                            <div>
                              <p className="text-[11px] text-zinc-500">Expiry Date</p>
                              <p className="font-mono-tabular mt-0.5 text-red-200">
                                {new Date(rec.expiredAt).toLocaleDateString()}
                              </p>
                            </div>

                            <div>
                              <p className="text-[11px] text-zinc-500">Associated WhatsApp Group(s)</p>
                              <div className="mt-1 flex flex-wrap gap-1.5">
                                {rec.associatedGroups.map((gk) => {
                                  const url = getPrivateGroupUrl(gk);
                                  return url ? (
                                    <a
                                      key={gk}
                                      href={url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/[0.04] px-2 py-0.5 text-[11px] text-zinc-200 hover:border-[#D4AF37]/50 hover:text-[#F5D076]"
                                    >
                                      {GROUP_LABELS[gk]}
                                      <ExternalLink className="h-2.5 w-2.5" />
                                    </a>
                                  ) : (
                                    <span
                                      key={gk}
                                      className="rounded border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[11px] text-zinc-300"
                                    >
                                      {GROUP_LABELS[gk]}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          </div>

                          {/* Removed History Details */}
                          {rec.removalStatus === 'removed' && (
                            <div className="rounded-md border border-white/[0.07] bg-black/35 px-3 py-2 text-[11px] text-zinc-400">
                              Removed on{' '}
                              <span className="font-mono-tabular text-zinc-200">
                                {rec.removedAt ? new Date(rec.removedAt).toLocaleString() : '—'}
                              </span>{' '}
                              by <span className="text-zinc-200">{rec.removedBy || 'Admin'}</span>
                              {rec.removalNote ? ` · Note: ${rec.removalNote}` : ''}
                            </div>
                          )}

                          {/* Renewed History Details */}
                          {rec.removalStatus === 'renewed' && (
                            <div className="rounded-md border border-emerald-500/25 bg-emerald-500/[0.06] px-3 py-2 text-[11px] text-emerald-100">
                              Renewed into{' '}
                              <span className="font-semibold uppercase">
                                {rec.renewedIntoPlan || 'new plan'}
                              </span>{' '}
                              on{' '}
                              <span className="font-mono-tabular">
                                {rec.renewedAt ? new Date(rec.renewedAt).toLocaleString() : '—'}
                              </span>
                              {rec.renewedExpiresAt && (
                                <>
                                  {' '}
                                  · New expiry:{' '}
                                  <span className="font-mono-tabular">
                                    {new Date(rec.renewedExpiresAt).toLocaleDateString()}
                                  </span>
                                </>
                              )}
                            </div>
                          )}
                        </div>

                        {rec.removalStatus === 'remove_pending' && (
                          <div className="shrink-0 lg:pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setRemoveTarget(rec);
                                setRemoveNote('');
                                setRemoveConfirmed(false);
                              }}
                              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-amber-400/50 bg-amber-500/15 px-3.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 cursor-pointer lg:w-auto"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Mark as Removed
                            </button>
                          </div>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* REWARD EVENTS & IMMUTABLE AUDIT LOG */}
          {tab === 'reward-audit' && (
            <div className="space-y-8">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-4">
                <div>
                  <h1 className="font-display text-3xl font-semibold">Reward Events &amp; Audit Log</h1>
                  <p className="mt-1 text-xs text-zinc-400">
                    Inspect verified ad completions, blocked duplicates/forgeries, and all administrative membership changes.
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  {(['all', 'verified', 'suspicious'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setEventFilter(f)}
                      className={`rounded-md px-3 py-1.5 capitalize cursor-pointer border ${
                        eventFilter === f
                          ? 'border-[#D4AF37]/50 bg-[#D4AF37]/15 text-[#F5D076]'
                          : 'border-white/10 bg-[#0B0B0F] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-white/[0.08] bg-[#0B0B0F]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/[0.08] text-zinc-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Transaction ID</th>
                      <th className="px-4 py-3 font-medium">User</th>
                      <th className="px-4 py-3 font-medium">Provider</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Reason / Note</th>
                      <th className="px-4 py-3 font-medium">Received</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {rewardEvents.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                          No rewarded-ad events recorded yet.
                        </td>
                      </tr>
                    ) : (
                      rewardEvents.map((ev) => (
                        <tr key={ev.id}>
                          <td className="px-4 py-3 font-mono-tabular text-zinc-200">{ev.transactionId}</td>
                          <td className="px-4 py-3 text-zinc-400">{ev.userEmail}</td>
                          <td className="px-4 py-3 text-zinc-400">{ev.provider}</td>
                          <td className="px-4 py-3">
                            <span
                              className={
                                ev.status === 'verified'
                                  ? 'text-emerald-300 font-medium'
                                  : 'inline-flex items-center gap-1 text-red-300 font-medium'
                              }
                            >
                              {ev.status !== 'verified' && <AlertTriangle className="h-3 w-3" />}
                              {ev.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-zinc-400 max-w-xs truncate">{ev.reason || '—'}</td>
                          <td className="px-4 py-3 font-mono-tabular text-zinc-500">
                            {new Date(ev.receivedAt).toLocaleString()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3">
                <h2 className="font-display text-2xl font-semibold">Immutable Audit Trail</h2>
                <div className="overflow-x-auto rounded-lg border border-white/[0.08] bg-[#0B0B0F]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/[0.08] text-zinc-400">
                      <tr>
                        <th className="px-4 py-3 font-medium">Action</th>
                        <th className="px-4 py-3 font-medium">Target</th>
                        <th className="px-4 py-3 font-medium">Actor</th>
                        <th className="px-4 py-3 font-medium">Reason</th>
                        <th className="px-4 py-3 font-medium">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {auditLogs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-zinc-500">
                            No membership or configuration audit entries yet.
                          </td>
                        </tr>
                      ) : (
                        auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="px-4 py-3 font-mono-tabular text-[#F5D076]">{log.action}</td>
                            <td className="px-4 py-3 text-zinc-300">{log.targetUserEmail || 'System'}</td>
                            <td className="px-4 py-3 text-zinc-400">{log.actor}</td>
                            <td className="px-4 py-3 text-zinc-300 max-w-sm">{log.reason}</td>
                            <td className="px-4 py-3 font-mono-tabular text-zinc-500">
                              {new Date(log.createdAt).toLocaleString()}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* CUSTOMER CHAT INBOX */}
          {tab === 'chats' && (
            <div className="space-y-6">
              <h1 className="font-display border-b border-white/[0.08] pb-4 text-3xl font-semibold">
                Customer Chat Inbox
              </h1>
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[300px_1fr]">
                <div className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#0B0B0F]">
                  {threads.length === 0 ? (
                    <p className="p-6 text-xs text-zinc-500">No series requests yet.</p>
                  ) : (
                    <div className="divide-y divide-white/[0.06]">
                      {threads.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => void handleOpenThread(t.id)}
                          className={`w-full p-4 text-left transition-colors cursor-pointer ${
                            selectedThreadId === t.id ? 'bg-[#A855F7]/15' : 'hover:bg-white/[0.03]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-[#F4F2ED] truncate">{t.userName}</span>
                            {t.unreadForAdmin > 0 && (
                              <span className="font-mono-tabular text-[11px] text-[#C084FC]">
                                {t.unreadForAdmin} new
                              </span>
                            )}
                          </div>
                          <p className="mt-1 truncate text-xs text-zinc-400">{t.lastMessage}</p>
                          <p className="mt-1 text-[11px] text-zinc-500 capitalize">{t.status}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-col overflow-hidden rounded-lg border border-[#A855F7]/25 bg-[#0B0B0F] min-h-[420px]">
                  {!selectedThreadId ? (
                    <div className="flex flex-1 items-center justify-center p-8 text-xs text-zinc-500">
                      Select a conversation to view messages and reply.
                    </div>
                  ) : (
                    <>
                      <div className="flex-1 overflow-y-auto p-5 space-y-3 max-h-[380px]">
                        {threadMessages.map((msg) => (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${
                              msg.senderRole === 'admin' ? 'items-end' : 'items-start'
                            }`}
                          >
                            <div
                              className={`max-w-[82%] rounded-lg px-3.5 py-2.5 text-xs ${
                                msg.senderRole === 'admin'
                                  ? 'border border-emerald-500/35 bg-emerald-500/15 text-emerald-50'
                                  : 'border border-purple-500/35 bg-purple-500/15 text-purple-50'
                              }`}
                            >
                              {msg.dramaRequestTitle && (
                                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                                  Requested Series: {msg.dramaRequestTitle}
                                </p>
                              )}
                              <p className="whitespace-pre-wrap">{msg.text}</p>
                            </div>
                            <span className="mt-1 font-mono-tabular text-[10px] text-zinc-500">
                              {new Date(msg.createdAt).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                      <form onSubmit={handleReplyChat} className="flex items-center gap-2 border-t border-white/[0.08] p-3">
                        <input
                          type="text"
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          placeholder="Reply to member..."
                          className="h-10 flex-1 rounded-md border border-white/10 bg-[#060608] px-3 text-xs focus:border-emerald-500 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={!replyText.trim()}
                          className="inline-flex h-10 items-center gap-1.5 rounded-md bg-emerald-500 px-4 text-xs font-semibold text-[#04100B] hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
                        >
                          <Send className="h-3.5 w-3.5" />
                          Reply
                        </button>
                      </form>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SITE SETTINGS */}
          {tab === 'settings' && settings && (
            <div className="max-w-3xl space-y-6">
              <h1 className="font-display border-b border-white/[0.08] pb-4 text-3xl font-semibold">
                Website Settings
              </h1>
              <form onSubmit={handleSaveSettings} className="rounded-lg border border-white/[0.08] bg-[#0B0B0F] p-6 space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs text-zinc-300">Website Name</label>
                    <input
                      type="text"
                      value={settings.siteName}
                      onChange={(e) => setSettings({ ...settings, siteName: e.target.value })}
                      className="mt-1 h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-sm focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-300">Tagline</label>
                    <input
                      type="text"
                      value={settings.tagline}
                      onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
                      className="mt-1 h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-sm focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-zinc-300">Custom Logo URL (optional)</label>
                  <input
                    type="text"
                    value={settings.logoUrl || ''}
                    onChange={(e) => setSettings({ ...settings, logoUrl: e.target.value })}
                    placeholder="https://... or /uploads/posters/..."
                    className="mt-1 h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-sm focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div className="border-t border-white/[0.08] pt-4 space-y-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#D4AF37]">
                    Homepage Hero &amp; Poster Grid
                  </p>
                  <div>
                    <label className="block text-xs text-zinc-300">Featured Hero Poster</label>
                    <select
                      value={settings.featuredHeroDramaId || ''}
                      onChange={(e) =>
                        setSettings({ ...settings, featuredHeroDramaId: e.target.value || null })
                      }
                      className="mt-1 h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-sm focus:border-[#D4AF37] focus:outline-none"
                    >
                      <option value="">Auto-select top featured poster with image</option>
                      {dramas
                        .filter((d) => Boolean(d.posterUrl))
                        .map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.title || d.slug} ({d.category})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs text-zinc-300">Fallback Hero Headline</label>
                      <input
                        type="text"
                        value={settings.heroTitle}
                        onChange={(e) => setSettings({ ...settings, heroTitle: e.target.value })}
                        className="mt-1 h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-sm focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-300">Initial Posters on Homepage</label>
                      <input
                        type="number"
                        min={12}
                        max={120}
                        value={settings.homeInitialPosters ?? 50}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            homeInitialPosters: Math.max(12, Math.min(120, Number(e.target.value) || 50)),
                          })
                        }
                        className="font-mono-tabular mt-1 h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-sm focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-300">Fallback Hero Subtitle</label>
                    <textarea
                      rows={2}
                      value={settings.heroSubtitle}
                      onChange={(e) => setSettings({ ...settings, heroSubtitle: e.target.value })}
                      className="mt-1 w-full rounded-md border border-white/10 bg-[#060608] p-3 text-sm focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-300">Top Announcement (optional)</label>
                    <input
                      type="text"
                      value={settings.announcementText}
                      onChange={(e) => setSettings({ ...settings, announcementText: e.target.value })}
                      placeholder="New series posters added today"
                      className="mt-1 h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-sm focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 pt-1">
                    {[
                      { key: 'showTrendingRow' as const, label: 'Trending Now' },
                      { key: 'showRecentRow' as const, label: 'Recently Added' },
                      { key: 'showPopularRow' as const, label: 'Popular Series' },
                      { key: 'showLatestRow' as const, label: 'Latest Updates' },
                    ].map((row) => (
                      <label
                        key={row.key}
                        className="flex items-center gap-2 rounded-md border border-white/10 bg-[#060608] px-3 py-2 text-xs text-zinc-300 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(settings[row.key])}
                          onChange={(e) => setSettings({ ...settings, [row.key]: e.target.checked })}
                          className="accent-[#D4AF37]"
                        />
                        {row.label}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="border-t border-white/[0.08] pt-4 space-y-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#D4AF37]">
                    About &amp; Contact Pages
                  </p>
                  <div>
                    <label className="block text-xs text-zinc-300">About Page Title</label>
                    <input
                      type="text"
                      value={settings.aboutTitle || ''}
                      onChange={(e) => setSettings({ ...settings, aboutTitle: e.target.value })}
                      className="mt-1 h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-sm focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-300">About Description</label>
                    <textarea
                      rows={3}
                      value={settings.aboutText || ''}
                      onChange={(e) => setSettings({ ...settings, aboutText: e.target.value })}
                      className="mt-1 w-full rounded-md border border-white/10 bg-[#060608] p-3 text-sm focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs text-zinc-300">Contact Email</label>
                      <input
                        type="email"
                        value={settings.contactEmail || ''}
                        onChange={(e) => setSettings({ ...settings, contactEmail: e.target.value })}
                        className="mt-1 h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-sm focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-300">Contact Phone (optional)</label>
                      <input
                        type="text"
                        value={settings.contactPhone || ''}
                        onChange={(e) => setSettings({ ...settings, contactPhone: e.target.value })}
                        className="mt-1 h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-sm focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-300">Contact WhatsApp Link (optional)</label>
                    <input
                      type="url"
                      value={settings.contactWhatsApp || ''}
                      onChange={(e) => setSettings({ ...settings, contactWhatsApp: e.target.value })}
                      placeholder="https://wa.me/..."
                      className="mt-1 h-10 w-full rounded-md border border-white/10 bg-[#060608] px-3 text-sm focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-300">Contact Page Note</label>
                    <textarea
                      rows={2}
                      value={settings.contactNote || ''}
                      onChange={(e) => setSettings({ ...settings, contactNote: e.target.value })}
                      className="mt-1 w-full rounded-md border border-white/10 bg-[#060608] p-3 text-sm focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="rounded-md bg-[#D4AF37] px-5 py-2.5 text-xs font-semibold text-[#090805] hover:bg-[#E5C35A] cursor-pointer"
                >
                  Save Site Settings
                </button>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* Optional Poster Metadata Edit Modal */}
      {editingDrama && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveOptionalDetails}
            className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-white/15 bg-[#0B0B0F] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold text-[#F4F2ED]">
                Optional Poster Details
              </h2>
              <button
                type="button"
                onClick={() => setEditingDrama(null)}
                aria-label="Close edit dialog"
                className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              All fields below are optional — leave title blank if the series name is already on the poster image.
            </p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-zinc-300">Title (optional)</label>
                <input
                  type="text"
                  value={editingDrama.title}
                  onChange={(e) => setEditingDrama({ ...editingDrama, title: e.target.value })}
                  className="mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-3 text-xs focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-300">Language (optional)</label>
                <input
                  type="text"
                  value={editingDrama.language}
                  onChange={(e) => setEditingDrama({ ...editingDrama, language: e.target.value })}
                  className="mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-3 text-xs focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs text-zinc-300">Section Placement</label>
                <select
                  value={editingDrama.placement}
                  onChange={(e) =>
                    setEditingDrama({ ...editingDrama, placement: e.target.value })
                  }
                  className="mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-2 text-xs"
                >
                  <option value="home">Homepage</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-300">Genre / Category</label>
                <select
                  value={editingDrama.category}
                  onChange={(e) =>
                    setEditingDrama({ ...editingDrama, category: e.target.value })
                  }
                  className="mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-2 text-xs"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-300">Homepage Row</label>
                <select
                  value={editingDrama.rowSection}
                  onChange={(e) =>
                    setEditingDrama({ ...editingDrama, rowSection: e.target.value as HomeRowSection })
                  }
                  className="mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-2 text-xs"
                >
                  <option value="mixed">All Posters</option>
                  <option value="trending">Trending Now</option>
                  <option value="latest">Latest Updates</option>
                  <option value="popular">Popular Series</option>
                  <option value="recommended">Recommended</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-zinc-300">Description (optional)</label>
              <textarea
                rows={3}
                value={editingDrama.description}
                onChange={(e) => setEditingDrama({ ...editingDrama, description: e.target.value })}
                className="mt-1 w-full rounded border border-white/10 bg-[#060608] p-2.5 text-xs focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-zinc-300">Season</label>
                <input
                  type="number"
                  min={1}
                  value={editingDrama.season ?? ''}
                  onChange={(e) =>
                    setEditingDrama({
                      ...editingDrama,
                      season: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="font-mono-tabular mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-300">Episodes</label>
                <input
                  type="number"
                  min={1}
                  value={editingDrama.episodes ?? ''}
                  onChange={(e) =>
                    setEditingDrama({
                      ...editingDrama,
                      episodes: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="font-mono-tabular mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-300">Year</label>
                <input
                  type="number"
                  min={1980}
                  max={2035}
                  value={editingDrama.year ?? ''}
                  onChange={(e) =>
                    setEditingDrama({
                      ...editingDrama,
                      year: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="font-mono-tabular mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-2.5 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-zinc-300">Official Viewing Note (optional)</label>
                <input
                  type="text"
                  value={editingDrama.officialWatchInfo || ''}
                  onChange={(e) =>
                    setEditingDrama({ ...editingDrama, officialWatchInfo: e.target.value })
                  }
                  placeholder="e.g., Check licensed platforms"
                  className="mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-300">Official Viewing URL (optional)</label>
                <input
                  type="url"
                  value={editingDrama.officialWatchUrl || ''}
                  onChange={(e) =>
                    setEditingDrama({ ...editingDrama, officialWatchUrl: e.target.value })
                  }
                  placeholder="https://..."
                  className="mt-1 h-9 w-full rounded border border-white/10 bg-[#060608] px-2.5 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingDrama(null)}
                className="rounded-md border border-white/15 px-4 py-2 text-xs text-zinc-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#090805] hover:bg-[#E5C35A] cursor-pointer"
              >
                Save Details
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Revoke Membership Modal (requires reason, creates audit log) */}
      {revokeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmRevoke}
            className="w-full max-w-md rounded-xl border border-red-500/35 bg-[#0B0B0F] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold text-[#F4F2ED]">
                Revoke Membership
              </h2>
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              Revoke <span className="text-zinc-200 font-medium">{revokeTarget.name}</span> ({revokeTarget.email}) from <span className="capitalize text-zinc-200">{revokeTarget.membershipTier}</span> back to Free? This action is permanently recorded in the audit log.
            </p>
            <div>
              <label className="block text-xs text-zinc-300">Required Reason</label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder="Explain why this membership is being revoked..."
                className="mt-1 w-full rounded-md border border-white/10 bg-[#060608] p-3 text-xs focus:border-red-400 focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                className="rounded-md border border-white/15 px-4 py-2 text-xs text-zinc-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={revoking || revokeReason.trim().length < 5}
                className="rounded-md bg-red-500 px-4 py-2 text-xs font-semibold text-white hover:bg-red-400 disabled:opacity-45 cursor-pointer"
              >
                {revoking ? 'Revoking...' : 'Confirm Revoke'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Manual WhatsApp Group Removal Modal */}
      {removeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmMarkRemoved}
            className="w-full max-w-md rounded-xl border border-amber-500/40 bg-[#0B0B0F] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold text-[#F4F2ED]">
                Confirm WhatsApp Removal
              </h2>
              <button
                type="button"
                onClick={() => setRemoveTarget(null)}
                className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-lg border border-white/10 bg-black/40 p-3.5 text-xs space-y-1.5">
              <p className="text-zinc-300">
                Member: <span className="font-semibold text-[#F4F2ED]">{removeTarget.userName}</span> ({removeTarget.userEmail})
              </p>
              <p className="text-zinc-300">
                WhatsApp:{' '}
                <span className="font-mono-tabular font-semibold text-amber-200">
                  {removeTarget.whatsappNumber || 'Not registered'}
                </span>
              </p>
              <p className="text-zinc-300">
                Group(s):{' '}
                <span className="text-zinc-100">
                  {removeTarget.associatedGroups.map((g) => GROUP_LABELS[g]).join(', ')}
                </span>
              </p>
            </div>

            <label className="flex items-start gap-2.5 rounded-md border border-amber-500/30 bg-amber-500/[0.06] p-3 text-xs text-amber-100 cursor-pointer">
              <input
                type="checkbox"
                checked={removeConfirmed}
                onChange={(e) => setRemoveConfirmed(e.target.checked)}
                className="mt-0.5 accent-amber-400"
              />
              <span>
                I confirm that I have manually removed this member from the listed WhatsApp group(s).
              </span>
            </label>

            <div>
              <label className="block text-xs text-zinc-300">Optional Removal Note</label>
              <textarea
                rows={2}
                value={removeNote}
                onChange={(e) => setRemoveNote(e.target.value)}
                placeholder="e.g., Removed from Golden Movies WhatsApp group via admin phone."
                className="mt-1 w-full rounded-md border border-white/10 bg-[#060608] p-3 text-xs focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRemoveTarget(null)}
                className="rounded-md border border-white/15 px-4 py-2 text-xs text-zinc-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={markingRemoved || !removeConfirmed}
                className="rounded-md bg-amber-400 px-4 py-2 text-xs font-semibold text-[#110D04] hover:bg-amber-300 disabled:opacity-45 cursor-pointer"
              >
                {markingRemoved ? 'Saving...' : 'Mark as Removed'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
