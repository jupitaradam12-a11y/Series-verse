import crypto from 'node:crypto';
import { safeEqualString } from './store.ts';

/**
 * INACTIVE REFERENCE MODULE — no longer imported by server.ts or the frontend.
 * Kept for potential future reference after migrating SERIESVERSE to free
 * Golden & Diamond annual memberships earned via verified rewarded ads.
 */

export type PaymentGateway = 'jazzcash' | 'easypaisa';

export interface PaymentSettings {
  livePaymentsEnabled: boolean;
  jazzcashEnabled: boolean;
  easypaisaEnabled: boolean;
  membershipPricePkr: number;
  disabledMessage: string;
  updatedAt: string;
}

export interface GatewayConfigStatus {
  jazzcashConfigured: boolean;
  easypaisaConfigured: boolean;
  livePaymentsEnabled: boolean;
  jazzcashEnabled: boolean;
  easypaisaEnabled: boolean;
  jazzcashEnv: string;
  easypaisaEnv: string;
  pricePkr: number;
  disabledMessage: string;
}

export function getGatewayConfigStatus(paymentSettings: PaymentSettings): GatewayConfigStatus {
  const jazzcashConfigured = Boolean(
    process.env.JAZZCASH_MERCHANT_ID?.trim() &&
      process.env.JAZZCASH_PASSWORD?.trim() &&
      process.env.JAZZCASH_INTEGRITY_SALT?.trim(),
  );
  const easypaisaConfigured = Boolean(
    process.env.EASYPAISA_STORE_ID?.trim() && process.env.EASYPAISA_HASH_KEY?.trim(),
  );

  return {
    jazzcashConfigured,
    easypaisaConfigured,
    livePaymentsEnabled: paymentSettings.livePaymentsEnabled,
    jazzcashEnabled: paymentSettings.jazzcashEnabled,
    easypaisaEnabled: paymentSettings.easypaisaEnabled,
    jazzcashEnv: process.env.JAZZCASH_ENV || 'sandbox',
    easypaisaEnv: process.env.EASYPAISA_ENV || 'sandbox',
    pricePkr: paymentSettings.membershipPricePkr || 300,
    disabledMessage: paymentSettings.disabledMessage,
  };
}

export function isGatewayReadyForLive(
  gateway: PaymentGateway,
  paymentSettings: PaymentSettings,
): { ready: boolean; reason?: string } {
  if (!paymentSettings.livePaymentsEnabled) {
    return { ready: false, reason: paymentSettings.disabledMessage };
  }
  const status = getGatewayConfigStatus(paymentSettings);
  if (gateway === 'jazzcash') {
    if (!status.jazzcashEnabled) {
      return { ready: false, reason: 'JazzCash is currently disabled in Payment Settings.' };
    }
    if (!status.jazzcashConfigured) {
      return {
        ready: false,
        reason: 'JazzCash merchant API credentials are not configured on the server yet.',
      };
    }
    return { ready: true };
  }
  if (!status.easypaisaEnabled) {
    return { ready: false, reason: 'Easypaisa is currently disabled in Payment Settings.' };
  }
  if (!status.easypaisaConfigured) {
    return {
      ready: false,
      reason: 'Easypaisa merchant API credentials are not configured on the server yet.',
    };
  }
  return { ready: true };
}

/**
 * Computes JazzCash sorted key-value HMAC-SHA256 integrity hash using official merchant salt.
 */
export function computeJazzCashHash(params: Record<string, string>, integritySalt: string): string {
  const sortedKeys = Object.keys(params)
    .filter((k) => k.startsWith('pp_') && k !== 'pp_SecureHash' && params[k] !== '')
    .sort();
  const payload = [integritySalt, ...sortedKeys.map((k) => params[k])].join('&');
  return crypto.createHmac('sha256', integritySalt).update(payload).digest('hex').toUpperCase();
}

/**
 * Computes Easypaisa canonical HMAC-SHA256 signature using official store hash key.
 */
