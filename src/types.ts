export const BUSINESS_NAME = 'HOME BASED ELECTRONICS, ELECTRICAL AND REFRIGERATION SERVICES';
export const BUSINESS_WEBSITE = 'https://hbelectronics.co.ke';
export const OFFICE_PHONE = '+254711408365';
export const OFFICE_PHONE_DISPLAY = '+254 711 408 365';
export const OPERATING_LOCATIONS = ['Countrywide (Kenya)', 'Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Eldoret'];
export const RECEIPT_THANK_YOU_STATEMENT =
  'Thank you for choosing HBElectronics. Your trusted local technician, just a click away!';

export type UserRole = 'customer' | 'technician' | 'admin';
export const ADMIN_PASSWORD = 'homebased254.';

export interface TechnicianProfile {
  name: string;
  phone: string;
  email: string;
  nationalIdOrPassport?: string; // Valid National ID or Passport Number
  location: string;
  yearsOfExperience: number;
  repairableItemIds: string[];
  portfolioPhotos?: string[]; // Uploaded testimony photos of past repair work
  isMonthlyMember: boolean;
  memberExpiresAt?: number;
  registeredAt?: number;
}

export interface SessionPass {
  role: UserRole;
  activeUntil: number; // timestamp
  paidAt: number; // timestamp
  transactionId: string;
  phone: string;
  name: string;
  active: boolean;
  technicianProfile?: TechnicianProfile;
  paymentGateway?: 'zetupay';
  zetupayReference?: string;
  zetupayConfirmationCode?: string;
  paymentChannel?: 'mpesa';
  amountPaidKsh?: number;
  amountPaidUsd?: number;
  isMonthlyMember?: boolean;
  memberExpiresAt?: number;
  is_direct_pass?: boolean;
  national_id?: string;
  is_approved?: boolean;
  approval_status?: 'pending' | 'approved' | 'rejected';
  adminToken?: string;
}

export const PAYMENT_CURRENCY = 'KES';
export const KES_PER_USD = 130;

export function kshToUsd(ksh: number): number {
  return Number((ksh / KES_PER_USD).toFixed(2));
}

export type RepairCategory = 'refrigeration' | 'electrical' | 'appliances' | 'pumps';

export interface RepairItem {
  id: string;
  name: string;
  category: RepairCategory;
  categoryLabel: string;
  description: string;
  commonIssues: string[];
  typicalBrands: string[];
  baseEstimatedCostKsh: number;
  popular?: boolean;
}

export interface SelectedRepairItem {
  itemId: string;
  itemName: string;
  category: RepairCategory;
  selectedIssues: string[];
  brand: string;
  quantity: number;
  urgency: 'normal' | 'emergency' | 'scheduled';
  notes: string;
}

export type PassStatus = 'active' | 'expired' | 'grace_period' | 'free_pass' | 'pending_approval';
export type MembershipType = 'free_trial' | 'monthly' | 'lifetime';

export function normalizePhone(phone: string): string {
  if (!phone) return '';
  return phone.replace(/[^0-9]/g, '');
}

export function phonesMatch(p1?: string, p2?: string): boolean {
  if (!p1 || !p2) return false;
  const n1 = normalizePhone(p1);
  const n2 = normalizePhone(p2);
  if (!n1 || !n2) return false;
  if (n1 === n2) return true;
  return n1.slice(-9) === n2.slice(-9);
}

export interface Technician {
  id: string;
  name: string;
  photoUrl: string;
  roleTitle: string;
  specialties: RepairCategory[];
  licenseType: string;
  licenseNumber: string;
  experienceYears: number;
  rating: number;
  reviewsCount: number;
  location: string;
  estate: string;
  distanceKm: number;
  etaMinutes: number;
  isOnline: boolean;
  inspectionFeeKsh: number;
  hourlyRateKsh: number;
  phone: string;
  tools: string[];
  badges: string[];
  recentJobs: string[];
  bio: string;
  portfolioPhotos?: string[]; // Testimony photos of completed repair projects
  isBlocked?: boolean;
  isMonthlyMember?: boolean; // Verified monthly membership (Ksh. 150)
  memberExpiresAt?: number;
  registeredAt?: number;
  isVisibleToCustomers?: boolean; // Admin can toggle active and visible to all customers
  repairableItemIds?: string[];
  nationalIdOrPassport?: string;
  pass_status?: PassStatus;
  pass_start_date?: number;
  pass_expiry_date?: number;
  membership_type?: MembershipType;
  is_free_pass?: boolean;
  is_direct_pass?: boolean;
  approval_status?: 'pending' | 'approved' | 'rejected';
  approvedAt?: number;
}

