import { jsPDF } from 'jspdf';
import {
  Booking,
  OfflineReceiptRecord,
  UnifiedReceiptData,
  BUSINESS_NAME,
  BUSINESS_WEBSITE,
  OFFICE_PHONE_DISPLAY,
  RECEIPT_THANK_YOU_STATEMENT
} from '../types';

export function bookingToUnifiedReceipt(booking: Booking): UnifiedReceiptData {
  const receiptNo = booking.uniqueReceiptNumber || booking.receiptNumber || `HBR-${booking.id}`;
  const applianceSummary =
    booking.items && booking.items.length > 0
      ? booking.items.map((i) => `${i.itemName}${i.brand ? ` (${i.brand})` : ''}`).join(', ')
      : 'Appliance Repair & Diagnostic Service';
  const issueSummary =
    booking.items && booking.items.length > 0
      ? booking.items.map((i) => `${i.itemName}: ${(i.selectedIssues || []).join(', ') || 'General repair'}`).join(' | ')
      : booking.notes || 'Doorstep field diagnostic & repair service';

  return {
    id: booking.id,
    source: 'platform_booking',
    receiptNumber: receiptNo,
    accessToken: booking.receiptAccessToken,
    shareUrl: booking.receiptAccessToken
      ? `${BUSINESS_WEBSITE}/?receipt=${encodeURIComponent(receiptNo)}&token=${booking.receiptAccessToken}`
      : undefined,
    createdAt: booking.createdAt,
    paidAt: booking.paidAt,
    customerName: booking.customerName,
    customerPhone: booking.customerPhone,
    customerLocation: `${booking.estate}${booking.addressDetails ? ` (${booking.addressDetails})` : ''}`,
    technicianName: booking.technicianName || 'Assigned Technician',
    technicianPhone: booking.technicianPhone || OFFICE_PHONE_DISPLAY,
    applianceName: applianceSummary,
    repairDescription: issueSummary,
    originalPriceKsh: booking.originalEstimatedTotalKsh,
    additionalChargeKsh: booking.additionalChargesKsh,
    discountKsh: booking.discountKsh,
    priceAdjustmentReason: booking.priceAdjustmentReason,
    totalAmountKsh: Number(booking.paidAmountKsh || booking.estimatedTotalKsh || 0),
    paymentMethod: 'M-Pesa STK Push (ZetuPay)',
    paymentStatus: booking.paymentStatus === 'paid' ? 'paid' : booking.stkPushInitiated ? 'pending' : 'unpaid',
    transactionReference: booking.zetupayConfirmationCode || (booking.paymentStatus === 'paid' ? booking.receiptNumber : undefined),
    paymentReference: booking.zetupayReference,
    guaranteeText:
      booking.paymentStatus === 'paid'
        ? '30-Day Workmanship Warranty Active'
        : '30-Day Workmanship Warranty activates upon M-Pesa settlement',
    itemsSummary: (booking.items || []).map((i) => ({
      name: i.itemName,
      brand: i.brand,
      issues: (i.selectedIssues || []).join(', '),
      quantity: i.quantity
    }))
  };
}

export function offlineToUnifiedReceipt(record: OfflineReceiptRecord): UnifiedReceiptData {
  return {
    id: record.id,
    source: 'offline_technician',
    receiptNumber: record.receiptNumber,
    accessToken: record.accessToken,
    shareUrl: `${BUSINESS_WEBSITE}/?receipt=${encodeURIComponent(record.receiptNumber)}&token=${record.accessToken}`,
    createdAt: record.createdAt,
    paidAt: record.paidAt,
    customerName: record.customerName,
    customerPhone: record.customerPhone,
    customerLocation: record.customerLocation,
    technicianName: record.technicianName,
    technicianPhone: record.technicianPhone,
    applianceName: record.applianceName,
    repairDescription: record.repairDescription,
    labourChargeKsh: record.labourChargeKsh,
    partsChargeKsh: record.partsChargeKsh,
    additionalChargeKsh: record.additionalChargeKsh,
    discountKsh: record.discountKsh,
    totalAmountKsh: record.totalAmountKsh,
    paymentMethod: 'M-Pesa STK Push (ZetuPay)',
    paymentStatus: record.paymentStatus || 'unpaid',
    transactionReference: record.transactionReference,
    paymentReference: record.paymentReference,
    guaranteeText:
      record.paymentStatus === 'paid'
        ? '30-Day Workmanship Warranty Active'
        : 'Official HBElectronics Service Invoice'
  };
}

