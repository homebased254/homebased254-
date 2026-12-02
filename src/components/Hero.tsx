import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowRight,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Maximize2,
  MessageSquare,
  Phone,
  Play,
  Sparkles,
  UserCheck,
  Video,
  Wrench,
  X
} from 'lucide-react';
import {
  PASS_PRICE_KSH,
  DEFAULT_TECHNICIAN_REG_PRICE_KSH,
  getStoredShowcaseMedia,
  getStoredFeaturedVideo,
  ShowcaseMediaItem,
  FeaturedVideoConfig,
  DEFAULT_SHOWCASE_ITEMS
} from '../utils/session';
import { OFFICE_PHONE, OFFICE_PHONE_DISPLAY, SessionPass, UserRole } from '../types';

function toYouTubeEmbedUrl(url: string, autoplay = true): string {
  try {
    let embed = url;
    if (url.includes('watch?v=')) {
      embed = url.replace('watch?v=', 'embed/');
    } else if (url.includes('youtu.be/')) {
      embed = url.replace('youtu.be/', 'www.youtube.com/embed/');
    }
    const sep = embed.includes('?') ? '&' : '?';
    return autoplay ? `${embed}${sep}autoplay=1&mute=1&playsinline=1` : embed;
  } catch {
    return url;
  }
}

function isEmbedVideoUrl(url: string): boolean {
  return url.includes('youtube.com') || url.includes('youtu.be') || url.includes('vimeo.com');
}

