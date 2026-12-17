import React, { useState } from "react";
import {
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  SlidersHorizontal,
  Sparkles,
  Tag,
  User,
  Wand2,
  X,
} from "lucide-react";
import myPhoto from "../assets/myphoto.jpg";
import {
  login,
  demoLogin,
  register,
  storeTokens,
  requestPasswordReset,
  confirmPasswordReset,
} from "../auth";

interface AuthSplitScreenProps {
  onLogin?: (token: string) => void;
  onClose?: () => void;
}

const ShortLoomMark: React.FC<{ className?: string }> = ({ className = "w-7 h-7" }) => (
  <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="slGradA" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#60A5FA" />
        <stop offset="50%" stopColor="#A855F7" />
        <stop offset="100%" stopColor="#EC4899" />
      </linearGradient>
      <linearGradient id="slGradB" x1="32" y1="6" x2="6" y2="30" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#38BDF8" />
        <stop offset="100%" stopColor="#F472B6" />
      </linearGradient>
    </defs>
    <path
      d="M11 8.5C15.5 5 22.5 5.8 25.5 10.2C27.9 13.7 26.2 18.2 21.8 19.6L14.2 22C10.5 23.2 9.4 27.1 12.2 29.8C15.7 33.1 22.6 32.3 26.8 28.4"
      stroke="url(#slGradA)"
      strokeWidth="4.2"
      strokeLinecap="round"
    />
    <path
      d="M25 27.5C20.5 31 13.5 30.2 10.5 25.8C8.1 22.3 9.8 17.8 14.2 16.4L21.8 14C25.5 12.8 26.6 8.9 23.8 6.2"
      stroke="url(#slGradB)"
      strokeWidth="3.2"
      strokeLinecap="round"
      opacity="0.9"
    />
  </svg>
);

const WAVEFORM_BARS = [
  28, 52, 40, 76, 60, 88, 45, 70, 92, 54, 65, 80, 38, 72, 95, 62, 48, 84, 58, 42, 68, 50,
];

