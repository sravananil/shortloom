import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Crown,
  Loader2,
  Lock,
  Sparkles,
  X,
} from 'lucide-react';
import { API_BASE_URL, AccountProfile, makeAuthenticatedRequest } from '../auth';

const PRO_FEATURE_OPTIONS = [
  'Longer Videos (>90s)',
  'Higher Daily Quotas',
  '4K Export Quality',
  'Batch Processing',
  'Priority GPU Queue',
  'Team Collaboration',
] as const;

export interface ProWaitlistEntry {
  waitlist_id: string;
  user_id?: string | null;
  email: string;
  name?: string;
  requested_features: string[];
  feature_notes?: string;
  source?: string;
  consent_given: boolean;
  status: string;
  admin_notes?: string;
  created_at: string;
  updated_at?: string;
}

interface ProWaitlistModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark?: boolean;
  profile?: AccountProfile | null;
  isAuthenticated: boolean;
  initialSource?: string;
  onRequireAuth?: () => void;
}

const ProWaitlistModal: React.FC<ProWaitlistModalProps> = ({
  isOpen,
  onClose,
  isDark = true,
  profile,
  isAuthenticated,
  initialSource = 'account_modal',
  onRequireAuth,
}) => {
  const [name, setName] = useState('');
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([
    'Longer Videos (>90s)',
    'Higher Daily Quotas',
  ]);
  const [featureNotes, setFeatureNotes] = useState('');
  const [consent, setConsent] = useState(false);

  const [checkingStatus, setCheckingStatus] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedEntry, setConfirmedEntry] = useState<ProWaitlistEntry | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (profile?.full_name && !name) {
      setName(profile.full_name);
    }
    if (!isAuthenticated) {
      setConfirmedEntry(null);
      return;
    }

    let cancelled = false;
    setCheckingStatus(true);
    makeAuthenticatedRequest(`${API_BASE_URL}/waitlist/pro/status`)
      .then((res) => res.json().catch(() => ({})))
      .then((data) => {
        if (cancelled) return;
        if (data?.registered && data.entry) {
          setConfirmedEntry(data.entry);
        } else {
          setConfirmedEntry(null);
        }
      })
      .catch(() => {
        // Ignore transient status lookup failure; submission enforces duplicate rules anyway
      })
      .finally(() => {
        if (!cancelled) setCheckingStatus(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, isAuthenticated]);

  if (!isOpen) return null;

  const toggleFeature = (feat: string) => {
    setSelectedFeatures((prev) =>
      prev.includes(feat) ? prev.filter((f) => f !== feat) : [...prev, feat]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !isAuthenticated) return;
    setError(null);
    if (!consent) {
      setError('Please check the consent box before registering for the Pro waitlist.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/waitlist/pro`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          requested_features: selectedFeatures,
          feature_notes: featureNotes.trim(),
          source: initialSource || 'account_modal',
          consent: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409 && data.waitlist_id) {
          setConfirmedEntry({
            waitlist_id: data.waitlist_id,
            email: profile?.email || '',
            requested_features: selectedFeatures,
            status: data.status || 'Waiting',
            consent_given: true,
            created_at: new Date().toISOString(),
          });
          return;
        }
        throw new Error(data.error || 'Could not register for Pro waitlist.');
      }
      if (!data.success || !data.entry) {
        throw new Error('Waitlist confirmation missing from server.');
      }
      setConfirmedEntry(data.entry);
    } catch (err: any) {
      setError(err?.message || 'Unable to save your Pro waitlist registration.');
    } finally {
      setSubmitting(false);
    }
  };

  const modalBg = isDark
    ? 'bg-gray-900 border-gray-700 text-white'
    : 'bg-white border-gray-200 text-gray-900';
  const subBg = isDark ? 'bg-gray-800/70 border-gray-700/80' : 'bg-gray-50 border-gray-200';
  const inputCls = isDark
    ? 'bg-gray-950/70 border-gray-700 text-white placeholder-gray-500 focus:border-purple-500'
    : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400 focus:border-purple-500';

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className={`max-w-lg w-full rounded-2xl border p-6 shadow-2xl relative ${modalBg}`}>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Pro Waitlist Modal"
          className="absolute top-4 right-4 p-1.5 rounded-lg hover:bg-gray-500/20 text-gray-400 hover:text-white transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-start gap-3 mb-4 pr-8">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-amber-400 via-purple-500 to-pink-500 flex items-center justify-center text-white shadow-lg shrink-0">
            <Crown className="w-5 h-5" />
          </div>
          <div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-bold uppercase tracking-wider">
              <Sparkles className="w-3 h-3" />
              Coming Soon — Waitlist
            </span>
            <h3 className="text-xl font-extrabold mt-1">Pro Plans Are Coming Soon!</h3>
            <p className={`text-xs mt-1 leading-relaxed ${isDark ? 'text-gray-300' : 'text-gray-600'}`}>
              We&apos;re working on affordable Pro creator plans and transparent pricing—no billing or cards required right now. Register below to get notified at launch.
            </p>
          </div>
        </div>

        {!isAuthenticated ? (
          <div className={`p-4 rounded-xl border space-y-3 text-xs ${subBg}`}>
            <div className="flex items-center gap-2 font-bold text-amber-300">
              <Lock className="w-4 h-4" />
              <span>Sign in required to join the Pro waitlist</span>
            </div>
            <p className={isDark ? 'text-gray-300' : 'text-gray-600'}>
              To ensure your email is verified and avoid unauthorized submissions, please sign in with your EditorsHall account first.
            </p>
            {onRequireAuth && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRequireAuth();
                }}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-bold"
              >
                Sign In to Register Interest
              </button>
            )}
          </div>
        ) : checkingStatus ? (
          <div className="py-10 flex items-center justify-center gap-2 text-xs text-gray-400">
            <Loader2 className="w-4 h-4 animate-spin text-purple-400" />
            <span>Checking your waitlist registration...</span>
          </div>
        ) : confirmedEntry ? (
          <div className="p-5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 space-y-3 text-center">
            <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-400" />
            <div className="text-base font-extrabold text-emerald-300">
              Thank you! We&apos;ve added your interest to our Pro launch waitlist.
            </div>
            <p className={`text-xs ${isDark ? 'text-gray-200' : 'text-gray-700'}`}>
              Registered for <strong>{confirmedEntry.email || profile?.email}</strong>
            </p>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-black/25 border border-emerald-500/30 text-xs font-mono text-emerald-200">
              <span>Waitlist ID: {confirmedEntry.waitlist_id}</span>
              <span>•</span>
              <span>Status: {confirmedEntry.status || 'Waiting'}</span>
            </div>
            {confirmedEntry.requested_features?.length > 0 && (
              <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                {confirmedEntry.requested_features.map((f) => (
                  <span
                    key={f}
                    className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-500/30"
                  >
                    {f}
                  </span>
                ))}
              </div>
            )}
            <div className="pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
              >
                Back to Workspace
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${subBg}`}>
              <div>
                <div className="text-[11px] text-gray-400">Account Email (from verified session)</div>
                <div className="font-semibold text-sm">{profile?.email}</div>
              </div>
              {profile?.user_id && (
                <span className="font-mono text-[10px] text-gray-400">{profile.user_id}</span>
              )}
            </div>

            <div>
              <label className="block font-semibold mb-1.5">Name (Optional)</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                placeholder="How should we address you?"
                className={`w-full px-3.5 py-2 rounded-xl border outline-none ${inputCls}`}
              />
            </div>

            <div>
              <label className="block font-semibold mb-1.5">
                Which Pro features are you most interested in?
              </label>
              <div className="flex flex-wrap gap-1.5">
                {PRO_FEATURE_OPTIONS.map((feat) => {
                  const active = selectedFeatures.includes(feat);
                  return (
                    <button
                      key={feat}
                      type="button"
                      onClick={() => toggleFeature(feat)}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition ${
                        active
                          ? 'bg-purple-600/25 border-purple-500 text-purple-200'
                          : isDark
                          ? 'bg-gray-800/70 border-gray-700 text-gray-300 hover:border-purple-500/40'
                          : 'bg-gray-50 border-gray-300 text-gray-700'
                      }`}
                    >
                      {active ? '✓ ' : ''}
                      {feat}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block font-semibold mb-1.5">
                Anything else you&apos;d like in Pro? (Optional)
              </label>
              <textarea
                rows={2}
                value={featureNotes}
                onChange={(e) => setFeatureNotes(e.target.value)}
                maxLength={1000}
                placeholder="E.g. monthly budget, target video length, languages..."
                className={`w-full px-3.5 py-2 rounded-xl border resize-none outline-none ${inputCls}`}
              />
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded accent-purple-600"
              />
              <span className={`text-[11px] leading-relaxed ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>
                I agree to let EditorsHall save my Pro waitlist registration and contact me when Pro plans launch. No payment information is collected. <span className="text-rose-400">*</span>
              </span>
            </label>

            {error && (
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 disabled:opacity-50 text-white text-sm font-bold shadow-lg inline-flex items-center justify-center gap-2 transition"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Submitting...</span>
                </>
              ) : (
                <>
                  <Crown className="w-4 h-4" />
                  <span>Notify Me When Available</span>
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default ProWaitlistModal;
