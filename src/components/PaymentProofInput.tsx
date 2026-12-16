import React, { useEffect, useRef, useState } from 'react';
import {
  Banknote,
  Smartphone,
  Landmark,
  FileCheck2,
  Upload,
  Camera,
  PenTool,
  Trash2,
  CheckCircle2,
  ShieldCheck,
  Wand2,
  RotateCcw,
} from 'lucide-react';
import { ActivePaymentMode, PaymentProofType } from '../types';
import {
  compressImageFileToDataUrl,
  generateCashVoucherNumber,
  renderSignedCashVoucherImage,
} from '../services/proofStore';

export interface PaymentProofDraft {
  mode: ActivePaymentMode;
  referenceNo: string;
  proofType: PaymentProofType;
  imageDataUrl: string;
  signerName: string;
}

interface PaymentProofInputProps {
  amount: number;
  date: string;
  partyName: string;
  directionLabel: string; // e.g. "Paid to Supplier", "Received from Buyer", "Expense Paid"
  value: PaymentProofDraft;
  onChange: (next: PaymentProofDraft) => void;
  requireVisualProof?: boolean;
}

const MODE_OPTIONS: Array<{
  id: ActivePaymentMode;
  label: string;
  sublabel: string;
  icon: React.ComponentType<{ className?: string }>;
  activeClass: string;
}> = [
  {
    id: 'Cash',
    label: 'Cash',
    sublabel: 'Slip / Sign',
    icon: Banknote,
    activeClass: 'bg-gradient-to-r from-[#C2410C] to-[#D97706] text-white border-transparent shadow-xs',
  },
  {
    id: 'UPI',
    label: 'UPI',
    sublabel: 'GPay / PhonePe',
    icon: Smartphone,
    activeClass: 'bg-gradient-to-r from-[#047857] to-[#0D9488] text-white border-transparent shadow-xs',
  },
  {
    id: 'Bank Transfer',
    label: 'Bank',
    sublabel: 'NEFT / RTGS',
    icon: Landmark,
    activeClass: 'bg-gradient-to-r from-[#1D4ED8] to-[#0284C7] text-white border-transparent shadow-xs',
  },
  {
    id: 'Cheque',
    label: 'Cheque',
    sublabel: 'Cheque Photo',
    icon: FileCheck2,
    activeClass: 'bg-gradient-to-r from-[#4338CA] to-[#7C3AED] text-white border-transparent shadow-xs',
  },
];

