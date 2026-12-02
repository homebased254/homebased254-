/**
 * CENTRAL DATABASE SERVICE FOR HB ELECTRONICS (hbelectronics.co.ke)
 * Operates purely on Local State & Vercel KV with real-time SSE synchronization,
 * secure role-based access control (RBAC), and persistent cloud storage.
 * Completely free of Supabase and Firebase.
 */

import { neon } from '@neondatabase/serverless';
import {
  Booking,
  Technician,
  CustomerRecord,
  ActiveLoggedInUser,
  AdminMessage,
  SmsLogEntry,
  PayoutLedgerEntry,
  PassStatus,
  RepairCategory,
  PriceAdjustmentRecord,
  OfflineReceiptRecord,
  AdminAuditLogEntry,
  UnifiedReceiptData,
  ZetuPayPaymentHistoryEntry,
  BUSINESS_WEBSITE,
  normalizePhone,
  phonesMatch
} from '../../src/types.ts';
import { cloudStore, AppDatabaseState } from '../cloudStore.ts';
import { createReceiptShareToken } from '../adminAuth.ts';
import { sanitizeZetuPayReference } from '../zetupay.ts';

export class CentralDatabaseService {
  private sseClients: Set<(data: string) => void> = new Set();

  constructor() {}

  public getDatabaseStatus() {
    return cloudStore.getStatus();
  }

  // SSE client broadcast registration
  public addSseClient(callback: (data: string) => void) {
    this.sseClients.add(callback);
    return () => {
      this.sseClients.delete(callback);
    };
  }

