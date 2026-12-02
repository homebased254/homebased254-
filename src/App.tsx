import React, { useState, useEffect } from 'react';
import { UserRole, SessionPass, UnifiedReceiptData } from './types';
import {
  getStoredSession,
  clearSession,
  subscribeToSharedSync,
  isFreeTechnicianRegEnabled,
  fetchPublicReceiptOnServer
} from './utils/session';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { ServicesSection } from './components/ServicesSection';
import { PassPricingSection } from './components/PassPricingSection';
import { CustomerRepairFlow } from './components/CustomerRepairFlow';
import { TechnicianPortal } from './components/TechnicianPortal';
import { AdminPortal } from './components/AdminPortal';
import { PaymentModal } from './components/PaymentModal';
import { AdminLoginModal } from './components/AdminLoginModal';
import { HostAndGoLiveModal } from './components/HostAndGoLiveModal';
import { TechnicianDirectPassModal } from './components/TechnicianDirectPassModal';
import { ReceiptCardModal } from './components/ReceiptCardModal';
import { Footer } from './components/Footer';
import { ErrorBoundary } from './components/ErrorBoundary';

function normalizeUserRole(rawRole?: string): UserRole {
  if (rawRole === 'technician') return 'technician';
  if (rawRole === 'admin') return 'admin';
  return 'customer'; // Covers 'customer', 'client', and any unexpected fallback cleanly
}

