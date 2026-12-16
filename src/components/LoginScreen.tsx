import React, { useState } from 'react';
import { Lock, ShieldCheck, Eye, EyeOff, ChevronDown, ChevronUp } from 'lucide-react';
import { DEFAULT_ADMIN_EMAIL, DEFAULT_SETTINGS } from '../config';
import {
  clearSessionAuth,
  hasSessionPin,
  setSessionPinAndUnlock,
  verifySessionPin,
} from '../utils/auth';
import { AptLogo } from './AptLogo';
import { GoogleSignInButton } from './GoogleSignInButton';

interface LoginScreenProps {
  adminEmail?: string;
  firmName?: string;
  ownerName?: string;
  mobile?: string;
  googleAuthLoading?: boolean;
  onGoogleLogin?: () => Promise<void>;
  onAuthenticated: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  adminEmail = DEFAULT_ADMIN_EMAIL,
  firmName = DEFAULT_SETTINGS.firmName,
  ownerName = DEFAULT_SETTINGS.owner,
  mobile = DEFAULT_SETTINGS.mobile,
  googleAuthLoading = false,
  onGoogleLogin,
  onAuthenticated,
}) => {
  const [isSetupMode, setIsSetupMode] = useState<boolean>(() => !hasSessionPin());
  const [showPinLogin, setShowPinLogin] = useState<boolean>(false);
  const [email, setEmail] = useState<string>(adminEmail);
  const [pin, setPin] = useState<string>('');
  const [confirmPin, setConfirmPin] = useState<string>('');
  const [showPin, setShowPin] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  const normalizedAllowed = adminEmail.trim().toLowerCase();

  const handleGoogleSignInClick = async () => {
    if (!onGoogleLogin) return;
    setError('');
    try {
      await onGoogleLogin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const enteredEmail = email.trim().toLowerCase();
    if (enteredEmail !== normalizedAllowed && enteredEmail !== DEFAULT_ADMIN_EMAIL.toLowerCase()) {
      setError(`Only the authorized admin email (${adminEmail}) can access APT.`);
      return;
    }

    const cleanPin = pin.trim();
    if (!/^\d{4,6}$/.test(cleanPin)) {
      setError('Please enter a 4 to 6 digit numeric PIN.');
      return;
    }

    setSubmitting(true);
    try {
      if (isSetupMode) {
        if (cleanPin !== confirmPin.trim()) {
          setError('PIN and Confirm PIN do not match.');
          return;
        }
        await setSessionPinAndUnlock(enteredEmail, cleanPin);
        onAuthenticated();
      } else {
        const ok = await verifySessionPin(enteredEmail, cleanPin);
        if (!ok) {
          setError('Incorrect PIN. Please try again.');
          return;
        }
        onAuthenticated();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPin = () => {
    clearSessionAuth();
    setPin('');
    setConfirmPin('');
    setError('');
    setIsSetupMode(true);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#431407] flex flex-col justify-between px-4 py-8 sm:px-6 relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(circle at 18% 18%, rgba(245, 158, 11, 0.22), transparent 42%), radial-gradient(circle at 85% 82%, rgba(14, 165, 233, 0.18), transparent 44%)',
        }}
      />

      <div className="w-full max-w-md mx-auto my-auto relative z-10">
        <div className="mb-8 flex flex-col items-center text-center">
          <AptLogo size="xl" />
          <h1 className="mt-4 text-2xl sm:text-3xl font-bold text-white tracking-tight">
            {firmName}
          </h1>
          <p className="mt-1 text-sm text-amber-200/90">
            APT Copper Trading &amp; Recovery Ledger
          </p>
        </div>

        <div className="bg-white/98 backdrop-blur-md border border-white/20 rounded-3xl overflow-hidden shadow-2xl">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#EA580C] via-[#F59E0B] to-[#0EA5E9]" />
          <div className="p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900 leading-tight">
                  One-Click Sign In
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sign in once with Google to unlock APT &amp; stay signed in
                </p>
              </div>
            </div>

            {onGoogleLogin && (
              <div className="space-y-3">
                <GoogleSignInButton
                  onClick={handleGoogleSignInClick}
                  loading={googleAuthLoading}
                  fullWidth
                  label="Sign in with Google"
                />
                <p className="text-xs text-center text-slate-500 leading-relaxed">
                  Unlocks your ledger and connects your linked Google Sheet automatically in a single step.
                </p>
              </div>
            )}

            {error && !showPinLogin && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 font-medium"
              >
                {error}
              </div>
            )}

            <div className="pt-3 border-t border-slate-200/90">
              <button
                type="button"
                onClick={() => {
                  setShowPinLogin((prev) => !prev);
                  setError('');
                }}
                className="w-full min-h-[44px] flex items-center justify-between text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-slate-500" />
                  <span>Or unlock offline with Admin PIN</span>
                </span>
                {showPinLogin ? (
                  <ChevronUp className="w-4 h-4 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 shrink-0" />
                )}
              </button>

              {showPinLogin && (
                <form onSubmit={handleSubmit} className="mt-4 space-y-4">
                  <div>
                    <label htmlFor="admin-email" className="block text-sm font-semibold text-slate-800 mb-1.5">
                      Admin Email
                    </label>
                    <input
                      id="admin-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={DEFAULT_ADMIN_EMAIL}
                      className="w-full min-h-[48px] px-4 py-3 text-base bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:bg-white focus:border-orange-600 focus:ring-2 focus:ring-orange-500/20 transition-colors"
                    />
                  </div>

                  <div>
                    <label htmlFor="admin-pin" className="block text-sm font-semibold text-slate-800 mb-1.5">
                      {isSetupMode ? 'Create 4–6 Digit PIN' : 'Session PIN'}
                    </label>
                    <div className="relative">
                      <input
                        id="admin-pin"
                        type={showPin ? 'text' : 'password'}
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={6}
                        required
                        value={pin}
                        onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                        placeholder="Enter 4 to 6 digits"
                        className="w-full min-h-[48px] pl-4 pr-12 py-3 text-lg tracking-widest font-mono-num bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:bg-white focus:border-orange-600 focus:ring-2 focus:ring-orange-500/20 transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((prev) => !prev)}
                        aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                        className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        {showPin ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                      </button>
                    </div>
                  </div>

                  {isSetupMode && (
                    <div>
                      <label htmlFor="confirm-pin" className="block text-sm font-semibold text-slate-800 mb-1.5">
                        Confirm PIN
                      </label>
                      <input
                        id="confirm-pin"
                        type={showPin ? 'text' : 'password'}
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={6}
                        required
                        value={confirmPin}
                        onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                        placeholder="Re-enter PIN"
                        className="w-full min-h-[48px] px-4 py-3 text-lg tracking-widest font-mono-num bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:bg-white focus:border-orange-600 focus:ring-2 focus:ring-orange-500/20 transition-colors"
                      />
                    </div>
                  )}

                  {error && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 font-medium"
                    >
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-gradient-to-r from-[#C2410C] via-[#EA580C] to-[#D97706] hover:from-[#9A3412] hover:to-[#B45309] active:scale-[0.99] text-white font-semibold text-sm shadow-md transition-all disabled:opacity-60 cursor-pointer"
                  >
                    {submitting
                      ? 'Please wait...'
                      : isSetupMode
                      ? 'Set PIN & Open Dashboard'
                      : 'Unlock with PIN'}
                  </button>

                  {!isSetupMode && (
                    <button
                      type="button"
                      onClick={handleResetPin}
                      className="w-full min-h-[40px] text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                    >
                      Reset Session PIN
                    </button>
                  )}
                </form>
              )}
            </div>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-slate-300/80">
          Admin: {ownerName} · {mobile} · Persistent Google Sign-In enabled
        </p>
      </div>
    </div>
  );
};
