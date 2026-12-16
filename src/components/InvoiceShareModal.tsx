import React, { useMemo, useState } from 'react';
import { Download, Share2, MessageCircle, Copy, Check } from 'lucide-react';
import { AppSettings } from '../types';
import { formatDisplayDate, formatINR, formatKg } from '../utils/formatters';
import {
  buildWhatsAppInvoiceText,
  buildWhatsAppShareUrl,
  createInvoicePdfFile,
  downloadInvoicePdf,
  InvoicePayload,
} from '../utils/pdfGenerator';
import { FormModal } from './FormModal';
import { AptLogo } from './AptLogo';

interface InvoiceShareModalProps {
  invoice: InvoicePayload | null;
  settings: AppSettings;
  onClose: () => void;
  onNotify?: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export const InvoiceShareModal: React.FC<InvoiceShareModalProps> = ({
  invoice,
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
      const dummy = new File(['apt'], 'receipt.pdf', { type: 'application/pdf' });
      return navigator.canShare({ files: [dummy] });
    } catch {
      return false;
    }
  }, []);

  if (!invoice) return null;

  const isSale = invoice.kind === 'sale';
  const isSettled = invoice.balance <= 0;
  const whatsappUrl = buildWhatsAppShareUrl(invoice, settings);

  const handleDownloadPdf = () => {
    try {
      downloadInvoicePdf(invoice, settings);
      onNotify?.('success', 'PDF invoice downloaded');
    } catch {
      onNotify?.('error', 'Could not generate PDF, try again');
    }
  };

  const handleNativeSharePdf = async () => {
    setSharingPdf(true);
    try {
      const pdfFile = createInvoicePdfFile(invoice, settings);
      const text = buildWhatsAppInvoiceText(invoice, settings);
      await navigator.share({
        title: `${settings.firmName} - ${invoice.invoiceNumber}`,
        text,
        files: [pdfFile],
      });
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError') {
        downloadInvoicePdf(invoice, settings);
        onNotify?.('info', 'PDF downloaded — attach it in WhatsApp');
      }
    } finally {
      setSharingPdf(false);
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(buildWhatsAppInvoiceText(invoice, settings));
      setCopied(true);
      onNotify?.('success', 'Receipt summary copied');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify?.('error', 'Could not copy receipt text');
    }
  };

  return (
    <FormModal
      isOpen={Boolean(invoice)}
      title={isSale ? 'Share Sales Invoice' : 'Share Purchase Receipt'}
      subtitle={`${invoice.invoiceNumber} · ${formatDisplayDate(invoice.date)}`}
      onClose={onClose}
    >
      <div className="space-y-5">
        {/* Clean Formatted Receipt Preview */}
        <div className="border border-stone-200 rounded-2xl overflow-hidden bg-white">
          <div className="h-1.5 bg-[#9A3412]" />
          <div className="p-4 sm:p-5 space-y-4">
            {/* Company & Doc Ref */}
            <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-stone-200">
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <AptLogo size="sm" />
                  <p className="font-display font-bold text-base text-stone-900 truncate">
                    {settings.firmName}
                  </p>
                </div>
                <p className="text-xs text-stone-500 mt-2">
                  {settings.owner} · {settings.mobile}
                </p>
                <p className="text-xs text-stone-500">{settings.email}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs font-bold text-[#9A3412]">
                  {isSale ? 'SALES INVOICE' : 'PURCHASE RECEIPT'}
                </p>
                <p className="text-xs font-mono-num text-stone-800 font-semibold mt-1">
                  {invoice.invoiceNumber}
                </p>
                <p className="text-xs font-mono-num text-stone-500 mt-0.5">
                  {formatDisplayDate(invoice.date)}
                </p>
              </div>
            </div>

            {/* Party Details */}
            <div className="flex items-start justify-between gap-3 text-sm">
              <div className="min-w-0">
                <p className="text-xs text-stone-500">{isSale ? 'Billed To (Buyer)' : 'Supplier'}</p>
                <p className="font-bold text-stone-900 mt-0.5 truncate">{invoice.partyName}</p>
                {invoice.partyPhone && (
                  <p className="text-xs font-mono-num text-stone-600 mt-0.5">
                    {invoice.partyPhone}
                  </p>
                )}
                {invoice.partyAddress && (
                  <p className="text-xs text-stone-500 mt-0.5 line-clamp-2">
                    {invoice.partyAddress}
                  </p>
                )}
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs text-stone-500">Status</p>
                <p
                  className={`text-xs font-bold mt-0.5 ${
                    isSettled ? 'text-emerald-700' : 'text-[#9A3412]'
                  }`}
                >
                  {isSettled ? (isSale ? 'Received in Full' : 'Paid in Full') : 'Balance Due'}
                </p>
              </div>
            </div>

            {/* Line Item Breakdown */}
            <div className="bg-stone-50 border border-stone-200 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs text-stone-500 pb-1.5 border-b border-stone-200">
                <span>Material</span>
                <span>Weight × Rate</span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-sm font-bold text-stone-900">{invoice.material}</p>
                <p className="text-xs sm:text-sm font-mono-num text-stone-700 shrink-0">
                  {formatKg(invoice.weightKg)} × {formatINR(invoice.ratePerKg)}/kg
                </p>
              </div>
            </div>

            {/* Totals */}
            <div className="space-y-1.5 text-sm pt-1">
              <div className="flex items-center justify-between">
                <span className="text-stone-600">Total Amount</span>
                <span className="font-mono-num font-bold text-stone-900">
                  {formatINR(invoice.total)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-stone-600">{isSale ? 'Amount Received' : 'Amount Paid'}</span>
                <span className="font-mono-num font-semibold text-emerald-800">
                  {formatINR(invoice.settledAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-stone-200">
                <span className="font-bold text-stone-900">Balance Due</span>
                <span
                  className={`font-mono-num text-base font-bold ${
                    invoice.balance > 0 ? 'text-[#9A3412]' : 'text-emerald-700'
                  }`}
                >
                  {formatINR(invoice.balance)}
                </span>
              </div>
            </div>

            {invoice.settledAmount > 0 && invoice.paymentMode && invoice.paymentMode !== 'Unpaid' && (
              <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 px-3.5 py-2.5 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-emerald-800">Verified Payment Proof</span>
                  <span className="font-semibold text-emerald-900">{invoice.paymentMode}</span>
                </div>
                <p className="font-mono-num text-slate-700">
                  Ref / UTR / Voucher: <span className="font-semibold">{invoice.paymentRef || 'Verified'}</span>
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Share & Download Actions */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="w-full min-h-[50px] px-4 py-3 rounded-xl bg-[#9A3412] hover:bg-[#7C2D12] active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Download PDF Invoice</span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {canSharePdfFile ? (
              <button
                type="button"
                disabled={sharingPdf}
                onClick={handleNativeSharePdf}
                className="min-h-[48px] px-4 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span>{sharingPdf ? 'Preparing PDF...' : 'Share PDF via WhatsApp'}</span>
              </button>
            ) : (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] px-4 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>Share via WhatsApp</span>
              </a>
            )}

            {canSharePdfFile ? (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] px-4 py-3 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <MessageCircle className="w-4 h-4 shrink-0 text-emerald-700" />
                <span>WhatsApp Message</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={handleCopyText}
                className="min-h-[48px] px-4 py-3 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {copied ? (
                  <Check className="w-4 h-4 shrink-0 text-emerald-700" />
                ) : (
                  <Copy className="w-4 h-4 shrink-0" />
                )}
                <span>{copied ? 'Copied Summary' : 'Copy Receipt Text'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </FormModal>
  );
};
