import React from 'react';
import { ArrowRight, CheckCircle2, X } from 'lucide-react';
import { NavTab } from '../types';
import { NextStepPromptState } from '../utils/workflow';

interface NextStepPromptProps {
  prompt: NextStepPromptState | null;
  autoRedirectEnabled: boolean;
  onToggleAutoRedirect: (enabled: boolean) => void;
  onRedirect: (tab: NavTab) => void;
  onDismiss: () => void;
}

export const NextStepPrompt: React.FC<NextStepPromptProps> = ({
  prompt,
  autoRedirectEnabled,
  onToggleAutoRedirect,
  onRedirect,
  onDismiss,
}) => {
  if (!prompt) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed left-3 right-3 bottom-[74px] lg:left-auto lg:right-6 lg:bottom-6 lg:w-[420px] z-40 animate-sheet-up"
    >
      <div className="bg-slate-950 text-white rounded-2xl border border-slate-700/90 shadow-2xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-emerald-300">
                Entry Completed{autoRedirectEnabled ? ' · Redirecting shortly' : ''}
              </p>
              <p className="text-sm font-bold text-white leading-snug truncate">
                {prompt.savedTitle}
              </p>
              <p className="text-xs text-slate-300 mt-0.5 leading-snug">
                Next: {prompt.nextReason}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Stay on this page"
            className="min-w-[36px] min-h-[36px] -mr-1.5 -mt-1 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onRedirect(prompt.nextTab)}
            className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#D97706] hover:from-[#C2410C] hover:to-[#B45309] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-all"
          >
            <span>Go to {prompt.nextLabel}</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>

          {prompt.alternateTab && prompt.alternateLabel && (
            <button
              type="button"
              onClick={() => onRedirect(prompt.alternateTab!)}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-white/10 hover:bg-white/16 border border-slate-700 text-slate-100 text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
            >
              {prompt.alternateLabel}
            </button>
          )}

          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[44px] px-3 py-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/8 text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
          >
            Stay Here
          </button>
        </div>

        <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoRedirectEnabled}
              onChange={(e) => onToggleAutoRedirect(e.target.checked)}
              className="w-3.5 h-3.5 accent-amber-500 rounded cursor-pointer"
            />
            <span>Auto-redirect to next page after saving</span>
          </label>
        </div>
      </div>
    </div>
  );
};
