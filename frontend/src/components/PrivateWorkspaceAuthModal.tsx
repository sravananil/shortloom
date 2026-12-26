import React, { useState } from 'react';
import { Eye, EyeOff, Loader2, Lock, ShieldAlert, X } from 'lucide-react';
import { loginPrivateWorkspace } from '../auth';

interface PrivateWorkspaceAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: () => void;
  isDark?: boolean;
}

const PrivateWorkspaceAuthModal: React.FC<PrivateWorkspaceAuthModalProps> = ({
  isOpen,
  onClose,
  onAuthenticated,
  isDark = true,
}) => {
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setError('Please enter the private workspace password.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await loginPrivateWorkspace(password);
      setPassword('');
      onAuthenticated();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        className={`w-full max-w-md rounded-2xl border p-6 shadow-2xl ${
          isDark
            ? 'bg-[#121622] border-gray-800 text-white'
            : 'bg-white border-gray-200 text-gray-900'
        }`}
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-purple-600/20 border border-purple-500/40 flex items-center justify-center text-purple-400">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold">Private Workspace Access</h3>
              <p className="text-xs text-gray-400">
                Internal developer access for restricted tools &amp; Shorts Generator
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setPassword('');
              setError(null);
              onClose();
            }}
            className="p-1.5 rounded-lg hover:bg-white/10 text-gray-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-gray-400 mb-1.5">
              Workspace Password
            </label>
            <div className="relative">
              <input
                type={showPw ? 'text' : 'password'}
                value={password}
                autoFocus
                autoComplete="off"
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                placeholder="Enter private workspace password"
                className={`w-full pl-3.5 pr-10 py-2.5 rounded-xl border text-sm outline-none focus:border-purple-500 ${
                  isDark
                    ? 'bg-gray-900 border-gray-700 text-white placeholder-gray-500'
                    : 'bg-gray-50 border-gray-300 text-gray-900'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPw((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-200"
                aria-label="Toggle password visibility"
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-300 text-xs flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setPassword('');
                setError(null);
                onClose();
              }}
              className="px-4 py-2 rounded-xl border border-white/10 text-xs font-semibold text-gray-300 hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-lg"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Unlock Private Workspace</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default PrivateWorkspaceAuthModal;
