import React from 'react';
import { FileSpreadsheet, AlertTriangle, X } from 'lucide-react';

export interface SheetConfirmRequest {
  title: string;
  description: string;
  details?: string[];
  confirmLabel: string;
  tone?: 'primary' | 'danger';
}

interface ConfirmSheetActionModalProps {
  request: SheetConfirmRequest | null;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmSheetActionModal: React.FC<ConfirmSheetActionModalProps> = ({
  request,
  busy = false,
  onCancel,
  onConfirm,
}) => {
  if (!request) return null;

  const isDanger = request.tone === 'danger';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-sheet-action-title"
    >
      <div className="w-full max-w-md bg-white rounded-2xl border border-stone-200 shadow-2xl overflow-hidden">
        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                  isDanger ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-[#9A3412]'
                }`}
              >
                {isDanger ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <FileSpreadsheet className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3
                  id="confirm-sheet-action-title"
                  className="text-base font-bold text-stone-900 leading-snug"
                >
                  {request.title}
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">Google Sheets Confirmation</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              aria-label="Close confirmation dialog"
              className="min-w-[36px] min-h-[36px] rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="mt-4 text-sm text-stone-700 leading-relaxed">{request.description}</p>

          {request.details && request.details.length > 0 && (
            <ul className="mt-3 p-3.5 rounded-xl bg-stone-50 border border-stone-200 space-y-1.5 text-xs text-stone-700">
              {request.details.map((line, index) => (
                <li key={index} className="leading-snug">
                  • {line}
                </li>
              ))}
            </ul>
          )}

          <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="min-h-[46px] px-4 py-2.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 font-semibold text-sm cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={busy}
              className={`min-h-[46px] px-5 py-2.5 rounded-xl text-white font-semibold text-sm cursor-pointer disabled:opacity-50 transition-colors ${
                isDanger
                  ? 'bg-red-700 hover:bg-red-800'
                  : 'bg-[#9A3412] hover:bg-[#7C2D12]'
              }`}
            >
              {busy ? 'Syncing to Sheet...' : request.confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
