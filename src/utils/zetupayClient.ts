import { UserRole, OfflineReceiptRecord } from '../types';

export interface ZetuPayInitiateRequest {
  type: 'pass' | 'repair' | 'technician_reg' | 'offline_receipt' | 'supplemental';
  phoneNumber?: string;
  phone?: string;
  amount: number;
  reference: string;
  idempotencyKey?: string;
  role?: UserRole;
  name?: string;
  bookingId?: string;
  offlineReceiptId?: string;
  adjustmentId?: string;
  metadata?: Record<string, any>;
}

export interface ZetuPayInitiateResponse {
  success: boolean;
  reference: string;
  paymentKey?: string;
  waveTransactionId?: string;
  transactionId?: string;
  checkoutRequestId?: string;
  idempotencyKey?: string;
  status?: 'pending' | 'processing' | 'paid' | 'failed';
  message: string;
  error?: string;
}

export interface ZetuPayStatusResponse {
  success: boolean;
  status: 'pending' | 'processing' | 'paid' | 'cancelled' | 'failed';
  paid: boolean;
  reference: string;
  paymentKey?: string;
  waveTransactionId?: string;
  confirmationCode?: string;
  receiptNumber?: string;
  amountKsh?: number;
  phone?: string;
  resultCode?: number | null;
  booking?: any;
  offlineReceipt?: OfflineReceiptRecord;
  activeUntil?: number;
  message: string;
  error?: string;
}

function createOrderIdempotencyKey(reference: string): string {
  const randomSuffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${reference}-${randomSuffix}`.slice(0, 255);
}

export async function initiateZetuPayPayment(
  params: ZetuPayInitiateRequest
): Promise<ZetuPayInitiateResponse> {
  try {
    const resolvedPhone = String(params.phoneNumber || params.phone || '').trim();
    const idempotencyKey = params.idempotencyKey || createOrderIdempotencyKey(params.reference);

    const payload = {
      type: params.type,
      phoneNumber: resolvedPhone,
      amount: Math.round(Number(params.amount || 0)),
      reference: params.reference,
      idempotencyKey,
      role: params.role,
      name: params.name,
      bookingId: params.bookingId,
      offlineReceiptId: params.offlineReceiptId,
      adjustmentId: params.adjustmentId,
      metadata: params.metadata
    };

    const res = await fetch('/api/zetupay/initiate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey
      },
      body: JSON.stringify(payload)
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      return {
        success: false,
        reference: params.reference,
        message: data.message || data.error || `Payment initiation failed (HTTP ${res.status})`,
        error: data.error || data.message || `Payment initiation failed (HTTP ${res.status})`
      };
    }

    return {
      success: true,
      reference: data.reference || params.reference,
      paymentKey: data.paymentKey,
      waveTransactionId: data.waveTransactionId,
      transactionId: data.transactionId,
      checkoutRequestId: data.checkoutRequestId,
      idempotencyKey: data.idempotencyKey || idempotencyKey,
      status: data.status || 'processing',
      message: data.message || 'Check your phone to approve the payment and enter your M-Pesa PIN.'
    };
  } catch (err: any) {
    return {
      success: false,
      reference: params.reference,
      message: err?.message || 'Network error initiating ZetuPay M-Pesa STK Push.',
      error: err?.message || 'Network error initiating ZetuPay M-Pesa STK Push.'
    };
  }
}

export async function checkZetuPayStatus(
  reference: string,
  paymentKey?: string
): Promise<ZetuPayStatusResponse> {
  try {
    const qs = paymentKey ? `?paymentKey=${encodeURIComponent(paymentKey)}` : '';
    const res = await fetch(`/api/zetupay/status/${encodeURIComponent(reference)}${qs}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        status: 'pending',
        paid: false,
        reference,
        paymentKey,
        message: data.message || data.error || `Unable to check payment status (HTTP ${res.status})`,
        error: data.error || data.message
      };
    }
    return {
      success: Boolean(data.success),
      status: data.status || (data.paid ? 'paid' : 'pending'),
      paid: Boolean(data.paid || data.status === 'paid'),
      reference: data.reference || reference,
      paymentKey: data.paymentKey || paymentKey,
      waveTransactionId: data.waveTransactionId,
      confirmationCode: data.confirmationCode,
      receiptNumber: data.receiptNumber,
      amountKsh: data.amountKsh,
      phone: data.phone,
      resultCode: data.resultCode,
      booking: data.booking,
      offlineReceipt: data.offlineReceipt,
      activeUntil: data.activeUntil,
      message: data.message || (data.paid ? 'Payment confirmed via M-Pesa.' : 'Check your phone and enter your M-Pesa PIN...')
    };
  } catch (err: any) {
    return {
      success: false,
      status: 'pending',
      paid: false,
      reference,
      paymentKey,
      message: err?.message || 'Checking payment status...',
      error: err?.message
    };
  }
}
