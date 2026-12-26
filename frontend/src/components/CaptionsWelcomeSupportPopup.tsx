import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Headphones, HeartHandshake, MessageSquareHeart, Sparkles, Tag, X } from 'lucide-react';
import cakLogo from '../assets/aboutme.png';
import { API_BASE_URL, makeAuthenticatedRequest } from '../auth';
import StarRating from './StarRating';

export const WELCOME_POPUP_DISMISSED_KEY = 'eh_cak_welcome_dismissed';

interface CaptionsWelcomeSupportPopupProps {
  visible: boolean;
  onDismiss: () => void;
  onContactSupport: () => void;
  isDark?: boolean;
  userEmail?: string;
}

const VISIBLE_DURATION_MS = 11000;
const FADE_OUT_DURATION_MS = 700;

const CaptionsWelcomeSupportPopup: React.FC<CaptionsWelcomeSupportPopupProps> = ({
  visible,
  onDismiss,
  onContactSupport,
  isDark = true,
  userEmail,
}) => {
  const [phase, setPhase] = useState<'entering' | 'visible' | 'fading'>('entering');
  const [isPaused, setIsPaused] = useState(false);

  // Inline quick rating state (rate without leaving workspace)
  const [quickRating, setQuickRating] = useState(0);
  const [quickNote, setQuickNote] = useState('');
  const [isSubmittingRating, setIsSubmittingRating] = useState(false);
  const [ratingSaved, setRatingSaved] = useState(false);
  const [ratingError, setRatingError] = useState<string | null>(null);

  const fadeTimerRef = useRef<number | null>(null);
  const removeTimerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (fadeTimerRef.current !== null) {
      window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    if (removeTimerRef.current !== null) {
      window.clearTimeout(removeTimerRef.current);
      removeTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!visible) {
      clearTimers();
      return;
    }
    setPhase('entering');
    const raf = requestAnimationFrame(() => {
      setPhase('visible');
    });
    return () => cancelAnimationFrame(raf);
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    clearTimers();
    if (isPaused || quickRating > 0 || isSubmittingRating) {
      return;
    }
    fadeTimerRef.current = window.setTimeout(() => {
      setPhase('fading');
      removeTimerRef.current = window.setTimeout(() => {
        onDismiss();
      }, FADE_OUT_DURATION_MS);
    }, VISIBLE_DURATION_MS);

    return () => clearTimers();
  }, [visible, isPaused, quickRating, isSubmittingRating, onDismiss]);

  const handleManualClose = () => {
    clearTimers();
    setPhase('fading');
    window.setTimeout(() => {
      onDismiss();
    }, 260);
  };

  const handleQuickRatingSubmit = async () => {
    if (!quickRating || isSubmittingRating) return;
    setIsSubmittingRating(true);
    setRatingError(null);
    try {
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/support/ratings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating: quickRating,
          feedback_text: quickNote.trim(),
          email: userEmail || '',
          source: 'welcome_popup',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not save rating');
      }
      setRatingSaved(true);
      window.setTimeout(() => {
        handleManualClose();
      }, 1400);
    } catch (err: any) {
      setRatingError(err?.message || 'Failed to save rating');
    } finally {
      setIsSubmittingRating(false);
    }
  };

  if (!visible) return null;

  const isShown = phase === 'visible';
  const isFading = phase === 'fading';

  return (
    <div
      className="fixed top-[118px] right-3 sm:right-6 z-40 w-[calc(100vw-24px)] max-w-[400px] pointer-events-none"
      role="dialog"
      aria-label="Welcome and Support announcement from CAK"
    >
      {/* Connector Pointer pointing up-right directly toward the top-right Support button */}
      <div
        className={`hidden sm:flex justify-end pr-8 -mb-2 transition-all duration-700 ${
          isShown ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1'
        }`}
      >
        <div className="flex flex-col items-center">
          <div className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-purple-400 to-pink-400 shadow-[0_0_12px_rgba(192,132,252,0.9)] animate-pulse" />
          <div className="w-px h-3 bg-gradient-to-b from-purple-400/90 to-purple-500/40" />
          <div
            className={`w-3.5 h-3.5 rotate-45 border-l border-t -mb-1.5 ${
              isDark ? 'bg-[#121726]/95 border-purple-400/40' : 'bg-white/95 border-purple-300'
            }`}
          />
        </div>
      </div>

      {/* Glassmorphism Announcement Card */}
      <div
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        className={`pointer-events-auto relative rounded-2xl border backdrop-blur-xl shadow-2xl overflow-hidden transition-all ease-out ${
          isDark
            ? 'bg-[#111624]/88 border-purple-400/30 text-white shadow-purple-950/50'
            : 'bg-white/90 border-purple-300/80 text-gray-900 shadow-purple-200/60'
        } ${
          isFading
            ? 'opacity-0 -translate-y-2 duration-700'
            : isShown
            ? 'opacity-100 translate-y-0 duration-500'
            : 'opacity-0 translate-y-3 duration-500'
        }`}
      >
        {/* Subtle top accent gradient hairline */}
        <div className="h-1 w-full bg-gradient-to-r from-cyan-400 via-purple-500 to-pink-500" />

        {/* Close Button */}
        <button
          type="button"
          onClick={handleManualClose}
          aria-label="Close welcome message"
          className={`absolute top-3 right-3 w-7 h-7 rounded-full flex items-center justify-center transition ${
            isDark
              ? 'bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white'
              : 'bg-gray-100 hover:bg-gray-200 text-gray-600'
          }`}
        >
          <X className="w-3.5 h-3.5" />
        </button>

        <div className="p-4 sm:p-5 space-y-3.5 max-h-[75vh] overflow-y-auto studio-scroll">
          {/* Private CAK Branding Header */}
          <div className="flex items-center gap-3 pr-6">
            <div className="w-14 h-14 rounded-full bg-white/95 p-1 ring-2 ring-purple-400/60 shadow-lg shadow-purple-500/20 overflow-hidden shrink-0 flex items-center justify-center">
              <img
                src={cakLogo}
                alt="Developed by CAK"
                className="w-full h-full object-contain rounded-full"
              />
            </div>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold tracking-wide text-purple-400 uppercase">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Developed by CAK</span>
              </div>
              <p className={`text-[11px] italic mt-0.5 ${isDark ? 'text-gray-300' : 'text-gray-600'}`}>
                "Built with passion. Improved with your feedback."
              </p>
            </div>
          </div>

          {/* Main Welcome Message */}
          <div className="space-y-1">
            <h3 className="text-base font-extrabold leading-snug">
              We're Building Better Tools, Together!
            </h3>
            <p className={`text-xs leading-relaxed ${isDark ? 'text-gray-300' : 'text-gray-600'}`}>
              We're a small team working hard to build useful, reliable and affordable creator tools. Your feedback helps us improve EditorsHall and make it better for everyone.
            </p>
          </div>

          {/* Three Core Support Points */}
          <div className="space-y-2">
            <div
              className={`p-2.5 rounded-xl border ${
                isDark ? 'bg-white/[0.04] border-white/10' : 'bg-purple-50/60 border-purple-100'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-400">
                <Headphones className="w-3.5 h-3.5 shrink-0" />
                <span>1. Help us improve</span>
              </div>
              <p className={`text-[11px] mt-1 leading-relaxed ${isDark ? 'text-gray-300' : 'text-gray-600'}`}>
                If you experience any issues with caption generation, synchronization, subtitles or any other feature, please don't hesitate to contact us through the Support button. Share the details so we can investigate and improve the tool.
              </p>
            </div>

            <div
              className={`p-2.5 rounded-xl border ${
                isDark ? 'bg-white/[0.04] border-white/10' : 'bg-purple-50/60 border-purple-100'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                <Tag className="w-3.5 h-3.5 shrink-0" />
                <span>2. Our promise on pricing</span>
              </div>
              <p className={`text-[11px] mt-1 leading-relaxed ${isDark ? 'text-gray-300' : 'text-gray-600'}`}>
                We're a small team, and our goal is to make useful creator tools accessible to everyone. We're working towards offering the platform at an affordable price. We promise to keep our pricing reasonable rather than charging unnecessarily high prices.
              </p>
            </div>

            <div
              className={`p-2.5 rounded-xl border ${
                isDark ? 'bg-white/[0.04] border-white/10' : 'bg-purple-50/60 border-purple-100'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-400">
                <HeartHandshake className="w-3.5 h-3.5 shrink-0" />
                <span>3. Share your experience</span>
              </div>
              <p className={`text-[11px] mt-1 leading-relaxed ${isDark ? 'text-gray-300' : 'text-gray-600'}`}>
                Please don't forget to leave a rating and share your feedback. Every suggestion helps us improve.
              </p>

              {/* Inline 5-Star Quick Rating inside Popup */}
              {ratingSaved ? (
                <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Thank you for rating EditorsHall!</span>
                </div>
              ) : (
                <div className="mt-2 pt-2 border-t border-white/10 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-gray-300">Rate EditorsHall:</span>
                    <StarRating
                      value={quickRating}
                      onChange={setQuickRating}
                      size="sm"
                      isDark={isDark}
                    />
                  </div>
                  {quickRating > 0 && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={quickNote}
                        onChange={(e) => setQuickNote(e.target.value)}
                        placeholder="Optional quick feedback..."
                        className={`flex-1 px-2.5 py-1 rounded-lg border text-[11px] ${
                          isDark
                            ? 'bg-gray-900/90 border-gray-700 text-white placeholder-gray-500'
                            : 'bg-white border-gray-300 text-gray-900'
                        }`}
                      />
                      <button
                        type="button"
                        disabled={isSubmittingRating}
                        onClick={handleQuickRatingSubmit}
                        className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-gray-950 font-bold text-[11px] transition shrink-0"
                      >
                        {isSubmittingRating ? 'Saving...' : 'Send'}
                      </button>
                    </div>
                  )}
                  {ratingError && <p className="text-[10px] text-rose-400">{ratingError}</p>}
                </div>
              )}
            </div>
          </div>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleManualClose}
              className="flex-1 px-3.5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white text-xs font-bold shadow-lg shadow-purple-500/20 transition"
            >
              Got it, let's create!
            </button>
            <button
              type="button"
              onClick={() => {
                clearTimers();
                onContactSupport();
              }}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition ${
                isDark
                  ? 'bg-white/5 border-purple-400/40 text-purple-200 hover:bg-purple-500/20'
                  : 'bg-purple-50 border-purple-300 text-purple-700 hover:bg-purple-100'
              }`}
            >
              <MessageSquareHeart className="w-3.5 h-3.5" />
              <span>Contact Support</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CaptionsWelcomeSupportPopup;
