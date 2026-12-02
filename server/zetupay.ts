import crypto from 'crypto';

const ZETUPAY_STK_PUSH_URL = 'https://pay.zetupay.co.ke/api/v1/payment/stk-push';
const ZETUPAY_TIMEOUT_MS = 15000;

export interface ZetuPayInitiateParams {
  phoneNumber?: string;
  phone?: string;
  amount: number;
  reference: string;
  identifier?: string;
  idempotencyKey?: string;
}

export interface ZetuPayInitiateResult {
  success: boolean;
  reference: string;
  walletId: string;
  statusCode?: number;
  status?: 'pending' | 'processing' | 'success' | 'failed';
  paymentKey?: string;
  waveTransactionId?: string;
  transactionId?: string;
  checkoutRequestId?: string;
  idempotencyKey?: string;
  message: string;
  error?: string;
  raw?: any;
}

export interface ZetuPayStatusCheckResult {
  success: boolean;
  lookupKey: string;
  status: 'pending' | 'processing' | 'success' | 'failed' | 'cancelled' | 'expired';
  paid: boolean;
  reference?: string;
  amount?: number;
  phoneNumber?: string;
  paymentKey?: string;
  waveTransactionId?: string;
  checkoutRequestId?: string;
  receiptNumber?: string;
  resultCode?: number | null;
  resultDesc?: string | null;
  paidAt?: string | null;
  message: string;
  error?: string;
  statusCode?: number;
  raw?: any;
}

export interface ZetuPaySignatureCheckResult {
  valid: boolean;
  reason?: string;
  timestamp?: number;
}

export function getZetuPayCredentials(): { secretKey: string; walletId: string } {
  const secretKey = (process.env.ZETUPAY_SECRET_KEY || '').trim();
  const walletId = (process.env.ZETUPAY_WALLET_ID || '').trim();
  return { secretKey, walletId };
}

/**
 * Normalizes Kenyan Safaricom phone numbers (e.g. 07..., 01..., +254...) into 2547... / 2541... format without a + sign.
 */
export function normalizeKenyanPhoneForZetuPay(phone: string): string {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('2540') && digits.length >= 13) {
    return `254${digits.slice(4, 13)}`;
  }
  if (digits.startsWith('254') && digits.length >= 12) {
    return digits.slice(0, 12);
  }
  if ((digits.startsWith('07') || digits.startsWith('01')) && digits.length >= 10) {
    return `254${digits.slice(1, 10)}`;
  }
  if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9) {
    return `254${digits}`;
  }
  return digits;
}

export function isValidKenyanMobilePhone(normalizedPhone: string): boolean {
  return /^254[71]\d{8}$/.test(String(normalizedPhone || '').trim());
}

/**
 * ZetuPay reserves certain reference prefixes/suffixes for wallet top-ups & plans.
 */
export function sanitizeZetuPayReference(rawRef: string): string {
  let clean = String(rawRef || '').trim().slice(0, 100);
  if (!clean) {
    clean = `HBE-${Date.now()}`;
  }
  const lower = clean.toLowerCase();
  if (
    lower.startsWith('top_') ||
    lower.startsWith('wp_sub_') ||
    lower.startsWith('wp_tok_') ||
    lower.startsWith('wp_sms_') ||
    lower.endsWith('_top_up') ||
    lower === 'top up' ||
    lower === 'deposit'
  ) {
    clean = `HBE-${clean}`.slice(0, 100);
  }
  return clean;
}

export function maskPhoneForLog(phone: string): string {
  const clean = String(phone || '').replace(/\s+/g, '');
  if (clean.length <= 4) return '****';
  return `${clean.slice(0, 5)}****${clean.slice(-3)}`;
}

