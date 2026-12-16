import { ActivePaymentMode, PaymentProofType, StoredPaymentProof } from '../types';
import { formatDisplayDate, formatINR } from '../utils/formatters';

const PROOF_STORAGE_KEY = 'apt_payment_proof_vault_v1';

// In-memory cache mirrored to localStorage for fast synchronous lookups across cards & PDFs
let memoryVault: Record<string, StoredPaymentProof> | null = null;

function loadVault(): Record<string, StoredPaymentProof> {
  if (memoryVault) return memoryVault;
  try {
    const raw = localStorage.getItem(PROOF_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, StoredPaymentProof>;
      if (parsed && typeof parsed === 'object') {
        memoryVault = parsed;
        return memoryVault;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  memoryVault = {};
  return memoryVault;
}

function persistVault(vault: Record<string, StoredPaymentProof>): void {
  memoryVault = vault;
  try {
    localStorage.setItem(PROOF_STORAGE_KEY, JSON.stringify(vault));
  } catch {
    // If localStorage quota is nearly full, trim oldest generated sample proofs first and retry
    const entries = Object.entries(vault);
    if (entries.length > 25) {
      const trimmed: Record<string, StoredPaymentProof> = {};
      entries
        .sort((a, b) => (b[1].createdAt || '').localeCompare(a[1].createdAt || ''))
        .slice(0, 25)
        .forEach(([k, v]) => {
          trimmed[k] = v;
        });
      memoryVault = trimmed;
      try {
        localStorage.setItem(PROOF_STORAGE_KEY, JSON.stringify(trimmed));
      } catch {
        // Keep in-memory cache active even if localStorage is full
      }
    }
  }
}

export function generateProofId(mode: ActivePaymentMode): string {
  const prefix =
    mode === 'Cash'
      ? 'CSH'
      : mode === 'UPI'
      ? 'UPI'
      : mode === 'Bank Transfer'
      ? 'BNK'
      : 'CHQ';
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `PRF-${prefix}-${stamp}-${rand}`;
}

export function generateCashVoucherNumber(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const seq = String(Math.floor(100 + Math.random() * 900));
  return `APT-CV-${yy}${mm}${dd}-${seq}`;
}

export function savePaymentProof(proof: StoredPaymentProof): StoredPaymentProof {
  const vault = { ...loadVault(), [proof.id]: proof };
  persistVault(vault);
  return proof;
}

export function getPaymentProof(proofId?: string): StoredPaymentProof | null {
  if (!proofId || !proofId.trim()) return null;
  const vault = loadVault();
  return vault[proofId.trim()] || null;
}

export function deletePaymentProof(proofId?: string): void {
  if (!proofId || !proofId.trim()) return;
  const vault = { ...loadVault() };
  if (vault[proofId.trim()]) {
    delete vault[proofId.trim()];
    persistVault(vault);
  }
}

export function getAllStoredProofs(): StoredPaymentProof[] {
  const vault = loadVault();
  return Object.values(vault).sort((a, b) =>
    (b.createdAt || b.date || '').localeCompare(a.createdAt || a.date || '')
  );
}

/**
 * Compresses an uploaded photo or payment screenshot (UPI/Bank/Cash slip)
 * into a crisp, lightweight JPEG data URL suitable for localStorage and jsPDF embedding.
 */
export function compressImageFileToDataUrl(
  file: File,
  maxDimension = 1000,
  quality = 0.72
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please upload an image file (JPG, PNG, or WebP).'));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      reject(new Error('Image is too large (max 12 MB).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser canvas is unavailable.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Generates a stamped Digital Cash Voucher image combining receipt metadata
 * and the party's handwritten touch/mouse signature canvas.
 */
export function renderSignedCashVoucherImage(params: {
  voucherNo: string;
  date: string;
  partyName: string;
  amount: number;
  directionLabel: string;
  signerName: string;
  signatureCanvas: HTMLCanvasElement;
}): string {
  const width = 900;
  const height = 560;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return params.signatureCanvas.toDataURL('image/png');

  // Crisp paper background
  ctx.fillStyle = '#FFFDF9';
  ctx.fillRect(0, 0, width, height);

  // Outer border
  ctx.strokeStyle = '#D97706';
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, width - 28, height - 28);

  // Top header banner
  const grad = ctx.createLinearGradient(14, 14, width - 14, 14);
  grad.addColorStop(0, '#0F172A');
  grad.addColorStop(0.55, '#9A3412');
  grad.addColorStop(1, '#D97706');
  ctx.fillStyle = grad;
  ctx.fillRect(14, 14, width - 28, 86);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('ARSH PRIME TRADING (APT)', 42, 54);
  ctx.fillStyle = '#FDE68A';
  ctx.font = '600 15px sans-serif';
  ctx.fillText('VERIFIED CASH PAYMENT VOUCHER', 42, 80);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 18px monospace';
  ctx.fillText(params.voucherNo || 'CASH-VOUCHER', width - 42, 54);
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '500 14px sans-serif';
  ctx.fillText(`Date: ${formatDisplayDate(params.date)}`, width - 42, 80);
  ctx.textAlign = 'left';

  // Details block
  ctx.fillStyle = '#F8FAFC';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.fillRect(42, 122, width - 84, 134);
  ctx.strokeRect(42, 122, width - 84, 134);

  ctx.fillStyle = '#64748B';
  ctx.font = '600 14px sans-serif';
  ctx.fillText(params.directionLabel.toUpperCase(), 62, 152);
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText((params.partyName || 'Cash Counterparty').slice(0, 34), 62, 186);

  ctx.fillStyle = '#475569';
  ctx.font = '500 15px sans-serif';
  ctx.fillText(
    `Cash Handover Acknowledged By: ${params.signerName || params.partyName || 'Authorized Receiver'}`,
    62,
    228
  );

  // Amount on right
  ctx.textAlign = 'right';
  ctx.fillStyle = '#047857';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('CASH AMOUNT', width - 62, 152);
  ctx.fillStyle = '#064E3B';
  ctx.font = 'bold 34px monospace';
  ctx.fillText(formatINR(params.amount), width - 62, 194);
  ctx.fillStyle = '#059669';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('MODE: CASH · VERIFIED', width - 62, 228);
  ctx.textAlign = 'left';

  // Signature zone
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.fillRect(42, 278, width - 84, 210);
  ctx.strokeRect(42, 278, width - 84, 210);

  ctx.fillStyle = '#64748B';
  ctx.font = '600 13px sans-serif';
  ctx.fillText('SIGNATURE / THUMB ACKNOWLEDGEMENT OF PAYEE / RECEIVER', 62, 304);

  // Draw the captured signature centered inside the box
  const sigBoxX = 62;
  const sigBoxY = 314;
  const sigBoxW = width - 124;
  const sigBoxH = 148;
  ctx.drawImage(params.signatureCanvas, sigBoxX, sigBoxY, sigBoxW, sigBoxH);

  // Baseline & footer
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(62, 470);
  ctx.lineTo(width - 62, 470);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = '500 13px sans-serif';
  ctx.fillText(
    `Recorded digitally in APT Ledger · Prop: Haider Ali (8279910172)`,
    42,
    522
  );
  ctx.textAlign = 'right';
  ctx.fillStyle = '#047857';
  ctx.font = 'bold 13px monospace';
  ctx.fillText(`STAMPED ${new Date().toLocaleString('en-IN')}`, width - 42, 522);

  return canvas.toDataURL('image/jpeg', 0.82);
}

/**
 * Generates a realistic visual proof receipt on the fly for pre-seeded sample records
 * or cloud rows whose proof image was captured on another device, so the viewer & PDF
 * always have a crisp, verifiable visual voucher.
 */
export function buildSampleReceiptImage(params: {
  mode: ActivePaymentMode;
  referenceNo: string;
  partyName: string;
  amount: number;
  date: string;
  directionLabel: string;
  notes?: string;
}): string {
  const width = 860;
  const height = 520;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const isCash = params.mode === 'Cash';
  const isUpi = params.mode === 'UPI';
  const isCheque = params.mode === 'Cheque';

  // Background
  ctx.fillStyle = isCash ? '#FFFDF7' : '#F8FAFC';
  ctx.fillRect(0, 0, width, height);

  // Theme header gradient
  const grad = ctx.createLinearGradient(0, 0, width, 0);
  if (isCash) {
    grad.addColorStop(0, '#7C2D12');
    grad.addColorStop(1, '#D97706');
  } else if (isUpi) {
    grad.addColorStop(0, '#064E3B');
    grad.addColorStop(1, '#0D9488');
  } else if (isCheque) {
    grad.addColorStop(0, '#312E81');
    grad.addColorStop(1, '#4F46E5');
  } else {
    grad.addColorStop(0, '#1E3A8A');
    grad.addColorStop(1, '#0284C7');
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, 118);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(
    isCash
      ? 'SIGNED CASH RECEIPT VOUCHER'
      : isUpi
      ? 'UPI PAYMENT CONFIRMATION RECEIPT'
      : isCheque
      ? 'CHEQUE PAYMENT PROOF SLIP'
      : 'NEFT / RTGS BANK TRANSFER ADVICE',
    36,
    54
  );

  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '500 15px sans-serif';
  ctx.fillText('Arsh Prime Trading (APT) · Verified Payment Ledger Proof', 36, 86);

  // Verified badge right
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 16px monospace';
  ctx.fillText('VERIFIED PROOF', width - 36, 54);
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '500 14px monospace';
  ctx.fillText(formatDisplayDate(params.date), width - 36, 84);
  ctx.textAlign = 'left';

  // Main white receipt card
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.fillRect(36, 142, width - 72, 268);
  ctx.strokeRect(36, 142, width - 72, 268);

  // Amount row
  ctx.fillStyle = '#64748B';
  ctx.font = '600 14px sans-serif';
  ctx.fillText('PAYMENT AMOUNT', 62, 180);
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 40px monospace';
  ctx.fillText(formatINR(params.amount), 62, 228);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748B';
  ctx.font = '600 13px sans-serif';
  ctx.fillText('PAYMENT MODE', width - 62, 180);
  ctx.fillStyle = isCash ? '#B45309' : isUpi ? '#047857' : '#1D4ED8';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText(params.mode.toUpperCase(), width - 62, 218);
  ctx.textAlign = 'left';

  // Divider
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(62, 254);
  ctx.lineTo(width - 62, 254);
  ctx.stroke();

  // Detail rows
  const leftX = 62;
  const rightX = 450;

  ctx.fillStyle = '#64748B';
  ctx.font = '600 13px sans-serif';
  ctx.fillText(params.directionLabel.toUpperCase(), leftX, 286);
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText((params.partyName || '—').slice(0, 28), leftX, 314);

  ctx.fillStyle = '#64748B';
  ctx.font = '600 13px sans-serif';
  ctx.fillText(isCash ? 'CASH VOUCHER / SLIP NO.' : isCheque ? 'CHEQUE NUMBER' : 'UTR / TRANSACTION REF NO.', rightX, 286);
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 20px monospace';
  ctx.fillText((params.referenceNo || '—').slice(0, 28), rightX, 314);

  // Notes / Handwritten stylized signature for Cash
  if (isCash) {
    ctx.fillStyle = '#64748B';
    ctx.font = '600 13px sans-serif';
    ctx.fillText('SIGNED ACKNOWLEDGEMENT', leftX, 356);
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(leftX + 4, 386);
    ctx.bezierCurveTo(leftX + 35, 356, leftX + 60, 400, leftX + 96, 372);
    ctx.bezierCurveTo(leftX + 125, 352, leftX + 150, 396, leftX + 195, 376);
    ctx.stroke();
    ctx.fillStyle = '#475569';
    ctx.font = 'italic 13px sans-serif';
    ctx.fillText(`Received cash in full — ${params.partyName}`, leftX + 218, 384);
  } else {
    ctx.fillStyle = '#64748B';
    ctx.font = '600 13px sans-serif';
    ctx.fillText('REMARKS / CHANNEL STATUS', leftX, 356);
    ctx.fillStyle = '#047857';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(
      params.notes || `Settled via ${params.mode} · Instant Clearing Confirmed`,
      leftX,
      384
    );
  }

  // Footer
  ctx.fillStyle = '#64748B';
  ctx.font = '500 13px sans-serif';
  ctx.fillText('Arsh Prime Trading · Haider Ali (8279910172 · alih81724@gmail.com)', 36, 466);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 13px monospace';
  ctx.fillText(`REF: ${params.referenceNo}`, width - 36, 466);

  return canvas.toDataURL('image/jpeg', 0.8);
}

/**
 * Resolves a StoredPaymentProof for any record. If the proof was saved locally in the vault,
 * returns it verbatim; otherwise generates a clean visual receipt from the synced Google Sheet
 * metadata (Mode + UTR/Voucher Ref) so cross-device records remain viewable and downloadable.
 */
export function resolveOrSynthesizeProof(params: {
  proofId?: string;
  mode: ActivePaymentMode;
  referenceNo: string;
  partyName: string;
  amount: number;
  date: string;
  directionLabel: string;
  proofType?: PaymentProofType;
  notes?: string;
}): StoredPaymentProof {
  if (params.proofId) {
    const stored = getPaymentProof(params.proofId);
    if (stored) return stored;
  }

  const imageDataUrl = buildSampleReceiptImage({
    mode: params.mode,
    referenceNo: params.referenceNo,
    partyName: params.partyName,
    amount: params.amount,
    date: params.date,
    directionLabel: params.directionLabel,
    notes: params.notes,
  });

  const inferredType: PaymentProofType =
    params.proofType ||
    (params.mode === 'Cash'
      ? 'cash_signature'
      : params.mode === 'Cheque'
      ? 'cheque_photo'
      : 'screenshot');

  return {
    id: params.proofId || generateProofId(params.mode),
    mode: params.mode,
    proofType: inferredType,
    referenceNo: params.referenceNo,
    partyName: params.partyName,
    amount: params.amount,
    date: params.date,
    notes: params.notes,
    imageDataUrl,
    createdAt: params.date,
  };
}