const HeroApplianceShowcase: React.FC = () => {
  const [items, setItems] = useState<ShowcaseMediaItem[]>(() => getStoredShowcaseMedia());
  const [featuredVideo, setFeaturedVideo] = useState<FeaturedVideoConfig>(() => getStoredFeaturedVideo());
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isVideoModalOpen, setIsVideoModalOpen] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const handleSync = () => {
      setItems(getStoredShowcaseMedia());
      setFeaturedVideo(getStoredFeaturedVideo());
    };
    window.addEventListener('app_data_sync', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('app_data_sync', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  const slides = useMemo<ShowcaseMediaItem[]>(() => {
    const base = items && items.length > 0 ? items : DEFAULT_SHOWCASE_ITEMS;
    if (featuredVideo.enabled && featuredVideo.videoUrl) {
      const videoSlide: ShowcaseMediaItem = {
        id: 'featured-workshop-video',
        title: featuredVideo.title || 'Live Repair & Workshop Demonstration',
        category: 'Workshop Video',
        image: featuredVideo.thumbnailUrl || base[0]?.image || DEFAULT_SHOWCASE_ITEMS[0].image,
        fallback: DEFAULT_SHOWCASE_ITEMS[0].fallback,
        caption: featuredVideo.description || 'Certified field technicians restoring appliances and electrical systems',
        tag: 'Repair Video',
        isVideo: true,
        videoUrl: featuredVideo.videoUrl
      };
      return [base[0], videoSlide, ...base.slice(1)];
    }
    return base;
  }, [items, featuredVideo]);

  useEffect(() => {
    if (activeIndex >= slides.length) {
      setActiveIndex(0);
    }
  }, [slides.length, activeIndex]);

  useEffect(() => {
    if (slides.length <= 1 || isPaused || isVideoModalOpen) return;
    const currentSlide = slides[activeIndex];
    const delayMs = currentSlide?.isVideo ? 8000 : 4500;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, delayMs);
    return () => clearInterval(timer);
  }, [slides, activeIndex, isPaused, isVideoModalOpen]);

  const current = slides[activeIndex] || slides[0];
  const currentIsVideo = Boolean(current?.isVideo && current?.videoUrl);
  const visibleThumbs = slides.slice(0, 6);

  const handlePrev = () => {
    setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const handleNext = () => {
    setActiveIndex((prev) => (prev + 1) % slides.length);
  };

  return (
    <div
      className="space-y-2 sm:space-y-2.5"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      {/* Main Sliding Image & Video Stage */}
      <div className="relative rounded-2xl overflow-hidden shadow-2xl border-2 border-slate-200 group bg-slate-900 h-[280px] sm:h-[350px] md:h-[400px]">
        {currentIsVideo && current.videoUrl ? (
          isEmbedVideoUrl(current.videoUrl) ? (
            <iframe
              key={current.id}
              src={toYouTubeEmbedUrl(current.videoUrl, true)}
              title={current.title}
              className="w-full h-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <video
              key={current.id}
              src={current.videoUrl}
              poster={current.image}
              autoPlay
              muted
              loop
              playsInline
              controls
              className="w-full h-full object-cover bg-slate-950"
            />
          )
        ) : failedImages[current.id] ? (
          <div className="w-full h-full bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 flex flex-col items-center justify-center p-6 text-center text-white">
            <Wrench className="w-10 h-10 text-orange-400 mb-2" />
            <div className="font-extrabold text-base sm:text-lg">{current.title}</div>
            <div className="text-xs text-slate-300 mt-1 max-w-sm">{current.caption}</div>
          </div>
        ) : (
          <img
            key={current.id}
            src={current.image}
            alt={current.title}
            className="w-full h-full object-cover transition-all duration-700 brightness-[1.05] contrast-[1.05]"
            referrerPolicy="no-referrer"
            onError={(e) => {
              if (current.fallback && e.currentTarget.src !== current.fallback) {
                e.currentTarget.src = current.fallback;
              } else {
                setFailedImages((prev) => ({ ...prev, [current.id]: true }));
              }
            }}
          />
        )}

        {/* Top Slide Label & Video Expand Control */}
        <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between pointer-events-none">
          <span className="px-2.5 py-1 rounded-md text-[10px] sm:text-xs font-black uppercase tracking-wider bg-orange-500 text-white shadow-md flex items-center gap-1.5">
            {currentIsVideo && <Video className="w-3.5 h-3.5 text-white" />}
            <span>{currentIsVideo ? 'Live Workshop Video' : 'Actively Being Repaired'}</span>
          </span>

          <div className="flex items-center gap-1.5 pointer-events-auto">
            {featuredVideo.enabled && featuredVideo.videoUrl && (
              <button
                type="button"
                onClick={() => setIsVideoModalOpen(true)}
                className="px-2.5 py-1 rounded-md bg-slate-950/80 hover:bg-slate-900 text-white text-[10px] sm:text-xs font-bold flex items-center gap-1 backdrop-blur-xs cursor-pointer transition-colors"
                title="Watch full workshop demonstration video"
              >
                <Maximize2 className="w-3 h-3 text-orange-400" />
                <span>Full Video</span>
              </button>
            )}
            <span className="px-2 py-1 rounded-md bg-slate-950/70 text-white text-[10px] sm:text-xs font-mono font-bold backdrop-blur-xs">
              {activeIndex + 1}/{slides.length}
            </span>
          </div>
        </div>

        {/* Left / Right Slide Controls */}
        {slides.length > 1 && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous slide"
              className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-slate-950/65 hover:bg-slate-950/90 text-white flex items-center justify-center transition-all cursor-pointer backdrop-blur-xs"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Next slide"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-slate-950/65 hover:bg-slate-950/90 text-white flex items-center justify-center transition-all cursor-pointer backdrop-blur-xs"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}

        {/* Bottom Caption Gradient Overlay */}
        {!currentIsVideo && (
          <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-slate-950/95 via-slate-950/60 to-transparent pt-10 pb-3 sm:pb-4 px-3.5 sm:px-5 flex flex-col justify-end text-white pointer-events-none">
            <h3 className="text-sm sm:text-xl lg:text-2xl font-black text-white tracking-tight drop-shadow-md leading-snug">
              {current.title}
            </h3>
            <p className="text-[11px] sm:text-xs font-bold text-slate-100 mt-0.5 drop-shadow-sm line-clamp-1">
              {current.caption}
            </p>
          </div>
        )}
      </div>

      {/* Featured Video Button (if configured in Admin) */}
      {featuredVideo.enabled && featuredVideo.videoUrl && (
        <button
          type="button"
          onClick={() => setIsVideoModalOpen(true)}
          className="w-full py-2 px-4 bg-gradient-to-r from-purple-700 via-indigo-700 to-sky-700 hover:from-purple-800 hover:to-sky-800 text-white rounded-xl font-black text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer group"
        >
          <div className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center group-hover:scale-110 transition-transform">
            <Play className="w-3 h-3 fill-white text-white ml-0.5" />
          </div>
          <span>{featuredVideo.title || 'Watch Live Workshop & Repair Demonstration'}</span>
        </button>
      )}

      {/* Static Thumbnail Switcher Buttons below main photo */}
      <div
        className="grid gap-1.5 sm:gap-2"
        style={{ gridTemplateColumns: `repeat(${Math.max(1, visibleThumbs.length)}, minmax(0, 1fr))` }}
      >
        {visibleThumbs.map((item, idx) => {
          const isThumbVideo = Boolean(item.isVideo && item.videoUrl);
          return (
            <button
              key={item.id || idx}
              type="button"
              onClick={() => setActiveIndex(idx)}
              className={`relative rounded-xl overflow-hidden border-2 transition-all p-0.5 sm:p-1 text-left cursor-pointer transform hover:-translate-y-0.5 ${
                activeIndex === idx
                  ? 'border-orange-500 ring-2 ring-orange-500/40 bg-orange-50 shadow-md'
                  : 'border-slate-300 hover:border-orange-300 bg-white shadow-xs'
              }`}
            >
              <div className="h-11 sm:h-14 w-full rounded-lg overflow-hidden bg-slate-100 mb-1 relative">
                <img
                  src={item.image}
                  alt={item.tag}
                  className="w-full h-full object-cover brightness-[1.03] contrast-[1.03]"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    if (item.fallback && e.currentTarget.src !== item.fallback) {
                      e.currentTarget.src = item.fallback;
                    }
                  }}
                />
                {isThumbVideo && (
                  <div className="absolute inset-0 bg-slate-950/45 flex items-center justify-center">
                    <Play className="w-3.5 h-3.5 text-white fill-white" />
                  </div>
                )}
              </div>
              <div className="text-[9px] sm:text-[11px] font-black text-slate-950 truncate leading-tight mt-0.5 px-0.5">
                {item.tag}
              </div>
            </button>
          );
        })}
      </div>

      {/* Video Player Modal */}
      {isVideoModalOpen && featuredVideo.videoUrl && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl space-y-3">
            <div className="flex items-center justify-between p-4 border-b border-slate-800 text-white">
              <div className="flex items-center gap-2">
                <Video className="w-5 h-5 text-sky-400" />
                <h3 className="font-bold text-sm sm:text-base">{featuredVideo.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsVideoModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg cursor-pointer"
                aria-label="Close video modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 pt-0">
              <div className="aspect-video w-full rounded-xl overflow-hidden bg-black">
                {isEmbedVideoUrl(featuredVideo.videoUrl) ? (
                  <iframe
                    src={toYouTubeEmbedUrl(featuredVideo.videoUrl, true)}
                    title={featuredVideo.title || 'Workshop Video'}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                ) : (
                  <video
                    src={featuredVideo.videoUrl}
                    controls
                    autoPlay
                    className="w-full h-full object-contain"
                  />
                )}
              </div>
              {featuredVideo.description && (
                <p className="text-xs text-slate-300 mt-3">{featuredVideo.description}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface HeroProps {
  session: SessionPass | null;
  onLoginAsCustomer: () => void;
  onLoginAsTechnician: () => void;
  onProceedToPortal: (role: UserRole) => void;
  isFreeRegistrationEnabled?: boolean;
}

export const Hero: React.FC<HeroProps> = ({
  session,
  onLoginAsCustomer,
  onLoginAsTechnician,
  onProceedToPortal,
  isFreeRegistrationEnabled = true
}) => {
  const isLoggedIn = Boolean(session && session.active);
  const normalizedRole: UserRole = (session?.role as string) === 'client' ? 'customer' : (session?.role || 'customer');

  return (
    <section className="relative overflow-hidden bg-white border-b border-slate-200">
      {/* Subtle brand color glow accents */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-orange-200/25 rounded-full blur-3xl pointer-events-none -translate-y-1/2" />
      <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-purple-200/25 rounded-full blur-3xl pointer-events-none translate-y-1/2" />
      <div className="absolute top-1/2 left-1/2 w-80 h-80 bg-amber-200/25 rounded-full blur-3xl pointer-events-none -translate-x-1/2" />

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-3 pb-10 sm:pt-6 sm:pb-12 lg:pt-8 lg:pb-14 relative">
        {/* TOP ABOVE-THE-FOLD BAND: Business Name Headline + Sliding Images/Videos + Strictly 2 Hero Entry Buttons */}
        <div className="grid grid-cols-1 lg:grid-cols-12 lg:grid-rows-[auto_auto] gap-3 sm:gap-5 lg:gap-x-10 lg:gap-y-5 items-center">
          {/* Block A: Full Business Name Headline at Top */}
          <div className="lg:col-span-6 lg:col-start-1 lg:row-start-1 lg:self-end">
            <h1
              className="text-lg sm:text-3xl lg:text-4xl font-extrabold text-slate-900 tracking-tight leading-[1.12]"
              style={{ textWrap: 'balance' }}
            >
              HOME BASED <span className="text-orange-600">ELECTRONICS</span>, <span className="text-amber-600">ELECTRICAL</span> &amp; <span className="text-purple-600">REFRIGERATION</span> SERVICES
            </h1>
          </div>

          {/* Block B: Sliding Images & Videos Stage */}
          <div className="lg:col-span-6 lg:col-start-7 lg:row-start-1 lg:row-span-2">
            <HeroApplianceShowcase />
          </div>

          {/* Block C: Strictly ONE Customer Entry Button & ONE Technician Entry Button */}
          <div className="lg:col-span-6 lg:col-start-1 lg:row-start-2 lg:self-start">
            {!isLoggedIn ? (
              <div className="max-w-xl space-y-2.5 sm:space-y-3.5">
                {/* 1. ONLY Customer Entry Button (Strictly triggers ZetuPay M-Pesa Payment) */}
                <button
                  type="button"
                  onClick={onLoginAsCustomer}
                  className="w-full group relative overflow-hidden p-3.5 sm:p-5 rounded-2xl text-white shadow-2xl transition-all text-left cursor-pointer transform hover:-translate-y-1 active:translate-y-0 border-2 border-orange-200/60 ring-2 sm:ring-4 ring-orange-500/25"
                  style={{
                    backgroundColor: '#FF6F3C',
                    boxShadow: '0 8px 30px rgba(255, 111, 60, 0.45)'
                  }}
                >
                  <div className="flex items-center justify-between mb-1 sm:mb-1.5">
                    <span className="text-[10px] sm:text-xs font-black uppercase tracking-wider text-orange-950 bg-amber-200 px-2.5 py-0.5 rounded-full flex items-center gap-1.5 shadow-xs">
                      <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-orange-900 fill-orange-900" />
                      <span>Instant 24-Hour Pass · Ksh. {PASS_PRICE_KSH} ($0.40 USD)</span>
                    </span>
                    <ArrowRight className="w-5 h-5 sm:w-6 sm:h-6 text-white group-hover:translate-x-2 transition-transform shrink-0" />
                  </div>
                  <div className="text-lg sm:text-2xl lg:text-3xl font-black text-white leading-tight drop-shadow-xs tracking-wide">
                    CUSTOMER ENTRY · LOG IN
                  </div>
                  <div className="text-[11px] sm:text-sm text-orange-50 font-semibold mt-0.5 sm:mt-1 truncate">
                    Pay with ZetuPay M-Pesa STK Push · Instant Doorstep Dispatch
                  </div>
                </button>

                {/* 2. ONLY Technician Entry Button */}
                <button
                  type="button"
                  onClick={onLoginAsTechnician}
                  className={`w-full group relative overflow-hidden p-3.5 sm:p-4.5 rounded-2xl text-white shadow-2xl transition-all text-left cursor-pointer transform hover:-translate-y-1 active:translate-y-0 border-2 ${
                    isFreeRegistrationEnabled
                      ? 'border-purple-300/80 ring-2 sm:ring-4 ring-purple-500/30 bg-gradient-to-r from-purple-600 via-fuchsia-600 to-purple-700 hover:from-purple-500 hover:to-purple-600 neon-glow-purple'
                      : 'border-purple-400/80 ring-2 sm:ring-4 ring-purple-500/30 bg-gradient-to-r from-purple-700 via-indigo-700 to-purple-800 hover:from-purple-600 hover:to-indigo-600 shadow-purple-950/50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] sm:text-xs font-black uppercase tracking-wider text-purple-950 bg-fuchsia-200 px-2.5 py-0.5 rounded-full flex items-center gap-1.5 shadow-xs">
                      <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-purple-900 fill-purple-900" />
                      <span>
                        {isFreeRegistrationEnabled
                          ? 'Ksh. 0 Free Direct Entry · Admin Approval Required'
                          : `Ksh. ${DEFAULT_TECHNICIAN_REG_PRICE_KSH} Verified Registration · Instant Membership`}
                      </span>
                    </span>
                    <ArrowRight className="w-5 h-5 text-white group-hover:translate-x-2 transition-transform shrink-0" />
                  </div>
                  <div className="text-lg sm:text-2xl font-black text-white leading-tight tracking-wide drop-shadow-sm">
                    {isFreeRegistrationEnabled ? 'TECHNICIAN DIRECT PASS' : 'TECHNICIAN ENTRY & REGISTRATION'}
                  </div>
                  <div className="text-[11px] sm:text-xs text-purple-100 font-semibold mt-0.5 truncate">
                    {isFreeRegistrationEnabled
                      ? 'Fill registration form to submit to admin for approval · Remembered by National ID'
                      : `Complete registration form & pay Ksh. ${DEFAULT_TECHNICIAN_REG_PRICE_KSH} to automatically become member`}
                  </div>
                </button>
              </div>
            ) : session && (normalizedRole === 'customer' || normalizedRole === 'technician') ? (
              <div className="max-w-xl bg-slate-900 text-white p-4 sm:p-5 rounded-2xl shadow-xl border border-slate-800 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                      Active Pass Verified
                    </span>
                  </div>
                  <span className="text-xs text-slate-300">
                    Logged in: <strong className="text-white capitalize">{session.name}</strong> ({normalizedRole})
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {normalizedRole === 'customer'
                    ? 'Your diagnostic session is active. You are already logged in — click below to go directly to your customer dashboard.'
                    : 'Your technician session is active. Click below to proceed to your technician jobs dashboard.'}
                </p>
                <button
                  type="button"
                  onClick={() => onProceedToPortal(normalizedRole)}
                  className="w-full py-3.5 px-6 rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 text-white bg-gradient-to-r from-orange-500 via-sky-500 to-purple-600 hover:from-orange-600 hover:to-purple-700 shadow-lg cursor-pointer transition-all transform hover:scale-[1.01]"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>
                    {normalizedRole === 'customer'
                      ? 'Proceed Directly to Customer Dashboard'
                      : 'Proceed Directly to Technician Dashboard'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ) : null}
          </div>
        </div>

        {/* SHIFTED DOWNWARDS: Welcome Notes (Customers & Technicians) + Retained Front Page Information */}
        <div className="mt-8 sm:mt-10 pt-6 sm:pt-8 border-t border-slate-200 space-y-6">
          {/* Welcome Note Card for Customers & Technicians (Shifted downwards below entry buttons & showcase) */}
          <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-br from-amber-50/90 via-orange-50/60 to-amber-100/40 border-2 border-amber-400/90 shadow-xl shadow-amber-500/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-amber-950 bg-amber-200/90 px-3 py-1 rounded-md border border-amber-300/80">
                Doorstep Service · Countrywide Across All 47 Counties of Kenya
              </span>
              <span className="text-[10px] font-extrabold text-emerald-800 bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 rounded-full">
                Verified Active Technicians
              </span>
            </div>

            <div className="space-y-1.5">
              <h2 className="text-base sm:text-lg font-black text-amber-950 tracking-tight">
                Welcome to Kenya&apos;s Premier On-Demand Home Appliance &amp; Electrical Restoration Desk
              </h2>
              <p className="text-xs sm:text-sm font-bold text-slate-800 leading-relaxed">
                <strong>For Customers:</strong> We rescue <strong className="text-orange-700">dead fridges &amp; freezers</strong>, restore <strong className="text-amber-800">tripped power &amp; breaker boards</strong>, and repair <strong className="text-slate-900">leaking washing machines, cookers &amp; smart TVs</strong> at your doorstep in under 30 minutes—backed by our stamped 30-day workmanship warranty.
              </p>
              <p className="text-xs sm:text-sm font-bold text-slate-800 leading-relaxed">
                <strong>For Technicians:</strong> Certified electrical, refrigeration, and electronics specialists across all 47 counties can sign in via the Technician Entry button above, complete the registration form once (remembered by National ID), and receive direct nearby repair dispatches.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-bold text-amber-950">
              <span className="flex items-center gap-1.5 text-amber-900 bg-white/70 px-2.5 py-1 rounded-lg border border-amber-200">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>20–30 Min Doorstep Arrival</span>
              </span>
              <span className="flex items-center gap-1.5 text-amber-900 bg-white/70 px-2.5 py-1 rounded-lg border border-amber-200">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>30-Day Guarantee Stamped Receipt</span>
              </span>
              <span className="flex items-center gap-1.5 text-amber-900 bg-white/70 px-2.5 py-1 rounded-lg border border-amber-200">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Live Doorstep GPS Radar</span>
              </span>
            </div>
          </div>

          {/* Retained Front-Page Overview, Pass Banner, Hotline & Trust Markers */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-700">
                <span className="text-orange-700 flex items-center gap-1 font-black">
                  <MapPin className="w-4 h-4 text-orange-600" /> Operating Countrywide Across All 47 Counties
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-sky-700 font-bold">Electronics, Electrical &amp; Refrigeration</span>
                <span className="text-slate-400">·</span>
                <span className="text-purple-700 font-bold">Highly Qualified &amp; Vetted Technicians</span>
              </div>

              <p className="text-sm sm:text-base text-slate-800 font-bold leading-relaxed">
                Connecting households and commercial establishments across all 47 Kenyan counties with vetted, certified technicians for electronic boards, domestic &amp; commercial refrigeration, cooling, water pumps, and electrical installations.
              </p>

              {/* Trust Markers */}
              <div className="pt-1 flex flex-wrap items-center gap-y-2 gap-x-6 text-xs text-slate-800 font-extrabold">
                <span className="flex items-center gap-1.5">
                  <CheckCircle className="w-4 h-4 text-emerald-600" />
                  Highly Qualified Electricians
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle className="w-4 h-4 text-sky-600" />
                  Certified RAC &amp; Electronics Specialists
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle className="w-4 h-4 text-cyan-600" />
                  30-Day Guarantee Stamp
                </span>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4">
              {/* Pass and Pay notice banner */}
              <div className="p-4 bg-amber-50/70 border-2 border-amber-300 rounded-xl space-y-1.5 text-xs text-slate-900 shadow-sm">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-black text-slate-950 flex items-center gap-1.5 text-xs sm:text-sm">
                    <Clock className="w-4 h-4 text-orange-600" />
                    Active 24-Hour Access Pass (Ksh. {PASS_PRICE_KSH})
                  </span>
                  <span className="font-black text-emerald-900 bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 rounded flex items-center gap-1">
                    Pay via Instant M-Pesa PIN Prompt
                  </span>
                </div>
                <p className="text-xs text-slate-800 font-bold leading-snug">
                  Every repair completed on-site includes an official digital receipt stamped with an authentic <strong className="text-slate-950 font-black">30-day workmanship warranty guarantee</strong>.
                </p>
              </div>

              {/* Direct Office Hotline Links */}
              <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
                <span className="text-slate-800 font-extrabold">Office Helpline (Call &amp; WhatsApp):</span>
                <a
                  href={`tel:${OFFICE_PHONE}`}
                  className="text-emerald-800 hover:text-emerald-950 font-mono font-black flex items-center gap-1 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200"
                >
                  <Phone className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{OFFICE_PHONE_DISPLAY}</span>
                </a>
                <a
                  href={`https://wa.me/${OFFICE_PHONE.replace(/[^0-9]/g, '')}?text=Hello%20HOME%20BASED%20ELECTRONICS,%20ELECTRICAL%20AND%20REFRIGERATION%20SERVICES`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sky-800 hover:text-sky-950 font-black flex items-center gap-1 bg-sky-50 px-2.5 py-1 rounded-lg border border-sky-200"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-sky-700" />
                  <span>WhatsApp Office</span>
                </a>
              </div>
            </div>
          </div>

          {/* 4-Column Quick Capability Strip below Hero */}
          <div className="pt-6 border-t border-slate-200 grid grid-cols-2 md:grid-cols-4 gap-6">
            <div className="space-y-1">
              <div className="text-xs uppercase font-black text-orange-600 tracking-wider">Refrigeration</div>
              <div className="text-sm font-extrabold text-slate-950">Fridges &amp; Deep Freezers</div>
              <div className="text-xs font-bold text-slate-700">Gas top-up, inverter compressor &amp; cold rooms</div>
            </div>

            <div className="space-y-1">
              <div className="text-xs uppercase font-black text-sky-600 tracking-wider">Electronics &amp; PCB</div>
              <div className="text-sm font-extrabold text-slate-950">Circuit Boards &amp; Sensors</div>
              <div className="text-xs font-bold text-slate-700">Inverter boards, AC sensors &amp; digital displays</div>
            </div>

            <div className="space-y-1">
              <div className="text-xs uppercase font-black text-purple-600 tracking-wider">Power &amp; Wiring</div>
              <div className="text-sm font-extrabold text-slate-950">Consumer Units &amp; Breakers</div>
              <div className="text-xs font-bold text-slate-700">MCB tripping, phase fault tracing &amp; instant showers</div>
            </div>

            <div className="space-y-1">
              <div className="text-xs uppercase font-black text-emerald-600 tracking-wider">Locations Covered</div>
              <div className="text-sm font-extrabold text-slate-950">Countrywide · All 47 Counties</div>
              <div className="text-xs font-bold text-slate-700">M-Pesa PIN Pay · Call: {OFFICE_PHONE_DISPLAY}</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Hero;