export interface CustomerRecord {
  id: string;
  name: string;
  phone: string;
  estate: string;
  addressDetails?: string;
  registeredAt: number;
  totalBookings: number;
  lastLoginAt?: number;
  activeUntil?: number;
  isActivePass?: boolean;
  isVisible?: boolean;
  isBlocked?: boolean;
  notes?: string;
}

export interface ActiveLoggedInUser {
  id: string;
  role: UserRole;
  name: string;
  phone: string;
  loggedInAt: number;
  activeUntil: number;
  transactionId?: string;
  paymentChannel?: string;
  amountPaidKsh?: number;
  location?: string;
  isActive: boolean;
  isVisible: boolean;
}

export interface PricingConfig {
  customerPassPriceKsh: number;
  technicianPassPriceKsh: number;
  technicianRegistrationPriceKsh: number;
  technicianRegPriceKsh: number;
  technicianSplitPercent: number; // e.g. 85
  technicianPayoutPercent: number; // alias e.g. 85
  platformSplitPercent: number; // e.g. 15
  platformCommissionPercent: number; // alias e.g. 15
  allowFreeTechnicianRegistration?: boolean; // Admin toggle: true = free entry enabled, false = paid entry required
  freeTechnicianRegistrationEnabled?: boolean; // alias
  itemPrices: Record<string, number>;
}

export interface Booking {
  id: string;
  customerName: string;
  customerPhone: string;
  estate: string;
  addressDetails: string;
  items: SelectedRepairItem[];
  technicianId: string;
  technicianName: string;
  technicianPhone: string;
  status: 'requested' | 'accepted' | 'en_route' | 'in_progress' | 'completed';
  createdAt: number;
  scheduledTime: string;
  notes: string;
  estimatedTotalKsh: number;
  paymentStatus?: 'unpaid' | 'paid';
  paidAmountKsh?: number;
  paidAmountUsd?: number;
  paidAt?: number;
  receiptNumber?: string;
  paymentGateway?: 'zetupay';
  zetupayReference?: string;
  zetupayConfirmationCode?: string;
  paymentChannel?: 'mpesa';
  technicianPayoutKsh?: number; // 85% technician earnings share
  platformCommissionKsh?: number; // 15% retained by platform
  guaranteeDays?: number; // 30 days
  guaranteeExpiresAt?: number;
  isCustomBroadcast?: boolean;
  technicianLiveLocation?: TechnicianLiveLocation;
  stkPushInitiated?: boolean;
  stkPushInitiatedAt?: number;
  originalEstimatedTotalKsh?: number;
  additionalChargesKsh?: number;
  discountKsh?: number;
  priceAdjustmentReason?: string;
  priceAdjustedAt?: number;
  priceAdjustedBy?: string;
  priceAdjustments?: PriceAdjustmentRecord[];
  receiptAccessToken?: string;
  uniqueReceiptNumber?: string;
}

export interface TechnicianLiveLocation {
  latitude: number;
  longitude: number;
  currentRoadOrEstate: string;
  speedKmh: number;
  heading: string;
  lastUpdated: number;
  distanceKm: number;
  etaMinutes: number;
  progressPercent: number; // 0 to 100%
  vehicleType: string;
}

// ADMIN MESSAGING SUITE (Direct Chat & Group Broadcast Text)
export interface AdminMessage {
  id: string;
  sender: 'admin' | 'technician';
  senderName: string;
  receiverTechnicianId: string; // 'all_broadcast' or technician ID
  receiverName?: string;
  receiverPhone?: string;
  message: string;
  timestamp: number;
  isRead: boolean;
  deliveryChannel: 'in_app' | 'sms' | 'both';
  smsStatus?: 'sent' | 'delivered' | 'pending' | 'simulated';
}

// OFFLINE SMS ALERTS LOG
export interface SmsLogEntry {
  id: string;
  recipientPhone: string;
  recipientName?: string;
  message: string;
  type: 'job_alert' | 'admin_broadcast' | 'direct_chat' | 'payout_alert';
  sentAt: number;
  status: 'delivered' | 'sent';
  gateway: 'africas_talking' | 'simulated';
}

