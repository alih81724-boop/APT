import React, { useState } from 'react';
import { CheckCircle2, Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    if (variant === 'card') {
      return (
        <div className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>Installed as Standalone App</span>
        </div>
      );
    }
    return null;
  }

  // Native Chromium / Android / Desktop install flow
  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          variant === 'header'
            ? 'min-h-[38px] px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#D97706] hover:from-[#C2410C] hover:to-[#B45309] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition-all'
            : 'min-h-[46px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#D97706] hover:from-[#C2410C] hover:to-[#B45309] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-all'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  // In header: show only for iOS (so header stays clean on unsupported desktop previews)
  // In card (Settings): always offer guided mobile install steps
  if (variant === 'header' && !isIOS) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuideModal(true)}
        className={
          variant === 'header'
            ? 'min-h-[38px] px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-[#9A3412] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors'
            : 'min-h-[46px] px-4 py-2.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors'
        }
      >
        <Smartphone className="w-4 h-4 shrink-0" />
        <span>{isIOS ? 'Install on iPhone' : 'Install on Phone / Desktop'}</span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Install APT Mobile App"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-gradient-to-r from-[#0F172A] to-[#1E3A8A] text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-amber-300 shrink-0" />
                <h3 className="text-base font-bold">Install APT on Your Home Screen</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Close install instructions"
                className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-white/15 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm text-slate-700">
              {isIOS ? (
                <div className="space-y-2.5">
                  <p className="font-bold text-slate-900">iPhone / iPad (Safari)</p>
                  <ol className="list-decimal list-inside space-y-1.5 text-xs sm:text-sm text-slate-600">
                    <li>Open your live APT link in <strong>Safari</strong>.</li>
                    <li>Tap the <strong>Share</strong> button at the bottom toolbar.</li>
                    <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                    <li>Tap <strong>Add</strong> — APT launches full-screen like a native app.</li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <p className="font-bold text-slate-900">Android (Google Chrome)</p>
                    <ol className="list-decimal list-inside space-y-1 text-xs sm:text-sm text-slate-600 mt-1">
                      <li>Open your deployed APT link directly in <strong>Chrome</strong>.</li>
                      <li>Tap the <strong>3-dot menu</strong> in the top-right corner.</li>
                      <li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                    </ol>
                  </div>
                  <div className="pt-3 border-t border-slate-100">
                    <p className="font-bold text-slate-900">iPhone / iPad (Safari)</p>
                    <ol className="list-decimal list-inside space-y-1 text-xs sm:text-sm text-slate-600 mt-1">
                      <li>Open your live APT link in <strong>Safari</strong>.</li>
                      <li>Tap <strong>Share</strong> and choose <strong>Add to Home Screen</strong>.</li>
                    </ol>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="w-full min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer transition-colors"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
