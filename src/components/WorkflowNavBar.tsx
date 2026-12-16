import React from 'react';
import { ArrowLeft, ArrowRight, GitBranch } from 'lucide-react';
import { NavTab } from '../types';
import { getWorkflowMeta, WORKFLOW_STEPS } from '../utils/workflow';

interface WorkflowNavBarProps {
  activeTab: NavTab;
  onNavigate: (tab: NavTab) => void;
}

export const WorkflowNavBar: React.FC<WorkflowNavBarProps> = ({ activeTab, onNavigate }) => {
  const current = getWorkflowMeta(activeTab);
  const prevMeta = getWorkflowMeta(current.prevTab);

  return (
    <nav
      aria-label="Process Flow Navigation"
      className="no-print mt-8 pt-5 border-t border-slate-200/90"
    >
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Previous Step */}
        <button
          type="button"
          onClick={() => onNavigate(current.prevTab)}
          className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center justify-center sm:justify-start gap-2 cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-4 h-4 text-slate-500 shrink-0" />
          <span className="truncate">Prev: {prevMeta.shortTitle}</span>
        </button>

        {/* Center Process Flow Link */}
        <div className="flex flex-col items-center text-center px-2">
          <div className="flex items-center gap-2 text-xs text-slate-500 font-mono-num">
            {current.stepNumber > 0 ? (
              <span>
                Step {String(current.stepNumber).padStart(2, '0')} of {WORKFLOW_STEPS.length}
              </span>
            ) : (
              <span>APT Process Flow</span>
            )}
            <span aria-hidden="true">·</span>
            <span className="font-sans font-medium text-slate-700">{current.phase}</span>
          </div>
          {activeTab !== 'guide' && (
            <button
              type="button"
              onClick={() => onNavigate('guide')}
              className="mt-1 text-xs font-semibold text-[#C2410C] hover:text-[#9A3412] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <GitBranch className="w-3.5 h-3.5 shrink-0" />
              <span>View Process Flow Chart</span>
            </button>
          )}
        </div>

        {/* Next Step Primary Action */}
        <button
          type="button"
          onClick={() => onNavigate(current.nextTab)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center sm:justify-end gap-2 cursor-pointer transition-colors whitespace-nowrap"
        >
          <span>Next: {current.nextLabel}</span>
          <ArrowRight className="w-4 h-4 text-amber-300 shrink-0" />
        </button>
      </div>
    </nav>
  );
};