const AuthSplitScreen: React.FC<AuthSplitScreenProps> = ({ onLogin, onClose }) => {
  const [mode, setMode] = useState<"login" | "register" | "forgot">("login");
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    confirm: "",
    code: "",
  });
  const [resetStep, setResetStep] = useState<"request" | "confirm">("request");
  const [keepSignedIn, setKeepSignedIn] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [oauthNotice, setOauthNotice] = useState<string | null>(null);
  const [show, setShow] = useState(true);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setError(null);
    setSuccess(null);
    setOauthNotice(null);
  };

  const switchMode = (nextMode: "login" | "register" | "forgot") => {
    setMode(nextMode);
    if (nextMode === "forgot") setResetStep("request");
    setError(null);
    setSuccess(null);
    setOauthNotice(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);
    setOauthNotice(null);
    try {
      const res = await login(form.email, form.password);
      setSuccess("Login successful!");
      if (res.access_token && res.refresh_token) {
        storeTokens({ access_token: res.access_token, refresh_token: res.refresh_token });
        if (onLogin) onLogin(res.access_token);
        setShow(false);
      }
    } catch (err: any) {
      setError(
        err?.message ||
          err?.response?.data?.error ||
          err?.response?.data?.message ||
          "Login failed. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setLoading(true);
    setError(null);
    setSuccess(null);
    setOauthNotice(null);
    try {
      const res = await demoLogin();
      setSuccess("Demo login successful!");
      if (res.access_token && res.refresh_token) {
        storeTokens({ access_token: res.access_token, refresh_token: res.refresh_token });
        if (onLogin) onLogin(res.access_token);
        setShow(false);
      }
    } catch (err: any) {
      setError(
        err?.message ||
          err?.response?.data?.error ||
          "Demo login failed. Ensure backend server is running."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);
    setOauthNotice(null);
    if (form.password !== form.confirm) {
      setError("Passwords do not match.");
      setLoading(false);
      return;
    }
    try {
      await register(form.name, form.email, form.password);
      setSuccess("Account created! Sign in below to continue.");
      setMode("login");
      setForm({ ...form, password: "", confirm: "" });
    } catch (err: any) {
      setError(
        err?.message ||
          err?.response?.data?.error ||
          err?.response?.data?.message ||
          "Registration failed. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await requestPasswordReset(form.email);
      setSuccess(
        res.dev_code
          ? `Reset code: ${res.dev_code} (valid 15 min)`
          : res.message || "Reset code sent."
      );
      if (res.dev_code) {
        setForm((prev) => ({ ...prev, code: res.dev_code || "" }));
      }
      setResetStep("confirm");
    } catch (err: any) {
      setError(err?.message || "Failed to generate reset code.");
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await confirmPasswordReset(form.email, form.code, form.password);
      setSuccess(res.message || "Password updated! Please sign in.");
      setMode("login");
      setResetStep("request");
      setForm((prev) => ({ ...prev, password: "", confirm: "", code: "" }));
    } catch (err: any) {
      setError(err?.message || "Password reset failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleOAuthClick = (provider: string) => {
    setError(null);
    setSuccess(null);
    setOauthNotice(
      `${provider} OAuth is not configured in local dev — please sign in or sign up with email below.`
    );
  };

  const handleClose = () => {
    setShow(false);
    if (onClose) onClose();
  };

  if (!show) return null;

  return (
    <div className="min-h-screen w-full bg-[#0B0C10] text-white grid grid-cols-1 lg:grid-cols-2 relative overflow-x-hidden">
      {onClose && (
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close authentication"
          className="fixed top-4 right-4 z-50 w-9 h-9 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center text-gray-300 hover:text-white transition"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      {/* LEFT PANEL: Studio Preview Showcase */}
      <div className="hidden lg:flex relative flex-col items-center justify-center px-10 py-10 overflow-hidden bg-gradient-to-br from-[#13151E] via-[#0D0E14] to-[#090A0E] border-r border-white/[0.06]">
        {/* Ambient Studio Orbs */}
        <div
          className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full opacity-20 blur-[110px]"
          style={{ background: "radial-gradient(circle, #8B5CF6, transparent 70%)" }}
        />
        <div
          className="pointer-events-none absolute bottom-10 right-10 w-80 h-80 rounded-full opacity-20 blur-[100px]"
          style={{ background: "radial-gradient(circle, #38BDF8, transparent 70%)" }}
        />

        {/* Brand Header */}
        <div className="relative z-10 flex items-center gap-2.5 mb-7">
          <ShortLoomMark className="w-8 h-8" />
          <span className="text-2xl font-bold tracking-tight text-white">ShortLoom.ai</span>
        </div>

        {/* Center Phone Mockup + Floating Studio Badges */}
        <div className="relative z-10 flex items-center justify-center my-2">
          {/* Glowing Circle Accent Behind Phone */}
          <div
            className="absolute -left-10 top-6 w-28 h-28 rounded-full opacity-80 blur-[1px]"
            style={{
              background: "linear-gradient(135deg, #EC4899 0%, #8B5CF6 100%)",
            }}
          />
          <div
            className="absolute -right-8 bottom-4 w-36 h-36 rounded-full opacity-75 blur-[2px]"
            style={{
              background: "linear-gradient(135deg, #38BDF8 0%, #0EA5E9 100%)",
            }}
          />
          <div
            className="absolute right-6 -top-4 w-7 h-7 rounded-full shadow-lg"
            style={{ background: "linear-gradient(135deg, #F472B6, #8B5CF6)" }}
          />

          {/* Vertical 9:16 Showcase Frame */}
          <div className="relative w-[228px] h-[340px] rounded-[24px] p-1 bg-gradient-to-b from-white/25 via-white/10 to-white/5 shadow-[0_28px_70px_rgba(0,0,0,0.75)]">
            <div className="relative w-full h-full rounded-[20px] overflow-hidden bg-[#151822]">
              <img
                src={myPhoto}
                alt="Creator preview"
                className="w-full h-full object-cover object-top brightness-95 contrast-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20" />
              {/* Viral Burned Caption Sample */}
              <div className="absolute inset-x-3 bottom-5 text-center leading-tight pointer-events-none">
                <div
                  className="text-[19px] font-black uppercase tracking-tight text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]"
                  style={{ WebkitTextStroke: "0.7px #000" }}
                >
                  WATCH WHAT
                </div>
                <div
                  className="text-[19px] font-black uppercase tracking-tight text-[#FACC15] drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]"
                  style={{ WebkitTextStroke: "0.7px #000" }}
                >
                  HAPPENS NEXT
                </div>
              </div>
            </div>
          </div>

          {/* Floating Card 1: Multi-Track Timeline (Top Right) */}
          <div className="absolute -right-24 top-8 w-[195px] rounded-xl bg-[#1A1D28]/90 backdrop-blur-md border border-white/15 p-3 shadow-2xl">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-200 mb-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-purple-400" />
              <span>Multi-Track Timeline</span>
            </div>
            <div className="relative h-8 rounded-lg bg-[#10121A] border border-white/10 px-2 flex items-center gap-[3px] overflow-hidden">
              {WAVEFORM_BARS.map((h, i) => (
                <span
                  key={i}
                  className="w-[4px] rounded-full bg-gradient-to-t from-indigo-500 via-purple-400 to-sky-400 opacity-85"
                  style={{ height: `${Math.max(20, Math.round(h * 0.24))}px` }}
                />
              ))}
              <div className="absolute left-[44%] top-0 bottom-0 w-[2px] bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]">
                <span className="block -ml-[3px] w-2 h-2 rounded-full bg-white" />
              </div>
            </div>
          </div>

          {/* Floating Card 2: Metadata Generated (Left) */}
          <div className="absolute -left-24 top-[148px] rounded-xl bg-[#1A1D28]/90 backdrop-blur-md border border-white/15 px-3.5 py-2.5 shadow-2xl">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-200 mb-2">
              <Tag className="w-3.5 h-3.5 text-gray-400" />
              <span>Metadata Generated</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-500/20 text-sky-300 border border-sky-400/25">
                #shorts
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-purple-500/25 text-purple-300 border border-purple-400/25">
                #viral
              </span>
            </div>
          </div>

          {/* Floating Card 3: AI Highlight Extraction (Bottom Right) */}
          <div className="absolute -right-20 bottom-14 rounded-xl bg-[#1A1D28]/90 backdrop-blur-md border border-white/15 px-3.5 py-2.5 shadow-2xl flex items-center gap-2">
            <Wand2 className="w-3.5 h-3.5 text-purple-400" />
            <span className="text-[11px] font-semibold text-gray-200">AI Highlight Extraction</span>
          </div>
        </div>

        {/* Hero Copy */}
        <div className="relative z-10 text-center max-w-md mt-7 space-y-3">
          <h2 className="text-[32px] leading-[1.15] font-extrabold tracking-tight text-white">
            Long video into viral shorts.
            <br />
            In seconds.
          </h2>
          <p className="text-sm text-gray-400 leading-relaxed">
            AI-powered platform that extracts highlights, transcribes, and formats your footage
            for YouTube Shorts, Reels &amp; TikTok.
          </p>
        </div>

        {/* Bottom Social Proof Pill */}
        <div className="relative z-10 mt-6 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.05] border border-white/10 text-xs text-gray-300 shadow-lg">
          <Clock className="w-3.5 h-3.5 text-purple-400" />
          <span>
            Saved our editing team 14+ hours per week —{" "}
            <strong className="font-medium text-gray-200">Creator Studio</strong>
          </span>
        </div>
      </div>

      {/* RIGHT PANEL: Dark Auth Card */}
      <div className="flex items-center justify-center px-5 py-10 bg-[#0B0C10]">
        <div className="w-full max-w-[420px] rounded-2xl bg-[#161822] border border-white/[0.08] shadow-[0_24px_80px_rgba(0,0,0,0.65)] p-7 sm:p-9">
          {/* Card Brand Header */}
          <div className="flex flex-col items-center text-center mb-6">
            <div className="flex items-center gap-2 mb-3">
              <ShortLoomMark className="w-6 h-6" />
              <span className="text-lg font-bold tracking-tight text-white">ShortLoom</span>
            </div>
            <h1 className="text-2xl font-bold text-white tracking-tight">
              {mode === "login"
                ? "Welcome back"
                : mode === "register"
                ? "Create your account"
                : "Reset password"}
            </h1>
            <p className="text-xs sm:text-sm text-gray-400 mt-1">
              {mode === "login"
                ? "Sign in to start creating viral clips"
                : mode === "register"
                ? "Start generating AI shorts in seconds"
                : "Recover access to your ShortLoom workspace"}
            </p>
          </div>

          {error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-red-500/15 border border-red-500/35 text-red-300 text-xs text-center">
              {error}
            </div>
          )}
          {success && (
            <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs text-center">
              {success}
            </div>
          )}
          {oauthNotice && (
            <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-sky-500/15 border border-sky-500/35 text-sky-200 text-xs text-center">
              {oauthNotice}
            </div>
          )}

          {mode === "login" && (
            <>
              {/* Social Auth Row */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => handleOAuthClick("Google")}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#1E202B] hover:bg-[#252836] border border-white/10 text-sm font-medium text-white flex items-center justify-center gap-2.5 transition-colors"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleOAuthClick("Apple")}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-[#1E202B] hover:bg-[#252836] border border-white/10 text-xs sm:text-sm font-medium text-white flex items-center justify-center gap-2 transition-colors"
                  >
                    <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
                    </svg>
                    <span>Continue with Apple</span>
                  </button>
                  <span className="text-[11px] text-gray-500 px-0.5">or</span>
                  <button
                    type="button"
                    onClick={() => handleOAuthClick("GitHub")}
                    className="py-2.5 px-4 rounded-xl bg-[#1E202B] hover:bg-[#252836] border border-white/10 text-xs sm:text-sm font-medium text-white flex items-center justify-center gap-2 transition-colors"
                  >
                    <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.69 5.39-5.26 5.68.42.36.79 1.07.79 2.15 0 1.55-.01 2.8-.01 3.18 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" />
                    </svg>
                    <span>GitHub</span>
                  </button>
                </div>
              </div>

              {/* Divider */}
              <div className="flex items-center gap-3 my-5">
                <div className="flex-1 h-px bg-white/10" />
                <span className="text-xs text-gray-500">or sign in with email</span>
                <div className="flex-1 h-px bg-white/10" />
              </div>

              {/* Email Login Form */}
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1.5">
                    Email address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      name="email"
                      placeholder="you@example.com"
                      value={form.email}
                      onChange={handleChange}
                      required
                      autoComplete="username"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#1E202B] border border-white/10 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-purple-400 focus:ring-1 focus:ring-purple-400/40 transition"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-gray-300">Password</label>
                    <button
                      type="button"
                      onClick={() => switchMode("forgot")}
                      className="text-xs font-medium text-[#60A5FA] hover:text-sky-300 transition"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showPassword ? "text" : "password"}
                      name="password"
                      placeholder="••••••••••••"
                      value={form.password}
                      onChange={handleChange}
                      required
                      autoComplete="current-password"
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-[#1E202B] border border-white/10 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-purple-400 focus:ring-1 focus:ring-purple-400/40 transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                    >
                      {showPassword ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={keepSignedIn}
                    onChange={(e) => setKeepSignedIn(e.target.checked)}
                    className="w-4 h-4 rounded border-white/20 bg-[#1E202B] accent-purple-500"
                  />
                  <span className="text-xs text-gray-300">Keep me signed in</span>
                </label>

                <button
                  type="button"
                  onClick={handleDemoLogin}
                  disabled={loading}
                  className="w-full py-2.5 rounded-xl font-semibold text-sm text-sky-200 bg-[#1E202B] hover:bg-[#272A38] border border-sky-400/35 hover:border-sky-400/60 transition flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <Sparkles className="w-4 h-4 text-sky-400" />
                  <span>{loading ? "Signing in..." : "Demo Login"}</span>
                </button>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl font-semibold text-sm text-white bg-gradient-to-r from-[#8B5CF6] via-[#A855F7] to-[#EC4899] hover:opacity-95 shadow-[0_8px_25px_rgba(168,85,247,0.35)] transition flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{loading ? "Signing in..." : "Sign In"}</span>
                </button>
              </form>

              <p className="text-center text-xs text-gray-400 mt-5">
                Don&apos;t have an account?{" "}
                <button
                  type="button"
                  onClick={() => switchMode("register")}
                  disabled={loading}
                  className="font-semibold text-[#60A5FA] hover:text-sky-300 transition"
                >
                  Sign up for free
                </button>
              </p>
            </>
          )}

          {mode === "register" && (
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5">Full Name</label>
                <div className="relative">
                  <User className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    name="name"
                    placeholder="Creator Name"
                    value={form.name}
                    onChange={handleChange}
                    required
                    autoComplete="name"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#1E202B] border border-white/10 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-purple-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    name="email"
                    placeholder="you@example.com"
                    value={form.email}
                    onChange={handleChange}
                    required
                    autoComplete="username"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#1E202B] border border-white/10 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-purple-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? "text" : "password"}
                    name="password"
                    placeholder="Minimum 6 characters"
                    value={form.password}
                    onChange={handleChange}
                    required
                    autoComplete="new-password"
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-[#1E202B] border border-white/10 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-purple-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                  >
                    {showPassword ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? "text" : "password"}
                    name="confirm"
                    placeholder="Re-enter password"
                    value={form.confirm}
                    onChange={handleChange}
                    required
                    autoComplete="new-password"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#1E202B] border border-white/10 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-purple-400"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl font-semibold text-sm text-white bg-gradient-to-r from-[#8B5CF6] via-[#A855F7] to-[#EC4899] hover:opacity-95 shadow-[0_8px_25px_rgba(168,85,247,0.35)] transition flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{loading ? "Creating account..." : "Create Account"}</span>
              </button>

              <p className="text-center text-xs text-gray-400 pt-1">
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className="font-semibold text-[#60A5FA] hover:text-sky-300 transition"
                >
                  Sign in
                </button>
              </p>
            </form>
          )}

          {mode === "forgot" && (
            resetStep === "request" ? (
              <form onSubmit={handleRequestReset} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1.5">
                    Account Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      name="email"
                      placeholder="you@example.com"
                      value={form.email}
                      onChange={handleChange}
                      required
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#1E202B] border border-white/10 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-purple-400"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl font-semibold text-sm text-white bg-gradient-to-r from-[#8B5CF6] via-[#A855F7] to-[#EC4899] hover:opacity-95 shadow-[0_8px_25px_rgba(168,85,247,0.35)] transition flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  <span>{loading ? "Generating code..." : "Get Reset Code"}</span>
                </button>
                <p className="text-center text-xs text-gray-400">
                  Remembered it?{" "}
                  <button
                    type="button"
                    onClick={() => switchMode("login")}
                    className="font-semibold text-[#60A5FA] hover:text-sky-300"
                  >
                    Back to Sign In
                  </button>
                </p>
              </form>
            ) : (
              <form onSubmit={handleConfirmReset} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1.5">
                    6-Digit Reset Code
                  </label>
                  <input
                    type="text"
                    name="code"
                    placeholder="Enter 6-digit code"
                    value={form.code}
                    onChange={handleChange}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#1E202B] border border-white/10 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-purple-400 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1.5">
                    New Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showPassword ? "text" : "password"}
                      name="password"
                      placeholder="New Password (min 6 chars)"
                      value={form.password}
                      onChange={handleChange}
                      required
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-[#1E202B] border border-white/10 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-purple-400"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl font-semibold text-sm text-white bg-gradient-to-r from-[#8B5CF6] via-[#A855F7] to-[#EC4899] hover:opacity-95 shadow-[0_8px_25px_rgba(168,85,247,0.35)] transition flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{loading ? "Updating..." : "Update Password"}</span>
                </button>
                <p className="text-center text-xs text-gray-400">
                  <button
                    type="button"
                    onClick={() => switchMode("login")}
                    className="font-semibold text-[#60A5FA] hover:text-sky-300"
                  >
                    Back to Sign In
                  </button>
                </p>
              </form>
            )
          )}
        </div>
      </div>
    </div>
  );
};

export default AuthSplitScreen;
