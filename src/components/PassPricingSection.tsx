import React from 'react';
import { Clock, Check, Phone, MessageSquare } from 'lucide-react';
import { PASS_PRICE_KSH, DEFAULT_TECHNICIAN_REG_PRICE_KSH } from '../utils/session';
import { OFFICE_PHONE, OFFICE_PHONE_DISPLAY } from '../types';

interface PassPricingSectionProps {
  isFreeRegistrationEnabled?: boolean;
}

export const PassPricingSection: React.FC<PassPricingSectionProps> = ({
  isFreeRegistrationEnabled = true
}) => {
  return (
    <section id="pass-details" className="py-16 bg-white border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        <div className="text-center max-w-3xl mx-auto mb-12">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-cyan-50 border border-cyan-200 rounded-full text-xs font-semibold text-cyan-800 mb-2">
            <Clock className="w-3.5 h-3.5 text-emerald-600" />
            <span>ZetuPay · Instant M-Pesa 24-Hour Pass Activation</span>
          </div>
          <h2 className="text-3xl font-extrabold text-slate-900 tracking-tight">
            Transparent Pricing &amp; Service Guarantee
          </h2>
          <p className="text-base text-slate-600 mt-2">
            Operating <strong className="text-slate-900">countrywide across all 47 counties of Kenya</strong> with highly qualified, vetted technicians and 30-day workmanship guarantees.
          </p>
        </div>

        {/* Informational Pricing Breakdown Cards (Entry is triggered exclusively via Hero Entry Buttons) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-4xl mx-auto">
          
          {/* Customer Pass Card */}
          <div className="bg-gradient-to-br from-orange-50/80 to-white rounded-2xl border-2 border-orange-300 p-8 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-black uppercase tracking-wider text-orange-900 bg-orange-200 px-3 py-1 rounded-md border border-orange-300">
                  Customer Pass
                </span>
                <span className="font-mono text-2xl font-black text-slate-950">
                  Ksh. {PASS_PRICE_KSH}
                </span>
              </div>

              <h3 className="text-xl font-black text-slate-950 mb-2">
                24 Hours Active Diagnostic Access
              </h3>
              <p className="text-xs text-slate-800 mb-6 font-semibold leading-relaxed">
                Pay Ksh. {PASS_PRICE_KSH} via instant M-Pesa PIN prompt using the Customer Entry button above to mark broken appliances, match certified standby technicians across all 47 counties, and receive a 30-day workmanship guarantee.
              </p>

              <ul className="space-y-3 text-xs text-slate-900 font-bold mb-6">
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Mark multiple items (fridge, deep freezer, breakers, cooker, smart TV)</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Instant algorithm match with highly qualified certified experts</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Post pending job broadcast if no standby technician is in your area</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Customer payment after job done + 30-day guarantee official receipt</span>
                </li>
              </ul>
            </div>

            <div className="p-3 rounded-xl border bg-orange-100/70 border-orange-300 text-center">
              <p className="text-xs font-bold text-orange-950">
                Activated via ZetuPay M-Pesa STK Push from the Customer Entry button at the top of the page.
              </p>
            </div>
          </div>

          {/* Technician Pass Card */}
          <div className="bg-gradient-to-br from-purple-50/80 to-white rounded-2xl border-2 border-purple-300 p-8 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-black uppercase tracking-wider text-purple-950 bg-purple-200 px-3 py-1 rounded-md border border-purple-300">
                  Technician Registration
                </span>
                <span className="font-mono text-2xl font-black text-slate-950">
                  {isFreeRegistrationEnabled ? 'Ksh. 0' : `Ksh. ${DEFAULT_TECHNICIAN_REG_PRICE_KSH}`}
                </span>
              </div>

              <h3 className="text-xl font-black text-slate-950 mb-2">
                Certified Membership &amp; Skill Verification
              </h3>
              <p className="text-xs text-slate-800 mb-6 font-semibold leading-relaxed">
                {isFreeRegistrationEnabled
                  ? 'Complete your registration form using the Technician Entry button at the top to submit your National ID for admin review with zero upfront fees.'
                  : `Complete your registration form and pay Ksh. ${DEFAULT_TECHNICIAN_REG_PRICE_KSH} via ZetuPay M-Pesa from the Technician Entry button at the top to automatically become a verified member.`}
              </p>

              <ul className="space-y-3 text-xs text-slate-900 font-bold mb-6">
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
                  <span>Fair 85% technician payout / 15% platform maintenance split</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
                  <span>Select which appliances you specialize in across your operating county</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
                  <span>System permanently remembers your profile and status by National ID</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
                  <span>Immediate access to incoming customer dispatch notifications</span>
                </li>
              </ul>
            </div>

            <div className={`p-3 rounded-xl border text-center ${isFreeRegistrationEnabled ? 'bg-purple-100/70 border-purple-300' : 'bg-amber-100/70 border-amber-300'}`}>
              <p className={`text-xs font-bold ${isFreeRegistrationEnabled ? 'text-purple-950' : 'text-amber-950'}`}>
                {isFreeRegistrationEnabled
                  ? 'Free Direct Pass is active. Use Technician Direct Pass at the top to register with your National ID.'
                  : `Paid registration enforced. Use Technician Entry at the top to register and pay Ksh. ${DEFAULT_TECHNICIAN_REG_PRICE_KSH}.`}
              </p>
            </div>
          </div>

        </div>

        {/* Support Hotline banner */}
        <div className="mt-12 bg-amber-50/60 rounded-2xl p-6 border-2 border-amber-200 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="space-y-1 text-center sm:text-left">
            <h4 className="text-sm font-black text-slate-950">Need Assistance or Dispatch Support?</h4>
            <p className="text-xs font-bold text-slate-800">
              Central dispatch desk coordinates field dispatches countrywide across all 47 counties. Call or WhatsApp our hotline directly.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <a
              href={`tel:${OFFICE_PHONE}`}
              className="py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl flex items-center gap-2 transition-colors"
            >
              <Phone className="w-3.5 h-3.5 text-emerald-400" />
              <span>{OFFICE_PHONE_DISPLAY}</span>
            </a>
            <a
              href={`https://wa.me/${OFFICE_PHONE.replace(/[^0-9]/g, '')}?text=Hello%20HOME%20BASED%20ELECTRONICS,%20ELECTRICAL%20AND%20REFRIGERATION%20SERVICES`}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center gap-2 transition-colors"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </a>
          </div>
        </div>

      </div>
    </section>
  );
};

export default PassPricingSection;
