import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  X,
  ArrowRight,
  Loader2,
  Smartphone,
  RefreshCw,
  AlertCircle
} from 'lucide-react';
import { UserRole, SessionPass } from '../types';
import {
  createActiveSession,
  saveSession,
  PASS_DURATION_MS,
  getStoredTechnicians
} from '../utils/session';
import { initiateZetuPayPayment, checkZetuPayStatus } from '../utils/zetupayClient';

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultRole: UserRole;
  onPaymentSuccess: (session: SessionPass) => void;
  onOpenDirectPass?: () => void;
  isFreeRegistrationEnabled?: boolean;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({
  isOpen,
  onClose,
  defaultRole,
  onPaymentSuccess,
  onOpenDirectPass,
  isFreeRegistrationEnabled = true,
}) => {
  const resolveRole = (r: UserRole | string): UserRole =>
    r === 'technician' ? 'technician' : 'customer';

  const [role, setRole] = useState<UserRole>(() => resolveRole(defaultRole));
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');

  // 24-hour login pass fee: Ksh. 50
  const LOGIN_FEE_KSH = 50;

  const [paymentStep, setPaymentStep] = useState<'details' | 'awaiting_pin' | 'success'>('details');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentKey, setPaymentKey] = useState('');
  const [confirmationCode, setConfirmationCode] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [validationError, setValidationError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);

  // Strictly synchronize role & reset transient modal state when opened
  useEffect(() => {
    if (isOpen) {
      setRole(resolveRole(defaultRole));
      setValidationError('');
      setStatusMessage('');
      setPaymentKey('');
      setIsSubmitting(false);
      setPaymentStep('details');
    }
  }, [isOpen, defaultRole]);

  // Poll ZetuPay payment confirmation (DB + ZetuPay status API) while awaiting customer M-Pesa PIN authorization
  useEffect(() => {
    if (paymentStep !== 'awaiting_pin' || !paymentReference) return;

    let mounted = true;
    const interval = setInterval(async () => {
      try {
        const res = await checkZetuPayStatus(paymentReference, paymentKey);
        if (!mounted) return;
        if (res.paid || res.status === 'paid') {
          clearInterval(interval);
          const code = res.confirmationCode || res.receiptNumber || paymentReference;
          setConfirmationCode(code);
          finishSuccess(paymentReference, code, res.activeUntil);
        } else if (res.status === 'failed' || res.status === 'cancelled') {
          clearInterval(interval);
          setValidationError(res.message || 'M-Pesa payment was cancelled or failed. Please try again.');
          setPaymentStep('details');
        }
      } catch {
        // Keep polling silently
      }
    }, 3000);

    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [paymentStep, paymentReference, paymentKey]);

  if (!isOpen) return null;

  const isValidMobileInput = (raw: string): boolean => {
    const d = raw.replace(/\D/g, '');
    if (d.startsWith('2540') && d.length === 13) return /^2540[71]\d{8}$/.test(d);
    if (d.startsWith('254') && d.length === 12) return /^254[71]\d{8}$/.test(d);
    if ((d.startsWith('07') || d.startsWith('01')) && d.length === 10) return true;
    if ((d.startsWith('7') || d.startsWith('1')) && d.length === 9) return true;
    return false;
  };

  const handleStartZetuPayStk = async () => {
    if (isSubmitting) return;
    if (!name.trim()) {
      setValidationError('Please enter your full name to proceed.');
      return;
    }
    if (!isValidMobileInput(phone)) {
      setValidationError('Please enter a valid Kenyan mobile phone number (e.g. 0712345678, 0112345678, or +254712345678).');
      return;
    }
    setValidationError('');
    setIsSubmitting(true);

    try {
      const targetRole: UserRole = role === 'technician' ? 'technician' : 'customer';
      const cleanRef = `PASS-${targetRole.toUpperCase()}-${Date.now()}`;
      setPaymentReference(cleanRef);

      const cleanPhone = phone.trim();
      const initRes = await initiateZetuPayPayment({
        type: 'pass',
        phoneNumber: cleanPhone,
        amount: LOGIN_FEE_KSH,
        reference: cleanRef,
        role: targetRole,
        name: name.trim(),
        metadata: {
          email: email.trim() || undefined
        }
      });

      if (!initRes.success) {
        setValidationError(initRes.error || initRes.message || 'Unable to send M-Pesa STK Push. Please check your phone number and try again.');
        return;
      }

      setPaymentKey(initRes.paymentKey || '');
      setStatusMessage(
        initRes.message || `Check your phone (${cleanPhone}) to approve the payment and enter your M-Pesa PIN for Ksh. ${LOGIN_FEE_KSH}.`
      );
      setPaymentStep('awaiting_pin');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleManualStatusCheck = async () => {
    if (!paymentReference) return;
    setIsCheckingStatus(true);
    try {
      const res = await checkZetuPayStatus(paymentReference, paymentKey);
      if (res.paid || res.status === 'paid') {
        const code = res.confirmationCode || res.receiptNumber || paymentReference;
        setConfirmationCode(code);
        finishSuccess(paymentReference, code, res.activeUntil);
      } else if (res.status === 'failed' || res.status === 'cancelled') {
        setValidationError(res.message || 'Payment failed or was cancelled.');
        setPaymentStep('details');
      } else {
        setStatusMessage(res.message || 'Still waiting for M-Pesa PIN authorization on your phone...');
      }
    } finally {
      setIsCheckingStatus(false);
    }
  };

  const finishSuccess = (
    ref: string,
    code: string,
    serverActiveUntil?: number
  ) => {
    setPaymentStep('success');
    const targetRole: UserRole = role === 'technician' ? 'technician' : 'customer';

    setTimeout(() => {
      const newSession = createActiveSession(
        targetRole,
        phone,
        name.trim() || (targetRole === 'customer' ? 'Customer' : 'Technician')
      );
      newSession.role = targetRole;
      newSession.transactionId = code || ref;
      newSession.paymentGateway = 'zetupay';
      newSession.zetupayReference = ref;
      newSession.zetupayConfirmationCode = code;
      newSession.paymentChannel = 'mpesa';
      newSession.amountPaidKsh = LOGIN_FEE_KSH;
      newSession.activeUntil = serverActiveUntil || (Date.now() + PASS_DURATION_MS);

      if (targetRole === 'technician') {
        const allTechs = getStoredTechnicians();
        const cleanPhone = phone.replace(/\D/g, '').slice(-9);
        const existingTech = allTechs.find(t => cleanPhone && t.phone.replace(/\D/g, '').endsWith(cleanPhone));
        const hasMember = Boolean(existingTech?.isMonthlyMember || (existingTech?.memberExpiresAt && existingTech.memberExpiresAt > Date.now()));

        if (hasMember || existingTech) {
          newSession.isMonthlyMember = true;
          if (existingTech?.memberExpiresAt && existingTech.memberExpiresAt > newSession.activeUntil) {
            newSession.activeUntil = existingTech.memberExpiresAt;
          }
          if (existingTech) {
            newSession.technicianProfile = {
              name: existingTech.name,
              phone: existingTech.phone,
              email: 'technician@homebased.co.ke',
              location: existingTech.estate || 'Countrywide',
              yearsOfExperience: existingTech.experienceYears || 5,
              repairableItemIds: existingTech.repairableItemIds || ['fridge-domestic', 'distribution-board'],
              portfolioPhotos: existingTech.portfolioPhotos,
              isMonthlyMember: true,
              memberExpiresAt: newSession.activeUntil,
              registeredAt: existingTech.registeredAt || Date.now()
            };
          }
        }
      }

      saveSession(newSession);
      onPaymentSuccess(newSession);
      onClose();
      setPaymentStep('details');
    }, 900);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn font-sans">
      <div className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[95vh] flex flex-col font-sans">
        {/* Header Ribbon */}
        <div className="h-2 w-full bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-600 shrink-0" />

        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100 transition-colors z-10 cursor-pointer"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="p-5 sm:p-7 overflow-y-auto">
          {paymentStep === 'details' && (
            <div className="space-y-5">
              <div className="text-center">
                <div className="inline-flex items-center gap-2 px-3 py-1 bg-emerald-50 border border-emerald-200 rounded-full text-xs font-semibold text-emerald-800 mb-2">
                  <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Ksh. {LOGIN_FEE_KSH} · ZetuPay M-Pesa STK Push · 24h Pass</span>
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                  {role === 'customer' ? 'Customer Entry · Activate 24h Pass' : 'Technician Log In'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  Pay <span className="font-extrabold text-slate-900 font-mono">Ksh. {LOGIN_FEE_KSH}</span> via instant M-Pesa STK Push to activate your access for <strong className="text-slate-900">24 hours</strong>.
                </p>
              </div>

              {/* Access Note */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-700 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-slate-900">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    {role === 'customer'
                      ? 'Customer Dashboard Access via M-Pesa:'
                      : 'Technician Workspace Access:'}
                  </span>
                </div>
                {role === 'customer' ? (
                  <p className="text-slate-600 text-[11px] leading-relaxed">
                    Complete the M-Pesa STK Push payment prompt on your phone to unlock the Customer Repair Dashboard and match with active certified technicians across all 47 counties.
                  </p>
                ) : (
                  <p className="text-slate-600 text-[11px] leading-relaxed">
                    Unlocks incoming customer repair leads, direct phone calling, location matching, and verified field assignments.
                  </p>
                )}
              </div>

              {/* Direct Pass Fast Option for Technicians ONLY */}
              {role === 'technician' && onOpenDirectPass && isFreeRegistrationEnabled && (
                <div className="p-3 bg-gradient-to-r from-purple-950/80 via-purple-900/90 to-fuchsia-950 rounded-xl border border-purple-500/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-white">
                  <div>
                    <div className="text-[10px] font-black uppercase tracking-wider text-purple-300">
                      No Payment Required · Ksh. 0
                    </div>
                    <div className="text-xs font-bold text-white">
                      Joining via Technician Direct Pass?
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenDirectPass();
                    }}
                    className="w-full sm:w-auto px-3.5 py-2 bg-gradient-to-r from-purple-600 to-fuchsia-600 hover:from-purple-500 hover:to-purple-600 text-white font-black text-xs uppercase tracking-wider rounded-lg shadow-md shadow-purple-600/40 transition-all cursor-pointer whitespace-nowrap"
                  >
                    TECHNICIAN DIRECT PASS
                  </button>
                </div>
              )}

              {/* Checkout Form */}
              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Your Full Name *
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={role === 'customer' ? 'e.g. Samuel Kimani' : 'e.g. Tech Kevin Omondi'}
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center justify-between">
                      <span>M-Pesa Phone Number *</span>
                      <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.2 rounded">Safaricom</span>
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="e.g. 0712 345 678"
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-xs sm:text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Email Address (Optional)
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@email.com"
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                    />
                  </div>
                </div>

                {validationError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                    <span>{validationError}</span>
                  </div>
                )}

                {/* ZETUPAY STK PUSH BUTTON */}
                <div className="pt-2">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleStartZetuPayStk}
                    className="w-full py-3.5 px-4 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-60 disabled:cursor-wait text-white font-black text-xs sm:text-sm rounded-xl shadow-md shadow-emerald-600/25 transition-all flex items-center justify-center gap-2 cursor-pointer transform hover:scale-[1.01]"
                  >
                    {isSubmitting ? (
                      <Loader2 className="w-4 h-4 text-emerald-100 animate-spin" />
                    ) : (
                      <Smartphone className="w-4 h-4 text-emerald-100" />
                    )}
                    <span>
                      {isSubmitting
                        ? 'Sending M-Pesa STK Push...'
                        : `Pay Ksh. ${LOGIN_FEE_KSH} via M-Pesa STK Push`}
                    </span>
                    <ArrowRight className="w-4 h-4 ml-auto" />
                  </button>
                </div>
              </div>

              {/* Bottom Quick Links */}
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>ZetuPay · Instant Safaricom M-Pesa STK Push</span>
                </div>
              </div>
            </div>
          )}

          {paymentStep === 'awaiting_pin' && (
            <div className="py-8 text-center space-y-5 animate-fadeIn">
              <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
                <Loader2 className="w-8 h-8 animate-spin" />
              </div>
              <div className="space-y-1">
                <span className="inline-block px-2.5 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase tracking-wider rounded-full">
                  M-Pesa STK Push Sent
                </span>
                <h3 className="text-lg font-black text-slate-900">
                  Enter M-Pesa PIN on Your Phone
                </h3>
                <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
                  {statusMessage}
                </p>
              </div>

              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 text-xs space-y-1.5 max-w-sm mx-auto text-left">
                <div className="flex justify-between">
                  <span className="text-slate-500">Phone Number:</span>
                  <span className="font-mono font-bold text-slate-900">{phone}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Amount:</span>
                  <span className="font-mono font-bold text-emerald-700">Ksh. {LOGIN_FEE_KSH}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Reference:</span>
                  <span className="font-mono text-slate-700">{paymentReference}</span>
                </div>
              </div>

              <div className="flex flex-col gap-2 max-w-sm mx-auto">
                <button
                  type="button"
                  disabled={isCheckingStatus}
                  onClick={handleManualStatusCheck}
                  className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-4 h-4 ${isCheckingStatus ? 'animate-spin' : ''}`} />
                  <span>{isCheckingStatus ? 'Checking M-Pesa Status...' : 'I Have Entered My M-Pesa PIN · Check Status'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentStep('details')}
                  className="w-full py-2 text-xs text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
                >
                  Cancel / Change Phone Number
                </button>
              </div>
            </div>
          )}

          {paymentStep === 'success' && (
            <div className="py-12 text-center space-y-4 animate-fadeIn">
              <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-black text-slate-900">
                M-Pesa Payment Confirmed!
              </h3>
              <p className="text-xs text-slate-600 max-w-sm mx-auto">
                Your <strong>24-hour access pass</strong> has been activated successfully via ZetuPay M-Pesa STK Push. Redirecting you to your portal...
              </p>
              {confirmationCode && (
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 font-mono text-xs text-slate-700 max-w-xs mx-auto">
                  Confirmation Code: <strong>{confirmationCode}</strong>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default PaymentModal;
