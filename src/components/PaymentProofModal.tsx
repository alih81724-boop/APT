import React, { useMemo, useState } from 'react';
import {
  Download,
  Share2,
  MessageCircle,
  Copy,
  Check,
  ShieldCheck,
  Image as ImageIcon,
  Banknote,
  Smartphone,
  Landmark,
  FileCheck2,
} from 'lucide-react';
import { AppSettings, StoredPaymentProof } from '../types';
import { formatDisplayDate, formatINR } from '../utils/formatters';
import {
  buildWhatsAppProofText,
  createPaymentProofPdfFile,
  downloadPaymentProofPdf,
} from '../utils/pdfGenerator';
import { FormModal } from './FormModal';

interface PaymentProofModalProps {
  proof: StoredPaymentProof | null;
  directionLabel?: string;
  partyPhone?: string;
  settings: AppSettings;
  onClose: () => void;
  onNotify?: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export const PaymentProofModal: React.FC<PaymentProofModalProps> = ({
  proof,
  directionLabel = 'Verified Payment Proof',
  partyPhone,
  settings,
  onClose,
  onNotify,
}) => {
  const [copied, setCopied] = useState(false);
  const [sharingPdf, setSharingPdf] = useState(false);

  const canSharePdfFile = useMemo(() => {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
    if (typeof navigator.canShare !== 'function') return false;
    try {
      const dummy = new File(['apt'], 'proof.pdf', { type: 'application/pdf' });
      return navigator.canShare({ files: [dummy] });
    } catch {
      return false;
    }
  }, []);

  if (!proof) return null;

  const ModeIcon =
    proof.mode === 'Cash'
      ? Banknote
      : proof.mode === 'UPI'
      ? Smartphone
      : proof.mode === 'Cheque'
      ? FileCheck2
      : Landmark;

  const headerGradient =
    proof.mode === 'Cash'
      ? 'from-[#7C2D12] via-[#C2410C] to-[#D97706]'
      : proof.mode === 'UPI'
      ? 'from-[#064E3B] via-[#047857] to-[#0D9488]'
      : proof.mode === 'Cheque'
      ? 'from-[#312E81] via-[#4338CA] to-[#7C3AED]'
      : 'from-[#1E3A8A] via-[#1D4ED8] to-[#0284C7]';

  const proofTypeLabel =
    proof.proofType === 'cash_signature'
      ? 'Signed Cash Receipt Voucher'
      : proof.proofType === 'cash_photo'
      ? 'Cash Slip Photo Proof'
      : proof.proofType === 'cheque_photo'
      ? 'Cheque Proof Photo'
      : 'Online Payment Screenshot';

  const whatsappUrl = (() => {
    const text = buildWhatsAppProofText(proof, settings, directionLabel);
    const digits = (partyPhone || '').replace(/\D/g, '');
    const prefix = digits.length === 10 ? `91${digits}` : digits.length > 10 ? digits : '';
    return `${prefix ? `https://wa.me/${prefix}` : 'https://wa.me/'}?text=${encodeURIComponent(text)}`;
  })();

  const handleDownloadPdf = () => {
    try {
      downloadPaymentProofPdf(proof, settings, directionLabel);
      onNotify?.('success', 'Payment Proof PDF downloaded');
    } catch {
      onNotify?.('error', 'Could not generate Proof PDF');
    }
  };

  const handleDownloadImage = () => {
    if (!proof.imageDataUrl) return;
    const a = document.createElement('a');
    a.href = proof.imageDataUrl;
    a.download = `APT_Proof_${proof.id}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    onNotify?.('success', 'Proof image downloaded');
  };

  const handleNativeSharePdf = async () => {
    setSharingPdf(true);
    try {
      const pdfFile = createPaymentProofPdfFile(proof, settings, directionLabel);
      await navigator.share({
        title: `${settings.firmName} - Payment Proof ${proof.referenceNo}`,
        text: buildWhatsAppProofText(proof, settings, directionLabel),
        files: [pdfFile],
      });
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError') {
        downloadPaymentProofPdf(proof, settings, directionLabel);
        onNotify?.('info', 'Proof PDF downloaded — attach it in WhatsApp');
      }
    } finally {
      setSharingPdf(false);
    }
  };

  const handleCopyDetails = async () => {
    try {
      await navigator.clipboard.writeText(buildWhatsAppProofText(proof, settings, directionLabel));
      setCopied(true);
      onNotify?.('success', 'Payment proof details copied');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify?.('error', 'Could not copy details');
    }
  };

  return (
    <FormModal
      isOpen={Boolean(proof)}
      title="Verified Payment Proof"
      subtitle={`${proof.mode} · ${proof.referenceNo || proof.id}`}
      onClose={onClose}
    >
      <div className="space-y-4">
        {/* Jewel-tone Proof Header */}
        <div className={`rounded-2xl bg-gradient-to-r ${headerGradient} text-white p-4 sm:p-5`}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                <ModeIcon className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white/80">{directionLabel}</p>
                <p className="text-base font-extrabold text-white truncate mt-0.5">
                  {proof.partyName}
                </p>
                <p className="text-xs text-white/85 font-mono-num mt-0.5">
                  {formatDisplayDate(proof.date)} · {proof.mode}
                </p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <p className="text-[11px] font-semibold text-white/80">Verified Amount</p>
              <p className="text-xl font-extrabold font-mono-num text-white mt-0.5">
                {formatINR(proof.amount)}
              </p>
            </div>
          </div>

          <div className="mt-3.5 pt-3 border-t border-white/15 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-white/75">Ref / UTR / Voucher:</span>{' '}
              <span className="font-mono-num font-bold text-white">
                {proof.referenceNo || 'Recorded'}
              </span>
            </div>
            <div className="sm:text-right">
              <span className="text-white/75">Proof ID:</span>{' '}
              <span className="font-mono-num font-semibold text-white">{proof.id}</span>
            </div>
          </div>
        </div>

        {/* High-Resolution Proof Image Preview */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden">
          <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-800 inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>{proofTypeLabel}</span>
            </span>
            {proof.imageDataUrl && (
              <button
                type="button"
                onClick={handleDownloadImage}
                className="font-semibold text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Save Image</span>
              </button>
            )}
          </div>
          <div className="p-3 flex items-center justify-center min-h-[200px] bg-slate-100/80">
            {proof.imageDataUrl ? (
              <img
                src={proof.imageDataUrl}
                alt={`Payment proof for ${proof.partyName}`}
                referrerPolicy="no-referrer"
                className="w-full max-h-[340px] object-contain rounded-xl border border-slate-200 bg-white shadow-xs"
              />
            ) : (
              <div className="text-center py-8 px-4">
                <p className="text-sm font-semibold text-slate-700">Proof reference recorded</p>
                <p className="text-xs text-slate-500 mt-1">
                  Reference: {proof.referenceNo || proof.id}
                </p>
              </div>
            )}
          </div>
          {proof.notes && (
            <div className="px-4 py-2.5 bg-white border-t border-slate-200 text-xs text-slate-600">
              <span className="font-semibold text-slate-800">Notes:</span> {proof.notes}
            </div>
          )}
        </div>

        {/* Download & Share Actions */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#D97706] hover:from-[#C2410C] hover:to-[#B45309] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-xs"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Download Official Proof PDF</span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {canSharePdfFile ? (
              <button
                type="button"
                disabled={sharingPdf}
                onClick={handleNativeSharePdf}
                className="min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span>{sharingPdf ? 'Preparing...' : 'Share Proof PDF'}</span>
              </button>
            ) : (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>Share via WhatsApp</span>
              </a>
            )}

            <button
              type="button"
              onClick={handleCopyDetails}
              className="min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              {copied ? (
                <Check className="w-4 h-4 shrink-0 text-emerald-700" />
              ) : (
                <Copy className="w-4 h-4 shrink-0" />
              )}
              <span>{copied ? 'Copied Details' : 'Copy Proof Text'}</span>
            </button>
          </div>
        </div>
      </div>
    </FormModal>
  );
};