export function getWhatsAppShareUrl(receipt: UnifiedReceiptData): string {
  const digits = (receipt.customerPhone || '').replace(/\D/g, '');
  let waPhone = digits;
  if (digits.startsWith('0') && digits.length === 10) {
    waPhone = '254' + digits.slice(1);
  } else if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9) {
    waPhone = '254' + digits;
  }

  const lines = [
    `*${BUSINESS_NAME}*`,
    `Official Receipt: *${receipt.receiptNumber}*`,
    `Date: ${new Date(receipt.paidAt || receipt.createdAt).toLocaleString()}`,
    `Customer: ${receipt.customerName} (${receipt.customerPhone})`,
    `Technician: ${receipt.technicianName} (${receipt.technicianPhone})`,
    `Appliance/Service: ${receipt.applianceName}`,
    `Total Amount: *Ksh. ${receipt.totalAmountKsh.toLocaleString()}*`,
    `Payment Status: *${receipt.paymentStatus.toUpperCase()}*${receipt.transactionReference ? ` (M-Pesa Ref: ${receipt.transactionReference})` : ''}`,
    receipt.shareUrl ? `View / Download Receipt:\n${receipt.shareUrl}` : '',
    '',
    RECEIPT_THANK_YOU_STATEMENT,
    `${BUSINESS_WEBSITE} | ${OFFICE_PHONE_DISPLAY}`
  ].filter(Boolean);

  return `https://wa.me/${waPhone}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function downloadReceiptPdf(receipt: UnifiedReceiptData): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Chalk Orange & Royal Purple header banner
  doc.setFillColor(234, 88, 12); // Chalk Orange #EA580C
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setFillColor(126, 34, 206); // Deep Purple #7E22CE
  doc.rect(0, 24, pageWidth, 12, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('HBELECTRONICS SERVICE RECEIPT', margin, 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(BUSINESS_NAME, margin, 18);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`${BUSINESS_WEBSITE}  |  Helpline: ${OFFICE_PHONE_DISPLAY}`, margin, 31.5);

  const badgeStatus = receipt.paymentStatus.toUpperCase();
  doc.text(`STATUS: ${badgeStatus}`, pageWidth - margin, 31.5, { align: 'right' });

  let y = 46;

  // Metadata Box
  doc.setDrawColor(234, 88, 12);
  doc.setFillColor(255, 247, 237);
  doc.roundedRect(margin, y, contentWidth, 24, 3, 3, 'FD');

  doc.setTextColor(88, 28, 135); // Purple #581C87
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('RECEIPT NUMBER:', margin + 5, y + 8);
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.text(receipt.receiptNumber, margin + 40, y + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const receiptTypeLabel =
    receipt.source === 'offline_technician'
      ? 'Offline Technician Service Receipt'
      : receipt.source === 'supplemental_charge'
        ? 'Supplemental Repair Charge Receipt'
        : 'Platform Booking Repair Receipt';
  doc.text(`Type: ${receiptTypeLabel}`, margin + 5, y + 14.5);
  doc.text(
    `Issued: ${new Date(receipt.paidAt || receipt.createdAt).toLocaleString()}`,
    margin + 5,
    y + 20
  );

  if (receipt.transactionReference) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(194, 65, 12);
    doc.text(`M-Pesa Ref: ${receipt.transactionReference}`, pageWidth - margin - 5, y + 14.5, {
      align: 'right'
    });
  }

  y += 32;

  // Customer & Technician Two-Column Cards
  const colW = (contentWidth - 6) / 2;
  doc.setDrawColor(216, 180, 254); // Purple border
  doc.setFillColor(250, 245, 255);
  doc.roundedRect(margin, y, colW, 28, 2.5, 2.5, 'FD');
  doc.roundedRect(margin + colW + 6, y, colW, 28, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(126, 34, 206);
  doc.text('CUSTOMER DETAILS', margin + 4, y + 7);
  doc.text('ASSIGNED TECHNICIAN', margin + colW + 10, y + 7);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(String(receipt.customerName || '').slice(0, 34), margin + 4, y + 14);
  doc.text(String(receipt.technicianName || '').slice(0, 34), margin + colW + 10, y + 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Phone: ${receipt.customerPhone}`, margin + 4, y + 19.5);
  const locLines = doc.splitTextToSize(`Location: ${receipt.customerLocation}`, colW - 8);
  doc.text(locLines[0] || '', margin + 4, y + 24.5);

  doc.text(`Phone: ${receipt.technicianPhone}`, margin + colW + 10, y + 19.5);
  doc.text('Verified Field Specialist', margin + colW + 10, y + 24.5);

  y += 36;

  // Service & Repair Description
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(255, 255, 255);
  const descLines = doc.splitTextToSize(String(receipt.repairDescription || ''), contentWidth - 10);
  const descHeight = Math.max(24, 16 + descLines.length * 4.5);
  doc.roundedRect(margin, y, contentWidth, descHeight, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(234, 88, 12);
  doc.text('SERVICE / APPLIANCE & WORK DONE', margin + 5, y + 7);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9.5);
  doc.text(String(receipt.applianceName || ''), margin + 5, y + 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(descLines, margin + 5, y + 18.5);

  y += descHeight + 8;

  // Itemized Charges Table
  doc.setFillColor(88, 28, 135);
  doc.rect(margin, y, contentWidth, 8, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('CHARGE / BREAKDOWN DESCRIPTION', margin + 4, y + 5.5);
  doc.text('AMOUNT (KES)', pageWidth - margin - 4, y + 5.5, { align: 'right' });

  y += 8;

  const rows: [string, string][] = [];
  if (receipt.labourChargeKsh !== undefined && receipt.labourChargeKsh > 0) {
    rows.push(['Technician Labour Charge', `Ksh. ${receipt.labourChargeKsh.toLocaleString()}`]);
  }
  if (receipt.partsChargeKsh !== undefined && receipt.partsChargeKsh > 0) {
    rows.push(['Replacement Parts / Spares', `Ksh. ${receipt.partsChargeKsh.toLocaleString()}`]);
  }
  if (receipt.originalPriceKsh !== undefined && receipt.originalPriceKsh > 0) {
    rows.push(['Original Quoted Service Price', `Ksh. ${receipt.originalPriceKsh.toLocaleString()}`]);
  }
  if (receipt.additionalChargeKsh !== undefined && receipt.additionalChargeKsh > 0) {
    rows.push(['Additional Charges / Field Work', `+ Ksh. ${receipt.additionalChargeKsh.toLocaleString()}`]);
  }
  if (receipt.discountKsh !== undefined && receipt.discountKsh > 0) {
    rows.push(['Approved Discount', `- Ksh. ${receipt.discountKsh.toLocaleString()}`]);
  }
  if (rows.length === 0) {
    rows.push([`Service Settlement (${receipt.applianceName})`, `Ksh. ${receipt.totalAmountKsh.toLocaleString()}`]);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  for (const [label, amt] of rows) {
    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, contentWidth, 7.5, 'S');
    doc.setTextColor(30, 41, 59);
    doc.text(label, margin + 4, y + 5);
    doc.setFont('helvetica', 'bold');
    doc.text(amt, pageWidth - margin - 4, y + 5, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    y += 7.5;
  }

  if (receipt.priceAdjustmentReason) {
    doc.setFillColor(255, 247, 237);
    doc.setDrawColor(253, 186, 116);
    const reasonLines = doc.splitTextToSize(`Price Adjustment Reason: ${receipt.priceAdjustmentReason}`, contentWidth - 8);
    const rH = Math.max(8, reasonLines.length * 4.5 + 4);
    doc.rect(margin, y, contentWidth, rH, 'FD');
    doc.setTextColor(154, 52, 18);
    doc.setFont('helvetica', 'italic');
    doc.text(reasonLines, margin + 4, y + 5);
    doc.setFont('helvetica', 'normal');
    y += rH;
  }

  // Total Payable Banner
  doc.setFillColor(234, 88, 12);
  doc.rect(margin, y, contentWidth, 10, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('TOTAL PAYABLE / SETTLED AMOUNT', margin + 4, y + 6.8);
  doc.setFontSize(11.5);
  doc.text(`Ksh. ${receipt.totalAmountKsh.toLocaleString()}`, pageWidth - margin - 4, y + 6.8, { align: 'right' });

  y += 16;

  // Payment Method & Reference Summary
  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Payment Method: ${receipt.paymentMethod}`, margin, y);
  doc.text(`Payment Status: ${receipt.paymentStatus.toUpperCase()}`, pageWidth - margin, y, { align: 'right' });
  y += 5;
  if (receipt.paymentReference) {
    doc.text(`Order Ref: ${receipt.paymentReference}`, margin, y);
    y += 5;
  }
  if (receipt.guaranteeText) {
    doc.setTextColor(126, 34, 206);
    doc.setFont('helvetica', 'bold');
    doc.text(`Warranty: ${receipt.guaranteeText}`, margin, y);
    y += 7;
  }

  // Exact Branded Closing Box
  const footerY = Math.max(y + 6, 255);
  doc.setDrawColor(126, 34, 206);
  doc.setFillColor(250, 245, 255);
  doc.roundedRect(margin, footerY, contentWidth, 24, 3, 3, 'FD');

  doc.setTextColor(194, 65, 12);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(RECEIPT_THANK_YOU_STATEMENT, pageWidth / 2, footerY + 10, { align: 'center' });

  doc.setTextColor(88, 28, 135);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `${BUSINESS_WEBSITE}  ·  Official Customer Helpline: ${OFFICE_PHONE_DISPLAY}`,
    pageWidth / 2,
    footerY + 18,
    { align: 'center' }
  );

  doc.save(`${receipt.receiptNumber.replace(/[^A-Za-z0-9-_]/g, '_')}.pdf`);
}
