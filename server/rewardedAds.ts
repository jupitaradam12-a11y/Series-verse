import crypto from 'node:crypto';
import type { MembershipProviderStatus, MembershipSettings } from '../src/types.ts';

export const GOLDEN_REQUIRED_ADS = 15;
export const DIAMOND_REQUIRED_ADS = 25;
export const GOLDEN_DURATION_MONTHS = 3;
export const DIAMOND_DURATION_MONTHS = 6;
export const MAX_CALLBACK_CLOCK_SKEW_MS = 10 * 60 * 1000; // ±10 minutes replay window

/** Add exact calendar months in UTC based strictly on server timestamp. */
export function addMonthsUtc(baseMs: number, months: number): string {
  const d = new Date(baseMs);
  const originalDay = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  // Handle month-end rollover (e.g., Jan 31 + 3 months -> Apr 30)
  if (d.getUTCDate() < originalDay) {
    d.setUTCDate(0);
  }
  return d.toISOString();
}

export function getRewardedAdWebhookSecret(): string {
  return (process.env.REWARDED_AD_WEBHOOK_SECRET || '').trim();
}

export function getMembershipProviderStatus(settings: MembershipSettings): MembershipProviderStatus {
  const secretConfigured = Boolean(getRewardedAdWebhookSecret());
  const providerName = (process.env.REWARDED_AD_PROVIDER_NAME || settings.providerName || '').trim();
  const providerAppId = (process.env.REWARDED_AD_APP_ID || settings.providerAppId || '').trim();
  const providerUnitId = (process.env.REWARDED_AD_UNIT_ID || settings.providerUnitId || '').trim();
  const readyForLiveRewards = Boolean(
    settings.enrollmentEnabled && settings.rewardedAdsEnabled && secretConfigured,
  );

  return {
    enrollmentEnabled: settings.enrollmentEnabled,
    rewardedAdsEnabled: settings.rewardedAdsEnabled,
    secretConfigured,
    readyForLiveRewards,
    providerName,
    providerAppId,
    providerUnitId,
    goldenRequiredAds: GOLDEN_REQUIRED_ADS,
    diamondRequiredAds: DIAMOND_REQUIRED_ADS,
    goldenDurationMonths: GOLDEN_DURATION_MONTHS,
    diamondDurationMonths: DIAMOND_DURATION_MONTHS,
    unavailableMessage: settings.unavailableMessage,
  };
}

export interface RewardSignaturePayload {
  transactionId: string;
  userId: string;
  timestamp: string;
  provider: string;
}

/**
 * Canonical signed payload format for server-to-server rewarded-ad callbacks:
 *   `${transactionId}:${userId}:${timestamp}:${provider}`
 * signed with HMAC-SHA256 using REWARDED_AD_WEBHOOK_SECRET (hex digest).
 */
export function computeRewardSignature(payload: RewardSignaturePayload, secret: string): string {
  const canonical = `${payload.transactionId}:${payload.userId}:${payload.timestamp}:${payload.provider}`;
  return crypto.createHmac('sha256', secret).update(canonical, 'utf8').digest('hex');
}

export function parseEventTimestampMs(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{10}$/.test(trimmed)) {
    return Number(trimmed) * 1000;
  }
  if (/^\d{13}$/.test(trimmed)) {
    return Number(trimmed);
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export type RewardVerificationFailure =
  | 'missing_secret'
  | 'invalid_timestamp'
  | 'expired_timestamp'
  | 'invalid_signature';

export interface RewardVerificationResult {
  valid: boolean;
  failure?: RewardVerificationFailure;
  eventTimestampIso?: string;
}

export function verifyRewardWebhookSignature(
  payload: RewardSignaturePayload,
  providedSignature: string,
  secret: string,
  nowMs = Date.now(),
): RewardVerificationResult {
  if (!secret) {
    return { valid: false, failure: 'missing_secret' };
  }

  const tsMs = parseEventTimestampMs(payload.timestamp);
  if (tsMs === null) {
    return { valid: false, failure: 'invalid_timestamp' };
  }

  if (Math.abs(nowMs - tsMs) > MAX_CALLBACK_CLOCK_SKEW_MS) {
    return {
      valid: false,
      failure: 'expired_timestamp',
      eventTimestampIso: new Date(tsMs).toISOString(),
    };
  }

  const normalizedSig = providedSignature.trim().toLowerCase().replace(/^sha256=/, '');
  if (!/^[a-f0-9]{64}$/.test(normalizedSig)) {
    return {
      valid: false,
      failure: 'invalid_signature',
      eventTimestampIso: new Date(tsMs).toISOString(),
    };
  }

  const expectedHex = computeRewardSignature(payload, secret).toLowerCase();
  const providedBuf = Buffer.from(normalizedSig, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (providedBuf.length !== expectedBuf.length) {
    return {
      valid: false,
      failure: 'invalid_signature',
      eventTimestampIso: new Date(tsMs).toISOString(),
    };
  }

  const match = crypto.timingSafeEqual(providedBuf, expectedBuf);
  if (!match) {
    return {
      valid: false,
      failure: 'invalid_signature',
      eventTimestampIso: new Date(tsMs).toISOString(),
    };
  }

  return {
    valid: true,
    eventTimestampIso: new Date(tsMs).toISOString(),
  };
}
