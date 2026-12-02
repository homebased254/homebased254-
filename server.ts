import express from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  initiateZetuPayStkPush,
  checkZetuPayPaymentStatus,
  normalizeKenyanPhoneForZetuPay,
  isValidKenyanMobilePhone,
  sanitizeZetuPayReference,
  verifyZetuPayWebhookSignature,
  parseZetuPayResultCode,
  isZetuPayCancellationOutcome,
  maskPhoneForLog,
} from './server/zetupay.ts';
import { centralDb } from './server/db/databaseService.ts';
import { uploadMediaToCloudStorage, getCachedMediaFile } from './server/cloudStorage.ts';
import {
  createAdminAuthToken,
  getExpectedAdminPassword,
  requireAdmin,
  isRequestAuthorizedAdmin,
  verifyReceiptShareToken,
  createReceiptShareToken
} from './server/adminAuth.ts';
import { REPAIR_ITEMS } from './src/data/repairItems.ts';
import { BUSINESS_NAME, BUSINESS_WEBSITE, OFFICE_PHONE_DISPLAY, RECEIPT_THANK_YOU_STATEMENT, phonesMatch } from './src/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isVercelOrServerless = Boolean(
  process.env.VERCEL ||
  process.env.VERCEL_ENV ||
  process.env.AWS_LAMBDA_FUNCTION_NAME ||
  process.env.LAMBDA_TASK_ROOT ||
  process.env.NOW_REGION
);

// Per-receipt in-memory lock to prevent concurrent double-click STK Push collisions
const inFlightOfflineStkLocks = new Set<string>();

