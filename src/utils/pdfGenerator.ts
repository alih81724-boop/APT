import { jsPDF } from 'jspdf';
import {
  AppSettings,
  EmployeeRecord,
  PartyRecord,
  PaymentMode,
  PurchaseRecord,
  SalaryRecord,
  SaleRecord,
  StoredPaymentProof,
} from '../types';
import { formatDisplayDate, formatINR, formatKg, round2 } from './formatters';
import { getPaymentProof } from '../services/proofStore';

export interface InvoicePayload {
  kind: 'purchase' | 'sale';
  invoiceNumber: string;
  date: string;
  partyName: string;
  partyPhone?: string;
  partyAddress?: string;
  material: string;
  weightKg: number;
  ratePerKg: number;
  total: number;
  settledAmount: number;
  balance: number;
  paymentMode?: PaymentMode;
  paymentRef?: string;
  proofId?: string;
}

export interface DailyLedgerEntry {
  id: string;
  date: string;
  type: 'Sale' | 'Purchase' | 'Expense' | 'Recovery Cost' | 'Payment';
  partyOrCategory: string;
  description: string;
  billAmount: number;
  cashIn: number;
  cashOut: number;
  balanceDue: number;
  paymentMode?: PaymentMode;
  paymentRef?: string;
  proofId?: string;
}

export interface DailyLedgerGroup {
  date: string;
  entries: DailyLedgerEntry[];
  totalIn: number;
  totalOut: number;
  netCash: number;
}

function formatPdfRs(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 2,
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
  }).format(abs);
  return `${safe < 0 ? '-' : ''}Rs. ${formatted}`;
}

function formatPdfKg(weight: number): string {
  const safe = Number.isFinite(weight) ? weight : 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 2,
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
  }).format(safe);
  return `${formatted} kg`;
}

export function buildPurchaseInvoicePayload(
  purchase: PurchaseRecord,
  parties: PartyRecord[]
): InvoicePayload {
  const matched = parties.find(
    (p) => p.name.trim().toLowerCase() === purchase.supplier.trim().toLowerCase()
  );
  return {
    kind: 'purchase',
    invoiceNumber: `APT-P-${String(Math.max(1, purchase.rowNumber - 1)).padStart(3, '0')}`,
    date: purchase.date,
    partyName: purchase.supplier,
    partyPhone: matched?.phone || '',
    partyAddress: matched?.address || '',
    material: purchase.material,
    weightKg: purchase.weightKg,
    ratePerKg: purchase.ratePerKg,
    total: purchase.total,
    settledAmount: purchase.paid,
    balance: purchase.balance,
    paymentMode: purchase.paymentMode,
    paymentRef: purchase.paymentRef,
    proofId: purchase.proofId,
  };
}

export function buildSaleInvoicePayload(
  sale: SaleRecord,
  parties: PartyRecord[]
): InvoicePayload {
  const matched = parties.find(
    (p) => p.name.trim().toLowerCase() === sale.buyer.trim().toLowerCase()
  );
  return {
    kind: 'sale',
    invoiceNumber: `APT-S-${String(Math.max(1, sale.rowNumber - 1)).padStart(3, '0')}`,
    date: sale.date,
    partyName: sale.buyer,
    partyPhone: matched?.phone || '',
    partyAddress: matched?.address || '',
    material: sale.material,
    weightKg: sale.weightKg,
    ratePerKg: sale.ratePerKg,
    total: sale.total,
    settledAmount: sale.received,
    balance: sale.balance,
    paymentMode: sale.paymentMode,
    paymentRef: sale.paymentRef,
    proofId: sale.proofId,
  };
}

