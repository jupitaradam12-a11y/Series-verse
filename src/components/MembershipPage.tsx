import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Crown,
  ExternalLink,
  Gem,
  Lock,
  Phone,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../lib/api';
import type {
  AuthorizedGroupLinks,
  MembershipProviderStatus,
  PublicUser,
  RewardAdEvent,
} from '../types';
import { AuthPanel } from './AuthPanel';

interface MembershipPageProps {
  user: PublicUser | null;
  providerStatus: MembershipProviderStatus | null;
  onUserUpdated: (user: PublicUser) => void;
  mode?: 'watch-earn' | 'membership';
}

const GOLDEN_TARGET = 15;
const DIAMOND_TARGET = 25;

export function MembershipPage({
  user,
  providerStatus,
  onUserUpdated,
  mode = 'membership',
}: MembershipPageProps) {
  const [liveStatus, setLiveStatus] = useState<MembershipProviderStatus | null>(providerStatus);
  const [groups, setGroups] = useState<AuthorizedGroupLinks | null>(null);
  const [recentEvents, setRecentEvents] = useState<RewardAdEvent[]>([]);
  const [serverTime, setServerTime] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [whatsappInput, setWhatsappInput] = useState(user?.whatsappNumber || '');
  const [savingWhatsapp, setSavingWhatsapp] = useState(false);
  const [whatsappNotice, setWhatsappNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setLiveStatus(providerStatus);
  }, [providerStatus]);

  useEffect(() => {
    setWhatsappInput(user?.whatsappNumber || '');
  }, [user?.whatsappNumber]);

  const handleSaveWhatsapp = async () => {
    setWhatsappNotice(null);
    setSavingWhatsapp(true);
    try {
      const res = await api.updateWhatsappNumber(whatsappInput.trim());
      onUserUpdated(res.user);
      setWhatsappNotice({ type: 'ok', text: 'WhatsApp number saved.' });
    } catch (err) {
      setWhatsappNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save WhatsApp number.',
      });
    } finally {
      setSavingWhatsapp(false);
    }
  };

  const loadMembershipData = useCallback(async () => {
    if (!user || user.role === 'admin') return;
    setRefreshing(true);
    setErrorMsg('');
    try {
      const [statusRes, groupsRes] = await Promise.all([
        api.getMembershipStatus(),
        api.getAuthorizedGroups(),
      ]);
      onUserUpdated(statusRes.user);
      setLiveStatus(statusRes.providerStatus);
      setRecentEvents(statusRes.recentEvents);
      setServerTime(statusRes.serverTime);
      setGroups(groupsRes);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load membership details.');
    } finally {
      setRefreshing(false);
    }
  }, [user, onUserUpdated]);

  useEffect(() => {
    if (user && user.role !== 'admin') {
      void loadMembershipData();
    } else {
      setGroups(null);
      setRecentEvents([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const adsCount = user ? user.verifiedAdCount : 0;
  const goldenProgress = Math.min(adsCount, GOLDEN_TARGET);
  const diamondProgress = Math.min(adsCount, DIAMOND_TARGET);
  const goldenRemaining = Math.max(0, GOLDEN_TARGET - goldenProgress);
  const diamondRemaining = Math.max(0, DIAMOND_TARGET - diamondProgress);
  const goldenPct = Math.round((goldenProgress / GOLDEN_TARGET) * 100);
  const diamondPct = Math.round((diamondProgress / DIAMOND_TARGET) * 100);

  const isGoldenActive = Boolean(user?.isActiveMember && user.membershipTier === 'golden');
  const isDiamondActive = Boolean(user?.isActiveMember && user.membershipTier === 'diamond');
  const isExpired = Boolean(user?.isExpired);
  const adsReady = Boolean(liveStatus?.readyForLiveRewards);

  const formattedExpiry = user?.membershipExpiresAt
    ? new Date(user.membershipExpiresAt).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : null;

  const formattedActivated = user?.membershipActivatedAt
    ? new Date(user.membershipActivatedAt).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : null;

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#06070A] glow-gold">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="border-b border-white/[0.08] pb-8">
          <p className="text-xs font-semibold tracking-[0.22em] uppercase text-[#F5D076]">
            {mode === 'watch-earn' ? 'Watch & Earn · Free Rewards Only' : 'Free Plans · Verified Rewards Only'}
          </p>
          <div className="mt-3 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <h1 className="font-display text-4xl font-semibold text-[#F4F2ED] sm:text-5xl lg:text-6xl">
                {mode === 'watch-earn' ? 'Watch & Earn' : 'Membership Plans'}
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-300 sm:text-base">
                Both SERIESVERSE plans are completely free. Progress is tracked strictly from server-verified rewarded ads—unlock Golden for <strong>3 months</strong> at 15 ads, or go directly to Diamond for <strong>6 months</strong> at 25 ads.
              </p>
            </div>
            {user && user.role !== 'admin' && (
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void loadMembershipData()}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-white/15 bg-white/[0.03] px-4 text-xs font-medium text-zinc-200 transition-colors hover:border-[#D4AF37]/50 hover:text-[#F5D076] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                {refreshing ? 'Syncing...' : 'Refresh Status'}
              </button>
            )}
          </div>
        </div>

        {/* Honest Provider Availability Notice */}
        {!adsReady && (
          <div className="mt-6 flex items-start gap-3 rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-3.5 text-sm text-amber-100">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div>
              <p className="font-semibold text-amber-200">
                {liveStatus && !liveStatus.enrollmentEnabled
                  ? 'Membership Enrollment Temporarily Paused'
                  : 'Rewarded-Ad Verification Currently Unavailable'}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-amber-100/85">
                {liveStatus?.unavailableMessage ||
                  'Live rewarded-ad verification is disabled until an official ad network server-side callback (REWARDED_AD_WEBHOOK_SECRET) is configured. No fake or simulated ad credits are awarded.'}
              </p>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mt-5 rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        {/* Active / Expired Banner for signed-in member */}
        {user && user.role !== 'admin' && (
          <div
            className={`mt-6 rounded-xl border p-5 sm:p-6 ${
              isDiamondActive
                ? 'border-sky-400/45 bg-gradient-to-r from-[#0A131E] via-[#0B0F17] to-[#08090C]'
                : isGoldenActive
                  ? 'border-[#D4AF37]/45 bg-gradient-to-r from-[#191306] via-[#100D06] to-[#090806]'
                  : isExpired
                    ? 'border-red-500/35 bg-red-500/[0.06]'
                    : 'border-white/10 bg-[#0B0B0F]'
            }`}
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                {isDiamondActive ? (
                  <Gem className="mt-0.5 h-6 w-6 shrink-0 text-sky-300" />
                ) : isGoldenActive ? (
                  <Crown className="mt-0.5 h-6 w-6 shrink-0 text-[#F5D076]" />
                ) : (
                  <Clock className={`mt-0.5 h-5 w-5 shrink-0 ${isExpired ? 'text-red-300' : 'text-zinc-400'}`} />
                )}
                <div>
                  <p className="text-sm font-semibold text-[#F4F2ED]">
                    {isDiamondActive
                      ? 'Diamond Plan Active (6 Months)'
                      : isGoldenActive
                        ? 'Golden Plan Active (3 Months)'
                        : isExpired
                          ? 'Membership Expired — Renewal Required'
                          : 'Free Account'}
                    {user.removalStatus === 'renewed' && (isGoldenActive || isDiamondActive) && (
                      <span className="ml-2 inline-flex items-center gap-1 text-xs font-medium text-emerald-300">
                        <RotateCcw className="h-3 w-3" />
                        Renewed
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    Signed in as <span className="text-zinc-200">{user.email}</span>
                    {formattedExpiry && (isGoldenActive || isDiamondActive) && (
                      <>
                        {' '}
                        · Valid until{' '}
                        <span className="font-mono-tabular text-zinc-200">{formattedExpiry}</span>
                      </>
                    )}
                    {isExpired && formattedExpiry && (
                      <>
                        {' '}
                        · Expired on <span className="font-mono-tabular text-red-200">{formattedExpiry}</span>. Private WhatsApp group links are locked immediately. Complete 15 newly verified ads to renew Golden (3 months) or 25 newly verified ads to renew Diamond (6 months) — previous ads are never reused.
                      </>
                    )}
                  </p>
                </div>
              </div>
              <div className="font-mono-tabular text-left sm:text-right">
                <p className="text-[11px] uppercase tracking-wider text-zinc-500">Current Cycle Ads</p>
                <p className="text-2xl font-semibold text-[#F4F2ED]">{adsCount}</p>
                {user.lifetimeVerifiedAdCount > adsCount && (
                  <p className="text-[10px] text-zinc-500">Lifetime: {user.lifetimeVerifiedAdCount}</p>
                )}
              </div>
            </div>

            {/* Registered WhatsApp Number */}
            <div className="mt-5 border-t border-white/[0.08] pt-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex-1 max-w-sm">
                  <label
                    htmlFor="member-whatsapp"
                    className="flex items-center gap-1.5 text-xs font-medium text-zinc-300"
                  >
                    <Phone className="h-3.5 w-3.5 text-[#D4AF37]" />
                    Registered WhatsApp Number
                  </label>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    Used to verify your membership inside private WhatsApp groups.
                  </p>
                  <div className="mt-2 flex gap-2">
                    <input
                      id="member-whatsapp"
                      type="tel"
                      value={whatsappInput}
                      onChange={(e) => setWhatsappInput(e.target.value)}
                      placeholder="+923001234567"
                      className="font-mono-tabular h-9 flex-1 rounded-md border border-white/15 bg-[#060608] px-3 text-xs text-[#F4F2ED] placeholder:text-zinc-500 focus:border-[#D4AF37] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={savingWhatsapp || !whatsappInput.trim()}
                      onClick={() => void handleSaveWhatsapp()}
                      className="h-9 shrink-0 rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/15 px-3.5 text-xs font-semibold text-[#F5D076] hover:bg-[#D4AF37]/25 disabled:opacity-45 cursor-pointer"
                    >
                      {savingWhatsapp ? 'Saving...' : 'Save'}
                    </button>
                  </div>
                </div>
                {whatsappNotice && (
                  <p
                    className={`text-xs ${
                      whatsappNotice.type === 'ok' ? 'text-emerald-300' : 'text-red-300'
                    }`}
                  >
                    {whatsappNotice.text}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Two Membership Plan Cards */}
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* GOLDEN PLAN — Gold + Black */}
          <article className="card-hover-lift gold-card-hover flex flex-col justify-between rounded-2xl border border-[#D4AF37]/35 bg-gradient-to-b from-[#151107] via-[#0B0905] to-[#080705] p-6 sm:p-8">
            <div>
              <div className="flex items-start justify-between gap-4 border-b border-[#D4AF37]/20 pb-5">
                <div>
                  <div className="inline-flex items-center gap-2 text-[#F5D076]">
                    <Crown className="h-5 w-5" />
                    <span className="text-xs font-semibold uppercase tracking-[0.2em]">Golden Plan</span>
                  </div>
                  <p className="font-display mt-2 text-4xl font-semibold text-[#F4F2ED]">FREE</p>
                  <p className="mt-1 text-xs text-[#E8CD7A]/85">3 Months from verified activation</p>
                </div>
                <span className="font-mono-tabular shrink-0 rounded-md border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-3 py-1.5 text-xs font-semibold text-[#F5D076]">
                  15 Ads
                </span>
              </div>

              {/* Golden Progress Bar */}
              <div className="mt-6 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300">Verified Ad Progress (Current Cycle)</span>
                  <span className="font-mono-tabular font-semibold text-[#F5D076]">
                    {goldenProgress} / {GOLDEN_TARGET}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full bg-gradient-to-r from-[#B89228] to-[#F5D076] transition-all duration-300"
                    style={{ width: `${goldenPct}%` }}
                  />
                </div>
                <p className="text-[11px] text-zinc-400">
                  {isGoldenActive
                    ? `Active${formattedActivated ? ` since ${formattedActivated}` : ''}. Earn ${diamondRemaining} more verified ads in this cycle to upgrade directly to Diamond (6 months).`
                    : isDiamondActive
                      ? 'Surpassed — your active Diamond Plan includes Diamond Movies & Apps Download groups.'
                      : goldenRemaining === 0
                        ? '15/15 verified ads completed.'
                        : isExpired
                          ? `Renewal starts fresh: ${goldenRemaining} newly verified ad${goldenRemaining === 1 ? '' : 's'} remaining for another 3 months.`
                          : `${goldenRemaining} verified rewarded ad${goldenRemaining === 1 ? '' : 's'} remaining to unlock 3 months of Golden access.`}
                </p>
              </div>

              {/* Golden Benefits */}
              <ul className="mt-6 space-y-3 text-sm text-zinc-200">
                <li className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#F5D076]" />
                  <span>Access to the private Golden Movies WhatsApp Group only</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#F5D076]" />
                  <span>Auto-activates for 3 months on the 15th newly verified ad</span>
                </li>
                <li className="flex items-start gap-2.5 text-zinc-500">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>Does not include Diamond Movies Group</span>
                </li>
                <li className="flex items-start gap-2.5 text-zinc-500">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>Does not include Apps Download Group</span>
                </li>
              </ul>
            </div>

            {/* Golden Authorized Group Action */}
            <div className="mt-8 border-t border-[#D4AF37]/20 pt-5">
              {isGoldenActive && groups?.goldenMoviesUrl ? (
                <a
                  href={groups.goldenMoviesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-5 text-sm font-semibold text-[#090805] transition-colors hover:bg-[#E5C35A]"
                >
                  Join Golden Movies WhatsApp Group
                  <ExternalLink className="h-4 w-4" />
                </a>
              ) : isGoldenActive ? (
                <p className="rounded-lg border border-[#D4AF37]/25 bg-black/40 px-4 py-3 text-center text-xs text-zinc-300">
                  Golden Plan is active. Waiting for administrator to publish or enable the Golden Movies Group link.
                </p>
              ) : isExpired ? (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-center text-xs text-red-200">
                  Membership expired — Golden group link blocked. Complete 15 newly verified ads to renew for 3 months.
                </div>
              ) : (
                <div className="rounded-lg border border-white/[0.08] bg-black/35 px-4 py-3 text-center text-xs text-zinc-400">
                  {adsReady
                    ? `Complete ${goldenRemaining} verified rewarded ad(s) via the connected ad provider to unlock.`
                    : 'Private Golden Movies Group link stays locked until 15 server-verified ads are completed.'}
                </div>
              )}
            </div>
          </article>

          {/* DIAMOND PLAN — Diamond Silver / Ice Blue + Black */}
          <article className="card-hover-lift diamond-card-hover flex flex-col justify-between rounded-2xl border border-sky-300/35 bg-gradient-to-b from-[#0C141E] via-[#080B10] to-[#06070A] p-6 sm:p-8">
            <div>
              <div className="flex items-start justify-between gap-4 border-b border-sky-300/20 pb-5">
                <div>
                  <div className="inline-flex items-center gap-2 text-sky-300">
                    <Gem className="h-5 w-5" />
                    <span className="text-xs font-semibold uppercase tracking-[0.2em]">Diamond Plan</span>
                  </div>
                  <p className="font-display mt-2 text-4xl font-semibold text-[#F4F2ED]">FREE</p>
                  <p className="mt-1 text-xs text-sky-200/80">6 Months from verified activation · Direct entry</p>
                </div>
                <span className="font-mono-tabular shrink-0 rounded-md border border-sky-300/30 bg-sky-300/10 px-3 py-1.5 text-xs font-semibold text-sky-200">
                  25 Ads
                </span>
              </div>

              {/* Diamond Progress Bar */}
              <div className="mt-6 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300">Verified Ad Progress (Current Cycle)</span>
                  <span className="font-mono-tabular font-semibold text-sky-200">
                    {diamondProgress} / {DIAMOND_TARGET}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full bg-gradient-to-r from-sky-400 via-sky-200 to-slate-100 transition-all duration-300"
                    style={{ width: `${diamondPct}%` }}
                  />
                </div>
                <p className="text-[11px] text-zinc-400">
                  {isDiamondActive
                    ? `Active${formattedActivated ? ` since ${formattedActivated}` : ''}${formattedExpiry ? ` · Valid until ${formattedExpiry}` : ''}.`
                    : diamondRemaining === 0
                      ? '25/25 verified ads completed.'
                      : isExpired
                        ? `Renewal starts fresh: ${diamondRemaining} newly verified ad${diamondRemaining === 1 ? '' : 's'} remaining for another 6 months.`
                        : `${diamondRemaining} verified rewarded ad${diamondRemaining === 1 ? '' : 's'} remaining. Qualify directly without activating Golden first.`}
                </p>
              </div>

              {/* Diamond Benefits */}
              <ul className="mt-6 space-y-3 text-sm text-zinc-200">
                <li className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
                  <span>Access to the private Diamond Movies WhatsApp Group</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
                  <span>Access to the private Apps Download WhatsApp Group</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
                  <span>Direct qualification at 25 verified ads — no prior Golden required</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
                  <span>Auto-activates for 6 months on the backend clock</span>
                </li>
              </ul>
            </div>

            {/* Diamond Authorized Group Actions */}
            <div className="mt-8 space-y-2.5 border-t border-sky-300/20 pt-5">
              {isDiamondActive && (groups?.diamondMoviesUrl || groups?.appsDownloadUrl) ? (
                <>
                  {groups.diamondMoviesUrl && (
                    <a
                      href={groups.diamondMoviesUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-sky-300 px-5 text-sm font-semibold text-[#06101B] transition-colors hover:bg-sky-200"
                    >
                      Join Diamond Movies WhatsApp Group
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                  {groups.appsDownloadUrl && (
                    <a
                      href={groups.appsDownloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-sky-300/50 bg-sky-300/12 px-5 text-sm font-semibold text-sky-100 transition-colors hover:bg-sky-300/20"
                    >
                      Join Apps Download WhatsApp Group
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                </>
              ) : isDiamondActive ? (
                <p className="rounded-lg border border-sky-300/25 bg-black/40 px-4 py-3 text-center text-xs text-zinc-300">
                  Diamond Plan is active. Waiting for administrator to publish or enable the Diamond WhatsApp group links.
                </p>
              ) : isExpired ? (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-center text-xs text-red-200">
                  Membership expired — Diamond group links blocked. Complete 25 newly verified ads to renew for 6 months.
                </div>
              ) : (
                <div className="rounded-lg border border-white/[0.08] bg-black/35 px-4 py-3 text-center text-xs text-zinc-400">
                  {adsReady
                    ? `Complete ${diamondRemaining} verified rewarded ad(s) via the connected ad provider to unlock both links.`
                    : 'Private Diamond Movies & Apps Download links stay locked until 25 server-verified ads are completed.'}
                </div>
              )}
            </div>
          </article>
        </div>

        {/* Auth Prompt for Guests */}
        {!user && (
          <div className="mt-10">
            <AuthPanel
              title="Sign In to Track Your Free Plan"
              subtitle="Sign in or create a free account so verified rewarded-ad completions are securely recorded on your profile."
              accent="gold"
              onAuthenticated={onUserUpdated}
            />
          </div>
        )}

        {/* Verification & Privacy Guarantee */}
        <section className="mt-10 rounded-xl border border-white/[0.08] bg-[#0B0C10] p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F2ED]">
            <ShieldCheck className="h-4 w-4 text-[#D4AF37]" />
            Server-Verified Fairness &amp; Privacy
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 text-xs leading-relaxed text-zinc-400 sm:grid-cols-3">
            <p>
              Every rewarded-ad view requires a signed HMAC-SHA256 callback from the configured ad network. Page refreshes, button clicks, and duplicate IDs never add progress.
            </p>
            <p>
              Private WhatsApp group links are never exposed in public HTML, scripts, or unauthenticated API calls. Only active accounts meeting the required tier receive their authorized link.
            </p>
            <p>
              Membership duration (Golden: 3 months, Diamond: 6 months) and expiration are enforced exclusively by the server clock. Old ads are never reused for renewals.
              {serverTime ? ` Server sync: ${new Date(serverTime).toLocaleTimeString()}.` : ''}
            </p>
          </div>
        </section>

        {/* Personal Verified Ad History */}
        {user && user.role !== 'admin' && (
          <section className="mt-10 border-t border-white/[0.08] pt-8">
            <h2 className="font-display text-2xl font-semibold text-[#F4F2ED]">
              Your Verified Ad History
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Showing recent server-verified rewarded ad completions tied to your account.
            </p>
            {recentEvents.length === 0 ? (
              <p className="mt-4 rounded-lg border border-white/[0.07] bg-[#0B0C10] px-5 py-6 text-center text-xs text-zinc-500">
                No verified rewarded ads recorded yet.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto rounded-lg border border-white/[0.08] bg-[#0B0C10]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/[0.08] text-zinc-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Transaction ID</th>
                      <th className="px-4 py-3 font-medium">Provider</th>
                      <th className="px-4 py-3 font-medium">Count After</th>
                      <th className="px-4 py-3 font-medium">Tier After</th>
                      <th className="px-4 py-3 font-medium">Verified At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {recentEvents.map((ev) => (
                      <tr key={ev.id} className="text-zinc-300">
                        <td className="px-4 py-3 font-mono-tabular">{ev.transactionId}</td>
                        <td className="px-4 py-3">{ev.provider}</td>
                        <td className="px-4 py-3 font-mono-tabular">{ev.resultAdCountAfter ?? '—'}</td>
                        <td className="px-4 py-3 capitalize">{ev.resultTierAfter ?? 'free'}</td>
                        <td className="px-4 py-3 font-mono-tabular text-zinc-400">
                          {new Date(ev.receivedAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