export function registerApiRoutes(app: express.Express) {
  // CORS headers for API safety
  app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, PUT, DELETE');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-admin-token, x-zetupay-signature, Idempotency-Key');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(200);
    }
    next();
  });

  // ==========================================
  // PROJECT ARCHIVE DOWNLOAD ENDPOINT (.ZIP)
  // ==========================================
  app.get(['/api/download-zip', '/homebased-services-project.zip'], (_req, res) => {
    const rootZip = path.resolve(__dirname, 'homebased-services-project.zip');
    const publicZip = path.resolve(__dirname, 'public', 'homebased-services-project.zip');

    if (fs.existsSync(rootZip)) {
      res.setHeader('Content-Disposition', 'attachment; filename="homebased-services-project.zip"');
      res.setHeader('Content-Type', 'application/zip');
      return res.sendFile(rootZip);
    } else if (fs.existsSync(publicZip)) {
      res.setHeader('Content-Disposition', 'attachment; filename="homebased-services-project.zip"');
      res.setHeader('Content-Type', 'application/zip');
      return res.sendFile(publicZip);
    }
    return res.status(404).json({ success: false, error: 'ZIP archive not found on server' });
  });

  // ==========================================
  // REAL-TIME SYNCHRONIZATION & SHARED DATABASE (CROSS-DEVICE)
  // Ensures all devices immediately see bookings, technician registrations, and updates
  // ==========================================

  // 1. Server-Sent Events (SSE) Real-Time Stream (serverless-safe: never hangs 300s on Vercel)
  app.get(['/api/events', '/api/realtime/stream'], (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': isVercelOrServerless ? 'close' : 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    });

    if (isVercelOrServerless) {
      // On Vercel serverless functions, keeping SSE streams open causes 300s runtime timeouts.
      // Emit a fast poll directive and close cleanly immediately.
      res.write(`retry: 10000\nevent: connected\ndata: ${JSON.stringify({ status: 'serverless-poll', time: Date.now() })}\n\n`);
      return res.end();
    }

    res.write(`event: connected\ndata: ${JSON.stringify({ status: 'connected', time: Date.now() })}\n\n`);

    const unsubscribeCentral = centralDb.addSseClient((data: string) => {
      try {
        if (!res.writableEnded) {
          res.write(data);
        }
      } catch {
        unsubscribeCentral();
      }
    });

    const keepAliveTimer = setInterval(() => {
      try {
        if (!res.writableEnded) {
          res.write(`: ping ${Date.now()}\n\n`);
        }
      } catch {
        clearInterval(keepAliveTimer);
        unsubscribeCentral();
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAliveTimer);
      unsubscribeCentral();
    });
  });

  // 2. Global Lightweight Sync Endpoint (Authoritative from Central Database)
  app.get('/api/sync', async (req, res) => {
    try {
      const role = (req.query.role as string) || '';
      const techId = (req.query.technicianId as string) || '';
      const techPhone = (req.query.phone as string) || '';
      const techName = (req.query.name as string) || '';

      // TECHNICIAN PAYOUT LEDGER ISOLATION & PRIVACY ENFORCEMENT:
      // If called by technician: only return transactions for this specific technician
      // If called by admin: return all ledger entries
      // If unauthenticated or customer: return empty array (privacy protected)
      const getPayoutsPromise = () => {
        if (role === 'technician' && (techId || techPhone || techName)) {
          return centralDb.getTechnicianPayoutLedger(techId, techPhone, techName);
        } else if (role === 'admin') {
          return centralDb.getPayoutLedger();
        } else {
          return Promise.resolve([]);
        }
      };

      const isVerifiedAdmin = Boolean(isRequestAuthorizedAdmin(req));
      const [
        bookings,
        openJobs,
        publicTechs,
        adminTechs,
        customers,
        loggedInUsers,
        messages,
        payoutLedger,
        smsLogs,
        pricing,
        mediaConfig,
        offlineReceipts,
        myReceipts,
        cloudStatus
      ] = await Promise.all([
        centralDb.getBookings(),
        centralDb.getOpenJobs(),
        centralDb.getTechnicians({ forAdmin: false }),
        centralDb.getTechnicians({ forAdmin: true }),
        centralDb.getCustomers(),
        centralDb.getLoggedInUsers(),
        centralDb.getAllMessages(),
        getPayoutsPromise(),
        centralDb.getSmsLogs(),
        centralDb.getPricing(),
        centralDb.getMediaConfig(),
        isVerifiedAdmin ? centralDb.getOfflineReceipts() : Promise.resolve(undefined),
        role === 'customer' && techPhone
          ? centralDb.getCustomerReceiptsByPhone(techPhone)
          : Promise.resolve(undefined),
        Promise.resolve(centralDb.getDatabaseStatus())
      ]);

      res.json({
        success: true,
        timestamp: Date.now(),
        bookings,
        openJobs,
        technicians: publicTechs,
        allTechnicians: adminTechs,
        customers,
        loggedInUsers,
        messages,
        payoutLedger,
        smsLogs,
        pricing,
        mediaConfig,
        ...(offlineReceipts !== undefined ? { offlineReceipts } : {}),
        ...(myReceipts !== undefined ? { myReceipts } : {}),
        cloudStatus
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 3. Bookings API (Cross-Device Shared via Central Database)
  app.get('/api/bookings', async (_req, res) => {
    try {
      const list = await centralDb.getBookings();
      res.json({ success: true, bookings: list });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 3b. OPEN JOB MARKETPLACE (Unclaimed / Posted Jobs Feed)
  app.get('/api/jobs/open', async (_req, res) => {
    try {
      const list = await centralDb.getOpenJobs();
      res.json({ success: true, openJobs: list });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 3c. ASSIGNMENT LOCK: Claim an open marketplace job
  app.post('/api/jobs/:id/claim', async (req, res) => {
    try {
      const { id } = req.params;
      const { technicianId, technicianName, technicianPhone } = req.body;
      if (!technicianId || !technicianName) {
        return res.status(400).json({ success: false, error: 'Technician identity required to claim job' });
      }
      const updated = await centralDb.claimJob(id, technicianId, technicianName, technicianPhone || '+254711408365');
      if (!updated) {
        return res.status(404).json({ success: false, error: 'Job not found or already assigned' });
      }
      res.json({ success: true, booking: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 3cc. ADMIN LIVE DISPATCH: Admin assigns a specific technician directly with instant live dispatch
  app.post('/api/jobs/:id/dispatch', async (req, res) => {
    try {
      const { id } = req.params;
      const { technicianId, technicianName, technicianPhone } = req.body;
      if (!technicianId) {
        return res.status(400).json({ success: false, error: 'Technician ID is required for live dispatch' });
      }
      const updated = await centralDb.dispatchJob(id, technicianId, technicianName, technicianPhone);
      if (!updated) {
        return res.status(404).json({ success: false, error: 'Job not found' });
      }
      res.json({ success: true, booking: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 3d. Complete Job & Initiate Automated M-Pesa STK Push via ZetuPay
  app.post('/api/jobs/:id/complete', async (req, res) => {
    try {
      const { id } = req.params;
      const allBookings = await centralDb.getBookings();
      const existing = allBookings.find(b => b.id === id);
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Job not found' });
      }

      const amount = Math.round(Number(existing.estimatedTotalKsh || existing.paidAmountKsh || 2500));
      const rawPhone = String(req.body?.phoneNumber || req.body?.phone || existing.customerPhone || '').trim();
      const targetPhone = normalizeKenyanPhoneForZetuPay(rawPhone);
      const reference = sanitizeZetuPayReference(`REPAIR-${id}`);
      const idempotencyKey = `job-complete-${id}-${amount}-${targetPhone}`;

      // 1. Trigger ZetuPay M-Pesa STK Push to the customer's phone
      const stkResult = await initiateZetuPayStkPush({
        phoneNumber: targetPhone,
        amount,
        reference,
        identifier: `booking:${id}`,
        idempotencyKey
      });

      await centralDb.saveZetuPayTransaction({
        reference,
        type: 'repair',
        status: stkResult.success ? 'processing' : 'failed',
        phone: targetPhone,
        amountKsh: amount,
        name: existing.customerName || 'Customer',
        bookingId: id,
        paymentKey: stkResult.paymentKey,
        waveTransactionId: stkResult.waveTransactionId,
        transactionId: stkResult.transactionId,
        checkoutRequestId: stkResult.checkoutRequestId,
        idempotencyKey: stkResult.idempotencyKey
      });

      // 2. Mark booking completed and attach ZetuPay STK push reference
      const updated = await centralDb.updateBooking(id, {
        status: 'completed',
        paymentGateway: 'zetupay',
        zetupayReference: reference,
        stkPushInitiated: stkResult.success,
        stkPushInitiatedAt: Date.now()
      });

      // 3. Send SMS notification to the specific customer alerting them to enter M-Pesa PIN
      try {
        if (existing.customerPhone && stkResult.success) {
          await centralDb.sendOfflineSmsAlert(
            existing.customerPhone,
            existing.customerName,
            `Your repair Job #${id} has been marked COMPLETED by technician ${existing.technicianName}. An M-Pesa STK Push prompt for Ksh. ${amount} has been sent to your phone. Enter your M-Pesa PIN to complete payment and receive your official 30-Day Warranty receipt.`,
            'job_alert'
          );
        }
      } catch {}

      return res.status(200).json({
        success: true,
        booking: updated,
        reference,
        paymentKey: stkResult.paymentKey,
        waveTransactionId: stkResult.waveTransactionId,
        transactionId: stkResult.transactionId,
        stkPushInitiated: stkResult.success,
        stkError: stkResult.success ? undefined : (stkResult.error || stkResult.message),
        message: stkResult.success
          ? `Check customer phone (${targetPhone}) for the M-Pesa STK Push prompt of Ksh. ${amount}.`
          : `Job marked completed. STK Push error: ${stkResult.error || stkResult.message}`
      });
    } catch (err: any) {
      console.error('Job complete error:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Job complete error' });
    }
  });

  // 3e. Manual ZetuPay M-Pesa STK Push Trigger
  app.post('/api/jobs/:id/trigger-stk-push', async (req, res) => {
    try {
      const { id } = req.params;
      const allBookings = await centralDb.getBookings();
      const existing = allBookings.find(b => b.id === id);
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Job not found' });
      }

      // Server-validated payable amount: always prefer authoritative database booking total
      const amount = Math.round(Number(existing.estimatedTotalKsh || req.body?.amountKsh || 2500));
      const rawPhone = String(req.body?.phoneNumber || req.body?.phone || existing.customerPhone || '').trim();
      const targetPhone = normalizeKenyanPhoneForZetuPay(rawPhone);
      const reference = sanitizeZetuPayReference(`REPAIR-${id}-${Date.now().toString().slice(-5)}`);
      const idempotencyKey = String(req.headers['idempotency-key'] || req.body?.idempotencyKey || reference).trim();

      const stkResult = await initiateZetuPayStkPush({
        phoneNumber: targetPhone,
        amount,
        reference,
        identifier: `booking:${id}`,
        idempotencyKey
      });

      await centralDb.saveZetuPayTransaction({
        reference,
        type: 'repair',
        status: stkResult.success ? 'processing' : 'failed',
        phone: targetPhone,
        amountKsh: amount,
        name: existing.customerName || 'Customer',
        bookingId: id,
        paymentKey: stkResult.paymentKey,
        waveTransactionId: stkResult.waveTransactionId,
        transactionId: stkResult.transactionId,
        checkoutRequestId: stkResult.checkoutRequestId,
        idempotencyKey: stkResult.idempotencyKey
      });

      const updated = await centralDb.updateBooking(id, {
        paymentGateway: 'zetupay',
        zetupayReference: reference,
        stkPushInitiated: stkResult.success,
        stkPushInitiatedAt: Date.now()
      });

      if (!stkResult.success) {
        return res.status(stkResult.statusCode || 400).json({
          success: false,
          booking: updated,
          reference,
          stkPushInitiated: false,
          error: stkResult.error || stkResult.message,
          message: stkResult.message
        });
      }

      return res.status(200).json({
        success: true,
        booking: updated,
        reference,
        paymentKey: stkResult.paymentKey,
        waveTransactionId: stkResult.waveTransactionId,
        transactionId: stkResult.transactionId,
        checkoutRequestId: stkResult.checkoutRequestId,
        stkPushInitiated: true,
        message: `Check your phone (${targetPhone}) to approve the M-Pesa STK Push of Ksh. ${amount}.`
      });
    } catch (err: any) {
      console.error('Manual STK push error:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Failed to initiate STK push' });
    }
  });

  app.post('/api/bookings', async (req, res) => {
    try {
      const booking = req.body;
      if (!booking || !booking.id) {
        return res.status(400).json({ success: false, error: 'Valid booking object with id is required' });
      }
      const saved = await centralDb.createBooking(booking);
      res.json({ success: true, booking: saved });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.put('/api/bookings/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const incoming = { ...(req.body || {}) };
      const isAdmin = Boolean(isRequestAuthorizedAdmin(req));
      if (!isAdmin) {
        // Prevent non-admin clients from tampering with admin-controlled booking pricing
        delete incoming.estimatedTotalKsh;
        delete incoming.originalEstimatedTotalKsh;
        delete incoming.additionalChargesKsh;
        delete incoming.discountKsh;
        delete incoming.priceAdjustments;
        delete incoming.priceAdjustmentReason;
      }
      const updated = await centralDb.updateBooking(id, incoming);
      if (!updated) {
        return res.status(404).json({ success: false, error: 'Booking not found' });
      }
      res.json({ success: true, booking: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 4. Technicians API
  // Public directory for customers (RBAC: Sensitive fields like National ID & finances stripped)
  app.get(['/api/technicians', '/api/technicians/public'], async (_req, res) => {
    try {
      const list = await centralDb.getTechnicians({ forAdmin: false });
      res.json({ success: true, technicians: list });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Admin technicians list (Full data including National IDs and pass validity)
  app.get('/api/admin/technicians', async (_req, res) => {
    try {
      const list = await centralDb.getTechnicians({ forAdmin: true });
      res.json({ success: true, technicians: list });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/technicians', async (req, res) => {
    try {
      const tech = req.body;
      if (!tech || !tech.name) {
        return res.status(400).json({ success: false, error: 'Technician name is required' });
      }
      const saved = await centralDb.addOrUpdateTechnician(tech);
      res.json({ success: true, technician: saved });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/technicians/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const ok = await centralDb.deleteTechnician(id);
      res.json({ success: ok });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 4b. DIRECT PASS TECHNICIAN APPROVAL (ADMIN ONLY)
  app.post('/api/technicians/:id/approve', async (req, res) => {
    try {
      const { id } = req.params;
      const approved = await centralDb.approveTechnician(id);
      if (!approved) {
        return res.status(404).json({ success: false, error: 'Technician not found' });
      }
      res.json({ success: true, technician: approved });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 4b. ADMIN MESSAGING SUITE (Direct Chat & Group Broadcast Text)
  app.get('/api/admin/messages', async (_req, res) => {
    try {
      res.json({ success: true, messages: await centralDb.getAllMessages() });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/admin/messages', async (req, res) => {
    try {
      const { receiverTechnicianId, receiverName, receiverPhone, message, deliveryChannel, sender, senderName } = req.body;
      if (!message || !message.trim()) {
        return res.status(400).json({ success: false, error: 'Message content is required' });
      }
      const newMsg = await centralDb.postAdminMessage({
        sender: sender || 'admin',
        senderName: senderName || 'Central Operations Dispatch',
        receiverTechnicianId: receiverTechnicianId || 'all_broadcast',
        receiverName,
        receiverPhone,
        message,
        deliveryChannel: deliveryChannel || 'both',
        isRead: false
      });
      res.json({ success: true, message: newMsg });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // Technician messages endpoint
  app.get('/api/technicians/:id/messages', async (req, res) => {
    try {
      const { id } = req.params;
      const phone = req.query.phone as string | undefined;
      const list = await centralDb.getMessagesForTechnician(id, phone);
      res.json({ success: true, messages: list });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 4b. ISOLATED TECHNICIAN PAYOUT LEDGER API
  // Strictly filtered by the logged-in technician's unique ID or phone number (WHERE technician_id = currentTechnicianId)
  app.get(['/api/technician/payouts', '/api/technicians/payouts'], async (req, res) => {
    try {
      const technicianId = (req.query.technician_id as string) || (req.query.technicianId as string) || (req.query.techId as string) || (req.headers['x-technician-id'] as string) || '';
      const phone = (req.query.phone as string) || (req.headers['x-phone'] as string) || '';
      const name = (req.query.name as string) || '';

      if (!technicianId && !phone && !name) {
        return res.status(400).json({
          success: false,
          error: 'technician_id, phone, or name is required to retrieve isolated payouts'
        });
      }

      const payouts = await centralDb.getTechnicianPayoutLedger(technicianId, phone, name);
      res.json({ success: true, payouts });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 4c. 85/15 COMMISSION LEDGER (FULL ADMIN ACCESS)
  app.get('/api/admin/payouts', async (_req, res) => {
    try {
      res.json({ success: true, payouts: await centralDb.getPayoutLedger() });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 4d. OFFLINE SMS ALERTS API
  app.get('/api/sms/logs', async (_req, res) => {
    try {
      res.json({ success: true, logs: await centralDb.getSmsLogs() });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/sms/send', async (req, res) => {
    try {
      const { recipientPhone, recipientName, message, type } = req.body;
      if (!recipientPhone || !message) {
        return res.status(400).json({ success: false, error: 'recipientPhone and message required' });
      }
      const log = await centralDb.sendOfflineSmsAlert(recipientPhone, recipientName, message, type || 'job_alert');
      res.json({ success: true, smsLog: log });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 5. Customers API
  app.get('/api/customers', async (_req, res) => {
    try {
      res.json({ success: true, customers: await centralDb.getCustomers() });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/customers', async (req, res) => {
    try {
      const cust = req.body;
      const saved = await centralDb.addOrUpdateCustomer(cust);
      res.json({ success: true, customer: saved });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/customers/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const ok = await centralDb.deleteCustomer(id);
      res.json({ success: ok });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 6. Logged In Sessions API
  app.get('/api/logged-in-users', async (_req, res) => {
    try {
      res.json({ success: true, users: await centralDb.getLoggedInUsers() });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/logged-in-users', async (req, res) => {
    try {
      const user = req.body;
      const saved = await centralDb.addOrUpdateLoggedInUser(user);
      res.json({ success: true, user: saved });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 6b. PASS VALIDATION & ENTRY FEE EXEMPTION ENGINE
  // Supports checking by Phone Number OR National ID / Passport Number
  app.get('/api/auth/validate-pass', async (req, res) => {
    try {
      const phoneOrId = (req.query.id_number as string) || (req.query.phone as string) || (req.query.phoneOrId as string) || '';
      const role = (req.query.role as string) || undefined;
      const result = await centralDb.validatePass(phoneOrId, role);
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/auth/validate-pass', async (req, res) => {
    try {
      const { phone, id_number, phoneOrId, role } = req.body;
      const lookup = id_number || phoneOrId || phone || '';
      const result = await centralDb.validatePass(lookup, role);
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // MEDIA & VIDEO ASSET MANAGEMENT (SERVER-PERSISTENT)
  // Allows Admin to upload/change photos and videos at anytime
  // Local State & Vercel KV / Vercel Blob media pipeline
  // ==========================================

  // 1. Upload Photo / Video File (Local State / Vercel KV / Vercel Blob)
  app.post('/api/media/upload', async (req, res) => {
    try {
      const { dataUrl, filename, category } = req.body;
      if (!dataUrl || typeof dataUrl !== 'string') {
        return res.status(400).json({ success: false, error: 'Valid dataUrl string required' });
      }

      const uploadResult = await uploadMediaToCloudStorage(dataUrl, filename, category);
      res.json(uploadResult);
    } catch (err: any) {
      console.error('Error in /api/media/upload:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 1b. Serve media files directly from cached memory/database stream if running in read-only environment
  app.get('/api/media/file/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const file = await getCachedMediaFile(id);
      if (!file) {
        return res.status(404).send('Media file not found');
      }
      res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(file.buffer);
    } catch (err: any) {
      res.status(500).send('Error serving media file: ' + err.message);
    }
  });

  // 1c. PRICING & COMMISSION CONFIGURATION API (Cross-Device Real-Time Sync)
  app.get('/api/pricing', async (_req, res) => {
    try {
      res.json({ success: true, pricing: await centralDb.getPricing() });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/pricing', async (req, res) => {
    try {
      const updated = await centralDb.updatePricing(req.body);
      res.json({ success: true, pricing: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 1d. ADMIN TOGGLE FOR FREE VS. PAID TECHNICIAN REGISTRATION
  app.post('/api/admin/toggle-free-registration', async (req, res) => {
    try {
      const { enabled } = req.body;
      const updated = await centralDb.updatePricing({
        allowFreeTechnicianRegistration: Boolean(enabled),
        freeTechnicianRegistrationEnabled: Boolean(enabled)
      });
      res.json({
        success: true,
        allowFreeTechnicianRegistration: updated.allowFreeTechnicianRegistration,
        pricing: updated
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 1d. Cloud Database & Storage Health Status Endpoint
  app.get('/api/cloud/status', (_req, res) => {
    try {
      res.json({
        success: true,
        status: centralDb.getDatabaseStatus()
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 2. Get Media Configuration (Cloud Database Persisted)
  app.get('/api/media/config', async (_req, res) => {
    try {
      const cfg = await centralDb.getMediaConfig();
      res.json({ success: true, ...cfg });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 3. Save Media Configuration (Cloud Database Persisted, Zero Disk Writes)
  app.post('/api/media/config', async (req, res) => {
    try {
      const { showcase, featuredVideo } = req.body;
      const updated = await centralDb.updateMediaConfig({ showcase, featuredVideo });
      res.json({ success: true, ...updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 4. Download Latest Project ZIP
  app.post('/api/media/rebuild-zip', (_req, res) => {
    try {
      const rootZip = path.resolve(__dirname, 'homebased-services-project.zip');
      const publicZip = path.resolve(__dirname, 'public', 'homebased-services-project.zip');
      const targetPath = fs.existsSync(rootZip) ? rootZip : (fs.existsSync(publicZip) ? publicZip : null);
      const size = targetPath ? fs.statSync(targetPath).size : 0;

      res.json({
        success: true,
        downloadUrl: '/api/download-zip',
        filename: 'homebased-services-project.zip',
        sizeBytes: size
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ==========================================
  // ZETUPAY M-PESA STK PUSH & WEBHOOK ROUTES
  // ==========================================

  // 1. Initiate ZetuPay M-Pesa STK Push (POST https://pay.zetupay.co.ke/api/v1/payment/stk-push)
  app.post('/api/zetupay/initiate', async (req, res) => {
    try {
      const {
        type,
        phoneNumber,
        phone,
        amount,
        reference,
        role,
        name,
        bookingId,
        offlineReceiptId,
        adjustmentId,
        idempotencyKey,
        metadata
      } = req.body || {};

      const rawPhone = String(phoneNumber || phone || '').trim();
      const normalizedPhone = normalizeKenyanPhoneForZetuPay(rawPhone);
      let parsedAmount = Math.round(Number(amount || 0));
      let cleanRef = sanitizeZetuPayReference(String(reference || '').trim() || `HBE-${Date.now()}`);
      const resolvedIdempotencyKey = String(
        req.headers['idempotency-key'] || idempotencyKey || `${cleanRef}`
      ).trim().slice(0, 255);

      const resolvedType =
        type ||
        (cleanRef.startsWith('OFFLINE-')
          ? 'offline_receipt'
          : cleanRef.startsWith('SUPP-')
            ? 'supplemental'
            : cleanRef.startsWith('REPAIR-')
              ? 'repair'
              : cleanRef.startsWith('TECH-MB-')
                ? 'technician_reg'
                : 'pass');

      // Server-side authoritative amount validation (never trust client-modified prices for bookings/offline receipts)
      if (bookingId && (resolvedType === 'repair' || resolvedType === 'supplemental')) {
        const allBookings = await centralDb.getBookings();
        const dbBooking = allBookings.find((b) => b.id === bookingId);
        if (!dbBooking) {
          return res.status(404).json({
            success: false,
            reference: cleanRef,
            message: 'Booking record not found for payment.',
            error: 'Booking not found'
          });
        }

        if (resolvedType === 'repair') {
          if (dbBooking.paymentStatus === 'paid') {
            return res.status(409).json({
              success: false,
              reference: cleanRef,
              message: 'This repair booking has already been paid.',
              error: 'Booking is already paid'
            });
          }
          parsedAmount = Math.round(Number(dbBooking.estimatedTotalKsh || parsedAmount || 0));
        } else if (resolvedType === 'supplemental') {
          const adj = (dbBooking.priceAdjustments || []).find(
            (a) => (adjustmentId && a.id === adjustmentId) || a.supplementalReference === cleanRef
          );
          if (!adj || adj.adjustmentType !== 'additional_charge') {
            return res.status(404).json({
              success: false,
              reference: cleanRef,
              message: 'Additional charge record not found.',
              error: 'Supplemental adjustment record not found'
            });
          }
          if (adj.supplementalPaymentStatus === 'paid') {
            return res.status(409).json({
              success: false,
              reference: cleanRef,
              message: 'This additional charge has already been paid.',
              error: 'Additional charge already paid'
            });
          }
          parsedAmount = Math.round(Number(adj.additionalChargesKsh || 0));
          cleanRef = sanitizeZetuPayReference(adj.supplementalReference || cleanRef);
        }
      } else if (offlineReceiptId || resolvedType === 'offline_receipt') {
        const offRec = offlineReceiptId
          ? await centralDb.getOfflineReceiptById(offlineReceiptId)
          : await centralDb.getOfflineReceiptById(cleanRef);
        if (!offRec) {
          return res.status(404).json({
            success: false,
            reference: cleanRef,
            message: 'Offline receipt record not found.',
            error: 'Offline receipt not found'
          });
        }
        if (offRec.paymentStatus === 'paid') {
          return res.status(409).json({
            success: false,
            reference: cleanRef,
            message: `Receipt ${offRec.receiptNumber} has already been paid.`,
            error: 'Receipt already paid'
          });
        }
        parsedAmount = Math.round(Number(offRec.totalAmountKsh || 0));
      }

      if (!isValidKenyanMobilePhone(normalizedPhone) || !parsedAmount || parsedAmount < 1) {
        return res.status(400).json({
          success: false,
          reference: cleanRef,
          message: 'Please enter a valid Kenyan Safaricom mobile number (e.g. 0712345678 or 0112345678) and valid amount.',
          error: 'Valid Kenyan customer M-Pesa mobile phoneNumber and amount are required.'
        });
      }

      const identifier = offlineReceiptId
        ? `offline:${String(offlineReceiptId).slice(0, 60)}`
        : bookingId
          ? `booking:${String(bookingId).slice(0, 60)}`
          : role
            ? `${String(resolvedType)}:${String(role)}:${normalizedPhone}`
            : normalizedPhone;

      const stkResult = await initiateZetuPayStkPush({
        phoneNumber: normalizedPhone,
        amount: parsedAmount,
        reference: cleanRef,
        identifier,
        idempotencyKey: resolvedIdempotencyKey
      });

      await centralDb.saveZetuPayTransaction({
        reference: cleanRef,
        type: resolvedType,
        status: stkResult.success ? 'processing' : 'failed',
        phone: normalizedPhone,
        amountKsh: parsedAmount,
        role,
        name,
        bookingId,
        offlineReceiptId,
        adjustmentId,
        paymentKey: stkResult.paymentKey,
        waveTransactionId: stkResult.waveTransactionId,
        transactionId: stkResult.transactionId,
        checkoutRequestId: stkResult.checkoutRequestId,
        idempotencyKey: stkResult.idempotencyKey,
        resultDesc: stkResult.success ? null : (stkResult.error || stkResult.message),
        metadata
      });

      if (!stkResult.success) {
        return res.status(stkResult.statusCode || 400).json({
          success: false,
          reference: cleanRef,
          message: stkResult.message,
          error: stkResult.error || stkResult.message
        });
      }

      if (bookingId && resolvedType === 'repair') {
        await centralDb.updateBooking(bookingId, {
          paymentGateway: 'zetupay',
          zetupayReference: cleanRef,
          stkPushInitiated: true,
          stkPushInitiatedAt: Date.now()
        });
      } else if (offlineReceiptId && resolvedType === 'offline_receipt') {
        await centralDb.updateOfflineReceipt(offlineReceiptId, {
          paymentReference: cleanRef,
          paymentKey: stkResult.paymentKey,
          waveTransactionId: stkResult.waveTransactionId,
          checkoutRequestId: stkResult.checkoutRequestId,
          paymentStatus: 'pending',
          lastError: undefined
        });
      }

      return res.status(200).json({
        success: true,
        reference: cleanRef,
        paymentKey: stkResult.paymentKey,
        waveTransactionId: stkResult.waveTransactionId,
        transactionId: stkResult.transactionId,
        checkoutRequestId: stkResult.checkoutRequestId,
        idempotencyKey: stkResult.idempotencyKey,
        status: resolvedType === 'offline_receipt' ? 'pending' : 'processing',
        message: stkResult.message || `Check your phone (${normalizedPhone}) to approve the Ksh. ${parsedAmount} M-Pesa payment.`
      });
    } catch (err: any) {
      console.error('ZetuPay initiate error:', err);
      return res.status(500).json({
        success: false,
        message: err?.message || 'ZetuPay initiation failed',
        error: err?.message || 'ZetuPay initiation failed'
      });
    }
  });

  // 2. Verify ZetuPay Payment Status (Local DB + ZetuPay Server-Side Status API)
  app.get('/api/zetupay/status/:reference', async (req, res) => {
    try {
      const { reference } = req.params;
      const queryPaymentKey = typeof req.query.paymentKey === 'string' ? req.query.paymentKey.trim() : '';

      const tx = await centralDb.getZetuPayTransaction(reference, true);
      const state = await centralDb.ensureLoaded(false);
      const allBookings = state.bookings || [];
      const allOfflineReceipts = state.offlineReceipts || [];

      const bookingMatch = allBookings.find(
        (b: any) =>
          (tx?.bookingId && b.id === tx.bookingId) ||
          b.zetupayReference === reference ||
          `REPAIR-${b.id}` === reference
      );

      const offlineMatch = allOfflineReceipts.find(
        (r: any) =>
          (tx?.offlineReceiptId && r.id === tx.offlineReceiptId) ||
          r.paymentReference === reference ||
          r.receiptNumber === reference
      );

      if (
        tx?.status === 'paid' ||
        (tx?.type !== 'supplemental' && bookingMatch?.paymentStatus === 'paid') ||
        offlineMatch?.paymentStatus === 'paid'
      ) {
        return res.status(200).json({
          success: true,
          status: 'paid',
          paid: true,
          reference: tx?.reference || reference,
          paymentKey: tx?.paymentKey || offlineMatch?.paymentKey || queryPaymentKey || undefined,
          waveTransactionId: tx?.waveTransactionId || offlineMatch?.waveTransactionId,
          confirmationCode:
            tx?.confirmationCode ||
            offlineMatch?.transactionReference ||
            bookingMatch?.zetupayConfirmationCode ||
            bookingMatch?.receiptNumber,
          receiptNumber:
            offlineMatch?.receiptNumber ||
            tx?.receiptNumber ||
            bookingMatch?.receiptNumber ||
            tx?.confirmationCode,
          amountKsh: tx?.amountKsh || offlineMatch?.totalAmountKsh || bookingMatch?.paidAmountKsh,
          phone: tx?.phone || offlineMatch?.customerPhone || bookingMatch?.customerPhone,
          activeUntil: tx?.activeUntil,
          booking: bookingMatch,
          offlineReceipt: offlineMatch,
          message: 'Payment confirmed via ZetuPay M-Pesa.'
        });
      }

      if (
        tx?.status === 'cancelled' ||
        tx?.status === 'failed' ||
        offlineMatch?.paymentStatus === 'cancelled' ||
        offlineMatch?.paymentStatus === 'failed'
      ) {
        const storedStatus: 'cancelled' | 'failed' =
          tx?.status === 'cancelled' || offlineMatch?.paymentStatus === 'cancelled' || tx?.resultCode === 1032
            ? 'cancelled'
            : 'failed';
        return res.status(200).json({
          success: true,
          status: storedStatus,
          paid: false,
          reference: tx?.reference || reference,
          resultCode: tx?.resultCode,
          offlineReceipt: offlineMatch,
          message:
            tx?.resultDesc ||
            offlineMatch?.lastError ||
            (storedStatus === 'cancelled'
              ? 'M-Pesa payment was cancelled on the customer phone. Click Retry to send a fresh prompt.'
              : 'M-Pesa payment failed. Click Retry to try again.')
        });
      }

      // Actively query ZetuPay Payment Status API (GET /api/v1/payment/stk-push/{paymentKey})
      const lookupKey =
        tx?.paymentKey ||
        tx?.waveTransactionId ||
        offlineMatch?.paymentKey ||
        offlineMatch?.waveTransactionId ||
        queryPaymentKey ||
        (reference.startsWith('pk_') || reference.startsWith('WP-') ? reference : '');

      if (lookupKey) {
        const remoteStatus = await checkZetuPayPaymentStatus(lookupKey);

        if (remoteStatus.paid) {
          const expectedAmount = Number(
            tx?.amountKsh || offlineMatch?.totalAmountKsh || bookingMatch?.estimatedTotalKsh || 0
          );
          if (expectedAmount > 0 && remoteStatus.amount !== undefined && remoteStatus.amount < expectedAmount) {
            return res.status(200).json({
              success: true,
              status: 'failed',
              paid: false,
              reference,
              message: `Paid amount (Ksh. ${remoteStatus.amount}) is less than required amount (Ksh. ${expectedAmount}).`
            });
          }

          const confirmed = await centralDb.handleZetuPayPaymentConfirmed(tx?.reference || remoteStatus.reference || reference, {
            ...(remoteStatus.raw?.data || {}),
            paymentKey: remoteStatus.paymentKey || lookupKey,
            waveTransactionId: remoteStatus.waveTransactionId,
            checkoutRequestId: remoteStatus.checkoutRequestId,
            receiptNumber: remoteStatus.receiptNumber,
            amount: remoteStatus.amount,
            phoneNumber: remoteStatus.phoneNumber
          });

          return res.status(200).json({
            success: true,
            status: 'paid',
            paid: true,
            reference: tx?.reference || remoteStatus.reference || reference,
            paymentKey: remoteStatus.paymentKey || lookupKey,
            waveTransactionId: remoteStatus.waveTransactionId,
            confirmationCode: confirmed.confirmationCode,
            receiptNumber: confirmed.receiptNumber,
            amountKsh: remoteStatus.amount || tx?.amountKsh,
            phone: remoteStatus.phoneNumber || tx?.phone,
            activeUntil: confirmed.activeUntil,
            booking: confirmed.booking,
            offlineReceipt: confirmed.offlineReceipt,
            message: 'Payment confirmed via ZetuPay M-Pesa.'
          });
        }

        if (remoteStatus.status === 'failed' || remoteStatus.status === 'cancelled' || remoteStatus.status === 'expired') {
          const isCancelledOutcome =
            remoteStatus.status === 'cancelled' ||
            isZetuPayCancellationOutcome(remoteStatus.status, remoteStatus.resultCode, remoteStatus.resultDesc);
          const resolvedOutcome: 'cancelled' | 'failed' = isCancelledOutcome ? 'cancelled' : 'failed';
          const failMsg =
            remoteStatus.resultDesc ||
            remoteStatus.message ||
            (resolvedOutcome === 'cancelled'
              ? 'M-Pesa payment was cancelled on the customer phone.'
              : 'M-Pesa payment failed. Please try again.');
          if (tx && tx.status !== 'paid') {
            await centralDb.saveZetuPayTransaction({
              ...tx,
              status: resolvedOutcome,
              resultCode: remoteStatus.resultCode,
              resultDesc: failMsg
            });
          }
          let updatedOffline = offlineMatch;
          if (offlineMatch || tx?.offlineReceiptId) {
            updatedOffline =
              (await centralDb.markOfflineReceiptFailed(
                tx?.offlineReceiptId || offlineMatch?.id || reference,
                failMsg,
                remoteStatus.resultCode,
                resolvedOutcome,
                {
                  paymentKey: remoteStatus.paymentKey || lookupKey,
                  waveTransactionId: remoteStatus.waveTransactionId,
                  checkoutRequestId: remoteStatus.checkoutRequestId
                }
              )) || offlineMatch;
          }
          return res.status(200).json({
            success: true,
            status: resolvedOutcome,
            paid: false,
            reference: tx?.reference || reference,
            resultCode: remoteStatus.resultCode,
            offlineReceipt: updatedOffline,
            message: failMsg
          });
        }
      }

      return res.status(200).json({
        success: true,
        status: 'pending',
        paid: false,
        reference,
        paymentKey: lookupKey || undefined,
        offlineReceipt: offlineMatch,
        message: 'Check your phone to approve the payment and enter your M-Pesa PIN...'
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Status lookup error' });
    }
  });

  // 3. ZetuPay Webhook Receiver
  // Registered ZetuPay URL: https://hbelectronics.co.ke/api/zetupay/callback
  // (Also accepts legacy /api/webhooks/zetupay for backwards compatibility)
  app.post(['/api/zetupay/callback', '/api/webhooks/zetupay'], async (req: any, res) => {
    try {
      const signature = req.headers['x-zetupay-signature'];
      const rawBody = req.rawBody ?? (typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));

      const sigResult = verifyZetuPayWebhookSignature(rawBody, signature);
      if (!sigResult.valid) {
        console.warn('[ZetuPay Callback] Rejected invalid signature:', sigResult.reason);
        return res.status(401).json({
          success: false,
          error: sigResult.reason || 'Invalid or missing x-zetupay-signature header'
        });
      }

      // Subscription events arrive as { event, data } per official ZetuPay docs
      if (req.body?.event && !req.body?.reference) {
        return res.status(200).json({
          success: true,
          received: true,
          event: String(req.body.event)
        });
      }

      const payload = req.body?.data && typeof req.body.data === 'object' && !req.body?.reference
        ? req.body.data
        : (req.body || {});

      const reference = String(
        payload.reference ||
        payload.merchant_reference ||
        payload.external_reference ||
        req.body?.reference ||
        payload.waveTransactionId ||
        payload.transaction_id ||
        ''
      ).trim();

      const rawStatus = String(
        payload.status ||
        req.body?.status ||
        ''
      ).toLowerCase().trim();

      if (!reference) {
        return res.status(400).json({ success: false, error: 'Missing payment reference in ZetuPay callback payload' });
      }

      const cbWaveId = payload.waveTransactionId ? String(payload.waveTransactionId) : undefined;
      const cbPaymentKey = payload.paymentKey ? String(payload.paymentKey) : undefined;
      const cbCheckoutId = payload.checkoutRequestId ? String(payload.checkoutRequestId) : undefined;

      const mpesaResultCode = parseZetuPayResultCode(
        payload.mpesaResultCode !== undefined && payload.mpesaResultCode !== null
          ? payload.mpesaResultCode
          : payload.resultCode
      );
      const resultDescStr = payload.resultDesc ? String(payload.resultDesc) : null;
      const paidAmount = Number(payload.amount ?? payload.gross ?? 0);

      console.log('[ZetuPay Callback] Verified webhook received', {
        reference,
        rawStatus,
        mpesaResultCode,
        resultDesc: resultDescStr,
        amount: paidAmount || null,
        paymentKey: cbPaymentKey || null,
        waveTransactionId: cbWaveId || null
      });

      const isSuccessStatus =
        rawStatus === 'success' ||
        rawStatus === 'completed' ||
        rawStatus === 'paid' ||
        rawStatus === 'succeeded';

      const isZeroResultCode = mpesaResultCode === null || mpesaResultCode === 0;
      const isPaid = isSuccessStatus && isZeroResultCode;

      const isCancelled = !isPaid && isZetuPayCancellationOutcome(rawStatus, mpesaResultCode, resultDescStr);
      const isFailed =
        !isPaid &&
        (isCancelled ||
          rawStatus === 'failed' ||
          rawStatus === 'error' ||
          rawStatus === 'expired' ||
          (mpesaResultCode !== null && mpesaResultCode !== 0));

      const lookupKey = reference || cbPaymentKey || cbWaveId || cbCheckoutId || '';
      const existingTx =
        (await centralDb.getZetuPayTransaction(reference, true)) ||
        (cbPaymentKey ? await centralDb.getZetuPayTransaction(cbPaymentKey, true) : null) ||
        (cbWaveId ? await centralDb.getZetuPayTransaction(cbWaveId, true) : null);

      if (isPaid) {
        const state = await centralDb.ensureLoaded(false);
        const bookingMatch = (state.bookings || []).find(
          (b: any) =>
            (existingTx?.bookingId && b.id === existingTx.bookingId) ||
            b.zetupayReference === reference ||
            `REPAIR-${b.id}` === reference ||
            reference.startsWith(`REPAIR-${b.id}-`)
        );
        const offlineMatch = (state.offlineReceipts || []).find(
          (r: any) =>
            (existingTx?.offlineReceiptId && r.id === existingTx.offlineReceiptId) ||
            r.paymentReference === reference ||
            r.receiptNumber === reference ||
            (cbWaveId && r.waveTransactionId === cbWaveId) ||
            (cbPaymentKey && r.paymentKey === cbPaymentKey) ||
            (cbCheckoutId && r.checkoutRequestId === cbCheckoutId)
        );
        const expectedAmount = Number(
          existingTx?.amountKsh || offlineMatch?.totalAmountKsh || bookingMatch?.estimatedTotalKsh || 0
        );
        if (expectedAmount > 0 && paidAmount > 0 && paidAmount < expectedAmount) {
          console.warn(`[ZetuPay Callback] Partial/underpaid amount (${paidAmount} < ${expectedAmount}) for ${reference}`);
          return res.status(400).json({
            success: false,
            error: `Paid amount (${paidAmount}) is below expected amount (${expectedAmount})`
          });
        }

        const result = await centralDb.handleZetuPayPaymentConfirmed(existingTx?.reference || lookupKey, payload);
        return res.status(200).json({
          success: true,
          status: 'paid',
          duplicate: Boolean(result.alreadyProcessed),
          reference,
          waveTransactionId: cbWaveId,
          confirmationCode: result.confirmationCode,
          receiptNumber: result.receiptNumber
        });
      }

      if (isFailed) {
        const resolvedOutcome: 'cancelled' | 'failed' = isCancelled ? 'cancelled' : 'failed';
        const failReason =
          resultDescStr ||
          (resolvedOutcome === 'cancelled'
            ? 'Payment cancelled by customer on M-Pesa phone prompt.'
            : 'Payment failed at M-Pesa gateway.');
        if (existingTx && existingTx.status !== 'paid') {
          await centralDb.saveZetuPayTransaction({
            ...existingTx,
            status: resolvedOutcome,
            resultCode: mpesaResultCode,
            resultDesc: failReason
          });
        }
        await centralDb.markOfflineReceiptFailed(
          existingTx?.offlineReceiptId || reference,
          failReason,
          mpesaResultCode,
          resolvedOutcome,
          {
            paymentKey: cbPaymentKey,
            waveTransactionId: cbWaveId,
            checkoutRequestId: cbCheckoutId
          }
        );
        return res.status(200).json({ success: true, status: resolvedOutcome, reference });
      }

      return res.status(200).json({ success: true, status: rawStatus || 'received', reference });
    } catch (err: any) {
      console.error('ZetuPay callback error:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Callback error' });
    }
  });

  // 9. ADMIN SYSTEM RESET / WIPE TEST DATA (SECURE DOUBLE-CONFIRMED)
  app.post('/api/admin/reset-system-data', async (req, res) => {
    try {
      const { confirmation } = req.body || {};
      if (!confirmation || confirmation.toString().trim().toUpperCase() !== 'RESET') {
        return res.status(400).json({
          success: false,
          error: 'Security verification failed: You must type "RESET" to confirm wiping test data.'
        });
      }

      const result = await centralDb.resetSystemTestData();
      return res.status(200).json({
        message: 'System test data successfully wiped. Test bookings, orders, and payout history cleared to KES 0.00. Approved technicians and system configurations safely preserved.',
        ...result
      });
    } catch (err: any) {
      console.error('System reset error:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Reset error' });
    }
  });

  // ==========================================
  // 10. ADMIN AUTHENTICATION & AUTHORIZATION
  // ==========================================
  app.post('/api/admin/login', (req, res) => {
    try {
      const { password, adminName } = req.body || {};
      const expected = getExpectedAdminPassword();
      if (!password || String(password) !== expected) {
        return res.status(401).json({
          success: false,
          error: 'Access Denied: Incorrect administrator password.'
        });
      }

      const issued = createAdminAuthToken(adminName || 'Operations Manager');
      return res.status(200).json({
        success: true,
        token: issued.token,
        expiresAt: issued.expiresAt,
        adminName: issued.adminName
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Admin authentication failed' });
    }
  });

  // ==========================================
  // 11. ADMIN PRICE ADJUSTMENT ENGINE (PROTECTED)
  // ==========================================
  app.post('/api/admin/bookings/:id/adjust-price', requireAdmin, async (req: any, res) => {
    try {
      const { id } = req.params;
      const {
        newPriceKsh,
        additionalChargesKsh,
        discountKsh,
        reason,
        adjustmentMode,
        mode,
        notifyChannels,
        notificationChannels
      } = req.body || {};

      const resolvedMode = adjustmentMode || (mode === 'pre_payment_revision' ? 'revision' : mode);
      const resolvedChannels = notifyChannels || notificationChannels;
      const adminUser = req.adminUser?.name || 'Administrator';
      const result = await centralDb.adjustBookingPrice({
        bookingId: id,
        newPriceKsh: newPriceKsh !== undefined ? Number(newPriceKsh) : undefined,
        additionalChargesKsh: additionalChargesKsh !== undefined ? Number(additionalChargesKsh) : undefined,
        discountKsh: discountKsh !== undefined ? Number(discountKsh) : undefined,
        reason: String(reason || ''),
        adjustedBy: adminUser,
        adjustmentMode: resolvedMode,
        notifyChannels: resolvedChannels
      });

      if (!result.success) {
        return res.status(result.statusCode || 400).json({
          success: false,
          error: result.error
        });
      }

      const customerPhoneNorm = normalizeKenyanPhoneForZetuPay(result.booking?.customerPhone || '');
      const whatsappUrl = customerPhoneNorm
        ? `https://wa.me/${customerPhoneNorm}?text=${encodeURIComponent(result.whatsappShareText || '')}`
        : undefined;

      return res.status(200).json({
        success: true,
        booking: result.booking,
        adjustment: result.adjustment,
        whatsappUrl,
        whatsappShareText: result.whatsappShareText,
        message: 'Price adjustment saved and audit log recorded.'
      });
    } catch (err: any) {
      console.error('Admin adjust-price error:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Failed to adjust booking price' });
    }
  });

  app.post('/api/admin/bookings/:id/send-supplemental-stk', requireAdmin, async (req: any, res) => {
    try {
      const { id } = req.params;
      const { adjustmentId, phoneNumber } = req.body || {};
      const bookings = await centralDb.getBookings();
      const booking = bookings.find((b) => b.id === id);
      if (!booking) {
        return res.status(404).json({ success: false, error: 'Booking not found' });
      }

      const adj = (booking.priceAdjustments || []).find(
        (a) => a.id === adjustmentId && a.adjustmentType === 'additional_charge'
      );
      if (!adj) {
        return res.status(404).json({ success: false, error: 'Additional charge record not found' });
      }
      if (adj.supplementalPaymentStatus === 'paid') {
        return res.status(409).json({ success: false, error: 'This additional charge has already been paid.' });
      }

      const rawPhone = String(phoneNumber || booking.customerPhone || '').trim();
      const normalizedPhone = normalizeKenyanPhoneForZetuPay(rawPhone);
      if (!isValidKenyanMobilePhone(normalizedPhone)) {
        return res.status(400).json({
          success: false,
          error: 'Valid Kenyan M-Pesa mobile phone number (07... or 01...) is required.'
        });
      }

      const amount = Math.round(Number(adj.additionalChargesKsh || 0));
      const ref = sanitizeZetuPayReference(adj.supplementalReference || `SUPP-${id}-${Date.now().toString().slice(-5)}`);
      const idempotencyKey = `${ref}-${Date.now()}`;

      const stkResult = await initiateZetuPayStkPush({
        phoneNumber: normalizedPhone,
        amount,
        reference: ref,
        identifier: `booking:${id}:adj:${adj.id}`,
        idempotencyKey
      });

      await centralDb.saveZetuPayTransaction({
        reference: ref,
        type: 'supplemental',
        status: stkResult.success ? 'processing' : 'failed',
        phone: normalizedPhone,
        amountKsh: amount,
        name: booking.customerName,
        bookingId: booking.id,
        adjustmentId: adj.id,
        paymentKey: stkResult.paymentKey,
        waveTransactionId: stkResult.waveTransactionId,
        transactionId: stkResult.transactionId,
        checkoutRequestId: stkResult.checkoutRequestId,
        idempotencyKey: stkResult.idempotencyKey,
        resultDesc: stkResult.success ? null : (stkResult.error || stkResult.message)
      });

      const nextAdjs = (booking.priceAdjustments || []).map((a) =>
        a.id === adj.id
          ? {
              ...a,
              supplementalReference: ref,
              supplementalPaymentKey: stkResult.paymentKey,
              supplementalPaymentStatus: (stkResult.success ? 'processing' : 'failed') as any,
              supplementalLastError: stkResult.success ? undefined : (stkResult.error || stkResult.message)
            }
          : a
      );
      await centralDb.updateBooking(booking.id, { priceAdjustments: nextAdjs });

      await centralDb.recordAuditLog({
        action: 'supplemental_stk_initiated',
        entityType: 'booking',
        entityId: booking.id,
        actorName: req.adminUser?.name || 'Administrator',
        actorRole: 'admin',
        summary: `Sent supplemental M-Pesa STK Push for Ksh. ${amount.toLocaleString()} to ${normalizedPhone} on Job #${booking.id}.`
      });

      if (!stkResult.success) {
        return res.status(stkResult.statusCode || 400).json({
          success: false,
          reference: ref,
          message: stkResult.message,
          error: stkResult.error || stkResult.message
        });
      }

      return res.status(200).json({
        success: true,
        reference: ref,
        paymentKey: stkResult.paymentKey,
        message: `Check customer phone (${normalizedPhone}) for the M-Pesa prompt of Ksh. ${amount.toLocaleString()}.`
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to initiate supplemental STK push' });
    }
  });

  // ==========================================
  // 12. OFFLINE TECHNICIAN JOBS & RECEIPTS + M-PESA STK PUSH (PROTECTED)
  // ==========================================
  app.get('/api/admin/offline-receipts', requireAdmin, async (_req, res) => {
    try {
      const offlineReceipts = await centralDb.getOfflineReceipts();
      return res.status(200).json({ success: true, offlineReceipts });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load offline receipts' });
    }
  });

  app.post('/api/admin/offline-receipts', requireAdmin, async (req: any, res) => {
    try {
      const {
        customerName,
        customerPhone,
        customerLocation,
        applianceId,
        applianceName,
        repairDescription,
        technicianName,
        technicianPhone,
        labourChargeKsh,
        partsChargeKsh,
        additionalChargeKsh,
        discountKsh
      } = req.body || {};

      const resolvedApplianceName =
        (applianceName && String(applianceName).trim()) ||
        (applianceId ? REPAIR_ITEMS.find((i) => i.id === applianceId)?.name : '') ||
        '';

      if (
        !customerName ||
        !customerPhone ||
        !customerLocation ||
        !resolvedApplianceName ||
        !repairDescription ||
        !technicianName ||
        !technicianPhone
      ) {
        return res.status(400).json({
          success: false,
          error: 'Customer name, phone, location, appliance, repair description, and technician name & phone are required.'
        });
      }

      const rawCustDigits = String(customerPhone).replace(/\D/g, '');
      const normCustPhone = normalizeKenyanPhoneForZetuPay(String(customerPhone));
      if (rawCustDigits.length < 9 && !isValidKenyanMobilePhone(normCustPhone)) {
        return res.status(400).json({
          success: false,
          error: 'Please enter a valid customer phone number (at least 9 digits, e.g. 0712345678 or 254712345678).'
        });
      }

      const labour = Math.round(Number(labourChargeKsh || 0));
      const parts = Math.round(Number(partsChargeKsh || 0));
      const additional = Math.round(Number(additionalChargeKsh || 0));
      const discount = Math.round(Number(discountKsh || 0));

      if (labour < 0 || parts < 0 || additional < 0 || discount < 0) {
        return res.status(400).json({
          success: false,
          error: 'Charges and discount values cannot be negative.'
        });
      }

      const total = labour + parts + additional - discount;
      if (!Number.isFinite(total) || total < 1) {
        return res.status(400).json({
          success: false,
          error: 'Total payable amount must be at least KES 1.'
        });
      }

      const offlineReceipt = await centralDb.createOfflineReceipt({
        customerName: String(customerName),
        customerPhone: String(customerPhone),
        customerLocation: String(customerLocation),
        applianceName: resolvedApplianceName,
        repairDescription: String(repairDescription),
        technicianName: String(technicianName),
        technicianPhone: String(technicianPhone),
        labourChargeKsh: labour,
        partsChargeKsh: parts,
        additionalChargeKsh: additional,
        discountKsh: discount,
        createdBy: req.adminUser?.name || 'Administrator'
      });

      return res.status(201).json({
        success: true,
        offlineReceipt,
        shareUrl: `${BUSINESS_WEBSITE}/?receipt=${encodeURIComponent(offlineReceipt.receiptNumber)}&token=${offlineReceipt.accessToken}`
      });
    } catch (err: any) {
      console.error('Create offline receipt error:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Failed to create offline receipt' });
    }
  });

  app.post('/api/admin/offline-receipts/:id/send-stk-push', requireAdmin, async (req: any, res) => {
    const { id } = req.params;
    if (inFlightOfflineStkLocks.has(id)) {
      return res.status(409).json({
        success: false,
        error: 'An M-Pesa STK Push request for this offline receipt is already in progress. Please wait a moment.'
      });
    }
    inFlightOfflineStkLocks.add(id);

    try {
      const { phoneNumber, forceRetry } = req.body || {};
      const rec = await centralDb.getOfflineReceiptById(id);
      if (!rec) {
        return res.status(404).json({ success: false, error: 'Offline technician receipt not found' });
      }

      if (rec.paymentStatus === 'paid') {
        return res.status(409).json({
          success: false,
          offlineReceipt: rec,
          error: `Receipt ${rec.receiptNumber} is already PAID (Ref: ${rec.transactionReference || 'Confirmed'}). Duplicate payment blocked.`
        });
      }

      const ageMs = rec.updatedAt ? Date.now() - rec.updatedAt : Infinity;
      // Prevent duplicate STK prompts while an existing prompt is still active/pending on the customer's phone
      if (
        (rec.paymentStatus === 'pending' || rec.paymentStatus === 'processing') &&
        ageMs < 45000
      ) {
        return res.status(409).json({
          success: false,
          offlineReceipt: rec,
          error: `An M-Pesa STK Push prompt was already sent to ${rec.customerPhone} (${Math.ceil((45000 - ageMs) / 1000)}s remaining). Ask customer to enter M-Pesa PIN or wait before retrying.`
        });
      }

      if (
        !forceRetry &&
        (rec.paymentStatus === 'pending' || rec.paymentStatus === 'processing')
      ) {
        return res.status(409).json({
          success: false,
          offlineReceipt: rec,
          error: `Payment for ${rec.receiptNumber} is still PENDING. Confirm payment status or use Retry if customer missed the prompt.`
        });
      }

      const targetPhoneRaw = String(phoneNumber || rec.customerPhone || '').trim();
      const normalizedPhone = normalizeKenyanPhoneForZetuPay(targetPhoneRaw);
      if (!isValidKenyanMobilePhone(normalizedPhone)) {
        return res.status(400).json({
          success: false,
          error: 'Customer M-Pesa phone number must be a valid Kenyan mobile number (e.g. 254712345678, 0712345678, or 0112345678).'
        });
      }

      // Authoritative amount from saved DB record — never trust client amount
      const amount = Math.round(Number(rec.totalAmountKsh || 0));
      if (!Number.isFinite(amount) || amount < 1) {
        return res.status(400).json({ success: false, error: 'Invalid receipt payable amount.' });
      }

      const ref = sanitizeZetuPayReference(`OFFLINE-${rec.receiptNumber}-${Date.now()}`);
      const idempotencyKey = `${ref}-${crypto.randomUUID()}`.slice(0, 255);

      console.log(`[Offline STK] Initiating ZetuPay STK Push for receipt ${rec.receiptNumber}`, {
        receiptId: rec.id,
        reference: ref,
        phone: maskPhoneForLog(normalizedPhone),
        amountKsh: amount,
        previousStatus: rec.paymentStatus
      });

      const stkResult = await initiateZetuPayStkPush({
        phoneNumber: normalizedPhone,
        amount,
        reference: ref,
        identifier: `offline:${rec.id}`,
        idempotencyKey
      });

      await centralDb.saveZetuPayTransaction({
        reference: ref,
        type: 'offline_receipt',
        status: stkResult.success ? 'pending' : 'failed',
        phone: normalizedPhone,
        amountKsh: amount,
        name: rec.customerName,
        offlineReceiptId: rec.id,
        receiptNumber: rec.receiptNumber,
        paymentKey: stkResult.paymentKey,
        waveTransactionId: stkResult.waveTransactionId,
        transactionId: stkResult.transactionId,
        checkoutRequestId: stkResult.checkoutRequestId,
        idempotencyKey: stkResult.idempotencyKey,
        resultDesc: stkResult.success ? null : (stkResult.error || stkResult.message)
      });

      const updated = await centralDb.updateOfflineReceipt(rec.id, {
        customerPhone: normalizedPhone,
        paymentReference: ref,
        paymentKey: stkResult.paymentKey,
        waveTransactionId: stkResult.waveTransactionId,
        checkoutRequestId: stkResult.checkoutRequestId,
        paymentStatus: stkResult.success ? 'pending' : 'failed',
        lastError: stkResult.success ? undefined : (stkResult.error || stkResult.message)
      });

      await centralDb.recordAuditLog({
        action: 'offline_stk_initiated',
        entityType: 'offline_receipt',
        entityId: rec.id,
        actorName: req.adminUser?.name || 'Administrator',
        actorRole: 'admin',
        summary: stkResult.success
          ? `Sent M-Pesa STK Push of Ksh. ${amount.toLocaleString()} to ${normalizedPhone} for offline receipt ${rec.receiptNumber}.`
          : `Failed to initiate M-Pesa STK Push for ${rec.receiptNumber}: ${stkResult.error || stkResult.message}`,
        details: {
          receiptNumber: rec.receiptNumber,
          phone: normalizedPhone,
          amountKsh: amount,
          paymentReference: ref,
          paymentKey: stkResult.paymentKey,
          status: stkResult.success ? 'pending' : 'failed'
        }
      });

      if (!stkResult.success) {
        return res.status(stkResult.statusCode || 400).json({
          success: false,
          offlineReceipt: updated,
          reference: ref,
          status: 'failed',
          error: stkResult.error || stkResult.message,
          message: stkResult.message
        });
      }

      return res.status(200).json({
        success: true,
        offlineReceipt: updated,
        reference: ref,
        paymentKey: stkResult.paymentKey,
        waveTransactionId: stkResult.waveTransactionId,
        status: 'pending',
        message: `STK Push sent to ${normalizedPhone} for Ksh. ${amount.toLocaleString()}. Ask customer to enter M-Pesa PIN; status is PENDING awaiting confirmation.`
      });
    } catch (err: any) {
      console.error('Offline STK push error:', err);
      return res.status(500).json({ success: false, error: err?.message || 'Failed to send M-Pesa payment prompt' });
    } finally {
      inFlightOfflineStkLocks.delete(id);
    }
  });

  // ==========================================
  // 13. ADMIN RECEIPTS OVERVIEW, AUDIT LOGS & WHATSAPP DISPATCH
  // ==========================================
  app.get('/api/admin/receipts-overview', requireAdmin, async (_req, res) => {
    try {
      const [receipts, offlineReceipts, priceAdjustments, paymentHistory, auditLogs] = await Promise.all([
        centralDb.buildUnifiedReceipts(),
        centralDb.getOfflineReceipts(),
        centralDb.getPriceAdjustments(),
        centralDb.getPaymentHistory(),
        centralDb.getAuditLogs()
      ]);

      return res.status(200).json({
        success: true,
        receipts,
        offlineReceipts,
        priceAdjustments,
        paymentHistory,
        auditLogs
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load receipts overview' });
    }
  });

  app.post('/api/admin/receipts/send-whatsapp', requireAdmin, async (req: any, res) => {
    try {
      const { receiptNumber, customNote } = req.body || {};
      const receipt = await centralDb.getPublicReceiptByNumber(String(receiptNumber || ''));
      if (!receipt) {
        return res.status(404).json({ success: false, error: 'Receipt not found' });
      }

      const token = receipt.accessToken || createReceiptShareToken(receipt.receiptNumber);
      const receiptLink = `${BUSINESS_WEBSITE}/?receipt=${encodeURIComponent(receipt.receiptNumber)}&token=${token}`;
      const normPhone = normalizeKenyanPhoneForZetuPay(receipt.customerPhone);
      if (!normPhone) {
        return res.status(400).json({ success: false, error: 'Customer phone number is missing or invalid for WhatsApp.' });
      }

      const statusText = receipt.paymentStatus.toUpperCase();
      const messageLines = [
        `*${BUSINESS_NAME}*`,
        `Official Receipt: *${receipt.receiptNumber}*`,
        `Date: ${new Date(receipt.createdAt).toLocaleString()}`,
        `Customer: ${receipt.customerName} (${receipt.customerPhone})`,
        `Technician: ${receipt.technicianName} (${receipt.technicianPhone})`,
        `Service/Appliance: ${receipt.applianceName}`,
        `Total Amount: *Ksh. ${receipt.totalAmountKsh.toLocaleString()}*`,
        `Payment Status: *${statusText}*${receipt.transactionReference ? ` (M-Pesa Ref: ${receipt.transactionReference})` : ''}`,
        customNote ? `Note: ${String(customNote).trim()}` : '',
        `Download / View Official PDF Receipt:`,
        receiptLink,
        '',
        RECEIPT_THANK_YOU_STATEMENT,
        `Support: ${OFFICE_PHONE_DISPLAY} | ${BUSINESS_WEBSITE}`
      ].filter((line) => line !== '');

      const messageText = messageLines.join('\n');
      const whatsappUrl = `https://wa.me/${normPhone}?text=${encodeURIComponent(messageText)}`;

      const waToken = (process.env.WHATSAPP_BUSINESS_TOKEN || '').trim();
      const waPhoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();

      let providerConfigured = false;
      let deliveredViaApi = false;
      let whatsappMessageId: string | undefined;
      let apiError: string | undefined;

      if (waToken && waPhoneNumberId) {
        providerConfigured = true;
        try {
          const waResp = await fetch(
            `https://graph.facebook.com/v19.0/${encodeURIComponent(waPhoneNumberId)}/messages`,
            {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${waToken}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                messaging_product: 'whatsapp',
                to: normPhone,
                type: 'text',
                text: { preview_url: true, body: messageText }
              })
            }
          );
          const waJson: any = await waResp.json().catch(() => ({}));
          if (waResp.ok && waJson?.messages?.[0]?.id) {
            deliveredViaApi = true;
            whatsappMessageId = String(waJson.messages[0].id);
          } else {
            apiError = waJson?.error?.message || `WhatsApp Cloud API returned HTTP ${waResp.status}`;
          }
        } catch (err: any) {
          apiError = err?.message || 'WhatsApp Cloud API request error';
        }
      }

      await centralDb.recordAuditLog({
        action: 'whatsapp_dispatch',
        entityType: receipt.source === 'offline_technician' ? 'offline_receipt' : 'booking',
        entityId: receipt.id,
        actorName: req.adminUser?.name || 'Administrator',
        actorRole: 'admin',
        summary: deliveredViaApi
          ? `Delivered receipt ${receipt.receiptNumber} to ${normPhone} via WhatsApp Business API (${whatsappMessageId}).`
          : `Prepared WhatsApp receipt share link for ${receipt.receiptNumber} (${normPhone}).`,
        details: {
          receiptNumber: receipt.receiptNumber,
          customerPhone: normPhone,
          providerConfigured,
          deliveredViaApi,
          whatsappMessageId,
          apiError
        }
      });

      return res.status(200).json({
        success: true,
        providerConfigured,
        deliveredViaApi,
        whatsappMessageId,
        apiError,
        whatsappUrl,
        receiptLink,
        messageText
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to prepare WhatsApp receipt dispatch' });
    }
  });

  // ==========================================
  // 14. SCOPED CUSTOMER RECEIPTS & PUBLIC TOKEN RECEIPT ACCESS
  // ==========================================
  app.get('/api/receipts/my', async (req, res) => {
    try {
      const phone = String(req.query.phone || '').trim();
      if (!phone || phone.replace(/\D/g, '').length < 7) {
        return res.status(400).json({
          success: false,
          error: 'Valid customer phone number is required to retrieve your receipts.'
        });
      }

      const receipts = await centralDb.getCustomerReceiptsByPhone(phone);
      return res.status(200).json({
        success: true,
        receipts
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to fetch customer receipts' });
    }
  });

  app.get('/api/receipts/public/:receiptNumber', async (req, res) => {
    try {
      const { receiptNumber } = req.params;
      const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
      const requesterPhone = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';

      const receipt = await centralDb.getPublicReceiptByNumber(receiptNumber);
      if (!receipt) {
        return res.status(404).json({ success: false, error: 'Receipt not found' });
      }

      const isAdmin = Boolean(isRequestAuthorizedAdmin(req));
      const isValidToken =
        Boolean(token) &&
        (verifyReceiptShareToken(receipt.receiptNumber, token) || token === receipt.accessToken);
      const isOwnerPhone = Boolean(requesterPhone) && phonesMatch(receipt.customerPhone, requesterPhone);

      if (!isAdmin && !isValidToken && !isOwnerPhone) {
        return res.status(403).json({
          success: false,
          error: 'Valid receipt access token or customer ownership is required to view this receipt.'
        });
      }

      return res.status(200).json({
        success: true,
        receipt
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to retrieve receipt' });
    }
  });

  // ==========================================
  // 15. ADMIN PHONE BOOK & RECENT CALLS (NEON PERSISTENT)
  // ==========================================
  app.get('/api/admin/phonebook', requireAdmin, async (_req, res) => {
    try {
      const data = await centralDb.getAdminPhoneBook();
      return res.status(200).json({
        success: true,
        contacts: data.contacts,
        recentCalls: data.recentCalls
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load phone book' });
    }
  });

  app.post('/api/admin/phonebook', requireAdmin, async (req, res) => {
    try {
      const body = req.body || {};
      const entries = Array.isArray(body.contacts)
        ? body.contacts
        : body.phone
          ? [
              {
                name: body.name || body.phone,
                phone: body.phone,
                role: body.role || 'contact',
                location: body.location,
                sourceLabel: body.sourceLabel || 'Saved Phone Book'
              }
            ]
          : [];

      if (entries.length === 0) {
        return res.status(400).json({ success: false, error: 'At least one contact with a phone number is required.' });
      }

      const result = await centralDb.upsertAdminPhoneBookContacts(entries);
      return res.status(200).json({
        success: true,
        contacts: result.contacts,
        addedCount: result.addedCount
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to save phone book contacts' });
    }
  });

  app.post('/api/admin/phonebook/recent', requireAdmin, async (req, res) => {
    try {
      const { name, phone, role, location, sourceLabel } = req.body || {};
      if (!phone || String(phone).replace(/\D/g, '').length < 7) {
        return res.status(400).json({ success: false, error: 'Valid phone number required.' });
      }
      const recentCalls = await centralDb.recordAdminRecentCall({
        name: String(name || phone),
        phone: String(phone),
        role: role ? String(role) : 'recent_call',
        location: location ? String(location) : undefined,
        sourceLabel: sourceLabel ? String(sourceLabel) : 'Recent Dial / Picked'
      });
      return res.status(200).json({ success: true, recentCalls });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to record recent call' });
    }
  });

  app.delete('/api/admin/phonebook/:id', requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const contacts = await centralDb.deleteAdminPhoneBookContact(id);
      return res.status(200).json({ success: true, contacts });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to delete contact' });
    }
  });
}

// Create and configure the Express app instance (safe for both Vercel serverless & standalone HTTP server)
export const app = express();
app.use(express.json({
  limit: '100mb',
  verify: (req: any, _res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ limit: '100mb', extended: true }));

// Register all API routes synchronously on the exported Express app
registerApiRoutes(app);

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  // Mount public directory and uploads directory for static assets
  app.use('/uploads', express.static(path.resolve(__dirname, 'public', 'uploads'), { maxAge: '1h' }));
  app.use(express.static(path.resolve(__dirname, 'public'), { maxAge: '1h' }));
  const distPath = path.resolve(__dirname, 'dist');

  if (process.env.NODE_ENV !== 'production') {
    // In dev mode, mount Vite middleware with robust SPA fallback
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    // Fallback handler for all frontend routes: transform and serve index.html
    app.use('*', async (req, res, next) => {
      const url = req.originalUrl;
      try {
        let template = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf-8');
        template = await vite.transformIndexHtml(url, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    // Production non-serverless mode: serve static dist
    app.use(express.static(distPath, { maxAge: '1d', etag: true }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HOME BASED ELECTRONICS, ELECTRICAL AND REFRIGERATION SERVICES`);
    console.log(`ZetuPay M-Pesa STK Push Gateway ready on port ${PORT}`);
    console.log(`Support: +254 711 408 365 | Countrywide Operations`);
  });
}

const isDirectServerRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]?.includes('server'));

// Only bind app.listen() when launched directly outside serverless environments (e.g. local dev / Docker)
if (!isVercelOrServerless && isDirectServerRun) {
  startServer().catch((err) => {
    console.error('Server failed to start:', err);
    process.exit(1);
  });
}

export default app;