export default function App() {
  const [session, setSession] = useState<SessionPass | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isDirectPassModalOpen, setIsDirectPassModalOpen] = useState(false);
  const [isAdminLoginModalOpen, setIsAdminLoginModalOpen] = useState(false);
  const [isHostModalOpen, setIsHostModalOpen] = useState(false);
  const [paymentDefaultRole, setPaymentDefaultRole] = useState<UserRole>('customer');
  const [activeView, setActiveView] = useState<'home' | 'customer' | 'technician' | 'admin'>('home');
  const [isFreeRegEnabled, setIsFreeRegEnabled] = useState<boolean>(() => isFreeTechnicianRegEnabled());
  const [publicReceiptSlug, setPublicReceiptSlug] = useState<{ receiptNumber: string; token?: string } | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const r = params.get('receipt');
      if (r && r.trim()) {
        return { receiptNumber: r.trim(), token: params.get('token')?.trim() || undefined };
      }
    } catch {}
    return null;
  });
  const [publicReceiptData, setPublicReceiptData] = useState<UnifiedReceiptData | null>(null);
  const [publicReceiptLoading, setPublicReceiptLoading] = useState<boolean>(false);
  const [publicReceiptError, setPublicReceiptError] = useState<string | null>(null);

  // Fetch public receipt when ?receipt=...&token=... is present in URL
  useEffect(() => {
    if (!publicReceiptSlug) return;
    let cancelled = false;
    setPublicReceiptLoading(true);
    setPublicReceiptError(null);
    const stored = getStoredSession();
    fetchPublicReceiptOnServer(publicReceiptSlug.receiptNumber, publicReceiptSlug.token, stored?.phone)
      .then((res) => {
        if (cancelled) return;
        setPublicReceiptLoading(false);
        if (res.success && res.receipt) {
          setPublicReceiptData(res.receipt);
        } else {
          setPublicReceiptError(res.error || 'Official receipt could not be verified or found.');
        }
      })
      .catch(() => {
        if (cancelled) return;
        setPublicReceiptLoading(false);
        setPublicReceiptError('Network error loading official receipt.');
      });
    return () => {
      cancelled = true;
    };
  }, [publicReceiptSlug]);

  // Restore stored session and subscribe to cross-device sync
  useEffect(() => {
    try {
      const stored = getStoredSession();
      if (stored && stored.active) {
        const normalizedRole = normalizeUserRole(stored.role as string);
        setSession({ ...stored, role: normalizedRole });
        setActiveView(normalizedRole);
      }

      const handleSync = () => {
        setIsFreeRegEnabled(isFreeTechnicianRegEnabled());
      };
      window.addEventListener('app_data_sync', handleSync);

      const unsubscribe = subscribeToSharedSync(() => {
        const cur = getStoredSession();
        if (cur && cur.active && cur.activeUntil > Date.now()) {
          const normalizedRole = normalizeUserRole(cur.role as string);
          setSession(prev => prev ? { ...prev, ...cur, role: normalizedRole } : { ...cur, role: normalizedRole });
        }
        setIsFreeRegEnabled(isFreeTechnicianRegEnabled());
      });

      return () => {
        window.removeEventListener('app_data_sync', handleSync);
        unsubscribe();
      };
    } catch (initErr) {
      console.error('App init notice:', initErr);
    }
  }, []);

  const handleOpenLogin = (role: UserRole) => {
    const targetRole = normalizeUserRole(role as string);

    if (targetRole === 'admin') {
      setIsAdminLoginModalOpen(true);
      return;
    }

    if (targetRole === 'technician') {
      setIsDirectPassModalOpen(true);
      return;
    }

    // Admin holds unrestricted diagnostic portal access
    if (session && session.role === 'admin') {
      setActiveView('customer');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // Customer entry strictly triggers the ZetuPay M-Pesa STK Push payment modal
    setPaymentDefaultRole('customer');
    setIsPaymentModalOpen(true);
  };

  const handlePaymentSuccess = (newSession: SessionPass) => {
    const targetRole = normalizeUserRole(newSession.role as string);
    const normalizedSession: SessionPass = { ...newSession, role: targetRole };
    setSession(normalizedSession);
    // Strict role-based dashboard redirection (customers -> customer, technicians -> technician, admin -> admin)
    setActiveView(targetRole);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAdminLoginSuccess = (adminSession: SessionPass) => {
    setSession({ ...adminSession, role: 'admin' });
    setActiveView('admin');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = () => {
    clearSession();
    setSession(null);
    setActiveView('home');
  };

  const handleProceedToPortal = (role: UserRole) => {
    const targetRole = normalizeUserRole(role as string);
    if (session && (session.role === 'admin' || (session.active && session.activeUntil > Date.now() && normalizeUserRole(session.role as string) === targetRole))) {
      setActiveView(targetRole);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    handleOpenLogin(targetRole);
  };

  const handleDismissPublicReceipt = () => {
    setPublicReceiptSlug(null);
    setPublicReceiptData(null);
    setPublicReceiptError(null);
    try {
      window.history.replaceState({}, '', '/');
    } catch {}
  };

  if (publicReceiptSlug) {
    if (publicReceiptLoading) {
      return (
        <div className="min-h-screen bg-gradient-to-br from-purple-950 via-slate-900 to-orange-950 flex items-center justify-center p-6 text-white font-sans">
          <div className="bg-white/10 backdrop-blur-md border border-purple-400/30 rounded-3xl p-8 max-w-md w-full text-center space-y-3">
            <div className="w-10 h-10 border-4 border-orange-400 border-t-transparent rounded-full animate-spin mx-auto" />
            <h2 className="text-lg font-black">Verifying Official HBElectronics Receipt</h2>
            <p className="text-xs text-purple-200 font-mono">{publicReceiptSlug.receiptNumber}</p>
          </div>
        </div>
      );
    }

    if (publicReceiptData) {
      return (
        <ReceiptCardModal
          receipt={publicReceiptData}
          isStandalonePage={true}
          onBackToHome={handleDismissPublicReceipt}
        />
      );
    }

    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-950 via-slate-900 to-orange-950 flex items-center justify-center p-6 text-white font-sans">
        <div className="bg-slate-900 border-2 border-orange-500/50 rounded-3xl p-8 max-w-md w-full text-center space-y-4 shadow-2xl">
          <h2 className="text-lg font-black text-orange-300">Receipt Unavailable</h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            {publicReceiptError || 'This receipt link is invalid or requires a verified access token.'}
          </p>
          <button
            type="button"
            onClick={handleDismissPublicReceipt}
            className="px-5 py-2.5 bg-gradient-to-r from-orange-600 to-purple-700 text-white text-xs font-extrabold rounded-xl cursor-pointer"
          >
            Go to HBElectronics Home
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans">
      {/* Top Header */}
      <Header
        session={session}
        onLogout={handleLogout}
        activeView={activeView}
        onNavigate={(view) => {
          if (view === 'home') {
            setActiveView('home');
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
          }
          handleProceedToPortal(view);
        }}
      />

      {/* Main Content Area */}
      <main className="flex-1">
        {activeView === 'home' && (
          <>
            <Hero
              session={session}
              onLoginAsCustomer={() => handleOpenLogin('customer')}
              onLoginAsTechnician={() => handleOpenLogin('technician')}
              onProceedToPortal={handleProceedToPortal}
              isFreeRegistrationEnabled={isFreeRegEnabled}
            />

            <ServicesSection />

            <PassPricingSection
              isFreeRegistrationEnabled={isFreeRegEnabled}
            />
          </>
        )}

        {activeView === 'customer' && session && (normalizeUserRole(session.role as string) === 'customer' || session.role === 'admin') && (
          <ErrorBoundary fallbackTitle="Customer Service Desk Recovered">
            <CustomerRepairFlow
              session={session}
              onBackToHome={() => {
                setActiveView('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </ErrorBoundary>
        )}

        {activeView === 'technician' && session && (normalizeUserRole(session.role as string) === 'technician' || session.role === 'admin') && (
          <ErrorBoundary fallbackTitle="Technician Workspace Recovered">
            <TechnicianPortal
              session={session}
              onBackToHome={() => {
                setActiveView('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onSessionUpdated={(updated) => {
                setSession({ ...updated, role: normalizeUserRole(updated.role as string) });
              }}
            />
          </ErrorBoundary>
        )}

        {activeView === 'admin' && session && session.role === 'admin' && (
          <ErrorBoundary fallbackTitle="Admin Control Center Recovered">
            <AdminPortal
              session={session}
              onBackToHome={() => {
                setActiveView('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onNavigateToCustomer={() => {
                setActiveView('customer');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onNavigateToTechnician={() => {
                setActiveView('technician');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenHostModal={() => setIsHostModalOpen(true)}
              onSessionUpdated={(updated) => {
                setSession({ ...updated, role: 'admin' });
              }}
            />
          </ErrorBoundary>
        )}
      </main>

      {/* Footer (Contains ONLY the discreet Admin Entry button at bottom) */}
      <Footer
        onOpenAdminLogin={() => setIsAdminLoginModalOpen(true)}
      />

      {/* Access Pass Payment Modal (ZetuPay M-Pesa STK Push) */}
      <PaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        defaultRole={paymentDefaultRole}
        onPaymentSuccess={handlePaymentSuccess}
        onOpenDirectPass={() => {
          setIsPaymentModalOpen(false);
          setIsDirectPassModalOpen(true);
        }}
        isFreeRegistrationEnabled={isFreeRegEnabled}
      />

      {/* Technician Direct Pass Modal (Free Entry · ID Remembered · Admin Approval Required) */}
      <TechnicianDirectPassModal
        isOpen={isDirectPassModalOpen}
        onClose={() => setIsDirectPassModalOpen(false)}
        isFreeRegistrationEnabled={isFreeRegEnabled}
        onOpenPaidRegistration={() => {
          setPaymentDefaultRole('technician');
          setIsPaymentModalOpen(true);
        }}
        onDirectPassSuccess={(directSession) => {
          setSession({ ...directSession, role: 'technician' });
          setActiveView('technician');
          setIsDirectPassModalOpen(false);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenDirectPassRegistration={() => {
          setIsDirectPassModalOpen(false);
          const directRegSession: SessionPass = {
            role: 'technician',
            name: 'Technician',
            phone: '',
            active: true,
            activeUntil: Date.now() + 365 * 24 * 3600 * 1000,
            paidAt: Date.now(),
            transactionId: 'DIRECT-PASS-REG',
            paymentGateway: 'zetupay',
            isMonthlyMember: true,
            is_direct_pass: true,
            approval_status: 'pending'
          };
          setSession(directRegSession);
          setActiveView('technician');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Administrator Secure Login Modal (masked completely, auto-opens) */}
      <AdminLoginModal
        isOpen={isAdminLoginModalOpen}
        onClose={() => setIsAdminLoginModalOpen(false)}
        onAdminLoginSuccess={handleAdminLoginSuccess}
        onSwitchToGeneralLogin={() => {
          setIsAdminLoginModalOpen(false);
          setPaymentDefaultRole('customer');
          setIsPaymentModalOpen(true);
        }}
      />

      {/* Host & Go Live 1-Click Deployment Bundle Modal */}
      <HostAndGoLiveModal
        isOpen={isHostModalOpen}
        onClose={() => setIsHostModalOpen(false)}
      />
    </div>
  );
}