export function generateInvoicePdf(invoice: InvoicePayload, settings: AppSettings): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  const copperR = 154;
  const copperG = 52;
  const copperB = 18;

  // Top Copper Accent Bar
  doc.setFillColor(copperR, copperG, copperB);
  doc.rect(0, 0, pageWidth, 6, 'F');

  // Company Header Block with Vector APT Copper Ingot Emblem
  let y = 20;
  const ex = margin;
  const ey = y - 6;
  doc.setFillColor(28, 25, 23);
  doc.setDrawColor(234, 88, 12);
  doc.setLineWidth(0.7);
  doc.roundedRect(ex, ey, 15, 15, 3, 3, 'FD');
  doc.setFillColor(234, 88, 12);
  doc.triangle(ex + 7.5, ey + 3, ex + 12, ey + 11.8, ex + 3, ey + 11.8, 'F');
  doc.setFillColor(28, 25, 23);
  doc.triangle(ex + 7.5, ey + 6.4, ex + 9.8, ey + 11.8, ex + 5.2, ey + 11.8, 'F');
  doc.setFillColor(253, 230, 138);
  doc.rect(ex + 5.2, ey + 9.6, 4.6, 1.3, 'F');

  doc.setTextColor(28, 25, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(settings.firmName || 'Arsh Prime Trading', margin + 20, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(87, 83, 78);
  doc.text('Copper Trading & Copper Recovery', margin + 20, y + 5.5);
  doc.text(
    `Prop: ${settings.owner}  |  Mobile: ${settings.mobile}  |  ${settings.email}`,
    margin + 20,
    y + 10.5
  );

  // Receipt Title on Right
  const docTitle = invoice.kind === 'sale' ? 'SALES INVOICE' : 'PURCHASE RECEIPT';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(copperR, copperG, copperB);
  doc.text(docTitle, pageWidth - margin, y, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(68, 64, 60);
  doc.text(`Ref No: ${invoice.invoiceNumber}`, pageWidth - margin, y + 6, { align: 'right' });
  doc.text(`Date: ${formatDisplayDate(invoice.date)}`, pageWidth - margin, y + 11, {
    align: 'right',
  });

  // Divider
  y += 19;
  doc.setDrawColor(214, 211, 209);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageWidth - margin, y);

  // Party & Status Box
  y += 8;
  doc.setFillColor(250, 250, 249);
  doc.setDrawColor(231, 229, 228);
  doc.roundedRect(margin, y, contentWidth, 26, 2.5, 2.5, 'FD');

  const partyHeading = invoice.kind === 'sale' ? 'BILLED TO (BUYER)' : 'PURCHASED FROM (SUPPLIER)';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(120, 113, 108);
  doc.text(partyHeading, margin + 5, y + 6.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(28, 25, 23);
  doc.text(invoice.partyName || '—', margin + 5, y + 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(87, 83, 78);
  const contactLine = [
    invoice.partyPhone ? `Ph: ${invoice.partyPhone}` : '',
    invoice.partyAddress || '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (contactLine) {
    const truncated = contactLine.length > 68 ? `${contactLine.slice(0, 65)}...` : contactLine;
    doc.text(truncated, margin + 5, y + 19.5);
  } else {
    doc.text('Copper Trade Party Account', margin + 5, y + 19.5);
  }

  // Payment status on right of box
  const isSettled = invoice.balance <= 0;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(120, 113, 108);
  doc.text('PAYMENT STATUS', pageWidth - margin - 5, y + 6.5, { align: 'right' });

  doc.setFontSize(11);
  if (isSettled) {
    doc.setTextColor(21, 128, 61);
    doc.text(invoice.kind === 'sale' ? 'RECEIVED IN FULL' : 'PAID IN FULL', pageWidth - margin - 5, y + 13.5, {
      align: 'right',
    });
  } else {
    doc.setTextColor(copperR, copperG, copperB);
    doc.text('BALANCE DUE', pageWidth - margin - 5, y + 13.5, { align: 'right' });
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(87, 83, 78);
  doc.text(
    isSettled ? 'Account Settled' : `Pending: ${formatPdfRs(invoice.balance)}`,
    pageWidth - margin - 5,
    y + 19.5,
    { align: 'right' }
  );

  // Itemized Table Header
  y += 35;
  doc.setFillColor(28, 25, 23);
  doc.rect(margin, y, contentWidth, 10, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text('MATERIAL DESCRIPTION', margin + 4, y + 6.5);
  doc.text('WEIGHT', margin + 96, y + 6.5, { align: 'right' });
  doc.text('RATE / KG', margin + 135, y + 6.5, { align: 'right' });
  doc.text('AMOUNT', pageWidth - margin - 4, y + 6.5, { align: 'right' });

  // Item Row
  y += 10;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(231, 229, 228);
  doc.rect(margin, y, contentWidth, 14, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(28, 25, 23);
  doc.text(invoice.material || 'Copper', margin + 4, y + 8.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(formatPdfKg(invoice.weightKg), margin + 96, y + 8.5, { align: 'right' });
  doc.text(formatPdfRs(invoice.ratePerKg), margin + 135, y + 8.5, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.text(formatPdfRs(invoice.total), pageWidth - margin - 4, y + 8.5, { align: 'right' });

  // Totals Summary Block (Right-Aligned)
  y += 22;
  const summaryX = pageWidth - margin - 78;
  const summaryW = 78;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(87, 83, 78);
  doc.text('Total Amount:', summaryX, y);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(28, 25, 23);
  doc.text(formatPdfRs(invoice.total), summaryX + summaryW, y, { align: 'right' });

  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(87, 83, 78);
  doc.text(invoice.kind === 'sale' ? 'Amount Received:' : 'Amount Paid:', summaryX, y);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(21, 128, 61);
  doc.text(formatPdfRs(invoice.settledAmount), summaryX + summaryW, y, { align: 'right' });

  y += 4;
  doc.setDrawColor(214, 211, 209);
  doc.line(summaryX, y, summaryX + summaryW, y);

  y += 7;
  doc.setFillColor(254, 243, 199);
  doc.roundedRect(summaryX - 3, y - 5.5, summaryW + 6, 11, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(28, 25, 23);
  doc.text('Balance Due:', summaryX, y + 1.5);
  doc.setTextColor(invoice.balance > 0 ? copperR : 21, invoice.balance > 0 ? copperG : 128, invoice.balance > 0 ? copperB : 61);
  doc.text(formatPdfRs(invoice.balance), summaryX + summaryW, y + 1.5, { align: 'right' });

  // Payment Proof Verification Box (Cash or Online)
  if (invoice.settledAmount > 0 && invoice.paymentMode && invoice.paymentMode !== 'Unpaid') {
    y += 14;
    const storedProof = invoice.proofId ? getPaymentProof(invoice.proofId) : null;
    const boxH = storedProof?.imageDataUrl ? 48 : 22;
    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(167, 243, 208);
    doc.roundedRect(margin, y, contentWidth, boxH, 2.5, 2.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(6, 95, 70);
    doc.text('VERIFIED PAYMENT PROOF DETAILS', margin + 5, y + 6.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(28, 25, 23);
    doc.text(
      `Payment Mode: ${invoice.paymentMode}   |   Ref / UTR / Voucher: ${invoice.paymentRef || 'Recorded'}`,
      margin + 5,
      y + 13
    );
    if (invoice.proofId) {
      doc.setFontSize(8);
      doc.setTextColor(87, 83, 78);
      doc.text(`Proof Vault ID: ${invoice.proofId}`, margin + 5, y + 18.5);
    }

    if (storedProof?.imageDataUrl) {
      try {
        const format = storedProof.imageDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
        doc.addImage(storedProof.imageDataUrl, format, pageWidth - margin - 44, y + 4, 40, 40);
      } catch {
        // Ignore non-embeddable image format
      }
    }
    y += boxH + 6;
  } else {
    y += 22;
  }

  // Terms & Signatory
  doc.setDrawColor(231, 229, 228);
  doc.line(margin, y, pageWidth - margin, y);

  y += 8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(120, 113, 108);
  doc.text('Notes:', margin, y);
  doc.text('1. Weight verified at dispatch/receipt weighbridge.', margin, y + 5);
  doc.text(
    `2. Please settle any remaining balance within ${settings.overdueDays} days.`,
    margin,
    y + 9.5
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(28, 25, 23);
  doc.text(`For ${settings.firmName}`, pageWidth - margin, y, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(87, 83, 78);
  doc.text(settings.owner, pageWidth - margin, y + 14, { align: 'right' });
  doc.setFontSize(8);
  doc.text('Authorized Signatory', pageWidth - margin, y + 18.5, { align: 'right' });

  // Footer
  doc.setFontSize(8);
  doc.setTextColor(168, 162, 158);
  doc.text(
    `${settings.firmName} (APT)  |  Mobile: ${settings.mobile}  |  ${settings.email}`,
    pageWidth / 2,
    284,
    { align: 'center' }
  );

  return doc;
}

export function getInvoiceFileName(invoice: InvoicePayload): string {
  const safeParty = invoice.partyName
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 24);
  return `${invoice.invoiceNumber}_${safeParty || 'Receipt'}_${invoice.date || 'APT'}.pdf`;
}

export function downloadInvoicePdf(invoice: InvoicePayload, settings: AppSettings): void {
  const doc = generateInvoicePdf(invoice, settings);
  doc.save(getInvoiceFileName(invoice));
}

export function createInvoicePdfFile(invoice: InvoicePayload, settings: AppSettings): File {
  const doc = generateInvoicePdf(invoice, settings);
  const blob = doc.output('blob');
  return new File([blob], getInvoiceFileName(invoice), { type: 'application/pdf' });
}

export function buildWhatsAppInvoiceText(invoice: InvoicePayload, settings: AppSettings): string {
  const header = invoice.kind === 'sale' ? 'SALES INVOICE' : 'PURCHASE RECEIPT';
  const partyLabel = invoice.kind === 'sale' ? 'Buyer' : 'Supplier';
  const settledLabel = invoice.kind === 'sale' ? 'Received' : 'Paid';

  return [
    `*${settings.firmName} (APT)*`,
    `${header} · ${invoice.invoiceNumber}`,
    `Date: ${formatDisplayDate(invoice.date)}`,
    `------------------------`,
    `${partyLabel}: ${invoice.partyName}`,
    `Material: ${invoice.material}`,
    `Weight: ${formatKg(invoice.weightKg)}`,
    `Rate: ${formatINR(invoice.ratePerKg)}/kg`,
    `Total: *${formatINR(invoice.total)}*`,
    `${settledLabel}: ${formatINR(invoice.settledAmount)}`,
    ...(invoice.settledAmount > 0 && invoice.paymentMode && invoice.paymentMode !== 'Unpaid'
      ? [
          `Payment Mode: ${invoice.paymentMode}`,
          `Payment Proof Ref: ${invoice.paymentRef || invoice.proofId || 'Verified'}`,
        ]
      : []),
    `Balance: *${formatINR(invoice.balance)}*`,
    `------------------------`,
    `${settings.owner} · ${settings.mobile}`,
  ].join('\n');
}

export function buildWhatsAppShareUrl(
  invoice: InvoicePayload,
  settings: AppSettings
): string {
  const text = buildWhatsAppInvoiceText(invoice, settings);
  const digits = (invoice.partyPhone || '').replace(/\D/g, '');
  let phonePrefix = '';
  if (digits.length === 10) {
    phonePrefix = `91${digits}`;
  } else if (digits.length > 10) {
    phonePrefix = digits;
  }
  const base = phonePrefix ? `https://wa.me/${phonePrefix}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(text)}`;
}

// Daily Ledger PDF & CSV Export for Haider Ali
export function downloadDailyLedgerPdf(params: {
  groups: DailyLedgerGroup[];
  settings: AppSettings;
  dateRangeLabel: string;
  totals: {
    salesTotal: number;
    purchasesTotal: number;
    expensesTotal: number;
    recoveryCostTotal: number;
    cashIn: number;
    cashOut: number;
    netCash: number;
  };
}): void {
  const { groups, settings, dateRangeLabel, totals } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  const drawHeader = () => {
    doc.setFillColor(154, 52, 18);
    doc.rect(0, 0, pageWidth, 5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(28, 25, 23);
    doc.text(`${settings.firmName} — Daily Ledger`, margin, 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(87, 83, 78);
    doc.text(
      `Admin: ${settings.owner} (${settings.mobile})  |  Period: ${dateRangeLabel}`,
      margin,
      20.5
    );
  };

  drawHeader();

  // Summary Box
  let y = 26;
  doc.setFillColor(250, 250, 249);
  doc.setDrawColor(214, 211, 209);
  doc.roundedRect(margin, y, contentWidth, 20, 2, 2, 'FD');

  const colW = contentWidth / 4;
  const summaryCols = [
    { label: 'Cash In (Sales Recd)', value: formatPdfRs(totals.cashIn) },
    { label: 'Cash Out (Paid+Exp)', value: formatPdfRs(totals.cashOut) },
    { label: 'Net Cash Flow', value: formatPdfRs(totals.netCash) },
    { label: 'Total Expenses', value: formatPdfRs(totals.expensesTotal) },
  ];
  summaryCols.forEach((col, i) => {
    const cx = margin + i * colW + 4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 113, 108);
    doc.text(col.label, cx, y + 6.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(28, 25, 23);
    doc.text(col.value, cx, y + 14);
  });

  y += 27;

  // Table header helper
  const drawTableHeader = (yPos: number) => {
    doc.setFillColor(28, 25, 23);
    doc.rect(margin, yPos, contentWidth, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text('TYPE', margin + 2, yPos + 5.3);
    doc.text('PARTY / DETAILS', margin + 28, yPos + 5.3);
    doc.text('BILL AMT', margin + 122, yPos + 5.3, { align: 'right' });
    doc.text('CASH IN', margin + 152, yPos + 5.3, { align: 'right' });
    doc.text('CASH OUT', pageWidth - margin - 2, yPos + 5.3, { align: 'right' });
    return yPos + 8;
  };

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 16) {
      doc.addPage();
      drawHeader();
      y = 26;
      y = drawTableHeader(y);
    }
  };

  y = drawTableHeader(y);

  if (groups.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(87, 83, 78);
    doc.text('No ledger entries in the selected date range.', margin + 2, y + 8);
  } else {
    for (const group of groups) {
      ensureSpace(16);
      // Date group banner
      doc.setFillColor(245, 245, 244);
      doc.rect(margin, y, contentWidth, 7.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(154, 52, 18);
      doc.text(formatDisplayDate(group.date), margin + 2, y + 5);
      doc.setTextColor(68, 64, 60);
      doc.text(
        `Day Net: ${formatPdfRs(group.netCash)} (In ${formatPdfRs(group.totalIn)} / Out ${formatPdfRs(
          group.totalOut
        )})`,
        pageWidth - margin - 2,
        y + 5,
        { align: 'right' }
      );
      y += 7.5;

      for (const entry of group.entries) {
        ensureSpace(9);
        doc.setDrawColor(231, 229, 228);
        doc.line(margin, y + 7.5, pageWidth - margin, y + 7.5);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(28, 25, 23);
        doc.text(entry.type, margin + 2, y + 5);

        doc.setFont('helvetica', 'normal');
        const label = `${entry.partyOrCategory}${entry.description ? ` - ${entry.description}` : ''}`;
        const clipped = label.length > 48 ? `${label.slice(0, 45)}...` : label;
        doc.text(clipped, margin + 28, y + 5);

        doc.text(formatPdfRs(entry.billAmount), margin + 122, y + 5, { align: 'right' });
        doc.setTextColor(21, 128, 61);
        doc.text(entry.cashIn > 0 ? formatPdfRs(entry.cashIn) : '-', margin + 152, y + 5, {
          align: 'right',
        });
        doc.setTextColor(185, 28, 28);
        doc.text(
          entry.cashOut > 0 ? formatPdfRs(entry.cashOut) : '-',
          pageWidth - margin - 2,
          y + 5,
          { align: 'right' }
        );
        y += 7.5;
      }
    }
  }

  doc.save(`APT_Daily_Ledger_${dateRangeLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`);
}

export function downloadDailyLedgerCsv(
  groups: DailyLedgerGroup[],
  dateRangeLabel: string
): void {
  const headers = [
    'Date',
    'Type',
    'Party / Category',
    'Details',
    'Payment Mode',
    'Payment Ref / UTR',
    'Bill Amount (INR)',
    'Cash In (INR)',
    'Cash Out (INR)',
    'Balance Due (INR)',
  ];

  const escapeCsv = (val: string | number): string => {
    const s = String(val ?? '');
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };

  const rows: string[] = [headers.map(escapeCsv).join(',')];
  for (const group of groups) {
    for (const e of group.entries) {
      rows.push(
        [
          e.date,
          e.type,
          e.partyOrCategory,
          e.description,
          e.paymentMode || '',
          e.paymentRef || '',
          round2(e.billAmount),
          round2(e.cashIn),
          round2(e.cashOut),
          round2(e.balanceDue),
        ]
          .map(escapeCsv)
          .join(',')
      );
    }
  }

  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `APT_Daily_Ledger_${dateRangeLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Official Payment Proof Certificate PDF (embeds uploaded screenshot / signed cash voucher)
export function generatePaymentProofPdf(
  proof: StoredPaymentProof,
  settings: AppSettings,
  directionLabel = 'Verified Payment'
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  // Accent header strip
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 8, 'F');
  doc.setFillColor(234, 88, 12);
  doc.rect(0, 8, pageWidth, 2, 'F');

  let y = 22;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  doc.text(settings.firmName || 'Arsh Prime Trading', margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Prop: ${settings.owner}  |  Mobile: ${settings.mobile}  |  ${settings.email}`,
    margin,
    y + 5.5
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(4, 120, 87);
  doc.text('PAYMENT PROOF CERTIFICATE', pageWidth - margin, y, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Proof ID: ${proof.id}`, pageWidth - margin, y + 5.5, { align: 'right' });

  y += 14;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);

  // Summary card
  y += 7;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, 42, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(directionLabel.toUpperCase(), margin + 6, y + 7);
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(proof.partyName || '—', margin + 6, y + 14.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Date: ${formatDisplayDate(proof.date)}`, margin + 6, y + 23);
  doc.text(`Payment Mode: ${proof.mode}`, margin + 6, y + 29.5);
  doc.text(`UTR / Reference / Voucher No: ${proof.referenceNo || '—'}`, margin + 6, y + 36);

  // Amount on right
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(4, 120, 87);
  doc.text('VERIFIED AMOUNT', pageWidth - margin - 6, y + 9, { align: 'right' });
  doc.setFontSize(18);
  doc.setTextColor(6, 78, 59);
  doc.text(formatPdfRs(proof.amount), pageWidth - margin - 6, y + 19, { align: 'right' });

  const proofKindLabel =
    proof.proofType === 'cash_signature'
      ? 'Digitally Signed Cash Voucher'
      : proof.proofType === 'cash_photo'
      ? 'Cash Receipt Photo'
      : proof.proofType === 'cheque_photo'
      ? 'Cheque Proof Image'
      : 'Online Payment Screenshot';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(proofKindLabel, pageWidth - margin - 6, y + 28, { align: 'right' });

  // Attached Proof Image
  y += 50;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('ATTACHED PAYMENT PROOF DOCUMENT / RECEIPT', margin, y);
  y += 4;

  const imgBoxH = 128;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, imgBoxH, 3, 3, 'FD');

  if (proof.imageDataUrl) {
    try {
      const format = proof.imageDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(proof.imageDataUrl, format, margin + 4, y + 4, contentWidth - 8, imgBoxH - 8);
    } catch {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(100, 116, 139);
      doc.text('Proof image stored in APT Vault.', margin + 10, y + 20);
    }
  }

  if (proof.notes) {
    y += imgBoxH + 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Notes:', margin, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(proof.notes.slice(0, 110), margin + 14, y);
  }

  // Footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `${settings.firmName} (APT)  |  Verified Payment Proof Record  |  ${settings.mobile}`,
    pageWidth / 2,
    284,
    { align: 'center' }
  );

  return doc;
}

export function getPaymentProofFileName(proof: StoredPaymentProof): string {
  const safeParty = (proof.partyName || 'Payment')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 22);
  return `APT_Proof_${proof.mode.replace(/\s+/g, '')}_${safeParty}_${proof.date || 'Receipt'}.pdf`;
}

export function downloadPaymentProofPdf(
  proof: StoredPaymentProof,
  settings: AppSettings,
  directionLabel?: string
): void {
  const doc = generatePaymentProofPdf(proof, settings, directionLabel);
  doc.save(getPaymentProofFileName(proof));
}

export function createPaymentProofPdfFile(
  proof: StoredPaymentProof,
  settings: AppSettings,
  directionLabel?: string
): File {
  const doc = generatePaymentProofPdf(proof, settings, directionLabel);
  const blob = doc.output('blob');
  return new File([blob], getPaymentProofFileName(proof), { type: 'application/pdf' });
}

export function buildWhatsAppProofText(
  proof: StoredPaymentProof,
  settings: AppSettings,
  directionLabel = 'Verified Payment'
): string {
  return [
    `*${settings.firmName} (APT) — Payment Proof*`,
    `${directionLabel}`,
    `Date: ${formatDisplayDate(proof.date)}`,
    `Party: ${proof.partyName}`,
    `Amount: *${formatINR(proof.amount)}*`,
    `Mode: *${proof.mode}*`,
    `Ref / UTR / Voucher: ${proof.referenceNo || 'Verified'}`,
    `Proof ID: ${proof.id}`,
    `------------------------`,
    `${settings.owner} · ${settings.mobile}`,
  ].join('\n');
}

function formatMonthLabel(ym: string): string {
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym || '-';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, 1);
  return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export function downloadSalarySlipPdf(
  record: SalaryRecord,
  employee: EmployeeRecord | undefined,
  settings: AppSettings
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Copper header accent bar
  doc.setFillColor(154, 52, 18);
  doc.rect(0, 0, pageWidth, 6, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(settings.firmName, margin, 17);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Owner: ${settings.owner}  |  Mobile: ${settings.mobile}`, margin, 23);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(154, 52, 18);
  doc.text(
    record.entryType === 'Advance'
      ? 'WORKER ADVANCE VOUCHER'
      : record.entryType === 'Bonus'
      ? 'BONUS / INCENTIVE SLIP'
      : 'EMPLOYEE SALARY SLIP',
    pageWidth - margin,
    17,
    { align: 'right' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Month: ${formatMonthLabel(record.salaryMonth)}  |  Paid On: ${formatDisplayDate(record.date)}`,
    pageWidth - margin,
    23,
    { align: 'right' }
  );

  doc.setDrawColor(226, 232, 240);
  doc.line(margin, 28, pageWidth - margin, 28);

  // Employee Profile Box
  let y = 34;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, 30, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`${record.employeeName} (${record.employeeId})`, margin + 4, y + 7.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Role: ${record.role || employee?.role || '-'}`, margin + 4, y + 14.5);
  doc.text(`Department: ${employee?.department || '-'}`, margin + 4, y + 20.5);
  doc.text(`Phone: ${employee?.phone || '-'}`, margin + 4, y + 26.5);

  doc.text(`Pay Structure: ${record.payType}`, pageWidth - margin - 4, y + 14.5, { align: 'right' });
  const unitLabel =
    record.payType === 'Per-Kg Piece Rate'
      ? `Processed: ${record.unitsWorked} kg`
      : `Attendance: ${record.unitsWorked} / ${record.workingDays} days`;
  doc.text(
    record.entryType === 'Advance'
      ? `Current Advance Khata: ${formatPdfRs(employee?.advanceBalance ?? 0)}`
      : `${unitLabel}  |  OT: ${record.overtimeHours} hrs`,
    pageWidth - margin - 4,
    y + 20.5,
    { align: 'right' }
  );
  doc.text(`Bank / UPI: ${employee?.bankOrUpi || '-'}`, pageWidth - margin - 4, y + 26.5, {
    align: 'right',
  });

  y += 38;

  // Earnings & Deductions Table
  doc.setFillColor(15, 23, 42);
  doc.rect(margin, y, contentWidth, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text('COMPONENT', margin + 3, y + 5.3);
  doc.text('DETAILS', margin + 78, y + 5.3);
  doc.text('AMOUNT', pageWidth - margin - 3, y + 5.3, { align: 'right' });
  y += 8;

  const lines: Array<{ label: string; detail: string; amount: string; isDeduction?: boolean }> =
    record.entryType === 'Advance'
      ? [
          {
            label: 'Cash / Online Advance Disbursed',
            detail: record.notes || 'Adjustable against upcoming monthly salary',
            amount: formatPdfRs(record.paidAmount),
          },
        ]
      : [
          {
            label: 'Gross Earned (Basic + Allowances + OT)',
            detail:
              record.payType === 'Per-Kg Piece Rate'
                ? `${record.unitsWorked} kg + allowances + ${record.overtimeHours}h OT`
                : `${record.unitsWorked}/${record.workingDays} days + allowances + ${record.overtimeHours}h OT`,
            amount: formatPdfRs(record.grossEarned),
          },
          {
            label: 'Bonus / Target Incentive',
            detail: record.bonus > 0 ? 'Performance / Festival Incentive' : '-',
            amount: formatPdfRs(record.bonus),
          },
          {
            label: 'Advance Recovered (Deducted)',
            detail: 'Adjusted from running worker advance balance',
            amount: record.advanceDeducted > 0 ? `- ${formatPdfRs(record.advanceDeducted)}` : 'Rs. 0',
            isDeduction: record.advanceDeducted > 0,
          },
          {
            label: 'PF / ESI / Other Deductions',
            detail: 'Statutory & other deductions',
            amount: record.otherDeduction > 0 ? `- ${formatPdfRs(record.otherDeduction)}` : 'Rs. 0',
            isDeduction: record.otherDeduction > 0,
          },
        ];

  lines.forEach((ln) => {
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + 9, pageWidth - margin, y + 9);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(ln.label, margin + 3, y + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(ln.detail.slice(0, 44), margin + 78, y + 6);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(ln.isDeduction ? 185 : 15, ln.isDeduction ? 28 : 23, ln.isDeduction ? 28 : 42);
    doc.text(ln.amount, pageWidth - margin - 3, y + 6, { align: 'right' });
    y += 9;
  });

  y += 6;

  // Totals Summary Card
  const pendingBalance = round2(Math.max(0, record.netPayable - record.paidAmount));
  doc.setFillColor(255, 247, 237);
  doc.setDrawColor(253, 186, 116);
  doc.roundedRect(margin, y, contentWidth, 24, 2.5, 2.5, 'FD');

  const thirdW = contentWidth / 3;
  const boxes = [
    { label: 'Net Payable', value: formatPdfRs(record.netPayable), color: [15, 23, 42] as [number, number, number] },
    { label: 'Amount Paid', value: formatPdfRs(record.paidAmount), color: [4, 120, 87] as [number, number, number] },
    {
      label: 'Balance Pending',
      value: formatPdfRs(pendingBalance),
      color: pendingBalance > 0 ? ([185, 28, 28] as [number, number, number]) : ([71, 85, 105] as [number, number, number]),
    },
  ];
  boxes.forEach((b, idx) => {
    const x = margin + idx * thirdW + 4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(b.label, x, y + 8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(b.color[0], b.color[1], b.color[2]);
    doc.text(b.value, x, y + 17);
  });

  y += 32;

  // Payment Mode & Proof Reference
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Payment Verification & Proof', margin, y);
  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Mode: ${record.paymentMode}   |   Ref / Voucher: ${record.paymentRef || '-'}   |   Proof ID: ${record.proofId || '-'}`,
    margin,
    y
  );
  if (record.notes) {
    y += 6;
    doc.text(`Notes: ${record.notes}`, margin, y);
  }

  // Embed visual proof thumbnail if stored locally
  const proof = record.proofId ? getPaymentProof(record.proofId) : null;
  if (proof?.imageDataUrl) {
    y += 8;
    try {
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(margin, y, 75, 48, 2, 2, 'S');
      doc.addImage(proof.imageDataUrl, 'JPEG', margin + 1.5, y + 1.5, 72, 45, undefined, 'FAST');
    } catch {
      // Ignore image format issue
    }
  }

  // Signatures
  const sigY = 262;
  doc.setDrawColor(148, 163, 184);
  doc.line(margin, sigY, margin + 60, sigY);
  doc.line(pageWidth - margin - 60, sigY, pageWidth - margin, sigY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Employee / Worker Signature', margin, sigY + 5);
  doc.text(`Authorized Signatory (${settings.owner})`, pageWidth - margin, sigY + 5, {
    align: 'right',
  });

  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `${settings.firmName} (APT)  |  Official Payroll & Salary Slip  |  ${settings.mobile}`,
    pageWidth / 2,
    284,
    { align: 'center' }
  );

  const safeName = (record.employeeName || 'Worker')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 20);
  doc.save(`APT_SalarySlip_${safeName}_${record.salaryMonth || record.date}.pdf`);
}

export function buildWhatsAppSalarySlipUrl(
  record: SalaryRecord,
  employee: EmployeeRecord | undefined,
  settings: AppSettings
): string {
  const pending = round2(Math.max(0, record.netPayable - record.paidAmount));
  const lines = [
    `*${settings.firmName} (APT) — ${record.entryType === 'Advance' ? 'Advance Voucher' : 'Salary Slip'}*`,
    `Month: ${formatMonthLabel(record.salaryMonth)} · Paid: ${formatDisplayDate(record.date)}`,
    `------------------------`,
    `Worker: *${record.employeeName}* (${record.employeeId})`,
    `Role: ${record.role} (${record.payType})`,
    ...(record.entryType === 'Advance'
      ? [`Advance Given: *${formatINR(record.paidAmount)}*`]
      : [
          record.payType === 'Per-Kg Piece Rate'
            ? `Processed: ${record.unitsWorked} kg | OT: ${record.overtimeHours} hrs`
            : `Attendance: ${record.unitsWorked}/${record.workingDays} days | OT: ${record.overtimeHours} hrs`,
          `Gross Earned: ${formatINR(record.grossEarned)}`,
          ...(record.bonus > 0 ? [`Bonus: +${formatINR(record.bonus)}`] : []),
          ...(record.advanceDeducted > 0 ? [`Advance Deducted: -${formatINR(record.advanceDeducted)}`] : []),
          ...(record.otherDeduction > 0 ? [`PF/ESI/Other Deduction: -${formatINR(record.otherDeduction)}`] : []),
          `Net Payable: *${formatINR(record.netPayable)}*`,
          `Paid Now: *${formatINR(record.paidAmount)}*`,
          ...(pending > 0 ? [`Pending Balance: ${formatINR(pending)}`] : []),
        ]),
    `Mode: ${record.paymentMode}${record.paymentRef ? ` (${record.paymentRef})` : ''}`,
    `------------------------`,
    `${settings.owner} · ${settings.mobile}`,
  ];
  const digits = (employee?.phone || '').replace(/\D/g, '');
  const phonePrefix = digits.length === 10 ? `91${digits}` : digits.length > 10 ? digits : '';
  const base = phonePrefix ? `https://wa.me/${phonePrefix}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(lines.join('\n'))}`;
}