export const PaymentProofInput: React.FC<PaymentProofInputProps> = ({
  amount,
  date,
  partyName,
  directionLabel,
  value,
  onChange,
  requireVisualProof = true,
}) => {
  const [cashProofTab, setCashProofTab] = useState<'sign' | 'photo'>(
    value.proofType === 'cash_photo' ? 'photo' : 'sign'
  );
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [hasDrawnStroke, setHasDrawnStroke] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  const initSignatureCanvas = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  useEffect(() => {
    if (value.mode === 'Cash' && cashProofTab === 'sign' && !value.imageDataUrl) {
      initSignatureCanvas();
    }
  }, [value.mode, cashProofTab, value.imageDataUrl]);

  const handleModeChange = (nextMode: ActivePaymentMode) => {
    setUploadError('');
    const nextProofType: PaymentProofType =
      nextMode === 'Cash'
        ? cashProofTab === 'photo'
          ? 'cash_photo'
          : 'cash_signature'
        : nextMode === 'Cheque'
        ? 'cheque_photo'
        : 'screenshot';

    const autoRef =
      nextMode === 'Cash' && !value.referenceNo.trim()
        ? generateCashVoucherNumber()
        : value.referenceNo;

    onChange({
      ...value,
      mode: nextMode,
      referenceNo: autoRef,
      proofType: nextProofType,
    });
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploading(true);
    setUploadError('');
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      const nextProofType: PaymentProofType =
        value.mode === 'Cash'
          ? 'cash_photo'
          : value.mode === 'Cheque'
          ? 'cheque_photo'
          : 'screenshot';

      onChange({
        ...value,
        proofType: nextProofType,
        imageDataUrl: dataUrl,
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not process image.');
    } finally {
      setUploading(false);
    }
  };

  // Pointer drawing handlers for Cash Receipt Signature Pad
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    isDrawingRef.current = true;
    setHasDrawnStroke(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
  };

  const handleClearSignature = () => {
    setHasDrawnStroke(false);
    initSignatureCanvas();
  };

  const handleStampSignedVoucher = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas || !hasDrawnStroke) {
      setUploadError('Please draw a signature above before stamping the cash voucher.');
      return;
    }
    setUploadError('');
    const voucherNo = value.referenceNo.trim() || generateCashVoucherNumber();
    const dataUrl = renderSignedCashVoucherImage({
      voucherNo,
      date,
      partyName: partyName || 'Cash Party',
      amount,
      directionLabel,
      signerName: value.signerName.trim() || partyName || 'Receiver',
      signatureCanvas: canvas,
    });
    onChange({
      ...value,
      mode: 'Cash',
      referenceNo: voucherNo,
      proofType: 'cash_signature',
      imageDataUrl: dataUrl,
    });
  };

  if (amount <= 0) {
    return (
      <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-slate-800">Payment Proof (Credit / Unpaid)</p>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              No payment amount entered yet. Enter a Paid or Received amount above to record mandatory
              Cash or Online payment proof.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const refLabel =
    value.mode === 'Cash'
      ? 'Cash Voucher / Receipt No.'
      : value.mode === 'UPI'
      ? 'UPI / UTR Transaction ID'
      : value.mode === 'Cheque'
      ? 'Cheque Number & Bank'
      : 'NEFT / RTGS / IMPS UTR No.';

  const refPlaceholder =
    value.mode === 'Cash'
      ? 'e.g. APT-CV-261213-101'
      : value.mode === 'UPI'
      ? 'e.g. 434619205731'
      : value.mode === 'Cheque'
      ? 'e.g. CHQ-048291-HDFC'
      : 'e.g. UTR434291003817';

  return (
    <div className="rounded-2xl bg-gradient-to-br from-slate-50 via-white to-amber-50/40 border border-slate-200/90 p-4 space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">Payment Mode &amp; Mandatory Proof</p>
            <p className="text-xs text-slate-500">
              Every Cash or Online payment requires a reference &amp; proof image
            </p>
          </div>
        </div>
        {value.imageDataUrl && (
          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 shrink-0">
            <CheckCircle2 className="w-4 h-4" />
            <span>Proof Ready</span>
          </span>
        )}
      </div>

      {/* 4-Mode Selector */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {MODE_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = value.mode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleModeChange(opt.id)}
              className={`min-h-[54px] px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                active
                  ? opt.activeClass
                  : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-500'}`} />
              <div className="min-w-0">
                <p className="text-xs font-bold leading-tight truncate">{opt.label}</p>
                <p
                  className={`text-[10px] leading-tight truncate mt-0.5 ${
                    active ? 'text-white/85' : 'text-slate-400'
                  }`}
                >
                  {opt.sublabel}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Reference / UTR / Cash Voucher Input */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label className="block text-xs font-bold text-slate-700">
            {refLabel} <span className="text-rose-600">*</span>
          </label>
          {value.mode === 'Cash' && (
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...value,
                  referenceNo: generateCashVoucherNumber(),
                })
              }
              className="text-xs font-semibold text-[#C2410C] hover:text-[#9A3412] inline-flex items-center gap-1 cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Generate Voucher #</span>
            </button>
          )}
        </div>
        <input
          type="text"
          value={value.referenceNo}
          onChange={(e) => onChange({ ...value, referenceNo: e.target.value })}
          placeholder={refPlaceholder}
          className="w-full min-h-[46px] px-3.5 py-2.5 font-mono-num bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
        />
      </div>

      {/* Visual Proof Section */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-slate-700">
            {value.mode === 'Cash'
              ? 'Cash Proof (Digital Sign or Signed Slip Photo)'
              : value.mode === 'Cheque'
              ? 'Cheque Photo / Deposit Slip'
              : `${value.mode} Payment Screenshot / Receipt`}{' '}
            {requireVisualProof && <span className="text-rose-600">*</span>}
          </p>

          {value.mode === 'Cash' && !value.imageDataUrl && (
            <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setCashProofTab('sign')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                  cashProofTab === 'sign'
                    ? 'bg-white text-[#9A3412] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <PenTool className="w-3 h-3" />
                <span>Sign Voucher</span>
              </button>
              <button
                type="button"
                onClick={() => setCashProofTab('photo')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                  cashProofTab === 'photo'
                    ? 'bg-white text-[#9A3412] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Camera className="w-3 h-3" />
                <span>Upload Slip Photo</span>
              </button>
            </div>
          )}
        </div>

        {/* Hidden file inputs */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileSelected}
          className="hidden"
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileSelected}
          className="hidden"
        />

        {/* If visual proof already attached: Show preview */}
        {value.imageDataUrl ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-2.5">
            <div className="relative rounded-lg overflow-hidden border border-slate-200 bg-white max-h-52 flex items-center justify-center">
              <img
                src={value.imageDataUrl}
                alt={`${value.mode} payment proof`}
                referrerPolicy="no-referrer"
                className="w-full max-h-52 object-contain"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-emerald-800">
                {value.proofType === 'cash_signature'
                  ? 'Signed Digital Cash Voucher attached'
                  : value.proofType === 'cash_photo'
                  ? 'Cash Receipt Photo attached'
                  : value.proofType === 'cheque_photo'
                  ? 'Cheque Proof Image attached'
                  : 'Online Payment Screenshot attached'}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Replace
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHasDrawnStroke(false);
                    onChange({ ...value, imageDataUrl: '' });
                  }}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-100 text-xs font-semibold text-rose-700 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          </div>
        ) : value.mode === 'Cash' && cashProofTab === 'sign' ? (
          /* Interactive Digital Cash Signature Pad */
          <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Person Signing Cash Handover (Payee / Receiver Name)
              </label>
              <input
                type="text"
                value={value.signerName}
                onChange={(e) => onChange({ ...value, signerName: e.target.value })}
                placeholder={partyName || 'Enter receiver / giver name'}
                className="w-full min-h-[40px] px-3 py-1.5 bg-white border border-amber-200 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-[#C2410C]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold text-slate-600">
                  Draw signature below with finger or mouse
                </span>
                <button
                  type="button"
                  onClick={handleClearSignature}
                  className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Clear Pad</span>
                </button>
              </div>
              <canvas
                ref={sigCanvasRef}
                width={640}
                height={180}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className="w-full h-32 rounded-xl border-2 border-dashed border-amber-300 bg-white touch-none cursor-crosshair"
              />
            </div>

            <button
              type="button"
              onClick={handleStampSignedVoucher}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#C2410C] to-[#D97706] hover:from-[#9A3412] hover:to-[#B45309] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-xs"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Stamp Signed Cash Proof Voucher</span>
            </button>
          </div>
        ) : (
          /* Upload Screenshot / Camera Photo Drop Zone */
          <div className="rounded-xl border-2 border-dashed border-slate-300 bg-white p-4 text-center space-y-3">
            <p className="text-xs text-slate-600">
              {value.mode === 'Cash'
                ? 'Take a clear photo of the signed cash receipt, bill book slip, or cash register entry.'
                : value.mode === 'Cheque'
                ? 'Capture a photo of the cheque or bank deposit slip.'
                : `Upload your ${value.mode} payment success screenshot or bank confirmation receipt.`}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Upload className="w-4 h-4" />
                <span>{uploading ? 'Processing...' : 'Upload Proof Screenshot'}</span>
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={() => cameraInputRef.current?.click()}
                className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Camera className="w-4 h-4" />
                <span>Take Camera Photo</span>
              </button>
            </div>
          </div>
        )}

        {uploadError && (
          <p role="alert" className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {uploadError}
          </p>
        )}
      </div>
    </div>
  );
};