// AUTOMATED 85/15 SINGLE-TECHNICIAN PAYOUT LEDGER
export interface PayoutLedgerEntry {
  id: string;
  bookingId: string;
  technicianId: string;
  technicianName: string;
  technicianPhone: string;
  customerName: string;
  customerPhone: string;
  totalAmountKsh: number;
  platformFee15Ksh: number;
  technicianShare85Ksh: number;
  payoutStatus: 'completed' | 'processing' | 'failed';
  payoutChannel: 'zetupay' | 'mpesa_stk';
  transactionReference: string;
  disbursedAt: number;
  itemSummary: string;
}

export interface PriceAdjustmentRecord {
  id: string;
  bookingId: string;
  originalPriceKsh: number;
  additionalChargesKsh: number;
  discountKsh: number;
  revisedPriceKsh: number;
  adjustmentType: 'pre_payment_revision' | 'additional_charge' | 'refund';
  reason: string;
  adjustedBy: string;
  adjustedAt: number;
  notificationSentVia?: ('website' | 'whatsapp' | 'sms')[];
  supplementalReference?: string;
  supplementalPaymentKey?: string;
  supplementalPaymentStatus?: 'unpaid' | 'pending' | 'processing' | 'paid' | 'failed';
  supplementalReceiptNumber?: string;
  supplementalTransactionId?: string;
  supplementalPaidAt?: number;
  supplementalLastError?: string;
  refundStatus?: 'recorded' | 'processed';
  refundReference?: string;
}

export interface OfflineReceiptRecord {
  id: string;
  receiptNumber: string;
  accessToken: string;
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
  totalAmountKsh: number;
  paymentMethod: 'mpesa';
  paymentStatus: 'unpaid' | 'pending' | 'processing' | 'paid' | 'cancelled' | 'failed';
  paymentReference?: string;
  paymentKey?: string;
  waveTransactionId?: string;
  transactionReference?: string;
  checkoutRequestId?: string;
  paidAt?: number;
  lastError?: string;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  priceAdjustments?: PriceAdjustmentRecord[];
}

export interface AdminAuditLogEntry {
  id: string;
  action:
    | 'price_adjusted'
    | 'supplemental_charge_created'
    | 'refund_recorded'
    | 'offline_receipt_created'
    | 'offline_stk_initiated'
    | 'offline_payment_confirmed'
    | 'offline_payment_cancelled'
    | 'offline_payment_failed'
    | 'supplemental_stk_initiated'
    | 'supplemental_payment_confirmed'
    | 'whatsapp_dispatch';
  entityType: 'booking' | 'offline_receipt' | 'payment' | 'system';
  entityId: string;
  actorName: string;
  actorRole: 'admin' | 'system';
  summary: string;
  details?: Record<string, any>;
  createdAt: number;
}

export interface ZetuPayPaymentHistoryEntry {
  reference: string;
  type: 'pass' | 'repair' | 'technician_reg' | 'offline_receipt' | 'supplemental';
  status: 'pending' | 'processing' | 'paid' | 'cancelled' | 'failed';
  phone: string;
  amountKsh: number;
  name?: string;
  bookingId?: string;
  offlineReceiptId?: string;
  receiptNumber?: string;
  confirmationCode?: string;
  paymentKey?: string;
  waveTransactionId?: string;
  transactionId?: string;
  checkoutRequestId?: string;
  resultCode?: number | null;
  resultDesc?: string | null;
  createdAt: number;
  paidAt?: number;
}

export interface UnifiedReceiptData {
  id: string;
  source: 'platform_booking' | 'offline_technician' | 'supplemental_charge';
  receiptNumber: string;
  accessToken?: string;
  shareUrl?: string;
  createdAt: number;
  paidAt?: number;
  customerName: string;
  customerPhone: string;
  customerLocation: string;
  technicianName: string;
  technicianPhone: string;
  applianceName: string;
  repairDescription: string;
  labourChargeKsh?: number;
  partsChargeKsh?: number;
  additionalChargeKsh?: number;
  discountKsh?: number;
  originalPriceKsh?: number;
  priceAdjustmentReason?: string;
  totalAmountKsh: number;
  paymentMethod: string;
  paymentStatus: 'unpaid' | 'pending' | 'processing' | 'paid' | 'cancelled' | 'failed';
  transactionReference?: string;
  paymentReference?: string;
  guaranteeText?: string;
  itemsSummary?: { name: string; brand?: string; issues?: string; quantity?: number }[];
}

