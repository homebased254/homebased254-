import React, { useState, useEffect } from 'react';
import {
  CheckCircle2,
  Printer,
  X,
  ShieldCheck,
  Loader2,
  Wrench,
  Receipt,
  ArrowRight,
  Smartphone,
  Download,
  RefreshCw,
  AlertCircle
} from 'lucide-react';
import {
  Booking,
  BUSINESS_WEBSITE,
  OFFICE_PHONE_DISPLAY,
  RECEIPT_THANK_YOU_STATEMENT,
  kshToUsd
} from '../types';
import { markBookingPaid } from '../utils/session';
import { initiateZetuPayPayment, checkZetuPayStatus } from '../utils/zetupayClient';
import { bookingToUnifiedReceipt, downloadReceiptPdf } from '../utils/receiptPdf';

interface CustomerPaymentReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  booking: Booking;
  onPaymentCompleted: (updatedBooking: Booking) => void;
}

export const CustomerPaymentReceiptModal: React.FC<CustomerPaymentReceiptModalProps> = ({
  isOpen,
  onClose,
  booking,
  onPaymentCompleted
}) => {
  const [step, setStep] = useState<'pay' | 'awaiting_pin' | 'processing' | 'receipt'>(
    booking.paymentStatus === 'paid' ? 'receipt' : (booking.stkPushInitiated ? 'awaiting_pin' : 'pay')
  );
  const amountKsh = Number(booking.paidAmountKsh || booking.estimatedTotalKsh || 2500);
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState(
    booking.customerPhone && booking.customerPhone !== '0711 408 365' && booking.customerPhone !== '+254711408365'
      ? booking.customerPhone
      : ''
  );
  const [receiptCode, setReceiptCode] = useState(
    booking.uniqueReceiptNumber || booking.receiptNumber || booking.zetupayConfirmationCode || ('HBR-' + booking.id)
  );
  const [paymentReference, setPaymentReference] = useState(
    booking.zetupayReference || `REPAIR-${booking.id}`
  );
  const [paymentKey, setPaymentKey] = useState('');
  const [statusMessage, setStatusMessage] = useState(
    booking.stkPushInitiated
      ? `Check your phone (${booking.customerPhone}) for the M-Pesa STK Push prompt and enter your PIN.`
      : ''
  );
  const [errorMessage, setErrorMessage] = useState('');
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);

  const amountUsd = kshToUsd(amountKsh);

  useEffect(() => {
    if (booking.paymentStatus === 'paid') {
      setStep('receipt');
      setReceiptCode(booking.uniqueReceiptNumber || booking.receiptNumber || booking.zetupayConfirmationCode || receiptCode);
    }
  }, [booking.paymentStatus, booking.receiptNumber, booking.uniqueReceiptNumber, booking.zetupayConfirmationCode]);

  // Poll ZetuPay payment status (DB + ZetuPay status API) while awaiting customer M-Pesa PIN confirmation
  useEffect(() => {
    if (!isOpen || !paymentReference || step === 'receipt' || step === 'pay') return;

    let isMounted = true;
    const interval = setInterval(async () => {
      try {
        const res = await checkZetuPayStatus(paymentReference, paymentKey);
        if (!isMounted) return;
        if (res.paid || res.status === 'paid') {
          clearInterval(interval);
          const code = res.confirmationCode || res.receiptNumber || paymentReference;
          setReceiptCode(code);
          finishPayment(code, email, res.booking);
        } else if (res.status === 'failed' || res.status === 'cancelled') {
          clearInterval(interval);
          setErrorMessage(res.message || 'M-Pesa payment was cancelled or failed. Please try again.');
          setStep('pay');
        }
      } catch {
        // Continue polling silently
      }
    }, 3000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [isOpen, paymentReference, paymentKey, step, amountKsh, email, booking.id]);

  if (!isOpen) return null;

  const handleTriggerZetuPayStk = async () => {
    const cleanPhone = (phone || booking.customerPhone || '').trim();
    if (!cleanPhone || cleanPhone.replace(/\D/g, '').length < 9) {
      setErrorMessage('Please enter a valid Safaricom M-Pesa phone number.');
      return;
    }
    if (!amountKsh || amountKsh < 1) {
      setErrorMessage('Please enter a valid repair settlement amount.');
      return;
    }

    setErrorMessage('');
    const ref = `REPAIR-${booking.id}-${Date.now().toString().slice(-5)}`;
    setPaymentReference(ref);
    setPaymentKey('');
    setStep('processing');
    setStatusMessage(`Initiating ZetuPay M-Pesa STK Push for Ksh. ${amountKsh.toLocaleString()}...`);

    const res = await initiateZetuPayPayment({
      type: 'repair',
      phoneNumber: cleanPhone,
      amount: amountKsh,
      reference: ref,
      name: booking.customerName,
      bookingId: booking.id,
      metadata: {
        email: email.trim() || undefined
      }
    });

    if (!res.success) {
      setErrorMessage(res.error || res.message || 'Unable to send M-Pesa STK Push. Please check your phone number and try again.');
      setStep('pay');
      return;
    }

    setPaymentKey(res.paymentKey || '');
    setStatusMessage(
      res.message || `Check your phone (${cleanPhone}) to approve the payment and enter your M-Pesa PIN.`
    );
    setStep('awaiting_pin');
  };

  const handleCheckStatusNow = async () => {
    if (!paymentReference) return;
    setIsCheckingStatus(true);
    setErrorMessage('');
    try {
      const res = await checkZetuPayStatus(paymentReference, paymentKey);
      if (res.paid || res.status === 'paid') {
        const code = res.confirmationCode || res.receiptNumber || paymentReference;
        setReceiptCode(code);
        finishPayment(code, email, res.booking);
      } else if (res.status === 'failed' || res.status === 'cancelled') {
        setErrorMessage(res.message || 'M-Pesa payment was cancelled or failed. Please try again.');
        setStep('pay');
      } else {
        setStatusMessage(res.message || 'Waiting for M-Pesa PIN authorization on customer phone...');
      }
    } finally {
      setIsCheckingStatus(false);
    }
  };

  const finishPayment = (codeToUse: string, payerEmail?: string, serverBooking?: Booking) => {
    const result = markBookingPaid(booking.id, amountKsh, 'zetupay', codeToUse, payerEmail);
    const updated = serverBooking || result.updatedBookings.find(b => b.id === booking.id);
    if (updated) {
      onPaymentCompleted(updated);
    }
    setStep('receipt');
  };

  const handlePrintReceipt = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn font-sans">
      <div className="relative w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[95vh] flex flex-col">
        {/* Header Ribbon */}
        <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-700 p-5 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center font-bold">
              <Receipt className="w-5 h-5 text-emerald-200" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold tracking-tight">
                {step === 'receipt' ? 'Official Repair Receipt & Guarantee' : 'M-Pesa Repair Settlement'}
              </h3>
              <p className="text-xs text-emerald-100">
                Job #{booking.id} · Verified Field Repair
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-white/70 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Scrollable */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1">
          {step === 'pay' && (
            <div className="space-y-5">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">Job Reference:</span>
                  <span className="font-mono font-bold text-slate-900">{booking.id}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">Assigned Technician:</span>
                  <span className="font-semibold text-slate-900">{booking.technicianName} ({booking.technicianPhone})</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">Job Location:</span>
                  <span className="text-slate-900">{booking.estate}</span>
                </div>
                <div className="pt-2 border-t border-slate-200">
                  <span className="text-[11px] font-semibold text-slate-500 uppercase block mb-1">
                    Repaired Equipment:
                  </span>
                  <ul className="text-xs text-slate-700 space-y-1">
                    {booking.items.map((it, idx) => (
                      <li key={idx} className="flex items-center gap-1.5">
                        <span className="text-emerald-500">•</span>
                        <span className="font-semibold">{it.itemName}</span>
                        <span className="text-slate-500">({it.brand})</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* 30-Day Guarantee Info Box */}
              <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-2 text-xs">
                <div className="flex items-center justify-between font-bold text-emerald-950">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Official 30-Day Workmanship Guarantee Included</span>
                  </span>
                  <span className="text-emerald-700 font-mono text-[11px] font-bold">100% Certified</span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Upon M-Pesa STK Push payment confirmation via ZetuPay, your official digital receipt with the authentic 30-day warranty guarantee stamp will be issued immediately.
                </p>
              </div>

              {/* Authoritative Total Payable & Adjustment Breakdown */}
              <div className="space-y-4">
                <div className="p-4 bg-gradient-to-r from-orange-50 to-purple-50 border-2 border-orange-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-purple-900 uppercase tracking-wider">
                      Final Payable Repair Amount (Verified)
                    </span>
                    <span className="font-mono text-xl font-black text-orange-700">
                      Ksh. {amountKsh.toLocaleString()}
                    </span>
                  </div>
                  {booking.priceAdjustmentReason && (
                    <div className="pt-2 border-t border-orange-200 text-[11px] space-y-1 text-slate-700">
                      {booking.originalEstimatedTotalKsh !== undefined && (
                        <div className="flex justify-between">
                          <span>Original Quoted Price:</span>
                          <span className="font-mono font-semibold">Ksh. {booking.originalEstimatedTotalKsh.toLocaleString()}</span>
                        </div>
                      )}
                      {booking.additionalChargesKsh ? (
                        <div className="flex justify-between text-orange-800">
                          <span>Additional Work / Spares:</span>
                          <span className="font-mono font-bold">+ Ksh. {booking.additionalChargesKsh.toLocaleString()}</span>
                        </div>
                      ) : null}
                      {booking.discountKsh ? (
                        <div className="flex justify-between text-emerald-700">
                          <span>Approved Discount:</span>
                          <span className="font-mono font-bold">- Ksh. {booking.discountKsh.toLocaleString()}</span>
                        </div>
                      ) : null}
                      <div className="text-purple-900 font-semibold">
                        Admin Adjustment Reason: {booking.priceAdjustmentReason}
                      </div>
                    </div>
                  )}
                  <p className="text-[11px] text-slate-500">
                    Equivalent to <strong className="font-mono text-slate-900">${amountUsd.toFixed(2)} USD</strong> (Conversion rate ~ 130 KES/USD).
                  </p>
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
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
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
                      placeholder="customer@email.com"
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              </div>

              {errorMessage && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* ZetuPay STK Push Payment Button */}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleTriggerZetuPayStk}
                  className="w-full py-3.5 px-4 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/30 transform hover:scale-[1.01]"
                >
                  <Smartphone className="w-4 h-4 text-emerald-100" />
                  <span>Pay Ksh. {amountKsh.toLocaleString()} via M-Pesa STK Push</span>
                  <ArrowRight className="w-4 h-4 ml-auto" />
                </button>
              </div>
            </div>
          )}

          {step === 'awaiting_pin' && (
            <div className="space-y-5 animate-fadeIn">
              <div className="bg-gradient-to-br from-emerald-900 to-teal-950 p-6 rounded-2xl text-white shadow-xl border-2 border-emerald-400">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-full bg-emerald-500/30 flex items-center justify-center font-bold text-emerald-300">
                    <Smartphone className="w-5 h-5 animate-pulse" />
                  </div>
                  <div>
                    <span className="text-[10px] font-black tracking-widest uppercase text-emerald-400 bg-emerald-500/20 px-2 py-0.5 rounded">
                      ZETUPAY M-PESA STK PUSH
                    </span>
                    <h4 className="text-sm font-bold text-white mt-0.5">
                      Authorize Payment of Ksh. {amountKsh.toLocaleString()} on Your Phone
                    </h4>
                  </div>
                </div>

                <div className="bg-black/40 rounded-xl p-4 border border-emerald-500/30 font-mono space-y-2 text-xs">
                  <div className="text-emerald-300">
                    {statusMessage || `Check your Safaricom phone for the M-Pesa STK Push prompt of Ksh. ${amountKsh.toLocaleString()} for completed repair Job #${booking.id}.`}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Technician: {booking.technicianName} ({booking.technicianPhone})
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Target Phone: <strong className="text-emerald-300">{phone || booking.customerPhone}</strong>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Reference: <strong className="text-emerald-300">{paymentReference}</strong>
                  </div>
                </div>

                <div className="mt-6 flex flex-col gap-2.5">
                  <button
                    type="button"
                    disabled={isCheckingStatus}
                    onClick={handleCheckStatusNow}
                    className="w-full py-3.5 px-4 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm rounded-xl shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <RefreshCw className={`w-4 h-4 text-slate-950 ${isCheckingStatus ? 'animate-spin' : ''}`} />
                    <span>{isCheckingStatus ? 'Checking M-Pesa Status...' : 'I Have Entered My M-Pesa PIN · Confirm Receipt'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setStep('pay')}
                    className="w-full py-2 text-xs text-slate-300 hover:text-white font-medium cursor-pointer"
                  >
                    Resend STK Push / Change Phone Number
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 'processing' && (
            <div className="py-12 text-center space-y-4 animate-fadeIn">
              <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
                <Loader2 className="w-12 h-12 text-emerald-600 animate-spin" />
                <Wrench className="w-6 h-6 text-teal-600 absolute" />
              </div>
              <h3 className="text-xl font-bold text-slate-900">
                Initiating ZetuPay M-Pesa STK Push...
              </h3>
              <p className="text-sm text-slate-600 max-w-sm mx-auto">
                {statusMessage}
              </p>
            </div>
          )}

          {step === 'receipt' && (
            <div className="space-y-6 animate-fadeIn">
              {/* Chalk Orange & Purple Receipt Card */}
              <div id="customer-printable-receipt" className="bg-gradient-to-b from-orange-50/60 via-white to-purple-50/50 border-2 border-orange-300 rounded-2xl p-6 sm:p-7 relative overflow-hidden">
                {/* Official Guarantee Watermark Stamp */}
                <div className="border-b-2 border-purple-200 pb-4 mb-4">
                  <div className="text-xs font-mono text-orange-600 font-black uppercase tracking-wider mb-1">
                    Official Service Payment Receipt · 30-Day Warranty
                  </div>
                  <h4 className="font-black text-purple-950 text-base sm:text-lg">
                    HOME BASED ELECTRONICS, ELECTRICAL &amp; REFRIGERATION SERVICES
                  </h4>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {BUSINESS_WEBSITE} · Hotline: {OFFICE_PHONE_DISPLAY} · Nationwide Dispatch
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 text-xs mb-4">
                  <div>
                    <span className="text-purple-700 font-bold block text-[11px]">Receipt Number</span>
                    <span className="font-mono font-black text-slate-900 text-sm">{receiptCode}</span>
                  </div>
                  <div>
                    <span className="text-purple-700 font-bold block text-[11px]">Date &amp; Time</span>
                    <span className="font-mono text-slate-800">{new Date(booking.paidAt || Date.now()).toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="text-purple-700 font-bold block text-[11px]">Customer Details</span>
                    <span className="font-bold text-slate-900">{booking.customerName}</span>
                    <span className="text-slate-500 block text-[11px]">{booking.customerPhone} ({booking.estate})</span>
                  </div>
                  <div>
                    <span className="text-purple-700 font-bold block text-[11px]">Assigned Lead Technician</span>
                    <span className="font-semibold text-slate-800">{booking.technicianName}</span>
                    <span className="text-slate-500 block text-[11px]">{booking.technicianPhone}</span>
                  </div>
                </div>

                <div className="border-t border-b border-purple-200 py-3 mb-4 space-y-1.5">
                  <div className="text-[11px] font-bold text-orange-700 uppercase">Description of Work Done:</div>
                  <ul className="text-xs text-slate-800 space-y-1">
                    {booking.items.map((it, idx) => (
                      <li key={idx} className="flex justify-between">
                        <span>• {it.itemName} ({it.brand || 'Standard'}) - {it.selectedIssues.join(', ')}</span>
                        <span className="font-mono font-bold">Qty {it.quantity}</span>
                      </li>
                    ))}
                  </ul>

                  {booking.priceAdjustmentReason && (
                    <div className="text-[11px] bg-orange-50 border border-orange-200 rounded-lg p-2 text-orange-900">
                      Original Quoted: Ksh. {(booking.originalEstimatedTotalKsh || amountKsh).toLocaleString()} · Reason: {booking.priceAdjustmentReason}
                    </div>
                  )}

                  <div className="pt-2 border-t border-purple-100 flex justify-between text-xs font-black text-slate-900">
                    <span>Total Amount Paid</span>
                    <span className="font-mono text-base text-orange-700">Ksh. {amountKsh.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-600">
                    <span>Payment Method</span>
                    <span className="font-mono text-purple-800 font-bold">ZetuPay M-Pesa STK Push</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-600">
                    <span>Platform Guarantee Stamp</span>
                    <span className="font-semibold text-purple-800">30-Day Workmanship Warranty Active</span>
                  </div>
                </div>

                <div className="p-3.5 bg-gradient-to-r from-purple-900 to-orange-700 rounded-xl text-white text-center text-xs space-y-1">
                  <div className="font-black text-orange-200">
                    {RECEIPT_THANK_YOU_STATEMENT}
                  </div>
                  <p className="text-[11px] text-purple-100">
                    30-Day Workmanship Guarantee Active · Helpline: {OFFICE_PHONE_DISPLAY}
                  </p>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={handlePrintReceipt}
                    className="flex-1 sm:flex-initial px-4 py-2.5 bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Print Receipt</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => downloadReceiptPdf(bookingToUnifiedReceipt({ ...booking, receiptNumber: receiptCode, paidAmountKsh: amountKsh }))}
                    className="flex-1 sm:flex-initial px-4 py-2.5 bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs rounded-xl shadow-sm transition-all cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download PDF</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:w-auto px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>Done / Close</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default CustomerPaymentReceiptModal;
