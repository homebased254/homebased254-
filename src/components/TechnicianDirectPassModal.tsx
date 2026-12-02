import React, { useState, useEffect } from 'react';
import {
  X,
  ShieldCheck,
  CheckCircle2,
  Lock,
  ArrowRight,
  Sparkles,
  CreditCard,
  UserCheck,
  Clock,
  AlertCircle,
  Loader2,
  BadgeCheck,
  KeyRound,
  FileText,
  DollarSign,
  Phone,
  User,
  MapPin,
  Smartphone,
  RefreshCw,
  Wrench,
  Check
} from 'lucide-react';
import { SessionPass, Technician, TechnicianProfile } from '../types';
import { REPAIR_ITEMS, KENYA_ESTATES } from '../data/repairItems';
import {
  findTechnicianByNationalId,
  validatePassWithServer,
  createTechnicianDirectPassSession,
  getStoredTechnicians,
  saveSession,
  saveTechnicianToServer,
  addOrUpdateTechnician,
  MEMBERSHIP_PRICE_KSH,
  getStoredPricing
} from '../utils/session';
import { initiateZetuPayPayment, checkZetuPayStatus } from '../utils/zetupayClient';

interface TechnicianDirectPassModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDirectPassSuccess: (session: SessionPass) => void;
  onOpenDirectPassRegistration?: () => void;
  onOpenPaidRegistration?: () => void;
  isFreeRegistrationEnabled?: boolean;
}