export function computeEasypaisaHash(params: Record<string, string>, hashKey: string): string {
  const canonical = Object.keys(params)
    .filter((k) => k !== 'signature' && k !== 'merchantHashedReq' && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHmac('sha256', hashKey).update(canonical).digest('hex').toUpperCase();
}

export interface SignedCheckoutPayload {
  endpointHint: string;
  fields: Record<string, string>;
}

/**
 * Builds an officially signed JazzCash or Easypaisa checkout payload.
 * Throws if official merchant credentials are not configured.
 */
export function buildLiveCheckoutRequest(
  gateway: PaymentGateway,
  orderRef: string,
  amountPkr: number,
  phoneNumber: string,
  callbackUrl: string,
): SignedCheckoutPayload {
  const now = new Date();
  const formatTs = (d: Date) =>
    d
      .toISOString()
      .replace(/[-:TZ.]/g, '')
      .slice(0, 14);
  const expiry = new Date(now.getTime() + 60 * 60 * 1000);

  if (gateway === 'jazzcash') {
    const merchantId = process.env.JAZZCASH_MERCHANT_ID?.trim();
    const integritySalt = process.env.JAZZCASH_INTEGRITY_SALT?.trim();
    const password = process.env.JAZZCASH_PASSWORD?.trim();
    if (!merchantId || !integritySalt || !password) {
      throw new Error('JazzCash merchant credentials are not configured.');
    }
    const fields: Record<string, string> = {
      pp_Version: '1.1',
      pp_TxnType: 'MWALLET',
      pp_Language: 'EN',
      pp_MerchantID: merchantId,
      pp_Password: password,
      pp_TxnRefNo: orderRef,
      pp_Amount: String(Math.round(amountPkr * 100)),
      pp_TxnCurrency: 'PKR',
      pp_TxnDateTime: formatTs(now),
      pp_TxnExpiryDateTime: formatTs(expiry),
      pp_BillReference: 'SERIESVERSELifetime',
      pp_Description: 'SERIESVERSE Lifetime Membership',
      pp_ReturnURL: callbackUrl,
      ppmpf_1: phoneNumber,
    };
    fields.pp_SecureHash = computeJazzCashHash(fields, integritySalt);
    const endpointHint =
      process.env.JAZZCASH_ENV === 'production'
        ? 'https://payments.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/'
        : 'https://sandbox.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/';
    // Never return raw merchant password to client
    const { pp_Password: _redacted, ...clientFields } = fields;
    return { endpointHint, fields: clientFields };
  }

  const storeId = process.env.EASYPAISA_STORE_ID?.trim();
  const hashKey = process.env.EASYPAISA_HASH_KEY?.trim();
  if (!storeId || !hashKey) {
    throw new Error('Easypaisa merchant credentials are not configured.');
  }
  const fields: Record<string, string> = {
    storeId,
    orderId: orderRef,
    transactionAmount: amountPkr.toFixed(2),
    transactionType: 'MA',
    mobileAccountNo: phoneNumber,
    tokenExpiry: formatTs(expiry),
    postBackURL: callbackUrl,
  };
  fields.merchantHashedReq = computeEasypaisaHash(fields, hashKey);
  const endpointHint =
    process.env.EASYPAISA_ENV === 'production'
      ? 'https://easypay.easypaisa.com.pk/easypay/Index.jsf'
      : 'https://easypaystg.easypaisa.com.pk/easypay/Index.jsf';
  return { endpointHint, fields };
}

/**
 * Verifies official gateway callback HMAC signature.
 * Strictly returns valid: false when live credentials are missing (zero fake verification).
 */
export function verifyLiveGatewayCallback(
  gateway: PaymentGateway,
  payload: Record<string, string>,
): { valid: boolean; gatewayTxnId: string; orderRef: string; responseCode: string; amountPkr: number } {
  if (gateway === 'jazzcash') {
    const integritySalt = process.env.JAZZCASH_INTEGRITY_SALT?.trim();
    if (!integritySalt) {
      return { valid: false, gatewayTxnId: '', orderRef: '', responseCode: '', amountPkr: 0 };
    }
    const receivedHash = String(payload.pp_SecureHash || '').toUpperCase();
    const expectedHash = computeJazzCashHash(payload, integritySalt);
    const valid = Boolean(receivedHash) && safeEqualString(receivedHash, expectedHash);
    const amountPaisa = Number(payload.pp_Amount || '0');
    return {
      valid,
      gatewayTxnId: String(payload.pp_RetreivalReferenceNo || payload.pp_TxnRefNo || ''),
      orderRef: String(payload.pp_TxnRefNo || ''),
      responseCode: String(payload.pp_ResponseCode || ''),
      amountPkr: Number.isFinite(amountPaisa) ? amountPaisa / 100 : 0,
    };
  }

  const hashKey = process.env.EASYPAISA_HASH_KEY?.trim();
  if (!hashKey) {
    return { valid: false, gatewayTxnId: '', orderRef: '', responseCode: '', amountPkr: 0 };
  }
  const receivedHash = String(payload.signature || payload.merchantHashedReq || '').toUpperCase();
  const expectedHash = computeEasypaisaHash(payload, hashKey);
  const valid = Boolean(receivedHash) && safeEqualString(receivedHash, expectedHash);
  const amount = Number(payload.transactionAmount || '0');
  return {
    valid,
    gatewayTxnId: String(payload.transactionId || payload.orderId || ''),
    orderRef: String(payload.orderId || ''),
    responseCode: String(payload.responseCode || ''),
    amountPkr: Number.isFinite(amount) ? amount : 0,
  };
}
