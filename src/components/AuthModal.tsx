import React, { useState } from 'react';
import { X, ShieldCheck, LogOut, Trash2, UserCheck, AlertCircle } from 'lucide-react';
import {
  LocalUserProfile,
  deleteAccountLocal,
  signInLocal,
  signOutLocal,
  signUpLocal,
} from '../lib/localAuth';

interface AuthModalProps {
  open: boolean;
  user: LocalUserProfile | null;
  onAuthChange: (user: LocalUserProfile | null) => void;
  onOpenPrivacy: () => void;
  onClose: () => void;
}

export function AuthModal({
  open,
  user,
  onAuthChange,
  onOpenPrivacy,
  onClose,
}: AuthModalProps) {
  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'signup' && !acceptedPrivacy) {
      setError('Please accept the Privacy Policy to create your profile.');
      return;
    }

    setBusy(true);
    try {
      const profile =
        mode === 'signup'
          ? await signUpLocal(name, email, password)
          : await signInLocal(email, password);
      onAuthChange(profile);
      setPassword('');
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to complete request.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = () => {
    signOutLocal();
    onAuthChange(null);
    onClose();
  };

  const handleDeleteAccount = () => {
    if (!user) return;
    deleteAccountLocal(user.id);
    onAuthChange(null);
    setConfirmDelete(false);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#080D18]/80 backdrop-blur-sm p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#0F1726] border border-[#D4AF37]/20 p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/Qari_Studio_Logo_2x_edfad233.png"
              alt="Qari Studio logo"
              className="w-10 h-10 rounded-xl object-cover border border-[#D4AF37]/30 shrink-0"
            />
            <div>
              <h2 id="auth-modal-title" className="font-display text-2xl font-semibold text-[#F3F4F6]">
                {user ? 'Your Profile' : mode === 'signup' ? 'Create Account' : 'Sign In'}
              </h2>
              <p className="text-xs text-[#9CA8BC] mt-0.5">
                Private on-device account · No recordings leave your browser
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account modal"
            className="w-9 h-9 rounded-xl bg-[#162033] flex items-center justify-center text-[#9CA8BC] hover:text-[#F3F4F6] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {user ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#080D18] border border-[#94A3B8]/12 p-4 flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-full bg-[#D4AF37]/20 text-[#E5C45E] flex items-center justify-center font-display text-2xl font-semibold shrink-0">
                {user.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F3F4F6] truncate">{user.name}</p>
                <p className="text-xs text-[#9CA8BC] truncate">{user.email}</p>
                <p className="text-[11px] text-[#3BC0BD] mt-0.5 inline-flex items-center gap-1">
                  <UserCheck className="w-3 h-3" />
                  <span>Privacy protected on this device</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleSignOut}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#162033] hover:bg-[#1E2B44] text-[#F3F4F6] text-xs font-medium cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPrivacy();
                }}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#162033] hover:bg-[#1E2B44] text-[#3BC0BD] text-xs font-medium cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Privacy Settings</span>
              </button>
            </div>

            <div className="pt-3 border-t border-[#94A3B8]/12">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 text-xs text-rose-300/80 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete my local account</span>
                </button>
              ) : (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-rose-500/10 border border-rose-400/25 px-3 py-2.5">
                  <span className="text-xs text-rose-200">Delete profile from device?</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleDeleteAccount}
                      className="px-3 py-1 rounded-lg bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-2.5 py-1 rounded-lg bg-[#162033] text-[#CBD5E1] text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#080D18]">
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                }}
                className={`py-2 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  mode === 'signup' ? 'bg-[#162033] text-[#E5C45E]' : 'text-[#9CA8BC]'
                }`}
              >
                Sign Up
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                }}
                className={`py-2 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  mode === 'signin' ? 'bg-[#162033] text-[#E5C45E]' : 'text-[#9CA8BC]'
                }`}
              >
                Sign In
              </button>
            </div>

            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-xl bg-rose-500/10 border border-rose-400/25 px-3.5 py-2.5 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{error}</span>
              </div>
            )}

            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="w-full h-11 px-4 rounded-xl bg-[#080D18] border border-[#94A3B8]/20 text-sm text-[#F3F4F6] placeholder:text-[#6B7890] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full h-11 px-4 rounded-xl bg-[#080D18] border border-[#94A3B8]/20 text-sm text-[#F3F4F6] placeholder:text-[#6B7890] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full h-11 px-4 rounded-xl bg-[#080D18] border border-[#94A3B8]/20 text-sm text-[#F3F4F6] placeholder:text-[#6B7890] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            {mode === 'signup' && (
              <label className="flex items-start gap-2.5 text-xs text-[#9CA8BC] cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedPrivacy}
                  onChange={(e) => setAcceptedPrivacy(e.target.checked)}
                  className="mt-0.5 accent-[#D4AF37]"
                />
                <span>
                  I agree to the{' '}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenPrivacy();
                    }}
                    className="text-[#E5C45E] underline cursor-pointer"
                  >
                    Privacy Policy
                  </button>
                  . My account & recordings remain private on this device.
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 min-h-[46px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C45E] text-[#080D18] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {busy
                ? 'Please wait...'
                : mode === 'signup'
                  ? 'Create Private Account'
                  : 'Sign In'}
            </button>

            <p className="text-[11px] text-center text-[#6B7890]">
              Guests can record, enhance, and download audio freely without signing up.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
