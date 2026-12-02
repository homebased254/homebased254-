import React, { useEffect, useState } from 'react';
import { Clock, Wrench, LogOut, User, Hammer } from 'lucide-react';
import { SessionPass } from '../types';
import { formatTimeRemaining } from '../utils/session';

interface HeaderProps {
  session: SessionPass | null;
  onLogout: () => void;
  activeView: 'home' | 'customer' | 'technician' | 'admin';
  onNavigate: (view: 'home' | 'customer' | 'technician' | 'admin') => void;
}

export const Header: React.FC<HeaderProps> = ({
  session,
  onLogout,
  activeView,
  onNavigate
}) => {
  const [timeRemaining, setTimeRemaining] = useState<string>('');

  useEffect(() => {
    if (!session || !session.active) return;

    const updateTimer = () => {
      setTimeRemaining(formatTimeRemaining(session.activeUntil));
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [session]);

  const normalizedRole = (session?.role as string) === 'client' ? 'customer' : session?.role;

  return (
    <header className="sticky top-0 z-40 bg-white/98 backdrop-blur-md border-b border-slate-200 shadow-xs">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-4">
        {/* Zone 1: Full Business Name at Top */}
        <div className="flex flex-col items-start gap-1 min-w-0 shrink">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="text-left flex items-center gap-2 sm:gap-2.5 group cursor-pointer"
          >
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-orange-500 via-sky-500 to-purple-600 flex items-center justify-center text-white shadow-md shadow-sky-500/20 group-hover:scale-105 transition-transform shrink-0">
              <Wrench className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-extrabold text-[11px] sm:text-sm md:text-base tracking-tight text-slate-900 group-hover:text-sky-700 transition-colors leading-tight">
                HOME BASED <span className="text-orange-600">ELECTRONICS</span>, <span className="text-sky-600">ELECTRICAL</span> &amp; <span className="text-purple-600">REFRIGERATION</span>
              </span>
              <span className="hidden sm:block text-[10px] tracking-wider uppercase font-bold text-slate-600">
                Countrywide Kenya · All 47 Counties Covered · Verified Field Technicians
              </span>
            </div>
          </button>

          {/* VISIBLE RED LOG OUT BUTTON UPPER LEFT BELOW BUSINESS NAME WHEN LOGGED IN */}
          {session && session.active && (
            <div className="pl-10 sm:pl-11.5 flex items-center gap-2">
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-red-600 hover:bg-red-700 active:bg-red-800 text-white font-black text-[11px] uppercase tracking-wider rounded-lg shadow-sm border border-red-500 transition-all cursor-pointer"
                title="Log out and end active session"
              >
                <LogOut className="w-3 h-3 text-white stroke-[2.5]" />
                <span>LOG OUT</span>
                <span className="text-red-100 font-semibold normal-case text-[10px] font-mono">
                  ({session.name ? session.name.split(' ')[0] : normalizedRole})
                </span>
              </button>
              <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md hidden sm:inline-block">
                Active Pass
              </span>
            </div>
          )}
        </div>

        {/* Zone 2: Informational Navigation Links */}
        <nav className="hidden xl:flex items-center gap-5 text-xs font-semibold text-slate-600 whitespace-nowrap shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className={`transition-colors hover:text-slate-900 cursor-pointer ${
              activeView === 'home' ? 'text-slate-950 font-bold' : ''
            }`}
          >
            Home Overview
          </button>
          <a
            href="#services"
            onClick={(e) => {
              if (activeView !== 'home') {
                e.preventDefault();
                onNavigate('home');
                setTimeout(() => {
                  document.getElementById('services')?.scrollIntoView({ behavior: 'smooth' });
                }, 100);
              }
            }}
            className="hover:text-slate-900 transition-colors"
          >
            Services List
          </a>
          <a
            href="#pass-details"
            onClick={(e) => {
              if (activeView !== 'home') {
                e.preventDefault();
                onNavigate('home');
                setTimeout(() => {
                  document.getElementById('pass-details')?.scrollIntoView({ behavior: 'smooth' });
                }, 100);
              }
            }}
            className="hover:text-slate-900 transition-colors"
          >
            Ksh. 50 (24h Pass)
          </a>
        </nav>

        {/* Zone 3: Active Session Controls Only (No extra landing-page entry buttons) */}
        {session && session.active && (
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-100 rounded-xl border border-slate-200 text-xs">
              <Clock className="w-3.5 h-3.5 text-orange-600" />
              <span className="font-mono font-bold text-slate-900 tabular-nums">{timeRemaining}</span>
              <span className="text-slate-300">|</span>
              <span className="font-bold text-purple-700 capitalize">{normalizedRole}</span>
            </div>

            {normalizedRole === 'customer' ? (
              <button
                type="button"
                onClick={() => onNavigate('customer')}
                className="px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-black text-white bg-orange-600 hover:bg-orange-700 rounded-xl shadow-md shadow-orange-500/20 transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5"
              >
                <User className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Customer Dashboard</span>
                <span className="sm:hidden">Portal</span>
              </button>
            ) : normalizedRole === 'technician' ? (
              <button
                type="button"
                onClick={() => onNavigate('technician')}
                className="px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-black text-white bg-purple-700 hover:bg-purple-800 rounded-xl shadow-md shadow-purple-700/20 transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5"
              >
                <Hammer className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Technician Jobs Dashboard</span>
                <span className="sm:hidden">Jobs</span>
              </button>
            ) : null}
          </div>
        )}
      </div>
    </header>
  );
};

export default Header;
