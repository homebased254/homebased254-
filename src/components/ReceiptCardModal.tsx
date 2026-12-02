import React, { useState } from 'react';
import {
  Receipt,
  Printer,
  Download,
  Share2,
  Copy,
  Check,
  X,
  ShieldCheck,
  Phone,
  MapPin,
  Wrench,
  Globe,
  ArrowLeft
} from 'lucide-react';
import {
  UnifiedReceiptData,
  BUSINESS_NAME,
  BUSINESS_WEBSITE,
  OFFICE_PHONE_DISPLAY,
  RECEIPT_THANK_YOU_STATEMENT
} from '../types';
import { downloadReceiptPdf, getWhatsAppShareUrl } from '../utils/receiptPdf';

interface ReceiptCardModalProps {
  receipt: UnifiedReceiptData;
  isOpen?: boolean;
  onClose?: () => void;
  isStandalonePage?: boolean;
  onBackToHome?: () => void;
}

export const ReceiptCardModal: React.FC<ReceiptCardModalProps> = ({
  receipt,
  isOpen = true,
  onClose,
  isStandalonePage = false,
  onBackToHome
}) => {
  const [copiedLink, setCopiedLink] = useState(false);

  if (!isOpen) return null;

  const statusBadgeClass =
    receipt.paymentStatus === 'paid'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
      : receipt.paymentStatus === 'cancelled'
        ? 'bg-amber-100 text-amber-800 border-amber-300'
        : receipt.paymentStatus === 'failed'
          ? 'bg-rose-100 text-rose-800 border-rose-300'
          : 'bg-orange-100 text-orange-800 border-orange-300';

  const sourceLabel =
    receipt.source === 'offline_technician'
      ? 'Offline Field Technician Service Receipt'
      : receipt.source === 'supplemental_charge'
        ? 'Additional Service Adjustment Receipt'
        : 'Verified Platform Booking Receipt';

  const shareUrl =
    receipt.shareUrl ||
    `${BUSINESS_WEBSITE}/?receipt=${encodeURIComponent(receipt.receiptNumber)}${
      receipt.accessToken ? `&token=${encodeURIComponent(receipt.accessToken)}` : ''
    }`;

  const waUrl = getWhatsAppShareUrl(receipt);

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {}
  };

  const cardContent = (
    <div className="bg-white rounded-3xl shadow-2xl border-2 border-purple-200 overflow-hidden w-full max-w-2xl mx-auto">
      {/* Chalk Orange & Purple Branded Top Header */}
      <div className="bg-gradient-to-r from-orange-600 via-purple-700 to-purple-900 p-5 sm:p-6 text-white relative">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <Receipt className="w-6 h-6 text-orange-200" />
            </div>
            <div>
              <div className="text-[10px] font-black uppercase tracking-widest text-orange-200">
                Official Service Receipt · {sourceLabel}
              </div>
              <h2 className="text-base sm:text-lg font-black leading-snug tracking-tight mt-0.5">
                {BUSINESS_NAME}
              </h2>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-purple-100 mt-1.5">
                <span className="inline-flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5 text-orange-300" />
                  {BUSINESS_WEBSITE}
                </span>
                <span className="inline-flex items-center gap-1 font-mono">
                  <Phone className="w-3.5 h-3.5 text-orange-300" />
                  {OFFICE_PHONE_DISPLAY}
                </span>
              </div>
            </div>
          </div>

          {!isStandalonePage && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
              aria-label="Close receipt"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Receipt Body */}
      <div className="p-5 sm:p-6 space-y-5 bg-gradient-to-b from-orange-50/40 via-white to-purple-50/40">
        {/* Receipt Number & Payment Status Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-orange-50 border-2 border-orange-200">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-purple-800 block">
              Receipt Number
            </span>
            <span className="font-mono text-lg sm:text-xl font-black text-slate-900">
              {receipt.receiptNumber}
            </span>
            <span className="block text-[11px] text-slate-500 mt-0.5">
              Issued: {new Date(receipt.paidAt || receipt.createdAt).toLocaleString()}
            </span>
          </div>

          <div className="text-right">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black uppercase border ${statusBadgeClass}`}
            >
              {receipt.paymentStatus === 'paid' ? 'PAID · M-PESA VERIFIED' : receipt.paymentStatus.toUpperCase()}
            </span>
            {receipt.transactionReference && (
              <div className="text-[11px] font-mono font-bold text-purple-800 mt-1">
                Ref: {receipt.transactionReference}
              </div>
            )}
          </div>
        </div>

        {/* Customer & Technician Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="p-4 rounded-2xl bg-purple-50/70 border border-purple-200 space-y-1">
            <span className="text-[10px] font-black uppercase tracking-wider text-purple-700 block">
              Customer Details
            </span>
            <div className="font-bold text-slate-900 text-sm">{receipt.customerName}</div>
            <div className="text-xs font-mono text-slate-700 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-orange-600" />
              {receipt.customerPhone}
            </div>
            <div className="text-xs text-slate-600 flex items-start gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-purple-600 shrink-0 mt-0.5" />
              <span>{receipt.customerLocation}</span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-orange-50/70 border border-orange-200 space-y-1">
            <span className="text-[10px] font-black uppercase tracking-wider text-orange-700 block">
              Assigned Technician
            </span>
            <div className="font-bold text-slate-900 text-sm">{receipt.technicianName}</div>
            <div className="text-xs font-mono text-slate-700 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-purple-700" />
              {receipt.technicianPhone}
            </div>
            <div className="text-[11px] text-purple-800 font-semibold flex items-center gap-1">
              <Wrench className="w-3.5 h-3.5 text-orange-600" />
              Certified Field Specialist
            </div>
          </div>
        </div>

        {/* Repair Description */}
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-2">
          <div className="text-[10px] font-black uppercase tracking-wider text-orange-600">
            Appliance / Service &amp; Work Performed
          </div>
          <div className="text-sm font-extrabold text-slate-900">{receipt.applianceName}</div>
          <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
            {receipt.repairDescription}
          </p>
          {receipt.itemsSummary && receipt.itemsSummary.length > 0 && (
            <ul className="pt-2 border-t border-slate-100 space-y-1 text-xs text-slate-700">
              {receipt.itemsSummary.map((item, idx) => (
                <li key={idx} className="flex justify-between gap-2">
                  <span>
                    • <strong>{item.name}</strong>
                    {item.brand ? ` (${item.brand})` : ''}
                    {item.issues ? ` — ${item.issues}` : ''}
                  </span>
                  {item.quantity ? <span className="font-mono text-slate-500">x{item.quantity}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Itemized Financial Breakdown */}
        <div className="rounded-2xl border-2 border-purple-200 overflow-hidden bg-white">
          <div className="bg-purple-800 text-white px-4 py-2.5 flex justify-between text-[11px] font-bold uppercase tracking-wider">
            <span>Charge Description</span>
            <span>Amount (KES)</span>
          </div>

          <div className="divide-y divide-slate-100 text-xs">
            {receipt.labourChargeKsh !== undefined && receipt.labourChargeKsh > 0 && (
              <div className="px-4 py-2.5 flex justify-between">
                <span className="text-slate-700">Technician Labour Charge</span>
                <span className="font-mono font-bold text-slate-900">
                  Ksh. {receipt.labourChargeKsh.toLocaleString()}
                </span>
              </div>
            )}
            {receipt.partsChargeKsh !== undefined && receipt.partsChargeKsh > 0 && (
              <div className="px-4 py-2.5 flex justify-between">
                <span className="text-slate-700">Spare Parts / Replacement Components</span>
                <span className="font-mono font-bold text-slate-900">
                  Ksh. {receipt.partsChargeKsh.toLocaleString()}
                </span>
              </div>
            )}
            {receipt.originalPriceKsh !== undefined && receipt.originalPriceKsh > 0 && (
              <div className="px-4 py-2.5 flex justify-between">
                <span className="text-slate-700">Original Quoted Service Price</span>
                <span className="font-mono font-bold text-slate-900">
                  Ksh. {receipt.originalPriceKsh.toLocaleString()}
                </span>
              </div>
            )}
            {receipt.additionalChargeKsh !== undefined && receipt.additionalChargeKsh > 0 && (
              <div className="px-4 py-2.5 flex justify-between">
                <span className="text-slate-700">Additional Work / Charges</span>
                <span className="font-mono font-bold text-orange-700">
                  + Ksh. {receipt.additionalChargeKsh.toLocaleString()}
                </span>
              </div>
            )}
            {receipt.discountKsh !== undefined && receipt.discountKsh > 0 && (
              <div className="px-4 py-2.5 flex justify-between">
                <span className="text-slate-700">Approved Discount</span>
                <span className="font-mono font-bold text-emerald-700">
                  - Ksh. {receipt.discountKsh.toLocaleString()}
                </span>
              </div>
            )}
            {!receipt.labourChargeKsh &&
              !receipt.partsChargeKsh &&
              !receipt.originalPriceKsh &&
              !receipt.additionalChargeKsh &&
              !receipt.discountKsh && (
                <div className="px-4 py-2.5 flex justify-between">
                  <span className="text-slate-700">Service Settlement ({receipt.applianceName})</span>
                  <span className="font-mono font-bold text-slate-900">
                    Ksh. {receipt.totalAmountKsh.toLocaleString()}
                  </span>
                </div>
              )}

            {receipt.priceAdjustmentReason && (
              <div className="px-4 py-2.5 bg-orange-50/70 text-[11px] text-orange-900">
                <strong>Adjustment Reason:</strong> {receipt.priceAdjustmentReason}
              </div>
            )}
          </div>

          <div className="bg-gradient-to-r from-orange-600 to-orange-500 text-white px-4 py-3.5 flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider">Total Payable / Paid Amount</span>
            <span className="font-mono text-lg sm:text-xl font-black">
              Ksh. {receipt.totalAmountKsh.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Warranty & Payment Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-600">
          <div>
            Payment Method: <strong className="text-slate-900">{receipt.paymentMethod}</strong>
          </div>
          <div>
            Order Reference: <strong className="font-mono text-purple-800">{receipt.paymentReference || receipt.receiptNumber}</strong>
          </div>
          {receipt.guaranteeText && (
            <div className="sm:col-span-2 flex items-center gap-1.5 text-purple-800 font-bold pt-1">
              <ShieldCheck className="w-4 h-4 text-orange-600 shrink-0" />
              <span>{receipt.guaranteeText}</span>
            </div>
          )}
        </div>

        {/* Mandatory Customer Closing Statement */}
        <div className="p-4 rounded-2xl bg-gradient-to-r from-purple-900 via-purple-800 to-orange-700 text-white text-center space-y-1 shadow-md">
          <p className="text-xs sm:text-sm font-black tracking-wide text-orange-200">
            {RECEIPT_THANK_YOU_STATEMENT}
          </p>
          <p className="text-[11px] text-purple-100">
            {BUSINESS_WEBSITE} · Support &amp; Dispatch Helpline: {OFFICE_PHONE_DISPLAY}
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadReceiptPdf(receipt)}
              className="px-4 py-2.5 bg-orange-600 hover:bg-orange-700 text-white text-xs font-extrabold rounded-xl shadow-sm flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Download PDF Receipt</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2.5 bg-purple-700 hover:bg-purple-800 text-white text-xs font-extrabold rounded-xl shadow-sm flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>Print Receipt</span>
            </button>

            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold rounded-xl shadow-sm flex items-center gap-1.5 transition-colors"
            >
              <Share2 className="w-4 h-4" />
              <span>WhatsApp Share</span>
            </a>

            <button
              type="button"
              onClick={handleCopyShareLink}
              className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl border border-slate-300 flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {copiedLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              <span>{copiedLink ? 'Link Copied' : 'Copy Link'}</span>
            </button>
          </div>

          {isStandalonePage && onBackToHome ? (
            <button
              type="button"
              onClick={onBackToHome}
              className="px-4 py-2.5 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to HBElectronics</span>
            </button>
          ) : (
            onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                Close
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );

  if (isStandalonePage) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-950 via-slate-900 to-orange-950 py-8 px-3 sm:px-6 flex items-start justify-center">
        {cardContent}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto">
      <div className="w-full max-w-2xl my-auto max-h-[95vh] overflow-y-auto rounded-3xl">
        {cardContent}
      </div>
    </div>
  );
};

export default ReceiptCardModal;
