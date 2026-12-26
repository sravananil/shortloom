import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bug,
  CheckCircle2,
  Copy,
  Headphones,
  Lightbulb,
  Loader2,
  MessageSquareHeart,
  Paperclip,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { API_BASE_URL, makeAuthenticatedRequest } from '../auth';
import PrivateSupportManager from './PrivateSupportManager';
import StarRating from './StarRating';

const SUPPORT_CATEGORIES = [
  'Report a Bug',
  'Caption Synchronization Issue',
  'Incomplete Captions',
  'Regeneration Problem',
  'Video Upload Problem',
  'Language or Transliteration Issue',
  'Feature Request',
  'General Feedback',
  'Other',
] as const;

const ALLOWED_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'pdf', 'txt', 'log', 'json', 'mp4', 'mov', 'webm'];
const MAX_ATTACHMENT_SIZE = 15 * 1024 * 1024;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface SupportCenterPageProps {
  isDark?: boolean;
  userEmail?: string | null;
  isPrivateMode?: boolean;
  onBackToStudio: () => void;
}

const SupportCenterPage: React.FC<SupportCenterPageProps> = ({
  isDark = true,
  userEmail,
  isPrivateMode = false,
  onBackToStudio,
}) => {
  const [adminView, setAdminView] = useState(false);

  // Support ticket form state
  const [name, setName] = useState('');
  const [email, setEmail] = useState(userEmail || '');
  const [category, setCategory] = useState<string>('Report a Bug');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [rating, setRating] = useState<number>(0);
  const [consent, setConsent] = useState(false);
  const [attachment, setAttachment] = useState<File | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedTicket, setSubmittedTicket] = useState<{
    ticket_id: string;
    created_at: string;
  } | null>(null);
  const [copiedTicket, setCopiedTicket] = useState(false);

  // Separate standalone rating / quick feedback state (no complaint required)
  const [soloRating, setSoloRating] = useState<number>(0);
  const [soloFeedback, setSoloFeedback] = useState('');
  const [soloSubmitting, setSoloSubmitting] = useState(false);
  const [soloError, setSoloError] = useState<string | null>(null);
  const [soloSuccessId, setSoloSuccessId] = useState<string | null>(null);

  const formRef = useRef<HTMLFormElement>(null);
  const ratingCardRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const cardBg = isDark
    ? 'bg-gray-900/80 border-gray-800 text-white'
    : 'bg-white border-gray-200 text-gray-900 shadow-sm';
  const subBg = isDark ? 'bg-gray-800/65 border-gray-700/80' : 'bg-gray-50 border-gray-200';
  const inputCls = isDark
    ? 'bg-gray-950/70 border-gray-700 text-white placeholder-gray-500 focus:border-purple-500'
    : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400 focus:border-purple-500';

  const selectQuickCategory = (cat: string, target: 'form' | 'rating') => {
    setCategory(cat);
    if (target === 'rating') {
      ratingCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleAttachmentChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setAttachmentError(null);
    const f = e.target.files?.[0];
    if (!f) {
      setAttachment(null);
      return;
    }
    const ext = f.name.split('.').pop()?.toLowerCase() || '';
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setAttachmentError('Unsupported file type. Allowed: PNG, JPG, WEBP, GIF, PDF, TXT, LOG, JSON, MP4, MOV, WebM.');
      setAttachment(null);
      e.target.value = '';
      return;
    }
    if (f.size > MAX_ATTACHMENT_SIZE) {
      setAttachmentError('Attachment exceeds the 15 MB limit.');
      setAttachment(null);
      e.target.value = '';
      return;
    }
    setAttachment(f);
  };

  const handleTicketSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setSubmitError(null);

    const trimName = name.trim();
    const trimEmail = email.trim();
    const trimSubject = subject.trim();
    const trimMsg = message.trim();

    if (trimName.length < 2) {
      setSubmitError('Please enter your full name.');
      return;
    }
    if (!EMAIL_REGEX.test(trimEmail)) {
      setSubmitError('Please enter a valid email address.');
      return;
    }
    if (trimSubject.length < 3) {
      setSubmitError('Please enter a short subject describing the request.');
      return;
    }
    if (trimMsg.length < 10) {
      setSubmitError('Please describe what happened and what you expected (at least 10 characters).');
      return;
    }
    if (!consent) {
      setSubmitError('Please confirm the consent checkbox before submitting.');
      return;
    }

    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('name', trimName);
      formData.append('email', trimEmail);
      formData.append('category', category);
      formData.append('subject', trimSubject);
      formData.append('message', trimMsg);
      formData.append('consent', 'true');
      if (rating > 0) formData.append('rating', String(rating));
      if (attachment) formData.append('attachment', attachment);

      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/support/tickets`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to submit support request.');
      }
      setSubmittedTicket({
        ticket_id: data.ticket_id,
        created_at: data.created_at,
      });
      // Reset fields after confirmed save
      setSubject('');
      setMessage('');
      setRating(0);
      setConsent(false);
      setAttachment(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err: any) {
      // Preserve user's entered form data cleanly on failure
      setSubmitError(err?.message || 'Unable to submit request. Your form details have been preserved.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSoloRatingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!soloRating || soloSubmitting) return;
    setSoloError(null);
    setSoloSubmitting(true);
    try {
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/support/ratings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim() || userEmail || '',
          rating: soloRating,
          feedback_text: soloFeedback.trim(),
          source: 'support_center',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to save your rating.');
      }
      setSoloSuccessId(data.feedback_id);
      setSoloFeedback('');
    } catch (err: any) {
      setSoloError(err?.message || 'Could not save rating.');
    } finally {
      setSoloSubmitting(false);
    }
  };

  return (
    <div className="pt-24 pb-16 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto space-y-8">
      {/* Top Bar: Back + Optional Private Admin Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToStudio}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-semibold transition ${
            isDark
              ? 'bg-gray-800 border-gray-700 text-gray-200 hover:bg-gray-700'
              : 'bg-white border-gray-200 text-gray-800 hover:bg-gray-50 shadow-sm'
          }`}
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Creator Workspace</span>
        </button>

        {isPrivateMode && (
          <div className="inline-flex rounded-xl border border-emerald-500/35 p-1 bg-emerald-500/10">
            <button
              type="button"
              onClick={() => setAdminView(false)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                !adminView ? 'bg-purple-600 text-white' : 'text-emerald-300 hover:text-white'
              }`}
            >
              Public Support Form
            </button>
            <button
              type="button"
              onClick={() => setAdminView(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                adminView ? 'bg-emerald-600 text-white' : 'text-emerald-300 hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Private Admin Manager</span>
            </button>
          </div>
        )}
      </div>

      {isPrivateMode && adminView ? (
        <PrivateSupportManager isDark={isDark} />
      ) : (
        <>
          {/* Hero Introduction */}
          <div className="text-center max-w-3xl mx-auto space-y-3">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-400 text-xs font-semibold">
              <Headphones className="w-3.5 h-3.5" />
              <span>EditorsHall Support Center</span>
            </div>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight">
              We're Here to Help
            </h1>
            <p className={`text-sm sm:text-base leading-relaxed ${isDark ? 'text-gray-300' : 'text-gray-600'}`}>
              Having trouble with EditorsHall? Found a bug or have an idea that could make our tools better? We'd love to hear from you.
            </p>
          </div>

          {/* 3 Support Entry Categories */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                icon: Bug,
                title: '1. Report a Problem',
                desc: 'Encountered caption sync drift, missing segments, upload errors, or regeneration trouble? Tell us what happened so we can fix it quickly.',
                cat: 'Report a Bug',
                target: 'form' as const,
                accent: 'from-rose-500/20 to-orange-500/10 border-rose-500/30 text-rose-300',
              },
              {
                icon: Lightbulb,
                title: '2. Share a Suggestion',
                desc: 'Want new creator caption presets, export formats, language improvements, or editing shortcuts? Share your feature idea.',
                cat: 'Feature Request',
                target: 'form' as const,
                accent: 'from-purple-500/20 to-fuchsia-500/10 border-purple-500/30 text-purple-300',
              },
              {
                icon: MessageSquareHeart,
                title: '3. General Feedback',
                desc: 'Tell us how EditorsHall works in your daily workflow or leave a quick five-star rating without filing a bug ticket.',
                cat: 'General Feedback',
                target: 'rating' as const,
                accent: 'from-emerald-500/20 to-cyan-500/10 border-emerald-500/30 text-emerald-300',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => selectQuickCategory(item.cat, item.target)}
                  className={`text-left p-5 rounded-2xl border bg-gradient-to-br transition hover:scale-[1.01] ${item.accent}`}
                >
                  <Icon className="w-6 h-6 mb-2.5" />
                  <h2 className={`text-base font-extrabold ${isDark ? 'text-white' : 'text-gray-900'}`}>
                    {item.title}
                  </h2>
                  <p className={`text-xs mt-1.5 leading-relaxed ${isDark ? 'text-gray-300' : 'text-gray-600'}`}>
                    {item.desc}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Main Grid: Support Submission Form + Standalone Rating Card */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT: Comprehensive Support Request Form */}
            <div className={`lg:col-span-8 rounded-2xl border p-5 sm:p-7 ${cardBg}`}>
              {submittedTicket ? (
                <div className="py-8 text-center space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>
                  <h2 className="text-2xl font-extrabold">Thank you for reaching out!</h2>
                  <p className={`text-sm max-w-lg mx-auto ${isDark ? 'text-gray-300' : 'text-gray-600'}`}>
                    Your request has been submitted successfully. We appreciate your feedback and will use it to improve EditorsHall.
                  </p>

                  <div className={`inline-flex items-center gap-3 px-4 py-2.5 rounded-xl border ${subBg}`}>
                    <span className="text-xs text-gray-400">Ticket Reference ID:</span>
                    <span className="font-mono text-sm font-extrabold text-purple-400">
                      {submittedTicket.ticket_id}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(submittedTicket.ticket_id);
                        setCopiedTicket(true);
                        window.setTimeout(() => setCopiedTicket(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{copiedTicket ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>

                  <div className="pt-4 flex flex-wrap justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSubmittedTicket(null)}
                      className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition"
                    >
                      Submit Another Request
                    </button>
                    <button
                      type="button"
                      onClick={onBackToStudio}
                      className={`px-4 py-2.5 rounded-xl border text-xs font-semibold transition ${subBg}`}
                    >
                      Return to Captions Studio
                    </button>
                  </div>
                </div>
              ) : (
                <form ref={formRef} onSubmit={handleTicketSubmit} className="space-y-4">
                  <div className="space-y-1 pb-2 border-b border-white/10">
                    <h2 className="text-xl font-extrabold">Submit a Support Request</h2>
                    <p className={`text-xs ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                      Fields marked with * are required. You don't need technical jargon—just describe what happened.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold mb-1.5">
                        Full Name <span className="text-rose-400">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Your full name"
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none transition ${inputCls}`}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1.5">
                        Email Address <span className="text-rose-400">*</span>
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none transition ${inputCls}`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold mb-1.5">
                        Support Category <span className="text-rose-400">*</span>
                      </label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none transition ${inputCls}`}
                      >
                        {SUPPORT_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1.5">
                        Subject <span className="text-rose-400">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        placeholder="Brief summary of the issue or idea"
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none transition ${inputCls}`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1.5">
                      Describe Your Issue <span className="text-rose-400">*</span>
                    </label>
                    <textarea
                      required
                      rows={5}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Please tell us what happened, what you expected instead, and which language or video format you were using..."
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none transition resize-y ${inputCls}`}
                    />
                  </div>

                  {/* Optional Screenshot / Video Attachment */}
                  <div className={`p-3.5 rounded-xl border space-y-2 ${subBg}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold flex items-center gap-1.5">
                        <Paperclip className="w-3.5 h-3.5 text-purple-400" />
                        <span>Optional Screenshot or Sample Clip Attachment</span>
                      </label>
                      <span className="text-[11px] text-gray-400">Max 15 MB • PNG, JPG, PDF, TXT, MP4, WebM</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.txt,.log,.json,.mp4,.mov,.webm"
                        onChange={handleAttachmentChange}
                        className="text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-purple-600/20 file:text-purple-300 hover:file:bg-purple-600/30"
                      />
                      {attachment && (
                        <button
                          type="button"
                          onClick={() => {
                            setAttachment(null);
                            if (fileInputRef.current) fileInputRef.current.value = '';
                          }}
                          className="text-[11px] text-rose-400 inline-flex items-center gap-1 hover:underline"
                        >
                          <X className="w-3 h-3" />
                          Remove file
                        </button>
                      )}
                    </div>

                    <p className="text-[11px] text-gray-400">
                      Privacy note: We never upload your Captions Studio project videos automatically. Only your entered form details and any file you explicitly attach here will be submitted.
                    </p>
                    {attachmentError && (
                      <p className="text-[11px] text-rose-400 font-semibold">{attachmentError}</p>
                    )}
                  </div>

                  {/* Optional Rating inside Support Form */}
                  <div className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${subBg}`}>
                    <div>
                      <div className="text-xs font-semibold">
                        How would you rate your experience with EditorsHall? (Optional)
                      </div>
                      <div className="text-[11px] text-gray-400">
                        Your rating helps us measure quality across every update.
                      </div>
                    </div>
                    <StarRating value={rating} onChange={setRating} isDark={isDark} />
                  </div>

                  {/* Consent Checkbox */}
                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                      className="mt-1 w-4 h-4 rounded accent-purple-600"
                    />
                    <span className={`text-xs leading-relaxed ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>
                      I agree that EditorsHall may use the information submitted here to investigate and respond to my request. <span className="text-rose-400">*</span>
                    </span>
                  </label>

                  {submitError && (
                    <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{submitError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full sm:w-auto px-6 py-3 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 disabled:opacity-50 text-white text-sm font-bold shadow-lg shadow-purple-500/20 inline-flex items-center justify-center gap-2 transition"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Submitting Request...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        <span>Submit Request</span>
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>

            {/* RIGHT: Standalone Rating Card (No Complaint Required) */}
            <div className="lg:col-span-4 space-y-5">
              <div ref={ratingCardRef} className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-400">
                    <Star className="w-4 h-4 fill-amber-400" />
                    <span>Quick Experience Rating</span>
                  </div>
                  <h3 className="text-lg font-extrabold">
                    How would you rate your experience with EditorsHall?
                  </h3>
                  <p className={`text-xs ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                    Don't have a bug to report? Share a quick star rating and optional suggestion below.
                  </p>
                </div>

                {soloSuccessId ? (
                  <div className="p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/40 space-y-2 text-center">
                    <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-400" />
                    <div className="text-sm font-bold text-emerald-300">Rating Received!</div>
                    <p className="text-xs text-emerald-200/80">
                      Reference: <span className="font-mono font-bold">{soloSuccessId}</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSoloSuccessId(null);
                        setSoloRating(0);
                      }}
                      className="text-xs font-semibold text-purple-300 hover:underline pt-1"
                    >
                      Submit another rating
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSoloRatingSubmit} className="space-y-3">
                    <div className={`p-3 rounded-xl border ${subBg}`}>
                      <StarRating value={soloRating} onChange={setSoloRating} size="lg" isDark={isDark} />
                    </div>

                    <textarea
                      rows={3}
                      value={soloFeedback}
                      onChange={(e) => setSoloFeedback(e.target.value)}
                      placeholder="Optional note: What did you like or what should we improve next?"
                      className={`w-full px-3 py-2 rounded-xl border text-xs resize-none outline-none ${inputCls}`}
                    />

                    {soloError && (
                      <p className="text-xs text-rose-400 font-medium">{soloError}</p>
                    )}

                    <button
                      type="submit"
                      disabled={soloRating === 0 || soloSubmitting}
                      className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-45 text-gray-950 font-extrabold text-xs shadow transition inline-flex items-center justify-center gap-1.5"
                    >
                      {soloSubmitting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>Submit Rating</span>
                    </button>
                  </form>
                )}
              </div>

              <div className={`rounded-2xl border p-5 space-y-2 ${cardBg}`}>
                <h4 className="text-sm font-extrabold">Our Commitment to Creators</h4>
                <p className={`text-xs leading-relaxed ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                  Every ticket receives a permanent tracking ID in our database. We review caption sync, transliteration accuracy, and feature suggestions directly to prioritize our weekly updates.
                </p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default SupportCenterPage;