  public broadcast(event: string, payload: any) {
    const message = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const send of this.sseClients) {
      try {
        send(message);
      } catch (e) {
        this.sseClients.delete(send);
      }
    }
  }

  private getNeonUrl(): string | null {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.NEON_DATABASE_URL;
    if (url && typeof url === 'string' && (url.startsWith('postgres://') || url.startsWith('postgresql://'))) {
      return url;
    }
    return null;
  }

  private parseArrayField(val: any, fallback: string[] = []): string[] {
    if (Array.isArray(val)) return val.map(v => String(v));
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!trimmed) return fallback;
      if (trimmed.startsWith('[')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) return parsed.map(v => String(v));
        } catch {}
      }
      if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        return trimmed
          .slice(1, -1)
          .split(',')
          .map(s => s.replace(/^"|"$/g, '').trim())
          .filter(Boolean);
      }
      return trimmed.split(',').map(s => s.trim()).filter(Boolean);
    }
    return fallback;
  }

  private parseCategories(val: any): RepairCategory[] {
    const raw = this.parseArrayField(val, ['electrical', 'refrigeration', 'appliances', 'pumps']);
    const allowed: RepairCategory[] = ['refrigeration', 'electrical', 'appliances', 'pumps'];
    const filtered = raw
      .map(s => s.toLowerCase().trim() as RepairCategory)
      .filter(s => allowed.includes(s));
    return filtered.length > 0 ? filtered : ['electrical', 'refrigeration', 'appliances', 'pumps'];
  }

  private normalizeAssetUrl(url?: string): string {
    const raw = String(url || '').trim();
    if (!raw) return '/assets/images/tech_electrical_wiring_1791787974895.jpg';
    if (raw === '/images/electrical_wiring.jpg') return '/assets/images/tech_electrical_wiring_1791787974895.jpg';
    if (raw === '/images/hero_technician.jpg') return '/assets/images/hero_technician_service_1791787949015.jpg';
    return raw;
  }

  private mapSqlRowToTechnician(row: any, forAdmin: boolean): Technician {
    const now = Date.now();
    const parseEpoch = (v: any): number | undefined => {
      if (v === null || v === undefined || v === '') return undefined;
      if (typeof v === 'number' && !Number.isNaN(v)) return v > 1e12 ? v : v * 1000;
      const num = Number(v);
      if (!Number.isNaN(num) && num > 0) return num > 1e12 ? num : num * 1000;
      const parsedDate = Date.parse(String(v));
      return Number.isNaN(parsedDate) ? undefined : parsedDate;
    };

    const rawStatus = String(row.status || row.pass_status || 'active').toLowerCase().trim();
    const expiry =
      parseEpoch(row.pass_expiry_date) ||
      parseEpoch(row.member_expires_at) ||
      parseEpoch(row.subscription_expires_at) ||
      parseEpoch(row.memberExpiresAt) ||
      (now + 30 * 24 * 3600 * 1000);
    const isBlocked = Boolean(row.is_blocked ?? row.isBlocked ?? (rawStatus === 'blocked'));
    const countyOrLocation = String(row.county || row.location || row.operating_base || row.region || 'Kenya').trim();
    const estateVal = String(row.estate || row.operating_base || row.area || row.town || countyOrLocation || 'Countrywide').trim();
    const rowApprovalRaw = row.approval_status ? String(row.approval_status).toLowerCase().trim() : '';
    const approvalStatus = (
      rowApprovalRaw === 'rejected'
        ? 'rejected'
        : rowApprovalRaw === 'pending' && rawStatus !== 'active'
          ? 'pending'
          : rowApprovalRaw === 'approved' || rawStatus === 'active' || row.is_approved === true || row.approved === true
            ? (rawStatus === 'available' && rowApprovalRaw === 'pending' ? 'pending' : 'approved')
            : (rawStatus === 'pending' || rawStatus === 'available' ? 'pending' : 'approved')
    ) as 'pending' | 'approved' | 'rejected';

    const rawPortfolio = this.parseArrayField(
      row.testimony_photos ?? row.portfolio_photos ?? row.portfolioPhotos,
      []
    );
    const normalizedPortfolio = rawPortfolio.map((u) => this.normalizeAssetUrl(u)).filter(Boolean);

    const isPending = approvalStatus === 'pending';
    const isVisible =
      row.is_visible_to_customers !== undefined
        ? Boolean(row.is_visible_to_customers)
        : (!isBlocked && !isPending && (rawStatus === 'active' || approvalStatus === 'approved'));

    const mapped: Technician = {
      id: String(row.id || row.technician_id || `tech-${now}`),
      name: String(row.name || row.full_name || 'Verified Technician').trim(),
      photoUrl: this.normalizeAssetUrl(row.photo_url || row.image || row.photoUrl || row.avatar_url),
      roleTitle: String(row.role_title || row.roleTitle || row.service || row.specialty || 'Certified Field Technician'),
      specialties: this.parseCategories(row.specialties ?? row.categories ?? row.service),
      licenseType: String(row.license_type || row.licenseType || 'Verified Field Technician'),
      licenseNumber: String(row.license_number || row.licenseNumber || 'EPRA/HB/VERIFIED'),
      experienceYears: Number(row.experience_years ?? row.years_of_experience ?? row.experienceYears ?? 5),
      rating: Number(row.rating ?? 4.9),
      reviewsCount: Number(row.reviews_count ?? row.reviewsCount ?? 38),
      location: countyOrLocation,
      estate: estateVal,
      distanceKm: Number(row.distance_km ?? row.distanceKm ?? 3.2),
      etaMinutes: Number(row.eta_minutes ?? row.etaMinutes ?? 24),
      isOnline: row.is_online !== undefined ? Boolean(row.is_online) : (row.isOnline !== undefined ? Boolean(row.isOnline) : true),
      inspectionFeeKsh: Number(row.inspection_fee_ksh ?? row.inspectionFeeKsh ?? 1500),
      hourlyRateKsh: Number(row.hourly_rate_ksh ?? row.hourlyRateKsh ?? 1200),
      phone: String(row.phone || row.phone_number || row.phoneNumber || ''),
      tools: this.parseArrayField(row.tools, ['Digital Multimeter', 'Diagnostic Probes', 'Manifold Brass Gauges', 'Safety Hand Tools']),
      badges: this.parseArrayField(row.badges, ['Verified Technician', 'Active Member']),
      recentJobs: this.parseArrayField(row.recent_jobs ?? row.recentJobs, ['Appliance fault diagnostic & component testing']),
      bio: String(row.bio || 'Certified field technician ready for doorstep diagnostics and repairs across Kenya.'),
      portfolioPhotos: normalizedPortfolio,
      isBlocked,
      isMonthlyMember: row.is_monthly_member !== undefined ? Boolean(row.is_monthly_member) : (row.isMonthlyMember !== undefined ? Boolean(row.isMonthlyMember) : true),
      memberExpiresAt: expiry,
      registeredAt: parseEpoch(row.registered_at ?? row.created_at ?? row.registeredAt) || now,
      isVisibleToCustomers: isVisible,
      repairableItemIds: this.parseArrayField(row.repairable_item_ids ?? row.repairableItemIds, []),
      pass_status: (isBlocked ? 'expired' : (isPending ? 'pending_approval' : 'active')) as PassStatus,
      pass_start_date: parseEpoch(row.pass_start_date) || parseEpoch(row.registered_at ?? row.created_at) || now,
      pass_expiry_date: expiry,
      membership_type: (row.membership_type || 'monthly') as 'free_trial' | 'monthly' | 'lifetime',
      is_free_pass: Boolean(row.is_free_pass ?? false),
      is_direct_pass: Boolean(row.is_direct_pass ?? false),
      approval_status: approvalStatus,
      approvedAt: parseEpoch(row.approved_at ?? row.approvedAt)
    };

    if (forAdmin) {
      mapped.nationalIdOrPassport = String(
        row.id_or_passport_number ||
        row.national_id_or_passport ||
        row.nationalIdOrPassport ||
        row.id_number ||
        ''
      );
    }

    return mapped;
  }

  private async queryTechniciansFromNeonSql(forAdmin: boolean): Promise<Technician[] | null> {
    const neonUrl = this.getNeonUrl();
    if (!neonUrl) return null;

    try {
      const sql = neon(neonUrl);
      const queryPromise = forAdmin
        ? sql`SELECT * FROM technicians ORDER BY registered_at DESC NULLS LAST, created_at DESC NULLS LAST`
        : sql`SELECT * FROM technicians WHERE COALESCE(is_blocked, false) = false ORDER BY registered_at DESC NULLS LAST, created_at DESC NULLS LAST`;

      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Neon technicians query timed out after 8000ms')), 8000);
      });

      const rows = await Promise.race([queryPromise, timeoutPromise]);
      if (Array.isArray(rows)) {
        return rows.map((row: any) => this.mapSqlRowToTechnician(row, forAdmin));
      }
      return null;
    } catch (err: any) {
      const msg = String(err?.message || '');
      const code = String(err?.code || '');
      if (code === '42P01' || msg.includes('does not exist')) {
        // SQL technicians table not provisioned yet; fall back to JSONB state without mock data
        return null;
      }
      console.error('Neon SQL technicians query error:', msg);
      return null;
    }
  }

  private async upsertTechnicianToNeonSql(tech: Technician): Promise<void> {
    const neonUrl = this.getNeonUrl();
    if (!neonUrl) return;
    try {
      const sql = neon(neonUrl);
      const isApproved = tech.approval_status !== 'pending' && tech.approval_status !== 'rejected';
      const sqlStatus = tech.isBlocked ? 'blocked' : (isApproved ? 'active' : 'available');
      const specialtiesJson = JSON.stringify(tech.specialties || ['electrical', 'refrigeration', 'appliances', 'pumps']);
      const toolsJson = JSON.stringify(tech.tools || ['Digital Multimeter', 'Diagnostic Probes']);
      const badgesJson = JSON.stringify(tech.badges || ['Verified Technician', 'Active Member']);
      const recentJobsJson = JSON.stringify(tech.recentJobs || ['Appliance fault diagnostic']);
      const testimonyJson = JSON.stringify(tech.portfolioPhotos || []);
      const expiryStr = String(tech.pass_expiry_date || tech.memberExpiresAt || (Date.now() + 30 * 24 * 3600 * 1000));
      const regStr = String(tech.registeredAt || Date.now());

      await sql`
        INSERT INTO technicians (
          id, name, phone, id_or_passport_number, photo_url, role_title,
          specialties, license_type, license_number, experience_years, rating, reviews_count,
          location, estate, distance_km, eta_minutes, is_online, status,
          inspection_fee_ksh, hourly_rate_ksh, tools, badges, recent_jobs, bio,
          is_blocked, testimony_photos, county, operating_base, approval_status,
          registered_at, member_expires_at, created_at, subscription_expires_at,
          is_approved, verified, role, approved
        ) VALUES (
          ${tech.id},
          ${tech.name},
          ${tech.phone},
          ${tech.nationalIdOrPassport || ''},
          ${this.normalizeAssetUrl(tech.photoUrl)},
          ${tech.roleTitle || 'Certified Field Technician'},
          ${specialtiesJson}::jsonb,
          ${tech.licenseType || 'Verified Field Technician'},
          ${tech.licenseNumber || 'EPRA/HB/VERIFIED'},
          ${Math.round(Number(tech.experienceYears || 5))},
          ${Number(tech.rating || 4.9)},
          ${Math.round(Number(tech.reviewsCount || 1))},
          ${tech.location || 'Kenya'},
          ${tech.estate || tech.location || 'Countrywide'},
          ${Number(tech.distanceKm || 3.2)},
          ${Math.round(Number(tech.etaMinutes || 24))},
          ${tech.isOnline ?? true},
          ${sqlStatus},
          ${Math.round(Number(tech.inspectionFeeKsh || 1500))},
          ${Math.round(Number(tech.hourlyRateKsh || 1200))},
          ${toolsJson}::jsonb,
          ${badgesJson}::jsonb,
          ${recentJobsJson}::jsonb,
          ${tech.bio || 'Certified field technician ready for doorstep diagnostics and repairs across Kenya.'},
          ${Boolean(tech.isBlocked)},
          ${testimonyJson}::jsonb,
          ${tech.location || 'Kenya'},
          ${tech.estate || tech.location || 'Countrywide'},
          ${tech.approval_status || 'approved'},
          ${regStr},
          ${expiryStr},
          ${regStr},
          ${expiryStr},
          ${isApproved},
          ${isApproved},
          'technician',
          ${isApproved}
        )
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          phone = EXCLUDED.phone,
          id_or_passport_number = CASE WHEN EXCLUDED.id_or_passport_number <> '' THEN EXCLUDED.id_or_passport_number ELSE technicians.id_or_passport_number END,
          photo_url = EXCLUDED.photo_url,
          role_title = EXCLUDED.role_title,
          specialties = EXCLUDED.specialties,
          license_type = EXCLUDED.license_type,
          license_number = EXCLUDED.license_number,
          experience_years = EXCLUDED.experience_years,
          location = EXCLUDED.location,
          estate = EXCLUDED.estate,
          is_online = EXCLUDED.is_online,
          status = EXCLUDED.status,
          bio = EXCLUDED.bio,
          is_blocked = EXCLUDED.is_blocked,
          testimony_photos = EXCLUDED.testimony_photos,
          county = EXCLUDED.county,
          operating_base = EXCLUDED.operating_base,
          approval_status = EXCLUDED.approval_status,
          member_expires_at = EXCLUDED.member_expires_at,
          subscription_expires_at = EXCLUDED.subscription_expires_at,
          is_approved = EXCLUDED.is_approved,
          verified = EXCLUDED.verified,
          approved = EXCLUDED.approved;
      `;
    } catch (err: any) {
      console.warn('Neon SQL technician upsert notice:', err?.message || err);
    }
  }

  private async deleteTechnicianFromNeonSql(techId: string): Promise<void> {
    const neonUrl = this.getNeonUrl();
    if (!neonUrl) return;
    try {
      const sql = neon(neonUrl);
      await sql`DELETE FROM technicians WHERE id = ${techId}`;
    } catch (err: any) {
      console.warn('Neon SQL technician delete notice:', err?.message || err);
    }
  }

  private async hydrateSqlTablesOnce(state: AppDatabaseState): Promise<AppDatabaseState> {
    if (state.sqlInitialHydrated) return state;
    const neonUrl = this.getNeonUrl();
    if (!neonUrl) return state;

    try {
      const sql = neon(neonUrl);
      const parseTs = (v: any): number => {
        if (typeof v === 'number' && !Number.isNaN(v)) return v > 1e12 ? v : v * 1000;
        const n = Number(v);
        if (!Number.isNaN(n) && n > 0) return n > 1e12 ? n : n * 1000;
        const d = Date.parse(String(v || ''));
        return Number.isNaN(d) ? Date.now() : d;
      };

      const [sqlBookings, sqlUsers, sqlPayouts, sqlMessages, sqlSms, sqlSiteMedia, sqlPricing] = await Promise.all([
        sql`SELECT * FROM bookings ORDER BY created_at DESC`.catch(() => []),
        sql`SELECT * FROM users ORDER BY login_time DESC NULLS LAST`.catch(() => []),
        sql`SELECT * FROM payouts ORDER BY disbursed_at DESC`.catch(() => []),
        sql`SELECT * FROM messages ORDER BY timestamp DESC`.catch(() => []),
        sql`SELECT * FROM sms_logs ORDER BY sent_at DESC`.catch(() => []),
        sql`SELECT * FROM site_media ORDER BY id ASC LIMIT 1`.catch(() => []),
        sql`SELECT * FROM pricing ORDER BY id ASC LIMIT 1`.catch(() => [])
      ]);

      // 1. Hydrate bookings (merge without overwriting existing state bookings)
      const existingBookingIds = new Set((state.bookings || []).map((b: any) => b.id));
      const hydratedBookings: Booking[] = (Array.isArray(sqlBookings) ? sqlBookings : [])
        .filter((r: any) => r?.id && !existingBookingIds.has(r.id))
        .map((r: any) => ({
          id: String(r.id),
          customerName: String(r.customer_name || 'Customer'),
          customerPhone: String(r.customer_phone || ''),
          estate: String(r.estate || 'Kenya'),
          addressDetails: String(r.address_details || ''),
          items: Array.isArray(r.items) ? r.items : [],
          technicianId: String(r.technician_id || 'unassigned'),
          technicianName: String(r.technician_name || 'Assigned Technician'),
          technicianPhone: String(r.technician_phone || '+254711408365'),
          status: (r.status || 'requested') as Booking['status'],
          createdAt: parseTs(r.created_at),
          scheduledTime: String(r.scheduled_time || 'Immediate Dispatch'),
          notes: String(r.notes || ''),
          estimatedTotalKsh: Number(r.estimated_total_ksh || 0),
          paymentStatus: (r.payment_status === 'paid' ? 'paid' : 'unpaid') as 'paid' | 'unpaid',
          paidAmountKsh: r.paid_amount_ksh !== null && r.paid_amount_ksh !== undefined ? Number(r.paid_amount_ksh) : undefined,
          paidAt: r.paid_at ? parseTs(r.paid_at) : undefined,
          receiptNumber: r.receipt_number || undefined,
          paymentGateway: 'zetupay',
          technicianPayoutKsh: r.technician_payout_ksh ? Number(r.technician_payout_ksh) : undefined,
          platformCommissionKsh: r.platform_fee_ksh ? Number(r.platform_fee_ksh) : undefined
        }));
      if (hydratedBookings.length > 0) {
        state.bookings = [...(state.bookings || []), ...hydratedBookings];
      }

      // 2. Hydrate customer records & active sessions from SQL users
      const custPhones = new Set((state.customers || []).map((c: any) => normalizePhone(c.phone || '')));
      const userKeys = new Set((state.loggedInUsers || []).map((u: any) => `${u.role}:${normalizePhone(u.phone || '')}`));
      for (const u of (Array.isArray(sqlUsers) ? sqlUsers : []) as any[]) {
        const uRole = u.role === 'technician' ? 'technician' : u.role === 'admin' ? 'admin' : 'customer';
        const normP = normalizePhone(u.phone || '');
        if (uRole === 'customer' && normP && !custPhones.has(normP)) {
          custPhones.add(normP);
          state.customers = [
            ...(state.customers || []),
            {
              id: String(u.id || u.uid || `CUST-${normP}`),
              name: String(u.name || 'Customer'),
              phone: String(u.phone || ''),
              estate: 'Kenya (Countrywide)',
              registeredAt: parseTs(u.login_time || u.created_at),
              totalBookings: (state.bookings || []).filter((b: any) => phonesMatch(b.customerPhone, u.phone)).length,
              lastLoginAt: parseTs(u.login_time),
              activeUntil: u.active_until ? parseTs(u.active_until) : undefined,
              isActivePass: Boolean(u.is_active),
              isVisible: true,
              isBlocked: false
            }
          ];
        }
        const key = `${uRole}:${normP}`;
        if (normP && !userKeys.has(key)) {
          userKeys.add(key);
          state.loggedInUsers = [
            ...(state.loggedInUsers || []),
            {
              id: String(u.id || `LOG-${normP}`),
              role: uRole,
              name: String(u.name || 'User'),
              phone: String(u.phone || ''),
              loggedInAt: parseTs(u.login_time || u.created_at),
              activeUntil: u.active_until ? parseTs(u.active_until) : (Date.now() + 24 * 3600 * 1000),
              transactionId: u.transaction_id || undefined,
              paymentChannel: 'mpesa',
              amountPaidKsh: 50,
              location: 'Kenya (Countrywide)',
              isActive: u.is_active !== false,
              isVisible: true
            }
          ];
        }
      }

      // 3. Hydrate payouts
      const payoutIds = new Set((state.payoutLedger || []).map((p: any) => p.id));
      const hydratedPayouts: PayoutLedgerEntry[] = (Array.isArray(sqlPayouts) ? sqlPayouts : [])
        .filter((p: any) => p?.id && !payoutIds.has(p.id))
        .map((p: any) => ({
          id: String(p.id),
          bookingId: String(p.booking_id || ''),
          technicianId: String(p.technician_id || ''),
          technicianName: String(p.technician_name || 'Technician'),
          technicianPhone: String(p.technician_phone || ''),
          customerName: String(p.customer_name || 'Customer'),
          customerPhone: '',
          totalAmountKsh: Number(p.total_job_amount_ksh || 0),
          platformFee15Ksh: Number(p.platform_commission_ksh || 0),
          technicianShare85Ksh: Number(p.technician_payout_ksh || 0),
          payoutStatus: (p.payout_status === 'completed' ? 'completed' : 'processing') as PayoutLedgerEntry['payoutStatus'],
          payoutChannel: 'zetupay',
          transactionReference: String(p.mpesa_receipt || p.id),
          disbursedAt: parseTs(p.disbursed_at),
          itemSummary: String(p.payout_notes || 'Appliance Repair Service')
        }));
      if (hydratedPayouts.length > 0) {
        state.payoutLedger = [...(state.payoutLedger || []), ...hydratedPayouts];
      }

      // 4. Hydrate messages
      const msgIds = new Set((state.messages || []).map((m: any) => m.id));
      const hydratedMsgs: AdminMessage[] = (Array.isArray(sqlMessages) ? sqlMessages : [])
        .filter((m: any) => m?.id && !msgIds.has(m.id))
        .map((m: any) => ({
          id: String(m.id),
          sender: m.sender_role === 'technician' ? 'technician' : 'admin',
          senderName: String(m.sender_name || 'Central Dispatch'),
          receiverTechnicianId: String(m.technician_id || 'all_broadcast'),
          receiverName: m.technician_name || undefined,
          receiverPhone: m.technician_phone || undefined,
          message: String(m.text || ''),
          timestamp: parseTs(m.timestamp),
          isRead: Boolean(m.read),
          deliveryChannel: 'both'
        }));
      if (hydratedMsgs.length > 0) {
        state.messages = [...(state.messages || []), ...hydratedMsgs];
      }

      // 5. Hydrate SMS logs
      const smsIds = new Set((state.smsLogs || []).map((s: any) => s.id));
      const hydratedSms: SmsLogEntry[] = (Array.isArray(sqlSms) ? sqlSms : [])
        .filter((s: any) => s?.id && !smsIds.has(s.id))
        .map((s: any) => ({
          id: String(s.id),
          recipientPhone: String(s.recipient_phone || ''),
          message: String(s.message || ''),
          type: 'job_alert',
          sentAt: parseTs(s.sent_at),
          status: (s.status === 'sent' ? 'sent' : 'delivered') as 'sent' | 'delivered',
          gateway: 'simulated'
        }));
      if (hydratedSms.length > 0) {
        state.smsLogs = [...(state.smsLogs || []), ...hydratedSms];
      }

      // 6. Hydrate showcase media from site_media if missing
      const mediaRow = Array.isArray(sqlSiteMedia) ? sqlSiteMedia[0] : null;
      if (mediaRow && (!state.mediaConfig || !state.mediaConfig.showcase)) {
        const showcaseItems = Array.isArray(mediaRow.showcase_items)
          ? mediaRow.showcase_items.map((item: any) => ({
              ...item,
              image: this.normalizeAssetUrl(item.image)
            }))
          : null;
        state.mediaConfig = {
          showcase: showcaseItems,
          featuredVideo: mediaRow.promo_video_url
            ? {
                enabled: true,
                title: mediaRow.promo_video_title || 'Live Repair Demonstration',
                description: mediaRow.hero_subtitle || '',
                videoUrl: mediaRow.promo_video_url,
                thumbnailUrl: this.normalizeAssetUrl(mediaRow.hero_media_url)
              }
            : (state.mediaConfig?.featuredVideo || null)
        };
      }

      // 7. Hydrate pricing booleans from SQL pricing if available
      const pricingRow = Array.isArray(sqlPricing) ? sqlPricing[0] : null;
      if (pricingRow) {
        state.pricing = {
          ...(state.pricing || {}),
          inspectionFeeKsh: Number(pricingRow.inspection_fee_ksh ?? state.pricing?.inspectionFeeKsh ?? 1500),
          baseHourlyRateKsh: Number(pricingRow.hourly_rate_ksh ?? state.pricing?.baseHourlyRateKsh ?? 1000),
          technicianPayoutPercent: Number(pricingRow.technician_share_percent ?? state.pricing?.technicianPayoutPercent ?? 85),
          technicianSplitPercent: Number(pricingRow.technician_share_percent ?? state.pricing?.technicianSplitPercent ?? 85),
          platformCommissionPercent: Number(pricingRow.platform_commission_percent ?? state.pricing?.platformCommissionPercent ?? 15),
          platformSplitPercent: Number(pricingRow.platform_commission_percent ?? state.pricing?.platformSplitPercent ?? 15),
          customerPassPriceKsh: Number(pricingRow.pass_price_ksh ?? state.pricing?.customerPassPriceKsh ?? 50),
          technicianRegistrationPriceKsh: Number(pricingRow.membership_price_ksh ?? state.pricing?.technicianRegistrationPriceKsh ?? 200),
          technicianRegPriceKsh: Number(pricingRow.membership_price_ksh ?? state.pricing?.technicianRegPriceKsh ?? 200),
          allowFreeTechnicianRegistration:
            pricingRow.allow_free_technician_registration !== undefined
              ? Boolean(pricingRow.allow_free_technician_registration)
              : true,
          freeTechnicianRegistrationEnabled:
            pricingRow.allow_free_technician_registration !== undefined
              ? Boolean(pricingRow.allow_free_technician_registration)
              : true
        };
      }

      state.sqlInitialHydrated = true;
      await cloudStore.saveState(state);
    } catch (err: any) {
      console.warn('Neon SQL initial hydration notice:', err?.message || err);
    }

    return state;
  }

  // Ensure database state is loaded from Neon PostgreSQL / local state
  public async ensureLoaded(forceRefresh = false): Promise<AppDatabaseState> {
    const seed: AppDatabaseState = {
      updatedAt: Date.now(),
      bookings: [],
      technicians: [],
      customers: [],
      loggedInUsers: [],
      messages: [],
      smsLogs: [],
      payoutLedger: [],
      zetupayTransactions: {},
      offlineReceipts: [],
      priceAdjustments: [],
      adminAuditLogs: [],
      adminPhoneBook: [],
      adminRecentCalls: [],
      pricing: {
        inspectionFeeKsh: 1500,
        baseHourlyRateKsh: 1000,
        emergencyMultiplier: 1.5,
        technicianPayoutPercent: 85,
        technicianSplitPercent: 85,
        platformCommissionPercent: 15,
        platformSplitPercent: 15,
        customerPassPriceKsh: 50,
        technicianPassPriceKsh: 50,
        technicianRegistrationPriceKsh: 200,
        technicianRegPriceKsh: 200,
        technicianLoginFeeKsh: 50,
        technicianMembershipFeeKsh: 200,
        refrigerationGasRefillKsh: 3500,
        commercialMultiplier: 1.8,
        itemPrices: {}
      },
      mediaConfig: { showcase: null, featuredVideo: null }
    };

    const state = await cloudStore.loadState(seed, forceRefresh);
    if (!state.sqlInitialHydrated) {
      return await this.hydrateSqlTablesOnce(state);
    }
    return state;
  }

  // ==========================================
  // TECHNICIANS ROSTER (NEON POSTGRESQL & RBAC)
  // Merges BOTH SQL `technicians` table AND `hbe_app_state.technicians` so
  // ALL existing and incoming technicians and their full data are returned!
  // ==========================================
  public async getTechnicians(options: { forAdmin?: boolean } = {}): Promise<Technician[]> {
    const forAdmin = Boolean(options.forAdmin);
    const now = Date.now();

    const [sqlTechnicians, state] = await Promise.all([
      this.queryTechniciansFromNeonSql(forAdmin),
      this.ensureLoaded()
    ]);

    const stateList: Technician[] = (Array.isArray(state.technicians) ? state.technicians : []).map((t: any) => {
      const expiry = t.pass_expiry_date || t.memberExpiresAt || (now + 30 * 24 * 3600 * 1000);
      const isExpired = expiry <= now;
      const isPendingDirectPass = t.approval_status === 'pending' || (t.is_direct_pass && t.approval_status !== 'approved');
      return {
        ...t,
        photoUrl: this.normalizeAssetUrl(t.photoUrl || t.photo_url),
        portfolioPhotos: Array.isArray(t.portfolioPhotos)
          ? t.portfolioPhotos.map((u: string) => this.normalizeAssetUrl(u))
          : [],
        pass_status: (isExpired ? 'expired' : (isPendingDirectPass ? 'pending_approval' : (t.pass_status || 'active'))) as PassStatus,
        pass_expiry_date: expiry,
        memberExpiresAt: expiry,
        isMonthlyMember: !isExpired && (t.isMonthlyMember ?? true),
        isVisibleToCustomers: !isExpired && !isPendingDirectPass && !t.isBlocked && (t.isVisibleToCustomers !== false)
      };
    });

    // Merge SQL rows + hbe_app_state rows without dropping any SQL technician row (shared support numbers like 711408365 can appear across distinct IDs)
    const mergedMap = new Map<string, Technician>();
    const phoneAndNameToId = new Map<string, string>();
    const getPhoneNameKey = (phone?: string, name?: string) => {
      const d = (phone || '').replace(/\D/g, '');
      const cleanName = (name || '').trim().toLowerCase();
      return d.length >= 7 && cleanName ? `${d.slice(-9)}::${cleanName}` : '';
    };

    const addOrMerge = (tech: Technician, allowPhoneNameMerge: boolean) => {
      const pnKey = getPhoneNameKey(tech.phone, tech.name);
      const existingById = mergedMap.get(tech.id);
      const existingIdByPN = allowPhoneNameMerge && pnKey ? phoneAndNameToId.get(pnKey) : undefined;
      const targetKey = existingById ? tech.id : (existingIdByPN || tech.id);
      const existing = mergedMap.get(targetKey);

      if (!existing) {
        mergedMap.set(targetKey, tech);
        if (pnKey) phoneAndNameToId.set(pnKey, targetKey);
        return;
      }

      // Prefer richest / freshest fields when same technician exists in both stores
      mergedMap.set(targetKey, {
        ...existing,
        ...tech,
        nationalIdOrPassport: tech.nationalIdOrPassport || existing.nationalIdOrPassport,
        portfolioPhotos:
          (tech.portfolioPhotos && tech.portfolioPhotos.length > 0)
            ? tech.portfolioPhotos
            : (existing.portfolioPhotos || []),
        photoUrl: tech.photoUrl && !tech.photoUrl.includes('tech_electrical_wiring_1791787974895.jpg')
          ? tech.photoUrl
          : (existing.photoUrl || tech.photoUrl)
      });
      if (pnKey) phoneAndNameToId.set(pnKey, targetKey);
    };

    if (Array.isArray(sqlTechnicians)) {
      for (const st of sqlTechnicians) {
        addOrMerge(st, false);
      }
    }
    for (const jt of stateList) {
      addOrMerge(jt, true);
    }

    const mergedList = Array.from(mergedMap.values()).sort(
      (a, b) => (b.registeredAt || 0) - (a.registeredAt || 0)
    );

    if (forAdmin) {
      return mergedList;
    }

    return mergedList
      .filter(
        (t) =>
          !t.isBlocked &&
          t.isVisibleToCustomers !== false &&
          t.pass_status !== 'expired' &&
          t.approval_status !== 'pending' &&
          t.approval_status !== 'rejected'
      )
      .map((t) => {
        const { nationalIdOrPassport, ...publicData } = t;
        return publicData as Technician;
      });
  }

  public async addOrUpdateTechnician(tech: Technician): Promise<Technician> {
    const state = await this.ensureLoaded();
    const now = Date.now();
    const thirtyDays = 30 * 24 * 3600 * 1000;
    const expiry = tech.pass_expiry_date || tech.memberExpiresAt || (now + (tech.is_direct_pass ? 365 * 24 * 3600 * 1000 : thirtyDays));

    const cleanDigits = (p?: string) => (p || '').replace(/\D/g, '').slice(-9);
    const techDigits = cleanDigits(tech.phone);
    const cleanIdNum = (tech.nationalIdOrPassport || '').trim().toLowerCase();

    const cleanName = (tech.name || '').trim().toLowerCase();
    const existingList = await this.getTechnicians({ forAdmin: true });
    const existingFromAll = existingList.find(t => {
      if (tech.id && t.id === tech.id) return true;
      if (cleanIdNum && t.nationalIdOrPassport && t.nationalIdOrPassport.trim().toLowerCase() === cleanIdNum) return true;
      if (techDigits && techDigits.length >= 6 && cleanName && (t.name || '').trim().toLowerCase() === cleanName) {
        const d = cleanDigits(t.phone);
        return d === techDigits || d.endsWith(techDigits) || techDigits.endsWith(d);
      }
      return false;
    });

    const existingIndex = (state.technicians || []).findIndex(t => {
      if (tech.id && t.id === tech.id) return true;
      if (existingFromAll && t.id === existingFromAll.id) return true;
      if (cleanIdNum && t.nationalIdOrPassport && t.nationalIdOrPassport.trim().toLowerCase() === cleanIdNum) return true;
      if (techDigits && techDigits.length >= 6 && cleanName && (t.name || '').trim().toLowerCase() === cleanName) {
        const d = cleanDigits(t.phone);
        return d === techDigits || d.endsWith(techDigits) || techDigits.endsWith(d);
      }
      return false;
    });

    const baseRecord = existingFromAll || (existingIndex >= 0 ? state.technicians[existingIndex] : undefined);
    const isDirect = tech.is_direct_pass ?? baseRecord?.is_direct_pass ?? false;
    const approval = tech.approval_status || baseRecord?.approval_status || (isDirect ? 'pending' : 'approved');
    const isVisible =
      tech.isVisibleToCustomers !== undefined
        ? tech.isVisibleToCustomers
        : (isDirect ? (approval === 'approved') : true);

    const cleanId = baseRecord?.id || (tech.id || `tech-${cleanIdNum || techDigits || Date.now().toString()}`);

    const normalized: Technician = {
      ...(baseRecord || {}),
      ...tech,
      id: cleanId,
      name: (tech.name || baseRecord?.name || '').trim(),
      phone: (tech.phone || baseRecord?.phone || '').trim(),
      photoUrl: this.normalizeAssetUrl(tech.photoUrl || baseRecord?.photoUrl),
      nationalIdOrPassport: (tech.nationalIdOrPassport || baseRecord?.nationalIdOrPassport || '').trim(),
      isOnline: tech.isOnline ?? baseRecord?.isOnline ?? true,
      isVisibleToCustomers: isVisible,
      isBlocked: tech.isBlocked ?? baseRecord?.isBlocked ?? false,
      isMonthlyMember: tech.isMonthlyMember ?? true,
      is_direct_pass: isDirect,
      approval_status: approval,
      approvedAt: tech.approvedAt || baseRecord?.approvedAt,
      pass_status: (tech.isBlocked ? 'expired' : (expiry > now ? (isDirect && approval === 'pending' ? 'pending_approval' : 'active') : 'expired')) as PassStatus,
      pass_start_date: tech.pass_start_date || baseRecord?.pass_start_date || now,
      pass_expiry_date: expiry,
      memberExpiresAt: expiry,
      membership_type: tech.membership_type || baseRecord?.membership_type || 'monthly',
      registeredAt: tech.registeredAt || baseRecord?.registeredAt || now
    };

    if (existingIndex >= 0) {
      state.technicians[existingIndex] = normalized;
    } else {
      state.technicians = [normalized, ...(state.technicians || [])];
    }

    await Promise.all([
      cloudStore.saveState(state),
      this.upsertTechnicianToNeonSql(normalized)
    ]);

    this.broadcast('technician:updated', normalized);
    this.broadcast('sync', { type: 'technicians_updated', technicians: await this.getTechnicians({ forAdmin: false }) });

    return normalized;
  }

  public async approveTechnician(techId: string): Promise<Technician | null> {
    const state = await this.ensureLoaded();
    const allTechs = await this.getTechnicians({ forAdmin: true });
    const current = allTechs.find(t => t.id === techId);
    if (!current) return null;

    const now = Date.now();
    const updated: Technician = {
      ...current,
      approval_status: 'approved',
      isVisibleToCustomers: true,
      pass_status: 'active',
      isMonthlyMember: true,
      isBlocked: false,
      approvedAt: now,
      memberExpiresAt: Math.max(current.memberExpiresAt || 0, now + 365 * 24 * 3600 * 1000),
      pass_expiry_date: Math.max(current.pass_expiry_date || 0, now + 365 * 24 * 3600 * 1000)
    };

    const idx = (state.technicians || []).findIndex(t => t.id === techId);
    if (idx >= 0) {
      state.technicians[idx] = updated;
    } else {
      state.technicians = [updated, ...(state.technicians || [])];
    }

    await Promise.all([
      cloudStore.saveState(state),
      this.upsertTechnicianToNeonSql(updated)
    ]);

    this.broadcast('technician:approved', updated);
    this.broadcast('technician:updated', updated);
    this.broadcast('sync', { type: 'technicians_updated', technicians: await this.getTechnicians({ forAdmin: false }) });

    if (updated.phone) {
      await this.sendOfflineSmsAlert(
        updated.phone,
        updated.name,
        `APPROVAL CONFIRMATION: Your Technician Direct Pass has been APPROVED by Central Admin! Your profile is now live to customers and you can accept incoming repair jobs.`,
        'admin_broadcast'
      );
    }

    return updated;
  }

  public async deleteTechnician(techId: string): Promise<boolean> {
    const state = await this.ensureLoaded();
    state.technicians = (state.technicians || []).filter(t => t.id !== techId);
    await Promise.all([
      cloudStore.saveState(state),
      this.deleteTechnicianFromNeonSql(techId)
    ]);

    this.broadcast('technician:deleted', { id: techId });
    this.broadcast('sync', { type: 'technicians_updated', technicians: await this.getTechnicians({ forAdmin: false }) });
    return true;
  }

  // ==========================================
  // CUSTOMERS MANAGEMENT (CENTRAL PERSISTENCE)
  // ==========================================
  public async getCustomers(): Promise<CustomerRecord[]> {
    const state = await this.ensureLoaded();
    return state.customers || [];
  }

  public async addOrUpdateCustomer(customer: CustomerRecord): Promise<CustomerRecord> {
    const cleanId = customer.id || `CUST-${Math.floor(1000 + Math.random() * 9000)}`;
    const normalized: CustomerRecord = {
      ...customer,
      id: cleanId,
      registeredAt: customer.registeredAt || Date.now(),
      totalBookings: customer.totalBookings || 0,
      isBlocked: Boolean(customer.isBlocked),
      isVisible: customer.isVisible !== false,
      isActivePass: customer.isActivePass !== false,
      activeUntil: customer.activeUntil || (Date.now() + 12 * 3600 * 1000)
    };

    const state = await this.ensureLoaded();
    const existingIdx = (state.customers || []).findIndex(c => c.id === cleanId || c.phone === normalized.phone);

    if (existingIdx >= 0) {
      state.customers[existingIdx] = { ...state.customers[existingIdx], ...normalized };
    } else {
      state.customers = [normalized, ...(state.customers || [])];
    }

    await cloudStore.saveState(state);
    try {
      const neonUrl = this.getNeonUrl();
      if (neonUrl) {
        const sql = neon(neonUrl);
        await sql`
          INSERT INTO users (id, uid, name, phone, role, login_time, active_until, is_active, transaction_id, is_monthly_member, member_expires_at)
          VALUES (${normalized.id}, ${normalized.id}, ${normalized.name}, ${normalized.phone}, 'customer', ${normalized.lastLoginAt || normalized.registeredAt}, ${normalized.activeUntil || null}, ${normalized.isActivePass !== false}, null, false, null)
          ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, phone = EXCLUDED.phone, active_until = EXCLUDED.active_until, is_active = EXCLUDED.is_active;
        `;
      }
    } catch {}
    this.broadcast('customer:updated', normalized);
    this.broadcast('sync', { type: 'customer_updated', customer: normalized });

    return normalized;
  }

  public async deleteCustomer(custId: string): Promise<boolean> {
    const state = await this.ensureLoaded();
    state.customers = (state.customers || []).filter(c => c.id !== custId);
    await cloudStore.saveState(state);

    this.broadcast('customer:deleted', { id: custId });
    this.broadcast('sync', { type: 'customer_deleted', customerId: custId });
    return true;
  }

  // ==========================================
  // LOGGED IN SESSIONS (GLOBAL VISIBILITY)
  // ==========================================
  public async getLoggedInUsers(): Promise<ActiveLoggedInUser[]> {
    const state = await this.ensureLoaded();
    return state.loggedInUsers || [];
  }

  public async addOrUpdateLoggedInUser(user: ActiveLoggedInUser): Promise<ActiveLoggedInUser> {
    const cleanId = user.id || `LOG-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const normalized: ActiveLoggedInUser = {
      ...user,
      id: cleanId,
      loggedInAt: user.loggedInAt || Date.now(),
      activeUntil: user.activeUntil || (Date.now() + 12 * 3600 * 1000),
      isActive: user.isActive !== false,
      isVisible: user.isVisible !== false
    };

    const state = await this.ensureLoaded();
    const existingIndex = (state.loggedInUsers || []).findIndex(u => u.phone === normalized.phone && u.role === normalized.role);

    if (existingIndex >= 0) {
      state.loggedInUsers[existingIndex] = { ...state.loggedInUsers[existingIndex], ...normalized };
    } else {
      state.loggedInUsers = [normalized, ...(state.loggedInUsers || [])];
    }

    await cloudStore.saveState(state);
    try {
      const neonUrl = this.getNeonUrl();
      if (neonUrl) {
        const sql = neon(neonUrl);
        await sql`
          INSERT INTO users (id, uid, name, phone, role, login_time, active_until, is_active, transaction_id, is_monthly_member, member_expires_at)
          VALUES (${normalized.id}, ${normalized.id}, ${normalized.name}, ${normalized.phone}, ${normalized.role}, ${normalized.loggedInAt}, ${normalized.activeUntil}, ${normalized.isActive}, ${normalized.transactionId || null}, ${normalized.role === 'technician'}, ${normalized.activeUntil})
          ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, phone = EXCLUDED.phone, login_time = EXCLUDED.login_time, active_until = EXCLUDED.active_until, is_active = EXCLUDED.is_active, transaction_id = COALESCE(EXCLUDED.transaction_id, users.transaction_id);
        `;
      }
    } catch {}
    this.broadcast('user:login', normalized);
    this.broadcast('sync', { type: 'logged_in_users_updated', loggedInUsers: state.loggedInUsers });

    return normalized;
  }

  // PASS VALIDATION & ENTRY FEE EXEMPTION ENGINE (Supports Phone OR National ID Number)
  public async validatePass(phoneOrId: string, role?: string): Promise<{
    hasActivePass: boolean;
    is_fee_required: boolean;
    role?: string;
    name?: string;
    phone?: string;
    nationalIdOrPassport?: string;
    pass_status?: PassStatus;
    pass_expiry_date?: number;
    remainingHours?: number;
    source?: string;
    is_direct_pass?: boolean;
    approval_status?: 'pending' | 'approved' | 'rejected';
    technician?: Technician;
  }> {
    if (!phoneOrId || !phoneOrId.trim()) {
      return { hasActivePass: false, is_fee_required: true };
    }

    const trimmed = phoneOrId.trim();
    const cleanId = trimmed.toLowerCase();
    const cleanDigits = trimmed.replace(/\D/g, '');
    const now = Date.now();
    const normalizedRole = role === 'client' ? 'customer' : role;

    // Check Technicians by National ID / Passport Number OR by Phone ONLY when role is not strictly 'customer'
    if (normalizedRole !== 'customer') {
      const techs = await this.getTechnicians({ forAdmin: true });
      const tech = techs.find(t => {
        if (t.nationalIdOrPassport && t.nationalIdOrPassport.trim().toLowerCase() === cleanId) return true;
        if (cleanDigits.length >= 6) {
          const tDigits = t.phone.replace(/\D/g, '');
          if (tDigits.endsWith(cleanDigits) || cleanDigits.endsWith(tDigits)) return true;
        }
        return false;
      });

      if (tech && !tech.isBlocked) {
        const isMember = tech.isMonthlyMember || tech.pass_status === 'active' || (tech.memberExpiresAt && tech.memberExpiresAt > now) || tech.is_direct_pass;
        const notExpired = !tech.pass_expiry_date || tech.pass_expiry_date > now;

        if (isMember && notExpired) {
          const expiry = tech.pass_expiry_date || tech.memberExpiresAt || (now + 365 * 24 * 3600 * 1000);
          return {
            hasActivePass: true,
            is_fee_required: false,
            role: 'technician',
            name: tech.name,
            phone: tech.phone,
            nationalIdOrPassport: tech.nationalIdOrPassport,
            pass_status: tech.approval_status === 'pending' ? 'pending_approval' : 'active',
            approval_status: tech.approval_status || (tech.is_direct_pass ? 'pending' : 'approved'),
            is_direct_pass: Boolean(tech.is_direct_pass),
            pass_expiry_date: expiry,
            remainingHours: Math.max(1, Math.round((expiry - now) / 3600000)),
            source: tech.is_direct_pass ? 'Technician Direct Pass (ID Verified)' : 'Verified Technician Membership',
            technician: tech
          };
        }
      }
    }

    // Check Sessions & Customers matching requested role
    const sessions = await this.getLoggedInUsers();
    const sess = sessions.find(s => {
      const sRole = (s.role as string) === 'client' ? 'customer' : s.role;
      const roleMatches = !normalizedRole || sRole === normalizedRole;
      return roleMatches && cleanDigits.length >= 6 && (s.phone.replace(/\D/g, '').endsWith(cleanDigits) || cleanDigits.endsWith(s.phone.replace(/\D/g, '')));
    });
    if (sess && sess.activeUntil > now && sess.isActive) {
      const resolvedRole = (sess.role as string) === 'client' ? 'customer' : sess.role;
      return {
        hasActivePass: true,
        is_fee_required: false,
        role: resolvedRole,
        name: sess.name,
        phone: sess.phone,
        pass_status: 'active',
        pass_expiry_date: sess.activeUntil,
        remainingHours: Math.max(1, Math.round((sess.activeUntil - now) / 3600000)),
        source: 'Active Authenticated Pass'
      };
    }

    return { hasActivePass: false, is_fee_required: true };
  }

  // ==========================================
  // PRICING MANAGEMENT (CENTRAL PERSISTENCE)
  // ==========================================
  public async getPricing(): Promise<any> {
    const fallback = {
      inspectionFeeKsh: 1500,
      baseHourlyRateKsh: 1000,
      emergencyMultiplier: 1.5,
      technicianPayoutPercent: 85,
      technicianSplitPercent: 85,
      platformCommissionPercent: 15,
      platformSplitPercent: 15,
      customerPassPriceKsh: 50,
      technicianPassPriceKsh: 50,
      technicianRegistrationPriceKsh: 200,
      technicianRegPriceKsh: 200,
      technicianLoginFeeKsh: 50,
      technicianMembershipFeeKsh: 200,
      refrigerationGasRefillKsh: 3500,
      commercialMultiplier: 1.8,
      allowFreeTechnicianRegistration: true, // DEFAULT: Free Entry Enabled
      freeTechnicianRegistrationEnabled: true,
      itemPrices: {}
    };

    const state = await this.ensureLoaded();
    return { ...fallback, ...(state.pricing || {}) };
  }

  public async updatePricing(updates: any): Promise<any> {
    const current = await this.getPricing();
    const techSplit = Number(updates.technicianPayoutPercent ?? updates.technicianSplitPercent ?? current.technicianPayoutPercent ?? 85);
    const platSplit = Number(updates.platformCommissionPercent ?? updates.platformSplitPercent ?? (100 - techSplit));
    const regFee = Number(updates.technicianRegistrationPriceKsh ?? updates.technicianRegPriceKsh ?? updates.technicianMembershipFeeKsh ?? current.technicianRegistrationPriceKsh ?? 200);
    const custPass = Number(updates.customerPassPriceKsh ?? current.customerPassPriceKsh ?? 50);
    const techPass = Number(updates.technicianPassPriceKsh ?? updates.technicianLoginFeeKsh ?? current.technicianPassPriceKsh ?? 50);
    const allowFree = updates.allowFreeTechnicianRegistration !== undefined
      ? Boolean(updates.allowFreeTechnicianRegistration)
      : (updates.freeTechnicianRegistrationEnabled !== undefined
          ? Boolean(updates.freeTechnicianRegistrationEnabled)
          : (current.allowFreeTechnicianRegistration !== undefined ? current.allowFreeTechnicianRegistration : true));

    const merged = {
      ...current,
      ...updates,
      technicianPayoutPercent: techSplit,
      technicianSplitPercent: techSplit,
      platformCommissionPercent: platSplit,
      platformSplitPercent: platSplit,
      technicianRegistrationPriceKsh: regFee,
      technicianRegPriceKsh: regFee,
      technicianMembershipFeeKsh: regFee,
      customerPassPriceKsh: custPass,
      technicianPassPriceKsh: techPass,
      allowFreeTechnicianRegistration: allowFree,
      freeTechnicianRegistrationEnabled: allowFree,
      itemPrices: { ...(current.itemPrices || {}), ...(updates.itemPrices || {}) }
    };

    const state = await this.ensureLoaded();
    state.pricing = merged;
    await cloudStore.saveState(state);

    this.broadcast('pricing:updated', merged);
    this.broadcast('sync', { type: 'pricing_updated', pricing: merged });

    return merged;
  }

  // ==========================================
  // BOOKINGS & OPEN JOB MARKETPLACE
  // ==========================================
  public async getBookings(): Promise<Booking[]> {
    const state = await this.ensureLoaded();
    return state.bookings || [];
  }

  public async getOpenJobs(): Promise<Booking[]> {
    const bookings = await this.getBookings();
    return bookings.filter(b => b.status === 'requested' || !b.technicianId || b.technicianId === 'unassigned');
  }

  private async upsertBookingToNeonSql(booking: Booking): Promise<void> {
    const neonUrl = this.getNeonUrl();
    if (!neonUrl) return;
    try {
      const sql = neon(neonUrl);
      await sql`
        INSERT INTO bookings (
          id, customer_name, customer_phone, estate, address_details, items,
          technician_id, technician_name, technician_phone, status, created_at,
          scheduled_time, notes, estimated_total_ksh, payment_status,
          technician_payout_ksh, platform_fee_ksh, paid_amount_ksh, paid_at,
          receipt_number, payment_gateway
        ) VALUES (
          ${booking.id},
          ${booking.customerName},
          ${booking.customerPhone},
          ${booking.estate},
          ${booking.addressDetails || ''},
          ${JSON.stringify(booking.items || [])}::jsonb,
          ${booking.technicianId || 'unassigned'},
          ${booking.technicianName || 'Assigned Technician'},
          ${booking.technicianPhone || ''},
          ${booking.status || 'requested'},
          ${booking.createdAt || Date.now()},
          ${booking.scheduledTime || 'Immediate Dispatch'},
          ${booking.notes || ''},
          ${Math.round(Number(booking.estimatedTotalKsh || 0))},
          ${booking.paymentStatus || 'unpaid'},
          ${booking.technicianPayoutKsh ? Math.round(booking.technicianPayoutKsh) : null},
          ${booking.platformCommissionKsh ? Math.round(booking.platformCommissionKsh) : null},
          ${booking.paidAmountKsh ? Math.round(booking.paidAmountKsh) : null},
          ${booking.paidAt || null},
          ${booking.receiptNumber || booking.uniqueReceiptNumber || null},
          ${booking.paymentGateway || 'zetupay'}
        )
        ON CONFLICT (id) DO UPDATE SET
          technician_id = EXCLUDED.technician_id,
          technician_name = EXCLUDED.technician_name,
          technician_phone = EXCLUDED.technician_phone,
          status = EXCLUDED.status,
          estimated_total_ksh = EXCLUDED.estimated_total_ksh,
          payment_status = EXCLUDED.payment_status,
          technician_payout_ksh = COALESCE(EXCLUDED.technician_payout_ksh, bookings.technician_payout_ksh),
          platform_fee_ksh = COALESCE(EXCLUDED.platform_fee_ksh, bookings.platform_fee_ksh),
          paid_amount_ksh = COALESCE(EXCLUDED.paid_amount_ksh, bookings.paid_amount_ksh),
          paid_at = COALESCE(EXCLUDED.paid_at, bookings.paid_at),
          receipt_number = COALESCE(EXCLUDED.receipt_number, bookings.receipt_number);
      `;
    } catch (err: any) {
      console.warn('Neon SQL booking upsert notice:', err?.message || err);
    }
  }

  public async addBooking(booking: Booking): Promise<Booking> {
    const state = await this.ensureLoaded();
    const list = state.bookings || [];
    const filtered = list.filter(b => b.id !== booking.id);
    state.bookings = [booking, ...filtered];
    await Promise.all([
      cloudStore.saveState(state),
      this.upsertBookingToNeonSql(booking)
    ]);

    this.broadcast('booking:created', booking);
    this.broadcast('sync', { type: 'booking_created', booking });

    return booking;
  }

  public async createBooking(booking: Booking): Promise<Booking> {
    return await this.addBooking(booking);
  }

  public async updateBooking(bookingId: string, updates: Partial<Booking>): Promise<Booking | null> {
    const state = await this.ensureLoaded();
    let updatedBooking: Booking | null = null;

    state.bookings = (state.bookings || []).map(b => {
      if (b.id === bookingId) {
        updatedBooking = { ...b, ...updates };
        return updatedBooking;
      }
      return b;
    });

    if (updatedBooking) {
      await Promise.all([
        cloudStore.saveState(state),
        this.upsertBookingToNeonSql(updatedBooking)
      ]);
      this.broadcast('booking:updated', updatedBooking);
      this.broadcast('sync', { type: 'booking_updated', booking: updatedBooking });
    }

    return updatedBooking;
  }

  public async claimJob(
    bookingId: string,
    technicianId: string,
    technicianName: string,
    technicianPhone: string
  ): Promise<Booking | null> {
    return await this.updateBooking(bookingId, {
      technicianId,
      technicianName,
      technicianPhone,
      status: 'accepted'
    });
  }

  public async dispatchJob(
    bookingId: string,
    technicianId: string,
    technicianName: string,
    technicianPhone: string
  ): Promise<Booking | null> {
    return await this.updateBooking(bookingId, {
      technicianId,
      technicianName,
      technicianPhone,
      status: 'accepted'
    });
  }

  // ==========================================
  // 85/15 AUTOMATED PAYOUT LEDGER
  // ==========================================
  public async getPayoutLedger(): Promise<PayoutLedgerEntry[]> {
    const state = await this.ensureLoaded();
    return state.payoutLedger || [];
  }

  // Isolated Technician Payout Ledger: Filtered strictly for the logged-in technician
  public async getTechnicianPayoutLedger(technicianId?: string, technicianPhone?: string, technicianName?: string): Promise<PayoutLedgerEntry[]> {
    const state = await this.ensureLoaded();
    const all = state.payoutLedger || [];
    if (!technicianId && !technicianPhone && !technicianName) {
      return [];
    }

    const normPhone = normalizePhone(technicianPhone || '');

    return all.filter((entry) => {
      // 1. Exact technicianId match
      if (technicianId && entry.technicianId === technicianId) return true;

      // 2. Phone match via normalization
      if (technicianPhone && phonesMatch(entry.technicianPhone, technicianPhone)) return true;

      // 3. Fallback: technicianId contains phone digits
      if (normPhone && entry.technicianId && entry.technicianId.includes(normPhone)) return true;

      // 4. Exact name match if phone was omitted
      if (technicianName && entry.technicianName && entry.technicianName.toLowerCase() === technicianName.toLowerCase()) return true;

      return false;
    });
  }

  public async recordPayout(entry: Omit<PayoutLedgerEntry, 'id'>): Promise<PayoutLedgerEntry> {
    const newEntry: PayoutLedgerEntry = {
      ...entry,
      id: `PAY-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      disbursedAt: entry.disbursedAt || Date.now()
    };

    const state = await this.ensureLoaded();
    state.payoutLedger = [newEntry, ...(state.payoutLedger || [])];
    await cloudStore.saveState(state);

    this.broadcast('payout:completed', newEntry);
    this.broadcast('sync', { type: 'payout_completed', payout: newEntry });

    return newEntry;
  }

  // ==========================================
  // ADMIN MESSAGING SUITE
  // ==========================================
  public async getAllMessages(): Promise<AdminMessage[]> {
    const state = await this.ensureLoaded();
    return state.messages || [];
  }

  public async postAdminMessage(msg: Omit<AdminMessage, 'id' | 'timestamp'> & { isRead?: boolean }): Promise<AdminMessage> {
    const newMsg: AdminMessage = {
      ...msg,
      id: `MSG-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      timestamp: Date.now(),
      isRead: msg.isRead ?? false
    };

    const state = await this.ensureLoaded();
    state.messages = [newMsg, ...(state.messages || [])];
    await cloudStore.saveState(state);

    this.broadcast('message:new', newMsg);
    this.broadcast('sync', { type: 'message_new', message: newMsg });

    // If channel includes SMS, log and trigger offline SMS alert
    if (newMsg.deliveryChannel === 'sms' || newMsg.deliveryChannel === 'both') {
      const recipientPhone = newMsg.receiverPhone || '+254711408365';
      const recipientName = newMsg.receiverName || 'Active Technician';
      await this.sendOfflineSmsAlert(recipientPhone, recipientName, newMsg.message, 'admin_broadcast');
    }

    return newMsg;
  }

  public async getMessagesForTechnician(techId: string, phone?: string): Promise<AdminMessage[]> {
    const all = await this.getAllMessages();
    return all.filter(m => {
      if (m.receiverTechnicianId === 'all_broadcast' || m.receiverTechnicianId === 'broadcast') return true;
      if (m.receiverTechnicianId === techId) return true;
      if (phone && m.receiverPhone && (m.receiverPhone.replace(/\D/g, '').endsWith(phone.replace(/\D/g, '')) || phone.replace(/\D/g, '').endsWith(m.receiverPhone.replace(/\D/g, '')))) return true;
      return false;
    });
  }

  // ==========================================
  // OFFLINE SMS ALERTS
  // ==========================================
  public async getSmsLogs(): Promise<SmsLogEntry[]> {
    const state = await this.ensureLoaded();
    return state.smsLogs || [];
  }

  public async logSmsAlert(entry: Omit<SmsLogEntry, 'id' | 'sentAt' | 'gateway'> & Partial<Pick<SmsLogEntry, 'sentAt' | 'gateway'>>): Promise<SmsLogEntry> {
    const log: SmsLogEntry = {
      ...entry,
      id: `SMS-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      sentAt: entry.sentAt || Date.now(),
      gateway: entry.gateway || 'simulated'
    };

    const state = await this.ensureLoaded();
    state.smsLogs = [log, ...(state.smsLogs || [])];
    await cloudStore.saveState(state);

    this.broadcast('sms:logged', log);
    this.broadcast('sync', { type: 'sms_logged', smsLog: log });

    return log;
  }

  public async sendOfflineSmsAlert(
    recipientPhone: string,
    recipientName: string,
    message: string,
    type: SmsLogEntry['type'] = 'job_alert'
  ): Promise<SmsLogEntry> {
    return await this.logSmsAlert({
      recipientPhone,
      recipientName,
      message,
      type,
      status: 'delivered'
    });
  }

  // ==========================================
  // MEDIA STUDIO ASSETS
  // ==========================================
  public async getMediaConfig(): Promise<any> {
    const state = await this.ensureLoaded();
    return state.mediaConfig || { showcase: null, featuredVideo: null };
  }

  public async updateMediaConfig(config: any): Promise<any> {
    const state = await this.ensureLoaded();
    state.mediaConfig = { ...state.mediaConfig, ...config };
    await cloudStore.saveState(state);

    this.broadcast('showcase:updated', state.mediaConfig);
    this.broadcast('sync', { type: 'media_updated', mediaConfig: state.mediaConfig });

    return state.mediaConfig;
  }

  // ==========================================
  // 9. ADMIN SYSTEM RESET / WIPE TEST DATA
  // ==========================================
  public async resetSystemTestData(): Promise<{
    success: boolean;
    bookingsCleared: number;
    payoutsCleared: number;
    messagesCleared: number;
    smsCleared: number;
    preservedTechnicians: number;
    preservedCustomers: number;
  }> {
    const state = await this.ensureLoaded();
    const bookingsCount = (state.bookings || []).length;
    const payoutsCount = (state.payoutLedger || []).length;
    const messagesCount = (state.messages || []).length;
    const smsCount = (state.smsLogs || []).length;

    // 1. Truncate test bookings, payouts, messages, offline receipts, adjustments, and SMS logs
    state.bookings = [];
    state.payoutLedger = [];
    state.messages = [];
    state.smsLogs = [];
    state.zetupayTransactions = {};
    state.offlineReceipts = [];
    state.priceAdjustments = [];
    state.adminAuditLogs = [];

    // Reset customer booking stats to zero while strictly preserving their registered accounts & phone identities
    if (Array.isArray(state.customers)) {
      state.customers = state.customers.map((c: any) => ({
        ...c,
        totalBookings: 0
      }));
    }

    state.sqlInitialHydrated = true;
    state.updatedAt = Date.now();
    await cloudStore.saveState(state);

    // 2. Broadcast real-time SSE event to all connected devices immediately
    this.broadcast('system:reset', { timestamp: Date.now() });
    this.broadcast('sync', { type: 'system_reset', timestamp: Date.now() });

    return {
      success: true,
      bookingsCleared: bookingsCount,
      payoutsCleared: payoutsCount,
      messagesCleared: messagesCount,
      smsCleared: smsCount,
      preservedTechnicians: (state.technicians || []).length,
      preservedCustomers: (state.customers || []).length
    };
  }

  // ==========================================
  // 10. ZETUPAY TRANSACTION STATE & POST-PAYMENT HOOKS
  // ==========================================
  public async saveZetuPayTransaction(tx: {
    reference: string;
    type: 'pass' | 'repair' | 'technician_reg' | 'offline_receipt' | 'supplemental';
    status: 'pending' | 'processing' | 'paid' | 'failed';
    phone: string;
    amountKsh: number;
    role?: string;
    name?: string;
    bookingId?: string;
    offlineReceiptId?: string;
    adjustmentId?: string;
    paymentKey?: string;
    waveTransactionId?: string;
    transactionId?: string;
    checkoutRequestId?: string;
    idempotencyKey?: string;
    confirmationCode?: string;
    receiptNumber?: string;
    resultCode?: number | null;
    resultDesc?: string | null;
    activeUntil?: number;
    metadata?: Record<string, any>;
    createdAt?: number;
    paidAt?: number;
  }) {
    const state = await this.ensureLoaded(true);
    state.zetupayTransactions = state.zetupayTransactions || {};
    const existing = state.zetupayTransactions[tx.reference] || {};
    const record = {
      ...existing,
      ...tx,
      createdAt: existing.createdAt || tx.createdAt || Date.now()
    };
    state.zetupayTransactions[tx.reference] = record;
    await cloudStore.saveState(state);
    return record;
  }

  public async getZetuPayTransaction(reference: string, forceRefresh = true) {
    const state = await this.ensureLoaded(forceRefresh);
    const map = state.zetupayTransactions || {};
    if (map[reference]) return map[reference];
    const values = Object.values(map);
    return (
      values.find(
        (t: any) =>
          t.paymentKey === reference ||
          t.waveTransactionId === reference ||
          t.transactionId === reference ||
          t.checkoutRequestId === reference
      ) || null
    );
  }

  public async handleZetuPayPaymentConfirmed(reference: string, webhookPayload: any = {}) {
    const state = await this.ensureLoaded(true);
    state.zetupayTransactions = state.zetupayTransactions || {};

    const incomingWaveId = webhookPayload?.waveTransactionId ? String(webhookPayload.waveTransactionId) : undefined;
    const incomingPaymentKey = webhookPayload?.paymentKey ? String(webhookPayload.paymentKey) : undefined;
    const incomingCheckoutId = webhookPayload?.checkoutRequestId ? String(webhookPayload.checkoutRequestId) : undefined;

    let tx = state.zetupayTransactions[reference];
    const allTx = Object.values(state.zetupayTransactions);
    if (!tx) {
      tx = allTx.find((t: any) =>
        t.reference === reference ||
        (incomingWaveId && (t.waveTransactionId === incomingWaveId || t.transactionId === incomingWaveId)) ||
        (incomingPaymentKey && t.paymentKey === incomingPaymentKey) ||
        (incomingCheckoutId && t.checkoutRequestId === incomingCheckoutId) ||
        t.transactionId === reference ||
        (webhookPayload?.transaction_id && t.transactionId === String(webhookPayload.transaction_id))
      );
    }

    const effectiveRef = tx?.reference || reference;

    // Strict idempotency guard: prevent duplicate payment processing on retried webhooks or concurrent polling
    const duplicateWaveTx = incomingWaveId
      ? allTx.find((t: any) => t.status === 'paid' && t.waveTransactionId === incomingWaveId)
      : null;

    if (tx?.status === 'paid' || duplicateWaveTx) {
      const confirmedTx = tx?.status === 'paid' ? tx : duplicateWaveTx;
      const existingBooking =
        confirmedTx?.type === 'repair' || effectiveRef.startsWith('REPAIR-')
          ? (state.bookings || []).find(
              (b: any) =>
                (confirmedTx?.bookingId && b.id === confirmedTx.bookingId) ||
                b.zetupayReference === (confirmedTx?.reference || effectiveRef) ||
                `REPAIR-${b.id}` === effectiveRef ||
                effectiveRef.startsWith(`REPAIR-${b.id}-`)
            ) || null
          : null;

      return {
        tx: confirmedTx,
        booking: existingBooking,
        receiptNumber: confirmedTx?.receiptNumber || existingBooking?.receiptNumber || confirmedTx?.confirmationCode,
        confirmationCode: confirmedTx?.confirmationCode || existingBooking?.zetupayConfirmationCode || confirmedTx?.receiptNumber,
        activeUntil: confirmedTx?.activeUntil,
        alreadyProcessed: true
      };
    }

    const now = Date.now();
    const confirmationCode = String(
      webhookPayload?.receiptNumber ||
      webhookPayload?.mpesa_receipt ||
      webhookPayload?.receipt_number ||
      webhookPayload?.mpesa_code ||
      webhookPayload?.confirmation_code ||
      incomingWaveId ||
      webhookPayload?.transaction_id ||
      tx?.confirmationCode ||
      `ZETU${now.toString().slice(-6)}`
    );

    const amountKsh = Number(webhookPayload?.amount ?? webhookPayload?.gross ?? tx?.amountKsh ?? 0);
    const txType: 'pass' | 'repair' | 'technician_reg' | 'offline_receipt' | 'supplemental' =
      tx?.type ||
      (effectiveRef.startsWith('OFFLINE-')
        ? 'offline_receipt'
        : effectiveRef.startsWith('SUPP-')
          ? 'supplemental'
          : effectiveRef.startsWith('REPAIR-')
            ? 'repair'
            : effectiveRef.startsWith('TECH-MB-')
              ? 'technician_reg'
              : 'pass');

    let receiptNumber = tx?.receiptNumber || confirmationCode;
    let activeUntil = tx?.activeUntil;
    let updatedBooking: Booking | null = null;
    let updatedOfflineReceipt: OfflineReceiptRecord | null = null;

    if (txType === 'repair') {
      const bookingMatch = (state.bookings || []).find((b: any) =>
        (tx?.bookingId && b.id === tx.bookingId) ||
        b.zetupayReference === effectiveRef ||
        `REPAIR-${b.id}` === effectiveRef ||
        effectiveRef.startsWith(`REPAIR-${b.id}-`)
      );

      if (bookingMatch) {
        if (bookingMatch.paymentStatus !== 'paid') {
          const pricing = await this.getPricing();
          const total = amountKsh > 0 ? amountKsh : Number(bookingMatch.estimatedTotalKsh || 2500);
          const techRatio = (Number(pricing.technicianPayoutPercent ?? pricing.technicianSplitPercent ?? 85)) / 100;
          const platRatio = (Number(pricing.platformCommissionPercent ?? pricing.platformSplitPercent ?? 15)) / 100;
          const techShare = Math.round(total * techRatio);
          const platFee = Math.round(total * platRatio);
          const guaranteeExpiresAt = now + 30 * 24 * 60 * 60 * 1000;

          updatedBooking = await this.updateBooking(bookingMatch.id, {
            status: 'completed',
            paymentStatus: 'paid',
            paidAmountKsh: total,
            paidAt: now,
            receiptNumber: confirmationCode,
            paymentGateway: 'zetupay',
            paymentChannel: 'mpesa',
            zetupayReference: effectiveRef,
            zetupayConfirmationCode: confirmationCode,
            technicianPayoutKsh: techShare,
            platformCommissionKsh: platFee,
            guaranteeDays: 30,
            guaranteeExpiresAt
          });

          const existingLedger = (state.payoutLedger || []).some((p: any) => p.bookingId === bookingMatch.id);
          if (!existingLedger) {
            await this.recordPayout({
              bookingId: bookingMatch.id,
              technicianId: bookingMatch.technicianId || 'tech-1',
              technicianName: bookingMatch.technicianName || 'Assigned Lead Technician',
              technicianPhone: bookingMatch.technicianPhone || '+254711408365',
              customerName: bookingMatch.customerName || 'Valued Customer',
              customerPhone: bookingMatch.customerPhone || '+254700000000',
              totalAmountKsh: total,
              platformFee15Ksh: platFee,
              technicianShare85Ksh: techShare,
              payoutStatus: 'completed',
              payoutChannel: 'zetupay',
              disbursedAt: now,
              itemSummary: (bookingMatch.items && bookingMatch.items.length > 0)
                ? bookingMatch.items.map((i: any) => `${i.itemName} (${i.brand})`).join(', ')
                : 'Appliance Repair Service',
              transactionReference: confirmationCode
            });
          }
        } else {
          updatedBooking = bookingMatch;
          receiptNumber = bookingMatch.receiptNumber || confirmationCode;
        }
      }
    } else if (txType === 'pass') {
      // Preserve existing 24-hour timed access pass expiration logic
      const PASS_DURATION_MS = 24 * 60 * 60 * 1000;
      activeUntil = tx?.activeUntil || (now + PASS_DURATION_MS);
      const role = (tx?.role === 'technician' ? 'technician' : 'customer') as 'customer' | 'technician';
      const phone = tx?.phone || webhookPayload?.phoneNumber || webhookPayload?.phone || '';
      const name = tx?.name || (role === 'customer' ? 'Customer' : 'Technician');
      const paidAmt = amountKsh || 50;

      if (phone) {
        await this.addOrUpdateLoggedInUser({
          id: `LOG-${effectiveRef.slice(-6)}`,
          role,
          name,
          phone,
          loggedInAt: now,
          activeUntil,
          transactionId: confirmationCode,
          paymentChannel: 'mpesa',
          amountPaidKsh: paidAmt,
          location: 'Kenya (Countrywide)',
          isActive: true,
          isVisible: true
        });

        if (role === 'customer') {
          await this.addOrUpdateCustomer({
            id: `CUST-${Math.floor(1000 + Math.random() * 9000)}`,
            name,
            phone,
            estate: 'Nairobi / Countrywide',
            registeredAt: now,
            totalBookings: 1,
            lastLoginAt: now,
            activeUntil,
            isActivePass: true,
            isVisible: true,
            isBlocked: false
          });
        }
      }
    } else if (txType === 'technician_reg') {
      // Preserve existing 30-day technician membership expiry logic
      const MEMBERSHIP_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
      activeUntil = tx?.activeUntil || (now + MEMBERSHIP_DURATION_MS);
      const techData = tx?.metadata?.technicianData;
      if (techData) {
        await this.addOrUpdateTechnician({
          ...techData,
          isMonthlyMember: true,
          isVisibleToCustomers: true,
          isBlocked: false,
          isOnline: true,
          approval_status: 'approved',
          pass_status: 'active',
          pass_start_date: now,
          pass_expiry_date: activeUntil,
          memberExpiresAt: activeUntil,
          membership_type: 'monthly',
          registeredAt: techData.registeredAt || now
        });
      }
      if (tx?.phone) {
        await this.addOrUpdateLoggedInUser({
          id: `LOG-${effectiveRef.slice(-6)}`,
          role: 'technician',
          name: tx?.name || techData?.name || 'Technician',
          phone: tx.phone,
          loggedInAt: now,
          activeUntil,
          transactionId: confirmationCode,
          paymentChannel: 'mpesa',
          amountPaidKsh: amountKsh || 200,
          location: techData?.estate || 'Kenya (Countrywide)',
          isActive: true,
          isVisible: true
        });
      }
    } else if (txType === 'offline_receipt') {
      const fresh = await this.ensureLoaded(true);
      const list: OfflineReceiptRecord[] = Array.isArray(fresh.offlineReceipts) ? fresh.offlineReceipts : [];
      const matchIndex = list.findIndex((r) =>
        (tx?.offlineReceiptId && r.id === tx.offlineReceiptId) ||
        r.paymentReference === effectiveRef ||
        r.receiptNumber === effectiveRef ||
        (incomingWaveId && r.waveTransactionId === incomingWaveId) ||
        (incomingPaymentKey && r.paymentKey === incomingPaymentKey) ||
        (incomingCheckoutId && r.checkoutRequestId === incomingCheckoutId)
      );

      if (matchIndex >= 0) {
        const existingRec = list[matchIndex];
        receiptNumber = existingRec.receiptNumber;
        if (existingRec.paymentStatus !== 'paid') {
          const paidRec: OfflineReceiptRecord = {
            ...existingRec,
            paymentStatus: 'paid',
            paymentReference: existingRec.paymentReference || effectiveRef,
            paymentKey: incomingPaymentKey || tx?.paymentKey || existingRec.paymentKey,
            waveTransactionId: incomingWaveId || tx?.waveTransactionId || existingRec.waveTransactionId,
            checkoutRequestId: incomingCheckoutId || tx?.checkoutRequestId || existingRec.checkoutRequestId,
            transactionReference: confirmationCode,
            paidAt: now,
            lastError: undefined,
            updatedAt: now
          };
          list[matchIndex] = paidRec;
          fresh.offlineReceipts = list;
          await cloudStore.saveState(fresh);
          updatedOfflineReceipt = paidRec;

          await this.recordAuditLog({
            action: 'offline_payment_confirmed',
            entityType: 'offline_receipt',
            entityId: paidRec.id,
            actorName: 'ZetuPay M-Pesa Gateway',
            actorRole: 'system',
            summary: `Confirmed M-Pesa payment of Ksh. ${paidRec.totalAmountKsh.toLocaleString()} for offline receipt ${paidRec.receiptNumber} (Ref: ${confirmationCode}).`,
            details: {
              receiptNumber: paidRec.receiptNumber,
              amountKsh: paidRec.totalAmountKsh,
              transactionReference: confirmationCode,
              customerPhone: paidRec.customerPhone
            }
          });

          if (paidRec.customerPhone) {
            await this.sendOfflineSmsAlert(
              paidRec.customerPhone,
              paidRec.customerName,
              `Payment of Ksh. ${paidRec.totalAmountKsh.toLocaleString()} confirmed via M-Pesa (${confirmationCode}). Receipt ${paidRec.receiptNumber}: ${BUSINESS_WEBSITE}/?receipt=${encodeURIComponent(paidRec.receiptNumber)}&token=${paidRec.accessToken}`,
              'payout_alert'
            );
          }

          this.broadcast('offline_receipt:paid', paidRec);
          this.broadcast('sync', { type: 'offline_receipt_paid', offlineReceipt: paidRec });
        } else {
          updatedOfflineReceipt = existingRec;
        }
      }
    } else if (txType === 'supplemental') {
      const fresh = await this.ensureLoaded(true);
      const bookingsList: Booking[] = Array.isArray(fresh.bookings) ? fresh.bookings : [];
      const bIndex = bookingsList.findIndex((b) =>
        (tx?.bookingId && b.id === tx.bookingId) ||
        (b.priceAdjustments || []).some((adj) => adj.supplementalReference === effectiveRef)
      );

      if (bIndex >= 0) {
        const targetBooking = bookingsList[bIndex];
        const nextAdjustments = (targetBooking.priceAdjustments || []).map((adj) => {
          if (
            adj.supplementalReference === effectiveRef ||
            (tx?.adjustmentId && adj.id === tx.adjustmentId)
          ) {
            return {
              ...adj,
              supplementalPaymentStatus: 'paid' as const,
              supplementalReceiptNumber: confirmationCode,
              supplementalTransactionId: incomingWaveId || confirmationCode,
              supplementalPaidAt: now,
              supplementalLastError: undefined
            };
          }
          return adj;
        });

        const updatedB: Booking = {
          ...targetBooking,
          priceAdjustments: nextAdjustments
        };
        bookingsList[bIndex] = updatedB;
        fresh.bookings = bookingsList;

        fresh.priceAdjustments = (fresh.priceAdjustments || []).map((adj: PriceAdjustmentRecord) =>
          adj.supplementalReference === effectiveRef || (tx?.adjustmentId && adj.id === tx.adjustmentId)
            ? {
                ...adj,
                supplementalPaymentStatus: 'paid',
                supplementalReceiptNumber: confirmationCode,
                supplementalTransactionId: incomingWaveId || confirmationCode,
                supplementalPaidAt: now,
                supplementalLastError: undefined
              }
            : adj
        );

        await cloudStore.saveState(fresh);
        updatedBooking = updatedB;

        await this.recordAuditLog({
          action: 'supplemental_payment_confirmed',
          entityType: 'booking',
          entityId: updatedB.id,
          actorName: 'ZetuPay M-Pesa Gateway',
          actorRole: 'system',
          summary: `Confirmed post-payment additional charge of Ksh. ${amountKsh.toLocaleString()} for Job #${updatedB.id} (M-Pesa Ref: ${confirmationCode}).`,
          details: {
            bookingId: updatedB.id,
            supplementalReference: effectiveRef,
            transactionReference: confirmationCode,
            amountKsh
          }
        });

        this.broadcast('booking:updated', updatedB);
        this.broadcast('sync', { type: 'supplemental_paid', booking: updatedB });
      }
    }

    const latestState = await this.ensureLoaded(true);
    latestState.zetupayTransactions = latestState.zetupayTransactions || {};
    latestState.zetupayTransactions[effectiveRef] = {
      ...(tx || {
        reference: effectiveRef,
        type: txType,
        phone: webhookPayload?.phoneNumber || webhookPayload?.phone || '',
        amountKsh
      }),
      reference: effectiveRef,
      type: txType,
      status: 'paid',
      paidAt: now,
      waveTransactionId: incomingWaveId || tx?.waveTransactionId,
      paymentKey: incomingPaymentKey || tx?.paymentKey,
      checkoutRequestId: incomingCheckoutId || tx?.checkoutRequestId,
      confirmationCode,
      receiptNumber,
      activeUntil
    };
    await cloudStore.saveState(latestState);

    this.broadcast('zetupay:paid', {
      reference: effectiveRef,
      type: txType,
      confirmationCode,
      receiptNumber,
      activeUntil,
      booking: updatedBooking,
      offlineReceipt: updatedOfflineReceipt
    });

    return {
      tx: latestState.zetupayTransactions[effectiveRef],
      booking: updatedBooking,
      offlineReceipt: updatedOfflineReceipt,
      receiptNumber,
      confirmationCode,
      activeUntil,
      alreadyProcessed: false
    };
  }

  // ==========================================
  // 11. ADMIN AUDIT TRAIL, PRICE ADJUSTMENTS & OFFLINE RECEIPTS
  // ==========================================
  private generateUniqueReceiptNumber(prefix: 'HBR' | 'HBR-OFF', state: AppDatabaseState): string {
    const now = new Date();
    const yymmdd = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const existingNumbers = new Set<string>();

    (state.offlineReceipts || []).forEach((r: OfflineReceiptRecord) => {
      if (r?.receiptNumber) existingNumbers.add(r.receiptNumber.toUpperCase());
    });
    (state.bookings || []).forEach((b: Booking) => {
      if (b?.receiptNumber) existingNumbers.add(b.receiptNumber.toUpperCase());
      if (b?.uniqueReceiptNumber) existingNumbers.add(b.uniqueReceiptNumber.toUpperCase());
    });

    for (let attempt = 0; attempt < 25; attempt++) {
      const rand = Math.floor(10000 + Math.random() * 89999);
      const candidate = `${prefix}-${yymmdd}-${rand}`;
      if (!existingNumbers.has(candidate.toUpperCase())) {
        return candidate;
      }
    }
    return `${prefix}-${yymmdd}-${Date.now().toString().slice(-6)}`;
  }

  public async recordAuditLog(entry: Omit<AdminAuditLogEntry, 'id' | 'createdAt'>): Promise<AdminAuditLogEntry> {
    const state = await this.ensureLoaded(true);
    const fullEntry: AdminAuditLogEntry = {
      ...entry,
      id: `AUD-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
      createdAt: Date.now()
    };
    state.adminAuditLogs = [fullEntry, ...(state.adminAuditLogs || [])].slice(0, 500);
    await cloudStore.saveState(state);
    this.broadcast('audit:logged', fullEntry);
    return fullEntry;
  }

  public async getAuditLogs(): Promise<AdminAuditLogEntry[]> {
    const state = await this.ensureLoaded(false);
    return [...(state.adminAuditLogs || [])].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  public async adjustBookingPrice(params: {
    bookingId: string;
    newPriceKsh?: number;
    additionalChargesKsh?: number;
    discountKsh?: number;
    reason: string;
    adjustedBy: string;
    adjustmentMode?: 'revision' | 'additional_charge' | 'refund';
    notifyChannels?: ('website' | 'whatsapp' | 'sms')[];
  }): Promise<{
    success: boolean;
    error?: string;
    statusCode?: number;
    booking?: Booking;
    adjustment?: PriceAdjustmentRecord;
    whatsappShareText?: string;
  }> {
    const cleanReason = String(params.reason || '').trim();
    if (!cleanReason) {
      return {
        success: false,
        statusCode: 400,
        error: 'A clear reason for adjusting the price is required (e.g. additional labour, spare parts, discount).'
      };
    }

    const state = await this.ensureLoaded(true);
    const bookings = Array.isArray(state.bookings) ? state.bookings : [];
    const idx = bookings.findIndex((b: Booking) => b.id === params.bookingId);
    if (idx < 0) {
      return { success: false, statusCode: 404, error: 'Booking not found' };
    }

    const booking = bookings[idx];
    const now = Date.now();
    const channels = params.notifyChannels && params.notifyChannels.length > 0
      ? params.notifyChannels
      : (['website', 'sms'] as ('website' | 'whatsapp' | 'sms')[]);

    if (booking.paymentStatus === 'paid') {
      // Strictly forbid silently overwriting an already-paid booking total
      const mode = params.adjustmentMode;
      if (mode !== 'additional_charge' && mode !== 'refund') {
        return {
          success: false,
          statusCode: 409,
          error: 'This booking is already PAID. Original paid amount cannot be silently overwritten. Select "Additional Charge" or "Refund" to record a separate adjustment transaction.'
        };
      }

      const paidBase = Number(booking.paidAmountKsh || booking.estimatedTotalKsh || 0);
      const deltaAmount = Math.round(Number(params.additionalChargesKsh ?? params.newPriceKsh ?? 0));

      if (!Number.isFinite(deltaAmount) || deltaAmount < 1) {
        return {
          success: false,
          statusCode: 400,
          error: `Please enter a valid positive KES amount for the ${mode === 'refund' ? 'refund' : 'additional charge'}.`
        };
      }

      if (mode === 'refund' && deltaAmount > paidBase) {
        return {
          success: false,
          statusCode: 400,
          error: `Refund amount (Ksh. ${deltaAmount}) cannot exceed the paid amount (Ksh. ${paidBase}).`
        };
      }

      const adjId = `ADJ-${now}-${Math.floor(100 + Math.random() * 899)}`;
      const suppRef = mode === 'additional_charge'
        ? sanitizeZetuPayReference(`SUPP-${booking.id}-${now.toString().slice(-5)}`)
        : undefined;
      const refundRef = mode === 'refund'
        ? `REF-${booking.id}-${now.toString().slice(-5)}`
        : undefined;

      const adjustment: PriceAdjustmentRecord = {
        id: adjId,
        bookingId: booking.id,
        originalPriceKsh: paidBase,
        additionalChargesKsh: mode === 'additional_charge' ? deltaAmount : 0,
        discountKsh: mode === 'refund' ? deltaAmount : 0,
        revisedPriceKsh: mode === 'additional_charge' ? paidBase + deltaAmount : Math.max(0, paidBase - deltaAmount),
        adjustmentType: mode,
        reason: cleanReason,
        adjustedBy: params.adjustedBy || 'Administrator',
        adjustedAt: now,
        notificationSentVia: channels,
        supplementalReference: suppRef,
        supplementalPaymentStatus: mode === 'additional_charge' ? 'unpaid' : undefined,
        refundStatus: mode === 'refund' ? 'recorded' : undefined,
        refundReference: refundRef
      };

      const updatedBooking: Booking = {
        ...booking,
        priceAdjustments: [adjustment, ...(booking.priceAdjustments || [])]
      };
      bookings[idx] = updatedBooking;
      state.bookings = bookings;
      state.priceAdjustments = [adjustment, ...(state.priceAdjustments || [])];
      await cloudStore.saveState(state);

      await this.recordAuditLog({
        action: mode === 'additional_charge' ? 'supplemental_charge_created' : 'refund_recorded',
        entityType: 'booking',
        entityId: booking.id,
        actorName: params.adjustedBy || 'Administrator',
        actorRole: 'admin',
        summary:
          mode === 'additional_charge'
            ? `Added post-payment additional charge of Ksh. ${deltaAmount.toLocaleString()} on Job #${booking.id} (${cleanReason}).`
            : `Recorded refund adjustment of Ksh. ${deltaAmount.toLocaleString()} on Job #${booking.id} (${cleanReason}).`,
        details: { adjustment }
      });

      const noticeMsg =
        mode === 'additional_charge'
          ? `HBElectronics Update for Job #${booking.id}: An additional charge of Ksh. ${deltaAmount.toLocaleString()} has been recorded (${cleanReason}). Original payment of Ksh. ${paidBase.toLocaleString()} remains intact.`
          : `HBElectronics Update for Job #${booking.id}: A refund adjustment of Ksh. ${deltaAmount.toLocaleString()} (${refundRef}) has been logged (${cleanReason}).`;

      if (channels.includes('sms') && booking.customerPhone) {
        await this.sendOfflineSmsAlert(booking.customerPhone, booking.customerName, noticeMsg, 'job_alert');
      }

      this.broadcast('booking:updated', updatedBooking);
      this.broadcast('sync', { type: 'booking_updated', booking: updatedBooking });

      return {
        success: true,
        booking: updatedBooking,
        adjustment,
        whatsappShareText: noticeMsg
      };
    }

    // UNPAID BOOKING: Pre-payment price revision
    const originalPrice = Number(booking.originalEstimatedTotalKsh ?? booking.estimatedTotalKsh ?? 0);
    const additionalCharges = Math.max(0, Math.round(Number(params.additionalChargesKsh || 0)));
    const discount = Math.max(0, Math.round(Number(params.discountKsh || 0)));

    let revisedPrice =
      params.newPriceKsh !== undefined && params.newPriceKsh !== null && Number.isFinite(Number(params.newPriceKsh))
        ? Math.round(Number(params.newPriceKsh))
        : Math.round(originalPrice + additionalCharges - discount);

    if (!Number.isFinite(revisedPrice) || revisedPrice < 1 || revisedPrice > 250000) {
      return {
        success: false,
        statusCode: 400,
        error: 'Revised price must be between KES 1 and KES 250,000.'
      };
    }

    const effectiveAdditional = params.additionalChargesKsh !== undefined
      ? additionalCharges
      : Math.max(0, revisedPrice - originalPrice);
    const effectiveDiscount = params.discountKsh !== undefined
      ? discount
      : Math.max(0, originalPrice - revisedPrice);

    const uniqueReceiptNumber =
      booking.uniqueReceiptNumber || booking.receiptNumber || this.generateUniqueReceiptNumber('HBR', state);
    const receiptAccessToken = booking.receiptAccessToken || createReceiptShareToken(uniqueReceiptNumber);

    const adjustment: PriceAdjustmentRecord = {
      id: `ADJ-${now}-${Math.floor(100 + Math.random() * 899)}`,
      bookingId: booking.id,
      originalPriceKsh: originalPrice,
      additionalChargesKsh: effectiveAdditional,
      discountKsh: effectiveDiscount,
      revisedPriceKsh: revisedPrice,
      adjustmentType: 'pre_payment_revision',
      reason: cleanReason,
      adjustedBy: params.adjustedBy || 'Administrator',
      adjustedAt: now,
      notificationSentVia: channels
    };

    const updatedBooking: Booking = {
      ...booking,
      originalEstimatedTotalKsh: originalPrice,
      estimatedTotalKsh: revisedPrice,
      additionalChargesKsh: effectiveAdditional,
      discountKsh: effectiveDiscount,
      priceAdjustmentReason: cleanReason,
      priceAdjustedAt: now,
      priceAdjustedBy: params.adjustedBy || 'Administrator',
      uniqueReceiptNumber,
      receiptAccessToken,
      priceAdjustments: [adjustment, ...(booking.priceAdjustments || [])]
    };

    bookings[idx] = updatedBooking;
    state.bookings = bookings;
    state.priceAdjustments = [adjustment, ...(state.priceAdjustments || [])];
    await cloudStore.saveState(state);

    await this.recordAuditLog({
      action: 'price_adjusted',
      entityType: 'booking',
      entityId: booking.id,
      actorName: params.adjustedBy || 'Administrator',
      actorRole: 'admin',
      summary: `Revised Job #${booking.id} price from Ksh. ${originalPrice.toLocaleString()} to Ksh. ${revisedPrice.toLocaleString()} (${cleanReason}).`,
      details: { adjustment }
    });

    const noticeMsg = `HBElectronics Price Update for Job #${booking.id}: Original quote Ksh. ${originalPrice.toLocaleString()}, Revised Final Payable Amount: Ksh. ${revisedPrice.toLocaleString()}. Reason: ${cleanReason}. View receipt/pay: ${BUSINESS_WEBSITE}/?receipt=${encodeURIComponent(uniqueReceiptNumber)}&token=${receiptAccessToken}`;

    if (channels.includes('sms') && booking.customerPhone) {
      await this.sendOfflineSmsAlert(booking.customerPhone, booking.customerName, noticeMsg, 'job_alert');
    }

    this.broadcast('booking:updated', updatedBooking);
    this.broadcast('sync', { type: 'booking_updated', booking: updatedBooking });

    return {
      success: true,
      booking: updatedBooking,
      adjustment,
      whatsappShareText: noticeMsg
    };
  }

  public async getPriceAdjustments(): Promise<PriceAdjustmentRecord[]> {
    const state = await this.ensureLoaded(false);
    return [...(state.priceAdjustments || [])].sort((a, b) => (b.adjustedAt || 0) - (a.adjustedAt || 0));
  }

  // ==========================================
  // 12. OFFLINE TECHNICIAN JOBS & RECEIPTS
  // ==========================================
  public async getOfflineReceipts(): Promise<OfflineReceiptRecord[]> {
    const state = await this.ensureLoaded(false);
    return [...(state.offlineReceipts || [])].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  public async getOfflineReceiptById(idOrReceiptNumber: string): Promise<OfflineReceiptRecord | null> {
    const state = await this.ensureLoaded(false);
    const key = String(idOrReceiptNumber || '').trim().toUpperCase();
    return (
      (state.offlineReceipts || []).find(
        (r: OfflineReceiptRecord) =>
          r.id.toUpperCase() === key ||
          r.receiptNumber.toUpperCase() === key ||
          (r.paymentReference && r.paymentReference.toUpperCase() === key)
      ) || null
    );
  }

  public async createOfflineReceipt(params: {
    customerName: string;
    customerPhone: string;
    customerLocation: string;
    applianceName: string;
    repairDescription: string;
    technicianName: string;
    technicianPhone: string;
    labourChargeKsh: number;
    partsChargeKsh: number;
    additionalChargeKsh: number;
    discountKsh?: number;
    createdBy: string;
  }): Promise<OfflineReceiptRecord> {
    const state = await this.ensureLoaded(true);
    const now = Date.now();
    const labour = Math.max(0, Math.round(Number(params.labourChargeKsh || 0)));
    const parts = Math.max(0, Math.round(Number(params.partsChargeKsh || 0)));
    const additional = Math.max(0, Math.round(Number(params.additionalChargeKsh || 0)));
    const discount = Math.max(0, Math.round(Number(params.discountKsh || 0)));
    const totalAmountKsh = Math.max(1, labour + parts + additional - discount);

    const receiptNumber = this.generateUniqueReceiptNumber('HBR-OFF', state);
    const accessToken = createReceiptShareToken(receiptNumber);
    const id = `OFF-${now}-${Math.floor(100 + Math.random() * 899)}`;

    const record: OfflineReceiptRecord = {
      id,
      receiptNumber,
      accessToken,
      customerName: params.customerName.trim(),
      customerPhone: params.customerPhone.trim(),
      customerLocation: params.customerLocation.trim(),
      applianceName: params.applianceName.trim(),
      repairDescription: params.repairDescription.trim(),
      technicianName: params.technicianName.trim(),
      technicianPhone: params.technicianPhone.trim(),
      labourChargeKsh: labour,
      partsChargeKsh: parts,
      additionalChargeKsh: additional,
      discountKsh: discount,
      totalAmountKsh,
      paymentMethod: 'mpesa',
      paymentStatus: 'unpaid',
      createdBy: params.createdBy || 'Administrator',
      createdAt: now,
      updatedAt: now
    };

    state.offlineReceipts = [record, ...(state.offlineReceipts || [])];
    await cloudStore.saveState(state);

    await this.recordAuditLog({
      action: 'offline_receipt_created',
      entityType: 'offline_receipt',
      entityId: record.id,
      actorName: record.createdBy,
      actorRole: 'admin',
      summary: `Created offline technician receipt ${record.receiptNumber} for ${record.customerName} (Tech: ${record.technicianName}) totaling Ksh. ${record.totalAmountKsh.toLocaleString()}.`,
      details: {
        receiptNumber: record.receiptNumber,
        totalAmountKsh: record.totalAmountKsh,
        customerPhone: record.customerPhone,
        technicianName: record.technicianName
      }
    });

    this.broadcast('offline_receipt:created', record);
    this.broadcast('sync', { type: 'offline_receipt_created', offlineReceipt: record });

    return record;
  }

  public async updateOfflineReceipt(id: string, updates: Partial<OfflineReceiptRecord>): Promise<OfflineReceiptRecord | null> {
    const state = await this.ensureLoaded(true);
    const list: OfflineReceiptRecord[] = Array.isArray(state.offlineReceipts) ? state.offlineReceipts : [];
    const idx = list.findIndex((r) => r.id === id);
    if (idx < 0) return null;

    const current = list[idx];
    const updated: OfflineReceiptRecord = {
      ...current,
      ...updates,
      updatedAt: Date.now()
    };
    list[idx] = updated;
    state.offlineReceipts = list;
    await cloudStore.saveState(state);

    this.broadcast('offline_receipt:updated', updated);
    this.broadcast('sync', { type: 'offline_receipt_updated', offlineReceipt: updated });

    return updated;
  }

  public async markOfflineReceiptFailed(
    referenceOrId: string,
    errorMessage: string,
    resultCode?: number | null,
    outcomeStatus: 'failed' | 'cancelled' = 'failed',
    extraIds?: { paymentKey?: string; waveTransactionId?: string; checkoutRequestId?: string }
  ): Promise<OfflineReceiptRecord | null> {
    const state = await this.ensureLoaded(true);
    const list: OfflineReceiptRecord[] = Array.isArray(state.offlineReceipts) ? state.offlineReceipts : [];
    const key = String(referenceOrId || '').trim();
    const idx = list.findIndex(
      (r) =>
        r.id === key ||
        r.paymentReference === key ||
        r.receiptNumber === key ||
        (extraIds?.paymentKey && r.paymentKey === extraIds.paymentKey) ||
        (extraIds?.waveTransactionId && r.waveTransactionId === extraIds.waveTransactionId) ||
        (extraIds?.checkoutRequestId && r.checkoutRequestId === extraIds.checkoutRequestId) ||
        r.paymentKey === key ||
        r.waveTransactionId === key ||
        r.checkoutRequestId === key
    );
    if (idx < 0) return null;

    const current = list[idx];
    if (current.paymentStatus === 'paid') return current;

    const resolvedStatus: 'failed' | 'cancelled' =
      outcomeStatus === 'cancelled' || resultCode === 1032 ? 'cancelled' : 'failed';

    const updated: OfflineReceiptRecord = {
      ...current,
      paymentStatus: resolvedStatus,
      lastError: errorMessage,
      updatedAt: Date.now()
    };
    list[idx] = updated;
    state.offlineReceipts = list;
    await cloudStore.saveState(state);

    await this.recordAuditLog({
      action: resolvedStatus === 'cancelled' ? 'offline_payment_cancelled' : 'offline_payment_failed',
      entityType: 'offline_receipt',
      entityId: updated.id,
      actorName: 'ZetuPay M-Pesa Gateway',
      actorRole: 'system',
      summary:
        resolvedStatus === 'cancelled'
          ? `Customer cancelled offline M-Pesa prompt for ${updated.receiptNumber}: ${errorMessage}`
          : `Offline M-Pesa prompt failed for ${updated.receiptNumber}: ${errorMessage}`,
      details: { resultCode, status: resolvedStatus, paymentReference: updated.paymentReference }
    });

    this.broadcast('offline_receipt:updated', updated);
    this.broadcast('sync', { type: 'offline_receipt_updated', offlineReceipt: updated });
    return updated;
  }

  public async buildUnifiedReceipts(): Promise<UnifiedReceiptData[]> {
    const state = await this.ensureLoaded(false);
    const list: UnifiedReceiptData[] = [];

    // 1. Offline Technician Receipts
    for (const r of (state.offlineReceipts || []) as OfflineReceiptRecord[]) {
      const token = r.accessToken || createReceiptShareToken(r.receiptNumber);
      list.push({
        id: r.id,
        source: 'offline_technician',
        receiptNumber: r.receiptNumber,
        accessToken: token,
        shareUrl: `${BUSINESS_WEBSITE}/?receipt=${encodeURIComponent(r.receiptNumber)}&token=${token}`,
        createdAt: r.createdAt,
        paidAt: r.paidAt,
        customerName: r.customerName,
        customerPhone: r.customerPhone,
        customerLocation: r.customerLocation,
        technicianName: r.technicianName,
        technicianPhone: r.technicianPhone,
        applianceName: r.applianceName,
        repairDescription: r.repairDescription,
        labourChargeKsh: r.labourChargeKsh,
        partsChargeKsh: r.partsChargeKsh,
        additionalChargeKsh: r.additionalChargeKsh,
        discountKsh: r.discountKsh,
        totalAmountKsh: r.totalAmountKsh,
        paymentMethod: 'M-Pesa STK Push (ZetuPay)',
        paymentStatus: r.paymentStatus || 'unpaid',
        transactionReference: r.transactionReference,
        paymentReference: r.paymentReference
      });
    }

    // 2. Platform Bookings (plus any post-payment supplemental records)
    for (const b of (state.bookings || []) as Booking[]) {
      const receiptNo = b.uniqueReceiptNumber || b.receiptNumber || `HBR-${b.id}`;
      const token = b.receiptAccessToken || createReceiptShareToken(receiptNo);
      const applianceSummary =
        (b.items && b.items.length > 0)
          ? b.items.map((i) => `${i.itemName}${i.brand ? ` (${i.brand})` : ''}`).join(', ')
          : 'Appliance Repair & Diagnostic Service';
      const issueSummary =
        (b.items && b.items.length > 0)
          ? b.items.map((i) => `${i.itemName}: ${(i.selectedIssues || []).join(', ') || 'General repair'}`).join(' | ')
          : b.notes || 'Doorstep field diagnostic & repair service';

      const totalKsh = Number(b.paidAmountKsh || b.estimatedTotalKsh || 0);
      list.push({
        id: b.id,
        source: 'platform_booking',
        receiptNumber: receiptNo,
        accessToken: token,
        shareUrl: `${BUSINESS_WEBSITE}/?receipt=${encodeURIComponent(receiptNo)}&token=${token}`,
        createdAt: b.createdAt,
        paidAt: b.paidAt,
        customerName: b.customerName,
        customerPhone: b.customerPhone,
        customerLocation: `${b.estate}${b.addressDetails ? ` (${b.addressDetails})` : ''}`,
        technicianName: b.technicianName || 'Assigned Technician',
        technicianPhone: b.technicianPhone || '+254 711 408 365',
        applianceName: applianceSummary,
        repairDescription: issueSummary,
        originalPriceKsh: b.originalEstimatedTotalKsh,
        additionalChargeKsh: b.additionalChargesKsh,
        discountKsh: b.discountKsh,
        priceAdjustmentReason: b.priceAdjustmentReason,
        totalAmountKsh: totalKsh,
        paymentMethod: 'M-Pesa STK Push (ZetuPay)',
        paymentStatus:
          b.paymentStatus === 'paid'
            ? 'paid'
            : b.stkPushInitiated
              ? 'pending'
              : 'unpaid',
        transactionReference: b.zetupayConfirmationCode || (b.paymentStatus === 'paid' ? b.receiptNumber : undefined),
        paymentReference: b.zetupayReference,
        guaranteeText:
          b.paymentStatus === 'paid'
            ? '30-Day Workmanship Warranty Active'
            : '30-Day Workmanship Warranty activates upon M-Pesa settlement',
        itemsSummary: (b.items || []).map((i) => ({
          name: i.itemName,
          brand: i.brand,
          issues: (i.selectedIssues || []).join(', '),
          quantity: i.quantity
        }))
      });

      // Supplemental additional-charge transactions on paid bookings
      for (const adj of b.priceAdjustments || []) {
        if (adj.adjustmentType === 'additional_charge') {
          const suppReceiptNo =
            adj.supplementalReceiptNumber || `HBR-SUPP-${adj.id.slice(-6)}`;
          const suppToken = createReceiptShareToken(suppReceiptNo);
          list.push({
            id: adj.id,
            source: 'supplemental_charge',
            receiptNumber: suppReceiptNo,
            accessToken: suppToken,
            shareUrl: `${BUSINESS_WEBSITE}/?receipt=${encodeURIComponent(suppReceiptNo)}&token=${suppToken}`,
            createdAt: adj.adjustedAt,
            paidAt: adj.supplementalPaidAt,
            customerName: b.customerName,
            customerPhone: b.customerPhone,
            customerLocation: `${b.estate}${b.addressDetails ? ` (${b.addressDetails})` : ''}`,
            technicianName: b.technicianName || 'Assigned Technician',
            technicianPhone: b.technicianPhone || '+254 711 408 365',
            applianceName: `${applianceSummary} (Additional Charge)`,
            repairDescription: `Post-payment adjustment for Job #${b.id}: ${adj.reason}`,
            additionalChargeKsh: adj.additionalChargesKsh,
            priceAdjustmentReason: adj.reason,
            totalAmountKsh: adj.additionalChargesKsh,
            paymentMethod: 'M-Pesa STK Push (ZetuPay)',
            paymentStatus: adj.supplementalPaymentStatus || 'unpaid',
            transactionReference: adj.supplementalTransactionId || adj.supplementalReceiptNumber,
            paymentReference: adj.supplementalReference
          });
        }
      }
    }

    return list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  public async getCustomerReceiptsByPhone(phone: string): Promise<UnifiedReceiptData[]> {
    if (!phone || !phone.trim()) return [];
    const all = await this.buildUnifiedReceipts();
    return all.filter((r) => phonesMatch(r.customerPhone, phone));
  }

  public async getPublicReceiptByNumber(receiptNumber: string): Promise<UnifiedReceiptData | null> {
    const clean = String(receiptNumber || '').trim().toUpperCase();
    if (!clean) return null;
    const all = await this.buildUnifiedReceipts();
    return (
      all.find(
        (r) =>
          r.receiptNumber.toUpperCase() === clean ||
          r.id.toUpperCase() === clean ||
          (r.paymentReference && r.paymentReference.toUpperCase() === clean)
      ) || null
    );
  }

  public async getPaymentHistory(): Promise<ZetuPayPaymentHistoryEntry[]> {
    const state = await this.ensureLoaded(false);
    const map = state.zetupayTransactions || {};
    return Object.values(map)
      .map((t: any) => ({
        reference: t.reference,
        type: t.type || 'pass',
        status: t.status || 'pending',
        phone: t.phone || '',
        amountKsh: Number(t.amountKsh || 0),
        name: t.name,
        bookingId: t.bookingId,
        offlineReceiptId: t.offlineReceiptId,
        receiptNumber: t.receiptNumber,
        confirmationCode: t.confirmationCode,
        paymentKey: t.paymentKey,
        waveTransactionId: t.waveTransactionId,
        transactionId: t.transactionId,
        checkoutRequestId: t.checkoutRequestId,
        resultCode: t.resultCode ?? null,
        resultDesc: t.resultDesc ?? null,
        createdAt: t.createdAt || Date.now(),
        paidAt: t.paidAt
      }))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  // ==========================================
  // 13. ADMIN PHONE BOOK & RECENT CALLS (NEON PERSISTENT)
  // ==========================================
  public async getAdminPhoneBook(): Promise<{ contacts: any[]; recentCalls: any[] }> {
    const state = await this.ensureLoaded(false);
    const contacts = Array.isArray(state.adminPhoneBook) ? state.adminPhoneBook : [];
    const recentCalls = Array.isArray(state.adminRecentCalls) ? state.adminRecentCalls : [];
    return {
      contacts: [...contacts].sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0)),
      recentCalls: [...recentCalls].sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0))
    };
  }

  public async upsertAdminPhoneBookContacts(
    entries: { name: string; phone: string; role?: string; location?: string; sourceLabel?: string }[]
  ): Promise<{ contacts: any[]; addedCount: number }> {
    const state = await this.ensureLoaded(true);
    let current: any[] = Array.isArray(state.adminPhoneBook) ? [...state.adminPhoneBook] : [];
    let addedCount = 0;
    const now = Date.now();

    for (const raw of entries) {
      const cleanPhone = String(raw?.phone || '').trim();
      const digits = cleanPhone.replace(/\D/g, '');
      if (digits.length < 7) continue;
      const key = digits.slice(-9);
      const cleanName = String(raw?.name || '').trim() || cleanPhone;
      const existingIdx = current.findIndex((c) => {
        const cDigits = String(c?.phone || '').replace(/\D/g, '').slice(-9);
        return cDigits === key;
      });

      const entry = {
        id: existingIdx >= 0 ? current[existingIdx].id : `PB-${now}-${addedCount}-${Math.floor(100 + Math.random() * 899)}`,
        name: cleanName,
        phone: cleanPhone,
        role: raw?.role || (existingIdx >= 0 ? current[existingIdx].role : 'contact') || 'contact',
        location: raw?.location?.trim() || (existingIdx >= 0 ? current[existingIdx].location : undefined),
        sourceLabel: raw?.sourceLabel || (existingIdx >= 0 ? current[existingIdx].sourceLabel : 'Admin Phone Book') || 'Admin Phone Book',
        lastUsedAt: now
      };

      if (existingIdx >= 0) {
        current[existingIdx] = entry;
      } else {
        current.unshift(entry);
        addedCount += 1;
      }
    }

    current = current.slice(0, 1000);
    state.adminPhoneBook = current;
    await cloudStore.saveState(state);
    this.broadcast('sync', { type: 'admin_phonebook_updated', count: current.length });
    return { contacts: current, addedCount };
  }

  public async deleteAdminPhoneBookContact(id: string): Promise<any[]> {
    const state = await this.ensureLoaded(true);
    const current: any[] = Array.isArray(state.adminPhoneBook) ? state.adminPhoneBook : [];
    const updated = current.filter((c) => c?.id !== id);
    state.adminPhoneBook = updated;
    await cloudStore.saveState(state);
    return updated;
  }

  public async recordAdminRecentCall(raw: {
    name: string;
    phone: string;
    role?: string;
    location?: string;
    sourceLabel?: string;
  }): Promise<any[]> {
    const cleanPhone = String(raw?.phone || '').trim();
    const digits = cleanPhone.replace(/\D/g, '');
    if (digits.length < 7) {
      const state = await this.ensureLoaded(false);
      return Array.isArray(state.adminRecentCalls) ? state.adminRecentCalls : [];
    }

    const state = await this.ensureLoaded(true);
    const current: any[] = Array.isArray(state.adminRecentCalls) ? state.adminRecentCalls : [];
    const key = digits.slice(-9);
    const filtered = current.filter((c) => String(c?.phone || '').replace(/\D/g, '').slice(-9) !== key);
    const now = Date.now();
    const entry = {
      id: `RC-${now}-${Math.floor(100 + Math.random() * 899)}`,
      name: String(raw?.name || '').trim() || cleanPhone,
      phone: cleanPhone,
      role: raw?.role || 'recent_call',
      location: raw?.location?.trim() || undefined,
      sourceLabel: raw?.sourceLabel || 'Recent Dial / Picked',
      lastUsedAt: now
    };
    const updated = [entry, ...filtered].slice(0, 100);
    state.adminRecentCalls = updated;
    await cloudStore.saveState(state);
    return updated;
  }
}

export const centralDb = new CentralDatabaseService();