export const TechnicianDirectPassModal: React.FC<TechnicianDirectPassModalProps> = ({
  isOpen,
  onClose,
  onDirectPassSuccess,
  isFreeRegistrationEnabled = true
}) => {
  // Navigation Tabs: 'registration' (default) or 'lookup'
  const [activeTab, setActiveTab] = useState<'registration' | 'lookup'>('registration');

  // Registration Form State
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [nationalIdOrPassport, setNationalIdOrPassport] = useState('');
  const [email, setEmail] = useState('');
  const [location, setLocation] = useState(KENYA_ESTATES[0] || 'Nairobi - Westlands & Parklands');
  const [estateDetails, setEstateDetails] = useState('');
  const [yearsOfExperience, setYearsOfExperience] = useState<number>(5);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([
    'fridge-domestic',
    'deep-freezer',
    'distribution-board',
    'instant-shower',
    'sockets-switches'
  ]);
  const [hasAgreedToTerms, setHasAgreedToTerms] = useState(false);

  // Lookup / Quick Sign-in State
  const [lookupIdNumber, setLookupIdNumber] = useState('');
  const [savedIdFound, setSavedIdFound] = useState<string | null>(null);

  // Workflow State: 'form' | 'submitting_free' | 'pending_success' | 'zetupay_stk' | 'zetupay_processing' | 'approved_success'
  const [workflowState, setWorkflowState] = useState<
    'form' | 'submitting_free' | 'pending_success' | 'zetupay_stk' | 'zetupay_processing' | 'approved_success'
  >('form');

  // Feedback State
  const [validationError, setValidationError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState('');

  // ZetuPay STK Push Details for Paid Pathway (Ksh. 200)
  const [orderTrackingId, setOrderTrackingId] = useState('');
  const [paymentKey, setPaymentKey] = useState('');
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [confirmedCode, setConfirmedCode] = useState('');

  const pricing = getStoredPricing();
  const regFeeKsh = pricing.technicianRegPriceKsh || pricing.technicianRegistrationPriceKsh || MEMBERSHIP_PRICE_KSH || 200;

  useEffect(() => {
    if (isOpen) {
      setValidationError('');
      setLookupError('');
      setStatusMessage('');
      setPaymentKey('');
      setWorkflowState('form');
      try {
        const rememberedId = localStorage.getItem('saved_technician_id_number');
        if (rememberedId) {
          setSavedIdFound(rememberedId);
          setLookupIdNumber(rememberedId);
        }
      } catch {}
    }
  }, [isOpen]);

  // Polling for ZetuPay STK status during paid registration flow
  useEffect(() => {
    if (!orderTrackingId || workflowState !== 'zetupay_stk') return;

    let isMounted = true;
    const interval = setInterval(async () => {
      try {
        const res = await checkZetuPayStatus(orderTrackingId, paymentKey);
        if (!isMounted) return;
        if (res && (res.paid || res.status === 'paid')) {
          clearInterval(interval);
          const code = res.confirmationCode || res.receiptNumber || orderTrackingId;
          setConfirmedCode(code);
          handleFinalizePaidMembership(code);
        } else if (res && (res.status === 'failed' || res.status === 'cancelled')) {
          clearInterval(interval);
          setWorkflowState('form');
          setValidationError(res.message || 'M-Pesa payment was cancelled or failed. Please try again.');
        }
      } catch {}
    }, 3000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [orderTrackingId, paymentKey, workflowState]);

  if (!isOpen) return null;

  const toggleItem = (id: string) => {
    setSelectedItemIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    setSelectedItemIds(REPAIR_ITEMS.map(i => i.id));
  };

  // Form Validation: STRICTLY FORM MUST BE FILLED BEFORE PAYMENT OR SUBMISSION
  const validateRegistrationForm = (): boolean => {
    if (!name.trim() || name.trim().length < 2) {
      setValidationError('Please enter your full legal name or trade name.');
      return false;
    }
    const cleanPhone = phone.replace(/\D/g, '');
    if (!cleanPhone || cleanPhone.length < 9) {
      setValidationError('Please provide a valid Safaricom M-Pesa phone number.');
      return false;
    }
    if (!nationalIdOrPassport.trim() || nationalIdOrPassport.trim().length < 5) {
      setValidationError('Please enter your valid National ID or Passport Number. The system uses this ID number to remember your membership.');
      return false;
    }
    if (!location.trim()) {
      setValidationError('Please select your primary operating county/region.');
      return false;
    }
    if (selectedItemIds.length === 0) {
      setValidationError('Please mark at least one appliance or electrical system you can repair.');
      return false;
    }
    if (!hasAgreedToTerms) {
      setValidationError('Please accept the 85% technician / 15% platform fee distribution terms and warranty agreement.');
      return false;
    }
    setValidationError('');
    return true;
  };

  // SUBMISSION FLOW 1: When Free Entry is ENABLED -> Submit to Admin for Approval (Zero fees)
  const handleSubmitFreeToAdmin = async () => {
    if (!validateRegistrationForm()) return;

    setWorkflowState('submitting_free');
    setStatusMessage('Submitting your registration form to Admin for approval (Free · Ksh. 0)...');

    try {
      const cleanId = nationalIdOrPassport.trim();
      const cleanPhone = phone.trim();
      const oneYear = 365 * 24 * 3600 * 1000;
      const expiry = Date.now() + oneYear;

      const profile: TechnicianProfile = {
        name: name.trim(),
        phone: cleanPhone,
        email: email.trim() || 'technician@homebased.co.ke',
        nationalIdOrPassport: cleanId,
        location: `${location}${estateDetails.trim() ? ' - ' + estateDetails.trim() : ''}`,
        yearsOfExperience: Number(yearsOfExperience) || 5,
        repairableItemIds: selectedItemIds,
        portfolioPhotos: ['/assets/images/tech_electrical_wiring_1791787974895.jpg'],
        isMonthlyMember: true,
        memberExpiresAt: expiry,
        registeredAt: Date.now()
      };

      const rosterRecord: Technician = {
        id: 'tech-' + (cleanPhone.replace(/\D/g, '') || Date.now().toString()),
        name: name.trim(),
        photoUrl: '/assets/images/tech_electrical_wiring_1791787974895.jpg',
        portfolioPhotos: ['/assets/images/tech_electrical_wiring_1791787974895.jpg'],
        roleTitle: `Highly Qualified Specialist (${yearsOfExperience}+ Yrs Exp)`,
        specialties: ['electrical', 'refrigeration', 'appliances', 'pumps'],
        licenseType: 'Direct Pass Certified Specialist',
        licenseNumber: 'TECH-DP/' + Math.floor(1000 + Math.random() * 9000),
        experienceYears: Number(yearsOfExperience) || 5,
        rating: 5.0,
        reviewsCount: 0,
        location: 'Countrywide',
        estate: location,
        distanceKm: 1.8,
        etaMinutes: 20,
        isOnline: true,
        inspectionFeeKsh: 1600,
        hourlyRateKsh: 1200,
        phone: cleanPhone,
        tools: ['Digital Multimeter', 'Diagnostic Probes', 'Safety Hand Tools', 'Refrigeration Gauges'],
        badges: ['Free Direct Pass', 'National ID Verified', 'Pending Admin Approval'],
        recentJobs: ['Electrical fault tracing', 'Appliance diagnostic'],
        bio: `Certified specialist servicing electrical, appliances, and refrigeration systems. Remembered by National ID: ${cleanId}. Submitted for admin review.`,
        isBlocked: false,
        isMonthlyMember: true,
        isVisibleToCustomers: false, // Hidden until admin approves
        pass_status: 'pending_approval',
        pass_start_date: Date.now(),
        pass_expiry_date: expiry,
        memberExpiresAt: expiry,
        membership_type: 'free_trial',
        registeredAt: Date.now(),
        repairableItemIds: selectedItemIds,
        nationalIdOrPassport: cleanId,
        is_direct_pass: true,
        approval_status: 'pending'
      };

      // 1. Save to local roster & central server database
      addOrUpdateTechnician(rosterRecord);
      await saveTechnicianToServer(rosterRecord);

      // 2. Remember National ID permanently on this device
      try {
        localStorage.setItem('saved_technician_id_number', cleanId);
        setSavedIdFound(cleanId);
      } catch {}

      setWorkflowState('pending_success');
    } catch (err: any) {
      setWorkflowState('form');
      setValidationError(err.message || 'Error submitting registration to admin. Please try again.');
    }
  };

  // SUBMISSION FLOW 2: When Free Entry is DISABLED -> Pay Ksh. 200 via ZetuPay M-Pesa STK Push & Automatically Become Member
  const handleInitiatePaidRegistration = async () => {
    if (!validateRegistrationForm()) return;

    setWorkflowState('zetupay_processing');
    setStatusMessage(`Sending ZetuPay M-Pesa STK Push for Ksh. ${regFeeKsh} Technician Membership...`);

    try {
      const cleanDigits = phone.replace(/\D/g, '');
      const regRef = `TECH-MB-${nationalIdOrPassport.trim().replace(/\W/g, '')}-${Date.now().toString().slice(-4)}`;

      const stkRes = await initiateZetuPayPayment({
        type: 'technician_reg',
        phoneNumber: phone.trim(),
        amount: regFeeKsh,
        reference: regRef,
        role: 'technician',
        name: name.trim(),
        metadata: {
          technicianData: {
            id: 'tech-' + cleanDigits,
            name: name.trim(),
            phone: phone.trim(),
            email: email.trim() || 'technician@homebased.co.ke',
            nationalIdOrPassport: nationalIdOrPassport.trim(),
            location: `${location}${estateDetails.trim() ? ' - ' + estateDetails.trim() : ''}`,
            yearsOfExperience: Number(yearsOfExperience) || 5,
            repairableItemIds: selectedItemIds,
            portfolioPhotos: ['/assets/images/tech_electrical_wiring_1791787974895.jpg']
          }
        }
      });

      if (!stkRes.success) {
        setWorkflowState('form');
        setValidationError(stkRes.error || stkRes.message || 'Unable to initiate ZetuPay M-Pesa STK Push.');
        return;
      }

      setOrderTrackingId(stkRes.reference);
      setPaymentKey(stkRes.paymentKey || '');
      setStatusMessage(stkRes.message || `Check your phone (${phone}) to approve the payment and enter your M-Pesa PIN.`);
      setWorkflowState('zetupay_stk');
    } catch (err: any) {
      setWorkflowState('form');
      setValidationError(err?.message || 'Error connecting to ZetuPay M-Pesa gateway.');
    }
  };

  // Manual check status button during awaiting-PIN state
  const handleAuthorizePinInModal = async () => {
    if (!orderTrackingId) return;
    setIsCheckingStatus(true);
    try {
      const statusRes = await checkZetuPayStatus(orderTrackingId, paymentKey);
      if (statusRes.paid || statusRes.status === 'paid') {
        const code = statusRes.confirmationCode || statusRes.receiptNumber || orderTrackingId;
        setConfirmedCode(code);
        handleFinalizePaidMembership(code);
      } else if (statusRes.status === 'failed' || statusRes.status === 'cancelled') {
        setWorkflowState('form');
        setValidationError(statusRes.message || 'M-Pesa payment was cancelled or failed. Please try again.');
      } else {
        setStatusMessage(statusRes.message || 'Still awaiting M-Pesa PIN confirmation on your phone...');
      }
    } finally {
      setIsCheckingStatus(false);
    }
  };

  // Finalize paid membership: Automatically becomes an approved member with full access!
  const handleFinalizePaidMembership = async (confirmationCode: string) => {
    const cleanId = nationalIdOrPassport.trim();
    const cleanPhone = phone.trim();
    const thirtyDays = 30 * 24 * 3600 * 1000;
    const expiry = Date.now() + thirtyDays;

    const profile: TechnicianProfile = {
      name: name.trim(),
      phone: cleanPhone,
      email: email.trim() || 'technician@homebased.co.ke',
      nationalIdOrPassport: cleanId,
      location: `${location}${estateDetails.trim() ? ' - ' + estateDetails.trim() : ''}`,
      yearsOfExperience: Number(yearsOfExperience) || 5,
      repairableItemIds: selectedItemIds,
      portfolioPhotos: ['/assets/images/tech_electrical_wiring_1791787974895.jpg'],
      isMonthlyMember: true,
      memberExpiresAt: expiry,
      registeredAt: Date.now()
    };

    const rosterRecord: Technician = {
      id: 'tech-' + (cleanPhone.replace(/\D/g, '') || Date.now().toString()),
      name: name.trim(),
      photoUrl: '/assets/images/tech_electrical_wiring_1791787974895.jpg',
      portfolioPhotos: ['/assets/images/tech_electrical_wiring_1791787974895.jpg'],
      roleTitle: `Certified Specialist (${yearsOfExperience}+ Yrs Exp)`,
      specialties: ['electrical', 'refrigeration', 'appliances', 'pumps'],
      licenseType: 'Certified Verified Specialist',
      licenseNumber: 'TECH/' + Math.floor(1000 + Math.random() * 9000),
      experienceYears: Number(yearsOfExperience) || 5,
      rating: 5.0,
      reviewsCount: 1,
      location: 'Countrywide',
      estate: location,
      distanceKm: 1.8,
      etaMinutes: 20,
      isOnline: true,
      inspectionFeeKsh: 1600,
      hourlyRateKsh: 1200,
      phone: cleanPhone,
      tools: ['Digital Multimeter', 'Diagnostic Probes', 'Safety Hand Tools', 'Refrigeration Gauges'],
      badges: ['Active Member', 'National ID Verified', 'ZetuPay Verified'],
      recentJobs: ['Electrical fault tracing', 'Appliance diagnostic'],
      bio: `Certified specialist servicing electrical, appliances, and refrigeration systems. Remembered by National ID: ${cleanId}. Verified Reference: ${confirmationCode}.`,
      isBlocked: false,
      isMonthlyMember: true,
      isVisibleToCustomers: true, // AUTOMATICALLY APPROVED AND VISIBLE TO CUSTOMERS!
      pass_status: 'active',
      pass_start_date: Date.now(),
      pass_expiry_date: expiry,
      memberExpiresAt: expiry,
      membership_type: 'monthly',
      registeredAt: Date.now(),
      repairableItemIds: selectedItemIds,
      nationalIdOrPassport: cleanId,
      is_direct_pass: false,
      approval_status: 'approved',
      approvedAt: Date.now()
    };

    // Save to server & local storage
    addOrUpdateTechnician(rosterRecord);
    await saveTechnicianToServer(rosterRecord);

    // Remember National ID permanently
    try {
      localStorage.setItem('saved_technician_id_number', cleanId);
      setSavedIdFound(cleanId);
    } catch {}

    // Create active authenticated session
    const finalSession: SessionPass = {
      role: 'technician',
      name: name.trim(),
      phone: cleanPhone,
      active: true,
      activeUntil: expiry,
      paidAt: Date.now(),
      transactionId: confirmationCode,
      paymentGateway: 'zetupay',
      isMonthlyMember: true,
      technicianProfile: profile,
      national_id: cleanId,
      is_approved: true,
      approval_status: 'approved'
    };

    saveSession(finalSession);
    setWorkflowState('approved_success');

    setTimeout(() => {
      onDirectPassSuccess(finalSession);
      onClose();
    }, 2000);
  };

  // Quick National ID Lookup (Returning Members)
  const handleLookupByNationalId = async (idToSearch?: string) => {
    const targetId = (idToSearch || lookupIdNumber).trim();
    if (!targetId) {
      setLookupError('Please enter your National ID or Passport Number to log in.');
      return;
    }

    setLookupError('');
    setIsLookingUp(true);
    setStatusMessage('Checking ID number in verified membership registry...');

    try {
      // 1. Check local cache
      let matchedTech: Technician | null = findTechnicianByNationalId(targetId);

      // 2. Validate with central server database
      if (!matchedTech) {
        const serverCheck = await validatePassWithServer(targetId, 'technician');
        if (serverCheck && serverCheck.hasActivePass && serverCheck.technician) {
          matchedTech = serverCheck.technician;
        }
      }

      // 3. Fallback: search by phone digits
      if (!matchedTech && targetId.replace(/\D/g, '').length >= 9) {
        const cleanDigits = targetId.replace(/\D/g, '').slice(-9);
        const all = getStoredTechnicians();
        matchedTech = all.find(t => t.phone.replace(/\D/g, '').slice(-9) === cleanDigits) || null;
      }

      if (matchedTech) {
        // Remember ID in localStorage
        if (matchedTech.nationalIdOrPassport) {
          try {
            localStorage.setItem('saved_technician_id_number', matchedTech.nationalIdOrPassport.trim());
          } catch {}
        }

        const isApproved = matchedTech.approval_status === 'approved' || matchedTech.isMonthlyMember || matchedTech.pass_status === 'active';

        if (isApproved) {
          setStatusMessage('Membership confirmed! Logging into Technician Portal...');
          setTimeout(() => {
            const directSession = createTechnicianDirectPassSession(matchedTech!);
            saveSession(directSession);
            setIsLookingUp(false);
            onDirectPassSuccess(directSession);
            onClose();
          }, 600);
          return;
        } else {
          // Pending admin approval
          setIsLookingUp(false);
          setStatusMessage('');
          setLookupError(`Welcome, Eng. ${matchedTech.name}! Your registration under National ID "${targetId}" is currently pending admin approval. Once approved by the administrator, you will have instant free access to your profile and customer jobs.`);
          return;
        }
      }

      // Not found in database -> prompt to register
      setIsLookingUp(false);
      setStatusMessage('');
      setLookupError(`No technician profile found for National ID "${targetId}". Please fill in the registration form to join the roster.`);
      setNationalIdOrPassport(targetId);
      setActiveTab('registration');
    } catch (err: any) {
      setIsLookingUp(false);
      setLookupError(err.message || 'Error checking ID number. Please try again.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-fadeIn font-sans">
      <div className="relative w-full max-w-2xl bg-slate-900 border-2 border-purple-500 rounded-3xl shadow-2xl shadow-purple-950/80 overflow-hidden text-white my-6">

        {/* Top Accent Ribbon */}
        <div className="h-2 bg-gradient-to-r from-purple-500 via-fuchsia-500 to-indigo-500" />

        {/* Modal Header */}
        <div className="p-5 sm:p-6 border-b border-slate-800 bg-slate-900/95 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-purple-600 to-fuchsia-700 flex items-center justify-center shadow-lg shadow-purple-600/40 text-white font-extrabold border border-purple-400/40 shrink-0">
              <Wrench className="w-6 h-6 stroke-[2.5]" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full border ${
                  isFreeRegistrationEnabled
                    ? 'bg-purple-950/90 text-purple-300 border-purple-500/60'
                    : 'bg-amber-950/90 text-amber-300 border-amber-500/60'
                }`}>
                  {isFreeRegistrationEnabled ? 'FREE DIRECT PASS · KSH. 0' : `PAID REGISTRATION · KSH. ${regFeeKsh}`}
                </span>
                <span className="text-[10px] font-mono text-emerald-400 font-bold bg-emerald-950/80 px-2 py-0.5 rounded border border-emerald-500/40">
                  85/15% REVENUE SPLIT
                </span>
              </div>
              <h3 className="text-xl sm:text-2xl font-black tracking-tight text-white mt-1">
                TECHNICIAN ENTRY &amp; REGISTRATION
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs: Registration Form (Default) vs Login with National ID */}
        <div className="flex border-b border-slate-800 bg-slate-950/60 px-5 pt-3 gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('registration')}
            className={`pb-3 px-4 text-xs font-bold transition-all cursor-pointer border-b-2 flex items-center gap-2 ${
              activeTab === 'registration'
                ? 'border-purple-500 text-purple-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Technician Registration Form</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('lookup')}
            className={`pb-3 px-4 text-xs font-bold transition-all cursor-pointer border-b-2 flex items-center gap-2 ${
              activeTab === 'lookup'
                ? 'border-purple-500 text-purple-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            <span>Already a Member? Enter National ID</span>
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-5 sm:p-6 max-h-[75vh] overflow-y-auto space-y-6">

          {/* TAB 1: TECHNICIAN REGISTRATION FORM */}
          {activeTab === 'registration' && (
            <div className="space-y-6 animate-fadeIn">

              {/* 1. HIGHLIGHTED 85% / 15% REVENUE DISTRIBUTION CARD */}
              <div className="p-5 bg-gradient-to-r from-emerald-950 via-slate-900 to-teal-950 rounded-2xl border-2 border-emerald-500/50 shadow-xl space-y-3">
                <div className="flex items-center justify-between border-b border-emerald-500/30 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300">
                      <DollarSign className="w-6 h-6 text-emerald-400" />
                    </div>
                    <div>
                      <span className="text-[10px] font-mono uppercase tracking-widest text-emerald-400 font-bold block">
                        Official Earnings Structure
                      </span>
                      <h4 className="text-base sm:text-lg font-black text-white">
                        85% Technician / 15% Platform Distribution
                      </h4>
                    </div>
                  </div>
                  <span className="text-xs font-mono font-black text-emerald-300 bg-emerald-500/20 px-2.5 py-1 rounded-lg border border-emerald-400/30">
                    Instant M-Pesa Payout
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
                  <div className="p-3 bg-white/5 rounded-xl border border-emerald-500/20 space-y-1">
                    <div className="flex items-center justify-between font-bold text-emerald-300">
                      <span>Your Share (85%)</span>
                      <span className="font-mono text-white text-sm">85% Gross Fee</span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      85% of every completed job fee is automatically credited to your personal technician earnings ledger.
                    </p>
                  </div>

                  <div className="p-3 bg-white/5 rounded-xl border border-teal-500/20 space-y-1">
                    <div className="flex items-center justify-between font-bold text-teal-300">
                      <span>Platform Share (15%)</span>
                      <span className="font-mono text-white text-sm">15% Operations</span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Covers central doorstep customer dispatch, 30-day workmanship warranty guarantee fund, and 24/7 client hotline.
                    </p>
                  </div>
                </div>

                <div className="p-3 bg-black/40 rounded-xl border border-emerald-500/30 text-xs font-mono text-emerald-200 flex items-center justify-between">
                  <span>Example: Ksh. 3,000 Service Job</span>
                  <span>You Receive: <strong>Ksh. 2,550</strong> | Platform: Ksh. 450</span>
                </div>
              </div>

              {/* Onboarding Mode Status Banner */}
              <div className={`p-4 rounded-2xl border text-xs leading-relaxed flex items-start gap-3 ${
                isFreeRegistrationEnabled
                  ? 'bg-purple-950/40 border-purple-500/40 text-purple-200'
                  : 'bg-amber-950/40 border-amber-500/40 text-amber-200'
              }`}>
                {isFreeRegistrationEnabled ? (
                  <Sparkles className="w-5 h-5 text-purple-400 shrink-0 mt-0.5" />
                ) : (
                  <Lock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div>
                  {isFreeRegistrationEnabled ? (
                    <div>
                      <strong className="text-white block font-bold mb-0.5">Free Direct Entry Mode Active (Ksh. 0):</strong>
                      Fill out this registration form and sign the agreement. Once submitted, your profile will be sent to the Admin for approval. The system permanently remembers you by your <strong>National ID</strong> for free portal access.
                    </div>
                  ) : (
                    <div>
                      <strong className="text-white block font-bold mb-0.5">Paid Registration Enforced (Ksh. {regFeeKsh}):</strong>
                      Free entry is currently paused by the administrator. Fill out this registration form completely. Once you pay the <strong>Ksh. {regFeeKsh}</strong> membership fee via ZetuPay M-Pesa STK Push, you will automatically become an approved member with instant access!
                    </div>
                  )}
                </div>
              </div>

              {/* Success / Status Screens */}
              {workflowState === 'pending_success' && (
                <div className="p-6 bg-purple-950/80 border-2 border-purple-400 rounded-3xl text-center space-y-4 animate-fadeIn">
                  <div className="w-16 h-16 rounded-full bg-purple-500/20 border-2 border-purple-400 text-purple-300 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-10 h-10" />
                  </div>
                  <h4 className="text-xl font-black text-white">
                    Registration Submitted to Admin!
                  </h4>
                  <div className="p-4 bg-black/40 rounded-xl border border-purple-500/30 text-xs font-mono text-purple-200 space-y-1 text-left max-w-md mx-auto">
                    <div>Technician: <strong>{name}</strong></div>
                    <div>Phone: <strong>{phone}</strong></div>
                    <div>Remembered National ID: <strong className="text-purple-300">{nationalIdOrPassport}</strong></div>
                    <div>Status: <strong className="text-amber-400">PENDING ADMIN APPROVAL</strong></div>
                  </div>
                  <p className="text-xs text-slate-300 max-w-md mx-auto leading-relaxed">
                    Your details have been recorded with zero charges (Ksh. 0). You are remembered by your National ID number. Once approved by the administrator, you can log in directly using your National ID number.
                  </p>
                  <button
                    type="button"
                    onClick={onClose}
                    className="py-3 px-6 bg-purple-600 hover:bg-purple-700 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg cursor-pointer"
                  >
                    Done / Close Window
                  </button>
                </div>
              )}

              {/* ZETUPAY M-PESA STK PUSH Authorization Screen for Paid Registration */}
              {workflowState === 'zetupay_stk' && (
                <div className="p-6 bg-gradient-to-br from-purple-950 via-slate-900 to-indigo-950 border-2 border-purple-400 rounded-3xl space-y-4 animate-fadeIn">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-400 text-purple-300 flex items-center justify-center shrink-0">
                      <Smartphone className="w-5 h-5 animate-pulse" />
                    </div>
                    <div>
                      <span className="text-[10px] font-black tracking-widest text-purple-300 uppercase bg-purple-900/60 px-2 py-0.5 rounded">
                        ZETUPAY M-PESA STK PUSH · KSH. {regFeeKsh}
                      </span>
                      <h4 className="text-base font-bold text-white mt-0.5">
                        Enter M-Pesa PIN on Your Phone
                      </h4>
                    </div>
                  </div>

                  <div className="p-4 bg-black/40 rounded-xl border border-purple-500/30 text-xs font-mono space-y-1.5 text-slate-300">
                    <div>Paying: <strong className="text-white">Ksh. {regFeeKsh}</strong> via <strong className="text-purple-300">ZetuPay M-Pesa STK Push</strong></div>
                    <div>M-Pesa Number: <strong className="text-emerald-400">{phone}</strong></div>
                    <div>Reference: <strong className="text-purple-300">{orderTrackingId}</strong></div>
                    <div>National ID Remembered: <strong className="text-purple-300">{nationalIdOrPassport}</strong></div>
                  </div>

                  <p className="text-xs text-purple-200 leading-relaxed text-center">
                    {statusMessage || `Check your phone (${phone}) for the M-Pesa PIN prompt. Once you enter your PIN, your profile will be approved automatically.`}
                  </p>

                  <div className="flex flex-col gap-2 pt-2">
                    <button
                      type="button"
                      disabled={isCheckingStatus}
                      onClick={handleAuthorizePinInModal}
                      className="w-full py-3.5 px-4 bg-purple-600 hover:bg-purple-500 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                    >
                      {isCheckingStatus ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4 text-white" />}
                      <span>I Have Entered My M-Pesa PIN · Confirm Now (Ksh. {regFeeKsh})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setWorkflowState('form')}
                      className="w-full py-2 text-xs text-slate-400 hover:text-white cursor-pointer"
                    >
                      Back to Registration Details
                    </button>
                  </div>
                </div>
              )}

              {/* Processing Loader */}
              {(workflowState === 'submitting_free' || workflowState === 'zetupay_processing') && (
                <div className="p-8 text-center space-y-4 bg-slate-950/60 rounded-2xl border border-slate-800">
                  <Loader2 className="w-10 h-10 text-purple-400 animate-spin mx-auto" />
                  <p className="text-sm font-semibold text-purple-200">{statusMessage}</p>
                </div>
              )}

              {/* Main Registration Form Fields */}
              {workflowState === 'form' && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (isFreeRegistrationEnabled) {
                      handleSubmitFreeToAdmin();
                    } else {
                      handleInitiatePaidRegistration();
                    }
                  }}
                  className="space-y-5"
                >
                  {/* Validation Error Banner */}
                  {validationError && (
                    <div className="p-4 bg-rose-950/80 border-2 border-rose-500/80 rounded-2xl text-xs text-rose-200 flex items-start gap-2.5 animate-fadeIn">
                      <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                      <span className="leading-relaxed font-semibold">{validationError}</span>
                    </div>
                  )}

                  {/* Field 1: Full Name & Phone */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
                        Full Legal Name / Trade Name *
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="e.g. Eng. David Mwangi"
                          className="w-full pl-10 pr-3.5 py-3 bg-slate-950 border border-slate-700 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center justify-between">
                        <span>Safaricom Phone Number *</span>
                        <span className="text-[10px] text-emerald-400 font-mono font-bold">M-Pesa 85% Payouts</span>
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="e.g. 0712 345 678"
                          className="w-full pl-10 pr-3.5 py-3 bg-slate-950 border border-slate-700 rounded-xl text-xs sm:text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Field 2: NATIONAL ID NUMBER (REMEMBERED) & Email */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold uppercase tracking-wider text-purple-300 flex items-center justify-between">
                        <span>National ID / Passport Number *</span>
                        <span className="text-[10px] text-purple-400 font-bold bg-purple-950/80 px-1.5 py-0.5 rounded">Permanent Key</span>
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-purple-400 absolute left-3.5 top-3.5" />
                        <input
                          type="text"
                          required
                          value={nationalIdOrPassport}
                          onChange={(e) => setNationalIdOrPassport(e.target.value)}
                          placeholder="e.g. 12345678 or ID NUMBER"
                          className="w-full pl-10 pr-3.5 py-3 bg-slate-950 border-2 border-purple-500/70 rounded-xl text-xs sm:text-sm font-mono font-bold text-white placeholder-slate-500 focus:outline-none focus:border-purple-400"
                        />
                      </div>
                      <p className="text-[10px] text-slate-400">
                        The system permanently remembers you by this ID number to grant access to your profile and customer jobs.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
                        Email Address (Optional)
                      </label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="technician@email.com"
                        className="w-full px-3.5 py-3 bg-slate-950 border border-slate-700 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
                      />
                    </div>
                  </div>

                  {/* Field 3: Primary Location & Experience */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-2 space-y-1.5">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
                        Primary County &amp; Region *
                      </label>
                      <select
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        className="w-full px-3.5 py-3 bg-slate-950 border border-slate-700 rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:border-purple-500"
                      >
                        {KENYA_ESTATES.map((est, i) => (
                          <option key={i} value={est} className="bg-slate-900 text-white">
                            {est}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
                        Years of Experience *
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        required
                        value={yearsOfExperience}
                        onChange={(e) => setYearsOfExperience(Number(e.target.value))}
                        className="w-full px-3.5 py-3 bg-slate-950 border border-slate-700 rounded-xl text-xs sm:text-sm text-white font-mono focus:outline-none focus:border-purple-500"
                      />
                    </div>
                  </div>

                  {/* Field 4: Specific Repair Specialties */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
                        Select Appliances &amp; Systems You Repair * ({selectedItemIds.length} Marked)
                      </label>
                      <button
                        type="button"
                        onClick={handleSelectAll}
                        className="text-[11px] text-purple-400 hover:text-purple-300 underline font-semibold cursor-pointer"
                      >
                        Select All Catalog Items
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto p-3 bg-slate-950/80 rounded-xl border border-slate-800">
                      {REPAIR_ITEMS.map((item) => {
                        const isChecked = selectedItemIds.includes(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => toggleItem(item.id)}
                            className={`p-2 rounded-lg text-left text-xs transition-all border flex items-center gap-2 cursor-pointer ${
                              isChecked
                                ? 'bg-purple-900/60 border-purple-500 text-purple-100 font-bold'
                                : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                            }`}
                          >
                            <div className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                              isChecked ? 'bg-purple-500 border-purple-400 text-white' : 'border-slate-700'
                            }`}>
                              {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                            </div>
                            <span className="truncate">{item.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Terms Checkbox / Signing the Form */}
                  <div className="p-4 bg-slate-950/80 rounded-2xl border border-slate-800 space-y-2">
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hasAgreedToTerms}
                        onChange={(e) => setHasAgreedToTerms(e.target.checked)}
                        className="mt-1 w-4 h-4 rounded text-purple-600 focus:ring-purple-500 bg-slate-900 border-slate-700 cursor-pointer"
                      />
                      <span className="text-xs text-slate-300 leading-relaxed">
                        <strong className="text-white block font-bold mb-0.5">Technician Code of Conduct &amp; 85/15% Agreement *</strong>
                        I confirm my technical qualifications and certify that all details submitted are accurate. I accept the <strong>85% technician / 15% platform fee split</strong> and commit to honor the <strong>30-day workmanship guarantee</strong> on all completed client jobs.
                      </span>
                    </label>
                  </div>

                  {/* Action Button: Free Submission or Paid Ksh. 200 */}
                  <div className="pt-2 space-y-2">
                    {isFreeRegistrationEnabled ? (
                      <button
                        type="submit"
                        className="w-full py-4 px-6 bg-gradient-to-r from-purple-600 via-fuchsia-600 to-purple-700 hover:from-purple-500 hover:to-purple-600 active:from-purple-700 text-white font-black text-sm uppercase tracking-wider rounded-2xl shadow-xl shadow-purple-600/40 transition-all flex items-center justify-center gap-2 cursor-pointer border border-purple-400/50"
                      >
                        <ShieldCheck className="w-5 h-5 text-purple-200" />
                        <span>Sign &amp; Submit to Admin for Approval (Free · Ksh. 0)</span>
                        <ArrowRight className="w-5 h-5" />
                      </button>
                    ) : (
                      <button
                        type="submit"
                        className="w-full py-4 px-6 bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700 hover:from-amber-500 hover:to-orange-500 active:from-amber-700 text-white font-black text-sm uppercase tracking-wider rounded-2xl shadow-xl shadow-amber-950/50 transition-all flex items-center justify-center gap-2 cursor-pointer border border-amber-400/50"
                      >
                        <CreditCard className="w-5 h-5 text-amber-200" />
                        <span>Sign Form &amp; Pay Ksh. {regFeeKsh} (Instant Automatic Member)</span>
                        <ArrowRight className="w-5 h-5" />
                      </button>
                    )}

                    <p className="text-[11px] text-slate-400 text-center">
                      Strictly all required form fields and terms signature must be completed before submission or payment.
                    </p>
                  </div>
                </form>
              )}

            </div>
          )}

          {/* TAB 2: ALREADY A MEMBER? LOG IN WITH NATIONAL ID */}
          {activeTab === 'lookup' && (
            <div className="space-y-6 animate-fadeIn">
              
              <div className="p-4 bg-purple-950/40 border border-purple-500/40 rounded-2xl space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-purple-300">
                  <BadgeCheck className="w-4 h-4 text-purple-400" />
                  <span>Permanent National ID Identification</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Registered technicians are permanently remembered by their <strong>National ID or Passport Number</strong>. Enter your ID number below to log in directly to your profile, assigned jobs, and isolated payout ledger.
                </p>
              </div>

              {/* Quick Remembered ID Badge if device has stored ID */}
              {savedIdFound && (
                <div className="p-4 bg-slate-800/90 border border-purple-500/40 rounded-2xl flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <BadgeCheck className="w-6 h-6 text-purple-400 shrink-0" />
                    <div>
                      <div className="text-[11px] text-slate-400 font-semibold uppercase tracking-wider">
                        Remembered National ID on this device:
                      </div>
                      <div className="text-base font-mono font-black text-purple-300">
                        {savedIdFound}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isLookingUp}
                    onClick={() => handleLookupByNationalId(savedIdFound)}
                    className="py-2 px-4 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-md transition-all cursor-pointer disabled:opacity-50"
                  >
                    Enter Now
                  </button>
                </div>
              )}

              {/* ID Input Form */}
              <div className="space-y-3">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
                  Enter Your National ID or Passport Number
                </label>
                <div className="relative">
                  <KeyRound className="w-5 h-5 text-purple-400 absolute left-4 top-3.5" />
                  <input
                    type="text"
                    value={lookupIdNumber}
                    onChange={(e) => setLookupIdNumber(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleLookupByNationalId();
                    }}
                    placeholder="e.g. 12345678 or ID NUMBER"
                    className="w-full pl-12 pr-4 py-3.5 bg-slate-950 border-2 border-purple-500/70 focus:border-purple-400 rounded-2xl text-base font-mono font-bold text-white placeholder-slate-500 focus:outline-none focus:ring-4 focus:ring-purple-500/20"
                  />
                </div>
              </div>

              {/* Lookup Error Feedback */}
              {lookupError && (
                <div className="p-4 bg-rose-950/80 border-2 border-rose-500/80 rounded-2xl text-xs text-rose-200 flex items-start gap-2.5">
                  <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  <span className="leading-relaxed font-semibold">{lookupError}</span>
                </div>
              )}

              {/* Status Message */}
              {statusMessage && (
                <div className="p-4 bg-purple-950/70 border border-purple-500/50 rounded-2xl text-xs text-purple-200 flex items-center gap-2.5">
                  <Loader2 className="w-4 h-4 text-purple-400 animate-spin shrink-0" />
                  <span>{statusMessage}</span>
                </div>
              )}

              {/* Log in Button */}
              <button
                type="button"
                disabled={isLookingUp}
                onClick={() => handleLookupByNationalId()}
                className="w-full py-4 px-6 bg-gradient-to-r from-purple-600 via-fuchsia-600 to-purple-700 hover:from-purple-500 hover:to-purple-600 active:from-purple-700 text-white font-black text-sm uppercase tracking-wider rounded-2xl shadow-xl shadow-purple-600/40 transition-all flex items-center justify-center gap-2 cursor-pointer border border-purple-400/50 disabled:opacity-50"
              >
                {isLookingUp ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Verifying National ID...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-5 h-5 text-purple-200" />
                    <span>VERIFY NATIONAL ID &amp; ENTER WORKSPACE</span>
                    <ArrowRight className="w-5 h-5" />
                  </>
                )}
              </button>

              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => setActiveTab('registration')}
                  className="text-xs text-purple-400 hover:text-purple-300 underline font-semibold"
                >
                  Not registered yet? Click here to fill the technician registration form
                </button>
              </div>

            </div>
          )}

        </div>

        {/* Modal Footer Notice */}
        <div className="px-6 py-3 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
          <span>Home Based Electronics &amp; Refrigeration Services</span>
          <span className="font-mono text-purple-400 font-bold">85% Technician / 15% Platform Split</span>
        </div>

      </div>
    </div>
  );
};

export default TechnicianDirectPassModal;