export function parseZetuPayResultCode(val: any): number | null {
  if (val === undefined || val === null) return null;
  const trimmed = String(val).trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

export function isZetuPayCancellationOutcome(
  rawStatus?: string | null,
  resultCode?: number | null,
  resultDesc?: string | null
): boolean {
  const s = String(rawStatus || '').toLowerCase().trim();
  if (s === 'cancelled' || s === 'canceled') return true;
  if (resultCode === 1032) return true;
  if (resultCode === null && resultDesc && /cancel(l)?ed/i.test(resultDesc)) return true;
  return false;
}

export function extractZetuPayErrorMessage(data: any, httpStatus: number): string {
  const rawMessage = typeof data?.message === 'string' ? data.message.trim() : '';
  const rawError = typeof data?.error === 'string' ? data.error.trim() : '';

  if (rawMessage && rawError && rawMessage.toLowerCase() !== rawError.toLowerCase()) {
    return `${rawError}: ${rawMessage}`;
  }
  if (rawMessage) return rawMessage;
  if (rawError) return rawError;

  switch (httpStatus) {
    case 401:
      return 'ZetuPay authentication failed. Verify ZETUPAY_SECRET_KEY in server environment variables.';
    case 402:
      return 'ZetuPay wallet has insufficient service tokens or no active plan.';
    case 403:
      return 'ZetuPay request forbidden for this wallet or environment.';
    case 409:
      return 'Duplicate idempotency key used with different payment details. Please start a fresh payment attempt.';
    case 422:
      return 'ZetuPay wallet is not configured for M-Pesa STK Push.';
    case 429:
      return 'Too many M-Pesa prompts sent to this phone number. Please wait a moment before trying again.';
    case 502:
      return 'Safaricom M-Pesa could not deliver the prompt right now. Please try again.';
    default:
      return `ZetuPay STK Push failed with HTTP ${httpStatus}`;
  }
}

/**
 * Initiates an M-Pesa STK Push via the official ZetuPay v1 STK Push API:
 * POST https://pay.zetupay.co.ke/api/v1/payment/stk-push
 */
export async function initiateZetuPayStkPush(params: ZetuPayInitiateParams): Promise<ZetuPayInitiateResult> {
  const { secretKey, walletId } = getZetuPayCredentials();
  const rawPhone = String(params.phoneNumber || params.phone || '').trim();
  const normalizedPhone = normalizeKenyanPhoneForZetuPay(rawPhone);
  const amount = Math.round(Number(params.amount || 0));
  const reference = sanitizeZetuPayReference(params.reference);
  const idempotencyKey = String(params.idempotencyKey || `${reference}-${crypto.randomUUID()}`).trim().slice(0, 255);
  const identifier = params.identifier ? String(params.identifier).trim().slice(0, 100) : undefined;

  if (!secretKey) {
    console.error(`[ZetuPay] Missing ZETUPAY_SECRET_KEY for ${ZETUPAY_STK_PUSH_URL}`);
    return {
      success: false,
      reference,
      walletId,
      statusCode: 500,
      message: 'Payment gateway secret key is not configured on the server.',
      error: 'Missing ZETUPAY_SECRET_KEY environment variable on Vercel/server.'
    };
  }

  if (!isValidKenyanMobilePhone(normalizedPhone)) {
    return {
      success: false,
      reference,
      walletId,
      statusCode: 400,
      message: 'Valid Kenyan M-Pesa mobile phone number is required.',
      error: 'Please enter a valid Kenyan Safaricom mobile number (e.g., 0712345678, 0112345678, or +254712345678).'
    };
  }

  if (!Number.isFinite(amount) || amount < 1 || amount > 250000) {
    return {
      success: false,
      reference,
      walletId,
      statusCode: 400,
      message: 'Valid payment amount between KES 1 and KES 250,000 is required.',
      error: 'Payment amount must be a whole shilling value between KES 1 and KES 250,000.'
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, ZETUPAY_TIMEOUT_MS);

  try {
    const payload: Record<string, any> = {
      amount,
      phoneNumber: normalizedPhone,
      reference
    };
    if (identifier) {
      payload.identifier = identifier;
    }

    console.log(`[ZetuPay] Calling ${ZETUPAY_STK_PUSH_URL}`, {
      reference,
      phoneNumber: maskPhoneForLog(normalizedPhone),
      amount,
      identifier: identifier || null,
      walletId: walletId || 'derived-from-secret-key',
      idempotencyKey
    });

    const response = await fetch(ZETUPAY_STK_PUSH_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Idempotency-Key': idempotencyKey
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    const rawText = await response.text().catch(() => '');
    let data: any = {};
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = { rawText };
    }

    const txData = data?.data && typeof data.data === 'object' ? data.data : data;
    const initResultCode = parseZetuPayResultCode(txData?.resultCode ?? txData?.mpesaResultCode ?? data?.resultCode);

    console.log(`[ZetuPay] Response from ${ZETUPAY_STK_PUSH_URL}: HTTP ${response.status} ${response.statusText}`, {
      reference,
      success: data?.success,
      txStatus: txData?.status,
      resultCode: initResultCode,
      resultDesc: txData?.resultDesc || data?.message || data?.error || null,
      paymentKey: txData?.paymentKey || null,
      waveTransactionId: txData?.waveTransactionId || null
    });

    if (!response.ok || data?.success === false || txData?.status === 'failed' || txData?.status === 'error' || txData?.status === 'cancelled' || txData?.status === 'canceled') {
      const errorMsg = extractZetuPayErrorMessage(data, response.status);
      return {
        success: false,
        reference,
        walletId,
        statusCode: response.status >= 400 ? response.status : 400,
        idempotencyKey,
        message: errorMsg,
        error: errorMsg,
        raw: data
      };
    }

    const paymentKey = txData?.paymentKey ? String(txData.paymentKey) : undefined;
    const waveTransactionId = txData?.waveTransactionId ? String(txData.waveTransactionId) : undefined;
    const checkoutRequestId = txData?.checkoutRequestId ? String(txData.checkoutRequestId) : undefined;
    const transactionId = waveTransactionId || paymentKey || checkoutRequestId || reference;

    return {
      success: true,
      reference,
      walletId,
      statusCode: response.status,
      status: (txData?.status as any) || 'pending',
      paymentKey,
      waveTransactionId,
      transactionId,
      checkoutRequestId,
      idempotencyKey,
      message: data?.message || `Check your phone (${normalizedPhone}) to approve the Ksh. ${amount} M-Pesa payment and enter your PIN.`,
      raw: data
    };
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError' || String(err?.message || '').toLowerCase().includes('aborted');
    const errorMsg = isAbort
      ? `ZetuPay request timed out after ${ZETUPAY_TIMEOUT_MS / 1000}s when calling ${ZETUPAY_STK_PUSH_URL}`
      : (err?.message || 'Unable to reach ZetuPay payment gateway.');

    console.error(`[ZetuPay] Fetch failed for ${ZETUPAY_STK_PUSH_URL}:`, errorMsg);

    return {
      success: false,
      reference,
      walletId,
      statusCode: isAbort ? 504 : 502,
      idempotencyKey,
      message: errorMsg,
      error: errorMsg
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Verifies payment status directly via ZetuPay's server-side Payment Status API:
 * GET https://pay.zetupay.co.ke/api/v1/payment/stk-push/{paymentKey}
 * Works with either paymentKey (pk_...) or waveTransactionId (WP-...).
 */
export async function checkZetuPayPaymentStatus(lookupKey: string): Promise<ZetuPayStatusCheckResult> {
  const cleanLookupKey = String(lookupKey || '').trim();
  const { secretKey } = getZetuPayCredentials();

  if (!cleanLookupKey) {
    return {
      success: false,
      lookupKey: '',
      status: 'pending',
      paid: false,
      message: 'Missing ZetuPay paymentKey or waveTransactionId for status verification.',
      error: 'Missing ZetuPay payment lookup identifier.'
    };
  }

  if (!secretKey) {
    return {
      success: false,
      lookupKey: cleanLookupKey,
      status: 'pending',
      paid: false,
      statusCode: 500,
      message: 'ZETUPAY_SECRET_KEY is not configured on the server.',
      error: 'Missing ZETUPAY_SECRET_KEY environment variable.'
    };
  }

  const url = `${ZETUPAY_STK_PUSH_URL}/${encodeURIComponent(cleanLookupKey)}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, ZETUPAY_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${secretKey}`,
        'Accept': 'application/json'
      },
      signal: controller.signal
    });

    const rawText = await response.text().catch(() => '');
    let data: any = {};
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = { rawText };
    }

    if (!response.ok || data?.success === false) {
      const errMsg = extractZetuPayErrorMessage(data, response.status);
      return {
        success: false,
        lookupKey: cleanLookupKey,
        status: response.status === 410 ? 'expired' : 'pending',
        paid: false,
        statusCode: response.status,
        message: errMsg,
        error: errMsg,
        raw: data
      };
    }

    const txData = data?.data && typeof data.data === 'object' ? data.data : data;
    const rawStatus = String(txData?.status || 'pending').toLowerCase().trim();
    const resultCode = parseZetuPayResultCode(txData?.resultCode ?? txData?.mpesaResultCode);
    const resultDesc = txData?.resultDesc ? String(txData.resultDesc) : null;

    const isSuccessStatus = rawStatus === 'success' || rawStatus === 'completed' || rawStatus === 'paid' || rawStatus === 'succeeded';
    const isZeroResultCode = resultCode === null || resultCode === 0;
    const paid = isSuccessStatus && isZeroResultCode;

    const isCancelled = !paid && isZetuPayCancellationOutcome(rawStatus, resultCode, resultDesc);
    const isFailureStatus =
      !paid &&
      (isCancelled ||
        rawStatus === 'failed' ||
        rawStatus === 'error' ||
        rawStatus === 'expired' ||
        (resultCode !== null && resultCode !== 0));

    const normalizedStatus: ZetuPayStatusCheckResult['status'] = paid
      ? 'success'
      : isCancelled
        ? 'cancelled'
        : rawStatus === 'expired'
          ? 'expired'
          : isFailureStatus
            ? 'failed'
            : rawStatus === 'processing'
              ? 'processing'
              : 'pending';

    console.log(`[ZetuPay] Status check ${cleanLookupKey}: HTTP ${response.status}`, {
      rawStatus,
      normalizedStatus,
      resultCode,
      resultDesc,
      paid
    });

    return {
      success: true,
      lookupKey: cleanLookupKey,
      status: normalizedStatus,
      paid,
      reference: txData?.reference ? String(txData.reference) : undefined,
      amount: txData?.amount !== undefined ? Number(txData.amount) : undefined,
      phoneNumber: txData?.phoneNumber ? String(txData.phoneNumber) : undefined,
      paymentKey: txData?.paymentKey ? String(txData.paymentKey) : undefined,
      waveTransactionId: txData?.waveTransactionId ? String(txData.waveTransactionId) : undefined,
      checkoutRequestId: txData?.checkoutRequestId ? String(txData.checkoutRequestId) : undefined,
      receiptNumber: txData?.receiptNumber ? String(txData.receiptNumber) : undefined,
      resultCode,
      resultDesc,
      paidAt: txData?.paidAt ? String(txData.paidAt) : null,
      statusCode: response.status,
      message: paid
        ? 'Payment confirmed via ZetuPay M-Pesa.'
        : isCancelled
          ? (resultDesc || 'M-Pesa payment was cancelled on the customer phone.')
          : isFailureStatus
            ? (resultDesc || 'M-Pesa payment failed. Please try again.')
            : 'Check your phone to approve the M-Pesa payment and enter your PIN.',
      raw: data
    };
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError' || String(err?.message || '').toLowerCase().includes('aborted');
    const errMsg = isAbort
      ? `ZetuPay status check timed out after ${ZETUPAY_TIMEOUT_MS / 1000}s`
      : (err?.message || 'Unable to verify ZetuPay payment status.');
    return {
      success: false,
      lookupKey: cleanLookupKey,
      status: 'pending',
      paid: false,
      statusCode: isAbort ? 504 : 502,
      message: errMsg,
      error: errMsg
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Verifies ZetuPay webhook signature per official docs (https://pay.zetupay.co.ke/docs/callbacks):
 * Header format: `x-zetupay-signature: t=<unix_timestamp>,v1=<hex_hmac_sha256>`
 * Signed payload: `${t}.${rawBody}` using HMAC-SHA256 with `ZETUPAY_SECRET_KEY`.
 * Rejects timestamps older than 5 minutes (300 seconds) to guard against replay attacks.
 */
export function verifyZetuPayWebhookSignature(
  rawBody: Buffer | string | undefined,
  signatureHeader: string | string[] | undefined,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): ZetuPaySignatureCheckResult {
  const { secretKey } = getZetuPayCredentials();
  if (!secretKey) {
    return { valid: false, reason: 'ZETUPAY_SECRET_KEY is not configured on the server.' };
  }
  if (!rawBody) {
    return { valid: false, reason: 'Empty webhook body.' };
  }
  if (!signatureHeader) {
    return { valid: false, reason: 'Missing x-zetupay-signature header.' };
  }

  const rawSignature = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
  const rawBodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);

  // Parse `t=...,v1=...` components cleanly
  const parts: Record<string, string> = {};
  for (const segment of String(rawSignature).split(',')) {
    const eqIndex = segment.indexOf('=');
    if (eqIndex > 0) {
      const k = segment.slice(0, eqIndex).trim();
      const v = segment.slice(eqIndex + 1).trim();
      if (k && v) {
        parts[k] = v;
      }
    }
  }

  if (parts.t && parts.v1) {
    const timestamp = Number(parts.t);
    if (!Number.isFinite(timestamp)) {
      return { valid: false, reason: 'Invalid signature timestamp.' };
    }
    // Reject timestamps older than 5 minutes (300s)
    if (Math.abs(nowSeconds - timestamp) >= 300) {
      return { valid: false, reason: 'Webhook signature timestamp expired (> 5 minutes old).', timestamp };
    }

    const expectedHex = crypto
      .createHmac('sha256', secretKey)
      .update(`${parts.t}.${rawBodyStr}`)
      .digest('hex')
      .toLowerCase();

    const receivedHex = parts.v1.toLowerCase();
    const expectedBuf = Buffer.from(expectedHex, 'utf8');
    const receivedBuf = Buffer.from(receivedHex, 'utf8');

    if (expectedBuf.length !== receivedBuf.length) {
      return { valid: false, reason: 'Webhook signature length mismatch.', timestamp };
    }

    const matched = crypto.timingSafeEqual(expectedBuf, receivedBuf);
    return matched
      ? { valid: true, timestamp }
      : { valid: false, reason: 'Webhook signature verification failed.', timestamp };
  }

  return { valid: false, reason: 'Invalid x-zetupay-signature header format (expected t=<timestamp>,v1=<hmac>).' };
}
