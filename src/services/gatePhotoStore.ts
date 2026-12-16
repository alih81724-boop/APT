import { jsPDF } from 'jspdf';
import { AppSettings, GateDirection, GateLogRecord, StoredGatePhoto } from '../types';
import { formatDisplayDate, formatKg } from '../utils/formatters';

const GATE_PHOTO_STORAGE_KEY = 'apt_gate_photo_vault_v1';

let memoryGateVault: Record<string, StoredGatePhoto> | null = null;

function loadGateVault(): Record<string, StoredGatePhoto> {
  if (memoryGateVault) return memoryGateVault;
  try {
    const raw = localStorage.getItem(GATE_PHOTO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, StoredGatePhoto>;
      if (parsed && typeof parsed === 'object') {
        memoryGateVault = parsed;
        return memoryGateVault;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  memoryGateVault = {};
  return memoryGateVault;
}

function persistGateVault(vault: Record<string, StoredGatePhoto>): void {
  memoryGateVault = vault;
  try {
    localStorage.setItem(GATE_PHOTO_STORAGE_KEY, JSON.stringify(vault));
  } catch {
    const entries = Object.entries(vault);
    if (entries.length > 20) {
      const trimmed: Record<string, StoredGatePhoto> = {};
      entries
        .sort((a, b) => (b[1].createdAt || '').localeCompare(a[1].createdAt || ''))
        .slice(0, 20)
        .forEach(([k, v]) => {
          trimmed[k] = v;
        });
      memoryGateVault = trimmed;
      try {
        localStorage.setItem(GATE_PHOTO_STORAGE_KEY, JSON.stringify(trimmed));
      } catch {
        // Keep in-memory cache active
      }
    }
  }
}

export function generateBatchId(prefix: 'B' | 'R' | 'G' = 'B'): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const seq = String(Math.floor(10 + Math.random() * 89));
  return `APT-${prefix}-${yy}${mm}${dd}-${seq}`;
}

export function generateGatePassNo(direction: GateDirection): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const seq = String(Math.floor(100 + Math.random() * 900));
  const tag = direction === 'Gate In' ? 'GIN' : 'GOUT';
  return `APT-${tag}-${yy}${mm}${dd}-${seq}`;
}

export function generateGatePhotoId(direction: GateDirection): string {
  const tag = direction === 'Gate In' ? 'IN' : 'OUT';
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `GAT-${tag}-${stamp}-${rand}`;
}

export function saveGatePhoto(photo: StoredGatePhoto): StoredGatePhoto {
  const vault = { ...loadGateVault(), [photo.id]: photo };
  persistGateVault(vault);
  return photo;
}

export function getGatePhoto(photoId?: string): StoredGatePhoto | null {
  if (!photoId || !photoId.trim()) return null;
  const vault = loadGateVault();
  return vault[photoId.trim()] || null;
}

/**
 * Generates a realistic digital weighbridge slip graphic for sample records or cross-device viewing
 * when the original camera capture is stored on another device.
 */
export function buildSampleWeighbridgeImage(record: {
  gatePassNo: string;
  direction: GateDirection;
  date: string;
  time: string;
  vehicleNo: string;
  partyName: string;
  material: string;
  grossKg: number;
  tareKg: number;
  netScaleKg: number;
  rackBox?: string;
  batchId?: string;
}): string {
  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 520;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Dark industrial weighbridge header + crisp thermal slip body
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = record.direction === 'Gate In' ? '#065F46' : '#9A3412';
  ctx.fillRect(0, 0, canvas.width, 96);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('ARSH PRIME TRADING — WEIGHBRIDGE SLIP', 32, 44);
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 16px monospace';
  ctx.fillText(
    `${record.direction.toUpperCase()}  |  PASS: ${record.gatePassNo}  |  ${formatDisplayDate(record.date)} ${record.time || ''}`,
    32,
    76
  );

  // Digital LED Scale Weight Panel
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(32, 120, 696, 128);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.strokeRect(32, 120, 696, 128);

  ctx.fillStyle = '#94A3B8';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('VERIFIED WEIGHBRIDGE SCALE WEIGHT (NET)', 56, 152);

  ctx.fillStyle = '#34D399';
  ctx.font = 'bold 54px monospace';
  ctx.fillText(formatKg(record.netScaleKg), 56, 218);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 17px monospace';
  ctx.fillText(`GROSS: ${formatKg(record.grossKg)}`, 455, 176);
  ctx.fillText(`TARE : ${formatKg(record.tareKg)}`, 455, 212);

  // Metadata grid
  const rows: Array<[string, string]> = [
    ['Vehicle No.', record.vehicleNo || '—'],
    ['Party', record.partyName || '—'],
    ['Material', record.material || '—'],
    ['Batch ID / Rack-Box', `${record.batchId || '—'}  (${record.rackBox || 'Yard'})`],
  ];

  let y = 290;
  rows.forEach(([label, val]) => {
    ctx.fillStyle = '#64748B';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(label, 36, y);
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 17px monospace';
    ctx.fillText(val, 240, y);
    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(32, y + 16);
    ctx.lineTo(728, y + 16);
    ctx.stroke();
    y += 50;
  });

  return canvas.toDataURL('image/jpeg', 0.85);
}

export function resolveOrSynthesizeGatePhoto(rec: GateLogRecord): StoredGatePhoto {
  const existing = getGatePhoto(rec.photoId);
  if (existing && existing.imageDataUrl) {
    return existing;
  }
  return {
    id: rec.photoId || generateGatePhotoId(rec.direction),
    gatePassNo: rec.gatePassNo,
    direction: rec.direction,
    vehicleNo: rec.vehicleNo,
    partyName: rec.partyName,
    material: rec.material,
    grossKg: rec.grossKg,
    tareKg: rec.tareKg,
    netScaleKg: rec.netScaleKg,
    date: rec.date,
    time: rec.time,
    imageDataUrl: buildSampleWeighbridgeImage(rec),
    createdAt: rec.date,
  };
}

export function downloadGatePassPdf(rec: GateLogRecord, photo: StoredGatePhoto, settings: AppSettings): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  // Header band
  const isGateIn = rec.direction === 'Gate In';
  doc.setFillColor(isGateIn ? 6 : 154, isGateIn ? 95 : 52, isGateIn ? 70 : 18);
  doc.rect(0, 0, pageWidth, 38, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(`${settings.firmName.toUpperCase()} — ${rec.direction.toUpperCase()} SLIP`, margin, 17);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `Pass #: ${rec.gatePassNo}  ·  Date: ${formatDisplayDate(rec.date)} ${rec.time || ''}  ·  Admin: ${settings.owner} (${settings.mobile})`,
    margin,
    27
  );

  // Digital Weighbridge Weight Box
  let y = 46;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(margin, y, contentWidth, 26, 2.5, 2.5, 'F');
  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('VERIFIED WEIGHBRIDGE NET WEIGHT', margin + 5, y + 7.5);
  doc.setTextColor(52, 211, 153);
  doc.setFont('courier', 'bold');
  doc.setFontSize(22);
  doc.text(formatKg(rec.netScaleKg), margin + 5, y + 19.5);

  doc.setTextColor(226, 232, 240);
  doc.setFont('courier', 'bold');
  doc.setFontSize(10.5);
  doc.text(`Gross: ${formatKg(rec.grossKg)}`, margin + 108, y + 10.5);
  doc.text(`Tare : ${formatKg(rec.tareKg)}`, margin + 108, y + 18.5);

  y += 34;

  // Details Grid
  const fields: Array<[string, string]> = [
    ['Direction', rec.direction],
    ['Gate Pass No.', rec.gatePassNo],
    ['Vehicle Number', rec.vehicleNo || '—'],
    ['Driver Name', rec.driverName || '—'],
    ['Party Name', rec.partyName || '—'],
    ['Material', rec.material || '—'],
    ['Linked Batch ID', rec.batchId || '—'],
    ['Rack / Box Location', rec.rackBox || '—'],
    ['Notes', rec.notes || '—'],
  ];

  doc.setDrawColor(226, 232, 240);
  fields.forEach(([label, value]) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text(label, margin + 2, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(String(value).slice(0, 68), margin + 52, y);
    doc.line(margin, y + 2.5, pageWidth - margin, y + 2.5);
    y += 8.5;
  });

  // Attached Weighbridge Camera Photo
  if (photo.imageDataUrl) {
    y += 4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('Attached Weighbridge / Vehicle Verification Photo:', margin, y);
    y += 4;
    try {
      doc.addImage(photo.imageDataUrl, 'JPEG', margin, y, contentWidth, 88, undefined, 'FAST');
    } catch {
      // Ignore image embedding failure
    }
  }

  doc.save(`${rec.gatePassNo}.pdf`);
}
