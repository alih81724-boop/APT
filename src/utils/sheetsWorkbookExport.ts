import ExcelJS from 'exceljs';
import { SHEET_HEADERS } from '../data/seedData';
import { AllSheetData } from '../types';
import { calculateDashboardMetrics } from './calculations';
import { buildProfitLossAndCapitalReports, isCapitalInflow } from './financialSheets';
import { getTodayISO, round2 } from './formatters';
import { DailyLedgerGroup } from './pdfGenerator';

type ColFormat = 'text' | 'date' | 'inr' | 'kg' | 'pct' | 'ratio' | 'int' | 'center';

interface TableColumnSpec {
  header: string;
  format?: ColFormat;
  minWidth?: number;
  maxWidth?: number;
}

interface SheetTheme {
  bannerBg: string;
  accentHex: string;
  headerBg: string;
  totalBg: string;
}

const THEMES: Record<string, SheetTheme> = {
  teal: { bannerBg: '0F172A', accentHex: '0D9488', headerBg: '134E4A', totalBg: 'CCFBF1' },
  emerald: { bannerBg: '0F172A', accentHex: '059669', headerBg: '065F46', totalBg: 'D1FAE5' },
  copper: { bannerBg: '0F172A', accentHex: 'EA580C', headerBg: '9A3412', totalBg: 'FFEDD5' },
  cobalt: { bannerBg: '0F172A', accentHex: '2563EB', headerBg: '1E3A8A', totalBg: 'DBEAFE' },
  amber: { bannerBg: '0F172A', accentHex: 'D97706', headerBg: '92400E', totalBg: 'FEF3C7' },
  rose: { bannerBg: '0F172A', accentHex: 'E11D48', headerBg: '881337', totalBg: 'FFE4E6' },
  indigo: { bannerBg: '0F172A', accentHex: '4F46E5', headerBg: '312E81', totalBg: 'E0E7FF' },
  slate: { bannerBg: '0F172A', accentHex: '475569', headerBg: '1E293B', totalBg: 'E2E8F0' },
};

const THIN_BORDER_COLOR = 'CBD5E1';
const DARK_BORDER_COLOR = '64748B';

function thinGridBorder(): Partial<ExcelJS.Borders> {
  return {
    top: { style: 'thin', color: { argb: THIN_BORDER_COLOR } },
    left: { style: 'thin', color: { argb: THIN_BORDER_COLOR } },
    bottom: { style: 'thin', color: { argb: THIN_BORDER_COLOR } },
    right: { style: 'thin', color: { argb: THIN_BORDER_COLOR } },
  };
}

function headerCellBorder(accentHex: string): Partial<ExcelJS.Borders> {
  return {
    top: { style: 'thin', color: { argb: '0F172A' } },
    left: { style: 'thin', color: { argb: '334155' } },
    bottom: { style: 'medium', color: { argb: accentHex } },
    right: { style: 'thin', color: { argb: '334155' } },
  };
}

function totalCellBorder(): Partial<ExcelJS.Borders> {
  return {
    top: { style: 'thin', color: { argb: DARK_BORDER_COLOR } },
    left: { style: 'thin', color: { argb: THIN_BORDER_COLOR } },
    bottom: { style: 'double', color: { argb: '0F172A' } },
    right: { style: 'thin', color: { argb: THIN_BORDER_COLOR } },
  };
}

function applyFormatAndAlignment(
  cell: ExcelJS.Cell,
  format: ColFormat = 'text',
  isBold = false,
  textColor?: string
): void {
  const numFmtMap: Partial<Record<ColFormat, string>> = {
    inr: '₹#,##0.00;[Red]-₹#,##0.00;"-"',
    kg: '#,##0.00" kg"',
    pct: '0.00"%"',
    ratio: '0.00"x"',
    int: '#,##0',
  };

  if (numFmtMap[format] && typeof cell.value === 'number') {
    cell.numFmt = numFmtMap[format]!;
  }

  const isRightAligned =
    format === 'inr' ||
    format === 'kg' ||
    format === 'pct' ||
    format === 'ratio' ||
    format === 'int';

  cell.alignment = {
    vertical: 'middle',
    horizontal: isRightAligned
      ? 'right'
      : format === 'date' || format === 'center'
      ? 'center'
      : 'left',
    wrapText: format === 'text',
  };

  cell.font = {
    name: 'Calibri',
    size: 10,
    bold: isBold,
    color: { argb: textColor || '0F172A' },
  };
}

function addSheetBanner(
  ws: ExcelJS.Worksheet,
  title: string,
  subtitle: string,
  colCount: number,
  theme: SheetTheme
): number {
  const span = Math.max(2, colCount);

  const row1 = ws.addRow([title]);
  ws.mergeCells(row1.number, 1, row1.number, span);
  row1.height = 30;
  for (let c = 1; c <= span; c++) {
    const cell = row1.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: theme.bannerBg } };
    cell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    cell.border = {
      bottom: { style: 'thick', color: { argb: theme.accentHex } },
    };
  }

  const row2 = ws.addRow([subtitle]);
  ws.mergeCells(row2.number, 1, row2.number, span);
  row2.height = 20;
  for (let c = 1; c <= span; c++) {
    const cell = row2.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F1F5F9' } };
    cell.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: '475569' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    cell.border = {
      bottom: { style: 'thin', color: { argb: THIN_BORDER_COLOR } },
    };
  }

  const spacer = ws.addRow([]);
  spacer.height = 8;

  return spacer.number + 1;
}

function addSectionTitle(
  ws: ExcelJS.Worksheet,
  title: string,
  colCount: number,
  theme: SheetTheme
): void {
  const row = ws.addRow([title]);
  const span = Math.max(2, colCount);
  ws.mergeCells(row.number, 1, row.number, span);
  row.height = 24;
  for (let c = 1; c <= span; c++) {
    const cell = row.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'E2E8F0' } };
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: '0F172A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    cell.border = {
      top: { style: 'thin', color: { argb: DARK_BORDER_COLOR } },
      left: { style: 'thick', color: { argb: theme.accentHex } },
      bottom: { style: 'thin', color: { argb: DARK_BORDER_COLOR } },
      right: { style: 'thin', color: { argb: DARK_BORDER_COLOR } },
    };
  }
}

interface StyledTableOptions {
  columns: TableColumnSpec[];
  rows: (string | number)[][];
  theme: SheetTheme;
  totalRow?: (string | number)[];
  emptyMessage?: string;
  enableAutoFilterAndFreeze?: boolean;
  highlightRow?: (row: (string | number)[], rowIdx: number) => {
    fill?: string;
    bold?: boolean;
    textColor?: string;
  } | null;
  highlightCell?: (
    value: string | number,
    colIdx: number,
    row: (string | number)[]
  ) => { fill?: string; textColor?: string; bold?: boolean } | null;
}

function renderStyledTable(ws: ExcelJS.Worksheet, opts: StyledTableOptions): void {
  const {
    columns,
    rows,
    theme,
    totalRow,
    emptyMessage,
    enableAutoFilterAndFreeze,
    highlightRow,
    highlightCell,
  } = opts;
  const colCount = columns.length;

  // Header Row
  const headerRow = ws.addRow(columns.map((c) => c.header));
  headerRow.height = 27;
  columns.forEach((col, idx) => {
    const cell = headerRow.getCell(idx + 1);
    const fmt = col.format || 'text';
    const isRight =
      fmt === 'inr' || fmt === 'kg' || fmt === 'pct' || fmt === 'ratio' || fmt === 'int';
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: theme.headerBg } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFF' } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: isRight ? 'right' : fmt === 'date' || fmt === 'center' ? 'center' : 'left',
      wrapText: true,
    };
    cell.border = headerCellBorder(theme.accentHex);
  });

  if (enableAutoFilterAndFreeze) {
    ws.views = [{ state: 'frozen', ySplit: headerRow.number }];
    ws.autoFilter = {
      from: { row: headerRow.number, column: 1 },
      to: { row: headerRow.number, column: colCount },
    };
  }

  // Data Rows or Empty State
  if (rows.length === 0) {
    const emptyRow = ws.addRow([
      emptyMessage || 'No entries recorded yet. Add records inside APT to populate this table.',
    ]);
    ws.mergeCells(emptyRow.number, 1, emptyRow.number, colCount);
    emptyRow.height = 24;
    for (let c = 1; c <= colCount; c++) {
      const cell = emptyRow.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FAFAFA' } };
      cell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: '64748B' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = thinGridBorder();
    }
  } else {
    rows.forEach((rowValues, rIdx) => {
      const row = ws.addRow(rowValues);
      row.height = 22;
      const zebraFill = rIdx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
      const rowStyle = highlightRow?.(rowValues, rIdx);

      columns.forEach((col, cIdx) => {
        const cell = row.getCell(cIdx + 1);
        const val = rowValues[cIdx];
        const cellStyle = highlightCell?.(val, cIdx, rowValues);

        const bg = cellStyle?.fill || rowStyle?.fill || zebraFill;
        const bold = cellStyle?.bold ?? rowStyle?.bold ?? false;
        const textColor = cellStyle?.textColor || rowStyle?.textColor || '0F172A';

        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
        cell.border = thinGridBorder();
        applyFormatAndAlignment(cell, col.format || 'text', bold, textColor);
      });
    });
  }

  // Optional Total / Summary Row
  if (totalRow) {
    const tRow = ws.addRow(totalRow);
    tRow.height = 25;
    columns.forEach((col, cIdx) => {
      const cell = tRow.getCell(cIdx + 1);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: theme.totalBg } };
      cell.border = totalCellBorder();
      applyFormatAndAlignment(cell, col.format || 'text', true, '0F172A');
    });
  }
}

function finalizeSheetLayout(ws: ExcelJS.Worksheet, columns: TableColumnSpec[]): void {
  ws.views = ws.views && ws.views.length > 0 ? ws.views : [{ showGridLines: true }];
  ws.pageSetup = {
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    paperSize: 9,
  };

  columns.forEach((col, idx) => {
    const columnObj = ws.getColumn(idx + 1);
    let maxLen = col.header.length + 4;
    columnObj.eachCell({ includeEmpty: false }, (cell, rowNum) => {
      // Skip merged title & subtitle rows (rows 1..2) when calculating column width
      if (rowNum <= 2) return;
      if (cell.isMerged) return;
      const raw = cell.value;
      if (raw === null || raw === undefined) return;
      let strLen = String(raw).length;
      if (typeof raw === 'number') {
        if (col.format === 'inr') strLen = Math.max(12, raw.toFixed(2).length + 5);
        else if (col.format === 'kg') strLen = raw.toFixed(2).length + 5;
        else if (col.format === 'pct' || col.format === 'ratio') strLen = raw.toFixed(2).length + 3;
      }
      if (strLen + 3 > maxLen) maxLen = strLen + 3;
    });
    const minW = col.minWidth ?? 12;
    const maxW = col.maxWidth ?? 42;
    columnObj.width = Math.min(maxW, Math.max(minW, maxLen));
  });
}

function createThemedSheet(
  wb: ExcelJS.Workbook,
  name: string,
  bannerTitle: string,
  subtitle: string,
  columns: TableColumnSpec[],
  rows: (string | number)[][],
  theme: SheetTheme,
  options?: {
    totalRow?: (string | number)[];
    emptyMessage?: string;
    highlightCell?: StyledTableOptions['highlightCell'];
  }
): void {
  const ws = wb.addWorksheet(name.slice(0, 31), {
    views: [{ showGridLines: true }],
  });
  addSheetBanner(ws, bannerTitle, subtitle, columns.length, theme);
  renderStyledTable(ws, {
    columns,
    rows,
    theme,
    totalRow: options?.totalRow,
    emptyMessage: options?.emptyMessage,
    enableAutoFilterAndFreeze: true,
    highlightCell: options?.highlightCell,
  });
  finalizeSheetLayout(ws, columns);
}

function triggerBrowserXlsxDownload(buffer: ArrayBuffer, fileName: string): void {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Exports a styled, table-formatted multi-tab Excel (.xlsx) workbook
 * containing Executive Summary, Daily Ledger, Net Profit/Loss & Margin,
 * Capital Investment & Turnover, and all 12 APT operational tabs.
 */
export async function downloadGoogleSheetsWorkbookReport(options: {
  data: AllSheetData;
  dailyLedgerGroups?: DailyLedgerGroup[];
  dateRangeLabel?: string;
  filenamePrefix?: string;
}): Promise<void> {
  const { data, dailyLedgerGroups, dateRangeLabel, filenamePrefix } = options;
  const metrics = calculateDashboardMetrics(data);
  const { profitLoss, capitalTurnover } = buildProfitLossAndCapitalReports(data);
  const today = getTodayISO();
  const scope = dateRangeLabel || 'Full Ledger';
  const subtitle = `Firm: ${data.settings.firmName}  |  Owner: ${data.settings.owner}  |  Mobile: ${data.settings.mobile}  |  Generated: ${today}  |  Scope: ${scope}`;

  const wb = new ExcelJS.Workbook();
  wb.creator = data.settings.firmName || 'Arsh Prime Trading';
  wb.created = new Date();

  // =========================================================================
  // 1. EXECUTIVE SUMMARY TAB
  // =========================================================================
  {
    const cols: TableColumnSpec[] = [
      { header: 'Business Domain / Metric', format: 'text', minWidth: 36, maxWidth: 44 },
      { header: 'Current Value', format: 'inr', minWidth: 20, maxWidth: 26 },
      { header: 'Meaning / Notes', format: 'text', minWidth: 36, maxWidth: 48 },
    ];
    const ws = wb.addWorksheet('Executive_Summary', { views: [{ showGridLines: true }] });
    addSheetBanner(
      ws,
      `${data.settings.firmName} — Executive Business Summary`,
      subtitle,
      cols.length,
      THEMES.teal
    );

    const kpiRows: Array<{
      metric: string;
      val: number;
      fmt: ColFormat;
      notes: string;
      highlight?: 'pos' | 'neg' | 'neutral';
    }> = [
      { metric: 'Total Sales Turnover', val: round2(metrics.totalSales), fmt: 'inr', notes: `${data.sales.length} sale invoices (${formatKgText(profitLoss.totalSoldKg)})` },
      { metric: 'Cost of Goods Sold (COGS)', val: round2(profitLoss.cogs), fmt: 'inr', notes: `Weighted average material cost` },
      { metric: 'Gross Profit', val: round2(profitLoss.grossProfit), fmt: 'inr', notes: 'Sales Turnover minus COGS', highlight: profitLoss.grossProfit >= 0 ? 'pos' : 'neg' },
      { metric: 'Gross Profit Margin (%)', val: round2(profitLoss.grossMarginPercent), fmt: 'pct', notes: '(Gross Profit / Sales) × 100', highlight: profitLoss.grossMarginPercent >= 0 ? 'pos' : 'neg' },
      { metric: 'Total Purchases Cost', val: round2(metrics.totalPurchases), fmt: 'inr', notes: `${data.purchases.length} purchase bills (${formatKgText(capitalTurnover.purchasedWeightKg)})` },
      { metric: 'Total Copper Recovery Cost', val: round2(metrics.totalRecoveryCost), fmt: 'inr', notes: `${data.recovery.length} recovery batches processed` },
      { metric: 'Total Operating Expenses', val: round2(metrics.totalExpenses), fmt: 'inr', notes: `${data.expenses.length} expense entries (incl. synced salaries)` },
      { metric: 'Net Profit / (Loss)', val: round2(profitLoss.netProfitLoss), fmt: 'inr', notes: profitLoss.statusLabel, highlight: profitLoss.netProfitLoss >= 0 ? 'pos' : 'neg' },
      { metric: 'Net Profit / (Loss) Margin (%)', val: round2(profitLoss.netMarginPercent), fmt: 'pct', notes: '(Net Profit / Sales) × 100', highlight: profitLoss.netMarginPercent >= 0 ? 'pos' : 'neg' },
      { metric: 'Net Capital Invested', val: round2(capitalTurnover.netCapitalInvested), fmt: 'inr', notes: `${data.capitalEntries.length} capital/drawing entries` },
      { metric: 'Capital Turnover Ratio', val: round2(capitalTurnover.capitalTurnoverRatio), fmt: 'ratio', notes: 'Sales Turnover / Net Capital Invested' },
      { metric: 'Return on Capital (ROI %)', val: round2(capitalTurnover.roiPercent), fmt: 'pct', notes: '(Net Profit / Net Capital) × 100', highlight: capitalTurnover.roiPercent >= 0 ? 'pos' : 'neg' },
      { metric: 'Live Operating Cash Position', val: round2(metrics.cashPosition), fmt: 'inr', notes: 'Receipts minus supplier payments & expenses', highlight: metrics.cashPosition >= 0 ? 'pos' : 'neg' },
      { metric: 'Total Available Stock Weight', val: round2(metrics.totalAllStockKg), fmt: 'kg', notes: `Pure Copper Stock: ${round2(metrics.copperStockKg).toFixed(2)} kg` },
      { metric: 'Closing Stock Valuation', val: round2(metrics.totalAllStockValue), fmt: 'inr', notes: 'Current inventory valued at avg cost' },
      { metric: 'Receivable from Buyers', val: round2(metrics.totalReceivable), fmt: 'inr', notes: `${metrics.pendingBuyersCount} buyers with pending dues` },
      { metric: 'Payable to Suppliers', val: round2(metrics.totalPayable), fmt: 'inr', notes: `${metrics.pendingSuppliersCount} suppliers with pending bills` },
      { metric: 'Average Copper Recovery (%)', val: round2(metrics.averageRecoveryPercent), fmt: 'pct', notes: `Target Benchmark: ${round2(data.settings.targetRecoveryPercent).toFixed(2)}%` },
      { metric: 'Active Employees / Payroll Payouts', val: data.employees.length, fmt: 'int', notes: `${data.salaryLedger.length} salary ledger entries` },
    ];

    addSectionTitle(ws, 'KEY PERFORMANCE INDICATORS & FINANCIAL SNAPSHOT', cols.length, THEMES.teal);
    const hdr = ws.addRow(cols.map((c) => c.header));
    hdr.height = 26;
    cols.forEach((col, i) => {
      const cell = hdr.getCell(i + 1);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: THEMES.teal.headerBg } };
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFF' } };
      cell.alignment = { vertical: 'middle', horizontal: i === 1 ? 'right' : 'left' };
      cell.border = headerCellBorder(THEMES.teal.accentHex);
    });

    kpiRows.forEach((item, idx) => {
      const row = ws.addRow([item.metric, item.val, item.notes]);
      row.height = 22;
      const baseBg = idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
      const fillBg =
        item.highlight === 'pos' ? 'ECFDF5' : item.highlight === 'neg' ? 'FFF1F2' : baseBg;
      const valColor =
        item.highlight === 'pos' ? '047857' : item.highlight === 'neg' ? 'BE123C' : '0F172A';

      const c1 = row.getCell(1);
      c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillBg } };
      c1.border = thinGridBorder();
      applyFormatAndAlignment(c1, 'text', Boolean(item.highlight), '0F172A');

      const c2 = row.getCell(2);
      c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillBg } };
      c2.border = thinGridBorder();
      applyFormatAndAlignment(c2, item.fmt, true, valColor);

      const c3 = row.getCell(3);
      c3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillBg } };
      c3.border = thinGridBorder();
      applyFormatAndAlignment(c3, 'text', false, '475569');
    });

    finalizeSheetLayout(ws, cols);
  }

  // =========================================================================
  // 2. DAILY LEDGER TAB
  // =========================================================================
  {
    const ledgerCols: TableColumnSpec[] = [
      { header: 'Date', format: 'date', minWidth: 13 },
      { header: 'Type', format: 'center', minWidth: 14 },
      { header: 'Party / Category', format: 'text', minWidth: 22 },
      { header: 'Description', format: 'text', minWidth: 32 },
      { header: 'Bill Amount', format: 'inr', minWidth: 16 },
      { header: 'Cash In', format: 'inr', minWidth: 16 },
      { header: 'Cash Out', format: 'inr', minWidth: 16 },
      { header: 'Balance Due', format: 'inr', minWidth: 16 },
      { header: 'Payment Mode', format: 'center', minWidth: 15 },
      { header: 'Reference No', format: 'text', minWidth: 16 },
      { header: 'Proof ID', format: 'text', minWidth: 18 },
    ];

    const ledgerRows: (string | number)[][] = [];
    if (dailyLedgerGroups && dailyLedgerGroups.length > 0) {
      for (const grp of dailyLedgerGroups) {
        for (const e of grp.entries) {
          ledgerRows.push([
            e.date,
            e.type,
            e.partyOrCategory,
            e.description,
            round2(e.billAmount),
            round2(e.cashIn),
            round2(e.cashOut),
            round2(e.balanceDue),
            e.paymentMode || '',
            e.paymentRef || '',
            e.proofId || '',
          ]);
        }
      }
    } else {
      for (const s of data.sales) {
        ledgerRows.push([
          s.date,
          'Sale',
          s.buyer,
          `${s.material} (${s.weightKg} kg @ ₹${s.ratePerKg}/kg)`,
          round2(s.total),
          round2(s.received),
          0,
          round2(s.balance),
          s.paymentMode,
          s.paymentRef,
          s.proofId,
        ]);
      }
      for (const p of data.purchases) {
        ledgerRows.push([
          p.date,
          'Purchase',
          p.supplier,
          `${p.material} (${p.weightKg} kg @ ₹${p.ratePerKg}/kg)`,
          round2(p.total),
          0,
          round2(p.paid),
          round2(p.balance),
          p.paymentMode,
          p.paymentRef,
          p.proofId,
        ]);
      }
      for (const pay of data.payments) {
        ledgerRows.push([
          pay.date,
          'Payment',
          pay.partyName,
          pay.notes || pay.linkedType,
          round2(pay.amount),
          pay.direction === 'Received' ? round2(pay.amount) : 0,
          pay.direction === 'Paid' ? round2(pay.amount) : 0,
          0,
          pay.paymentMode,
          pay.referenceNo,
          pay.proofId,
        ]);
      }
      for (const e of data.expenses) {
        ledgerRows.push([
          e.date,
          'Expense',
          e.category,
          e.notes || 'Expense',
          round2(e.amount),
          0,
          round2(e.amount),
          0,
          e.paymentMode,
          e.paymentRef,
          e.proofId,
        ]);
      }
      for (const r of data.recovery) {
        if (r.recoveryCost > 0) {
          ledgerRows.push([
            r.date,
            'Recovery Cost',
            r.inputMaterial,
            `${r.inputKg} kg → ${r.copperOutputKg} kg (${r.recoveryPercent}%)`,
            round2(r.recoveryCost),
            0,
            round2(r.recoveryCost),
            0,
            'Cash',
            '',
            '',
          ]);
        }
      }
    }

    const sumBill = round2(ledgerRows.reduce((s, r) => s + Number(r[4] || 0), 0));
    const sumIn = round2(ledgerRows.reduce((s, r) => s + Number(r[5] || 0), 0));
    const sumOut = round2(ledgerRows.reduce((s, r) => s + Number(r[6] || 0), 0));
    const sumDue = round2(ledgerRows.reduce((s, r) => s + Number(r[7] || 0), 0));

    createThemedSheet(
      wb,
      'Daily_Ledger',
      `${data.settings.firmName} — Daily Cash & Trade Ledger`,
      subtitle,
      ledgerCols,
      ledgerRows,
      THEMES.teal,
      {
        totalRow: [
          'TOTAL',
          `${ledgerRows.length} entries`,
          '',
          '',
          sumBill,
          sumIn,
          sumOut,
          sumDue,
          '',
          '',
          '',
        ],
        highlightCell: (val, colIdx) => {
          if (colIdx === 5 && Number(val) > 0) return { textColor: '047857', bold: true };
          if (colIdx === 6 && Number(val) > 0) return { textColor: 'BE123C', bold: true };
          if (colIdx === 7 && Number(val) > 0) return { textColor: 'C2410C', bold: true };
          return null;
        },
      }
    );
  }

  // =========================================================================
  // 3. NET PROFIT / LOSS & MARGIN SHEET
  // =========================================================================
  {
    const plMaxCols = 12;
    const ws = wb.addWorksheet('Net_Profit_Loss_Margin', { views: [{ showGridLines: true }] });
    addSheetBanner(
      ws,
      `${data.settings.firmName} — Net Profit / Loss & Margin Sheet`,
      subtitle,
      plMaxCols,
      THEMES.copper
    );

    // Table 3A: Overall P&L Statement
    addSectionTitle(ws, '1. OVERALL PROFIT / LOSS & MARGIN STATEMENT', 4, THEMES.copper);
    const statementCols: TableColumnSpec[] = [
      { header: 'Statement Line Item', format: 'text', minWidth: 34 },
      { header: 'Amount (INR)', format: 'inr', minWidth: 18 },
      { header: '% of Sales', format: 'pct', minWidth: 14 },
      { header: 'Notes / Basis', format: 'text', minWidth: 38 },
    ];
    const statementRows: (string | number)[][] = [
      [
        '1. Total Sales Turnover (Revenue)',
        profitLoss.salesTurnover,
        profitLoss.salesTurnover > 0 ? 100 : 0,
        `${profitLoss.totalSoldKg} kg sold @ avg ₹${profitLoss.avgSellRatePerKg}/kg`,
      ],
      [
        '2. Less: Cost of Goods Sold (COGS)',
        profitLoss.cogs,
        profitLoss.salesTurnover > 0 ? round2((profitLoss.cogs / profitLoss.salesTurnover) * 100) : 0,
        `Avg material cost ₹${profitLoss.avgCostRatePerKg}/kg`,
      ],
      [
        '3. Gross Profit & Gross Margin %',
        profitLoss.grossProfit,
        profitLoss.grossMarginPercent,
        'Sales Turnover minus COGS',
      ],
      [
        '4. Less: Copper Recovery / Processing Cost',
        profitLoss.recoveryCost,
        profitLoss.salesTurnover > 0 ? round2((profitLoss.recoveryCost / profitLoss.salesTurnover) * 100) : 0,
        'Smelting, furnace & stripping direct costs',
      ],
      [
        '5. Less: Staff Salary Expenses',
        profitLoss.staffSalaryCost,
        profitLoss.salesTurnover > 0 ? round2((profitLoss.staffSalaryCost / profitLoss.salesTurnover) * 100) : 0,
        'Synced worker salary & wages',
      ],
      [
        '6. Less: Other Operating Expenses',
        profitLoss.otherOperatingExpenses,
        profitLoss.salesTurnover > 0 ? round2((profitLoss.otherOperatingExpenses / profitLoss.salesTurnover) * 100) : 0,
        'Rent, electricity, freight, maintenance & shop bills',
      ],
      [
        `7. ${profitLoss.statusLabel.toUpperCase()} & NET MARGIN %`,
        profitLoss.netProfitLoss,
        profitLoss.netMarginPercent,
        `${profitLoss.statusLabel} (Closing Stock: ₹${profitLoss.closingStockValue.toLocaleString('en-IN')})`,
      ],
    ];
    renderStyledTable(ws, {
      columns: statementCols,
      rows: statementRows,
      theme: THEMES.copper,
      highlightRow: (_r, idx) => {
        if (idx === 2) return { fill: 'FEF3C7', bold: true, textColor: '92400E' };
        if (idx === 6) {
          return profitLoss.netProfitLoss >= 0
            ? { fill: 'D1FAE5', bold: true, textColor: '065F46' }
            : { fill: 'FFE4E6', bold: true, textColor: '9F1239' };
        }
        return null;
      },
    });

    ws.addRow([]).height = 12;

    // Table 3B: Monthly P&L & Margin Breakdown
    const monthlyCols: TableColumnSpec[] = [
      { header: 'Month', format: 'text', minWidth: 14 },
      { header: 'Bills', format: 'int', minWidth: 10 },
      { header: 'Sold Qty', format: 'kg', minWidth: 14 },
      { header: 'Sales Turnover', format: 'inr', minWidth: 17 },
      { header: 'Est. COGS', format: 'inr', minWidth: 16 },
      { header: 'Gross Profit', format: 'inr', minWidth: 16 },
      { header: 'Gross %', format: 'pct', minWidth: 12 },
      { header: 'Recovery Cost', format: 'inr', minWidth: 16 },
      { header: 'Expenses', format: 'inr', minWidth: 15 },
      { header: 'Net Profit / Loss', format: 'inr', minWidth: 18 },
      { header: 'Net Margin %', format: 'pct', minWidth: 13 },
    ];
    addSectionTitle(ws, '2. MONTHLY PROFIT / LOSS & MARGIN BREAKDOWN', monthlyCols.length, THEMES.copper);
    renderStyledTable(ws, {
      columns: monthlyCols,
      rows: profitLoss.monthlyRows.map((m) => [
        m.monthLabel,
        m.salesCount,
        m.soldWeightKg,
        m.salesTurnover,
        m.cogs,
        m.grossProfit,
        m.grossMarginPercent,
        m.recoveryCost,
        m.operatingExpenses,
        m.netProfitLoss,
        m.netMarginPercent,
      ]),
      theme: THEMES.copper,
      emptyMessage: 'No monthly trade entries recorded yet.',
      highlightCell: (val, colIdx) => {
        if (colIdx === 9 || colIdx === 10) {
          const n = Number(val);
          if (n > 0) return { textColor: '047857', bold: true, fill: 'ECFDF5' };
          if (n < 0) return { textColor: 'BE123C', bold: true, fill: 'FFF1F2' };
        }
        return null;
      },
    });

    ws.addRow([]).height = 12;

    // Table 3C: Deal-Wise Sales Margin Sheet
    const dealCols: TableColumnSpec[] = [
      { header: 'Date', format: 'date', minWidth: 13 },
      { header: 'Buyer', format: 'text', minWidth: 20 },
      { header: 'Material', format: 'text', minWidth: 18 },
      { header: 'Batch ID', format: 'text', minWidth: 18 },
      { header: 'Weight', format: 'kg', minWidth: 13 },
      { header: 'Sell Rate', format: 'inr', minWidth: 14 },
      { header: 'Sale Value', format: 'inr', minWidth: 16 },
      { header: 'Cost Rate', format: 'inr', minWidth: 14 },
      { header: 'Cost Basis', format: 'center', minWidth: 13 },
      { header: 'Est. Cost', format: 'inr', minWidth: 16 },
      { header: 'Gross Margin', format: 'inr', minWidth: 16 },
      { header: 'Margin %', format: 'pct', minWidth: 12 },
    ];
    addSectionTitle(ws, '3. DEAL-WISE SALES MARGIN SHEET', dealCols.length, THEMES.copper);
    renderStyledTable(ws, {
      columns: dealCols,
      rows: profitLoss.saleMarginRows.map((s) => [
        s.date,
        s.buyer,
        s.material,
        s.batchId,
        s.weightKg,
        s.sellRatePerKg,
        s.revenue,
        s.costRatePerKg,
        s.costSource,
        s.estimatedCost,
        s.grossProfit,
        s.marginPercent,
      ]),
      theme: THEMES.copper,
      emptyMessage: 'No sales invoices recorded yet.',
      highlightCell: (val, colIdx) => {
        if (colIdx === 10 || colIdx === 11) {
          const n = Number(val);
          if (n > 0) return { textColor: '047857', bold: true };
          if (n < 0) return { textColor: 'BE123C', bold: true };
        }
        return null;
      },
    });

    finalizeSheetLayout(ws, dealCols);
  }

  // =========================================================================
  // 4. CAPITAL INVESTMENT & TURNOVER SHEET
  // =========================================================================
  {
    const maxCapCols = 9;
    const ws = wb.addWorksheet('Capital_Turnover', { views: [{ showGridLines: true }] });
    addSheetBanner(
      ws,
      `${data.settings.firmName} — Capital Investment & Turnover Sheet`,
      subtitle,
      maxCapCols,
      THEMES.cobalt
    );

    // 4A. Capital Structure Summary
    const capCols: TableColumnSpec[] = [
      { header: 'Capital Structure Component', format: 'text', minWidth: 36 },
      { header: 'Amount (INR)', format: 'inr', minWidth: 18 },
      { header: 'Notes / Meaning', format: 'text', minWidth: 38 },
    ];
    addSectionTitle(ws, '1. CAPITAL STRUCTURE & NET CAPITAL INVESTED', capCols.length, THEMES.cobalt);
    renderStyledTable(ws, {
      columns: capCols,
      rows: [
        ['Capital Introduced (Owner Equity)', capitalTurnover.capitalIntroduced, 'Initial & equity capital introduced'],
        ['Additional Working Capital Added', capitalTurnover.additionalWorkingCapital, 'Top-up business funds'],
        ['Partner / Unsecured Loan Inflow', capitalTurnover.partnerLoanIn, 'Short/long term loan into business'],
        ['Total Capital Inflows (+)', capitalTurnover.totalCapitalAdded, 'Sum of all capital added'],
        ['Less: Drawings / Profit Withdrawals (-)', capitalTurnover.drawings, 'Owner withdrawals'],
        ['Less: Loan Repayments (-)', capitalTurnover.loanRepayments, 'Principal repayments'],
        ['Total Capital Outflows (-)', capitalTurnover.totalCapitalWithdrawn, 'Sum of drawings & repayments'],
        ['NET CAPITAL INVESTED IN BUSINESS', capitalTurnover.netCapitalInvested, 'Total Inflows minus Total Outflows'],
      ],
      theme: THEMES.cobalt,
      highlightRow: (_r, idx) => {
        if (idx === 3) return { fill: 'ECFDF5', bold: true, textColor: '047857' };
        if (idx === 6) return { fill: 'FFF1F2', bold: true, textColor: 'BE123C' };
        if (idx === 7) return { fill: 'DBEAFE', bold: true, textColor: '1E3A8A' };
        return null;
      },
    });

    ws.addRow([]).height = 12;

    // 4B. Turnover & Return Ratios
    const ratioCols: TableColumnSpec[] = [
      { header: 'Turnover & Capital Efficiency Metric', format: 'text', minWidth: 36 },
      { header: 'Value', format: 'inr', minWidth: 18 },
      { header: 'Formula / Notes', format: 'text', minWidth: 38 },
    ];
    addSectionTitle(ws, '2. TURNOVER, WORKING CAPITAL & RETURN ON INVESTMENT (ROI)', ratioCols.length, THEMES.cobalt);
    const ratioRows: Array<{ label: string; val: number; fmt: ColFormat; note: string; hl?: boolean }> = [
      { label: 'Total Sales Turnover', val: capitalTurnover.businessTurnover, fmt: 'inr', note: `${capitalTurnover.soldWeightKg} kg total sold` },
      { label: 'Total Purchase Turnover', val: capitalTurnover.purchaseTurnover, fmt: 'inr', note: `${capitalTurnover.purchasedWeightKg} kg total purchased` },
      { label: 'Total Trade Volume (Sales + Purchases)', val: capitalTurnover.totalTradeVolume, fmt: 'inr', note: 'Combined buy + sell volume' },
      { label: 'Capital Turnover Ratio', val: capitalTurnover.capitalTurnoverRatio, fmt: 'ratio', note: 'Sales Turnover / Net Capital Invested', hl: true },
      { label: 'Trade Volume Turnover Ratio', val: capitalTurnover.tradeVolumeTurnoverRatio, fmt: 'ratio', note: 'Total Trade Volume / Net Capital Invested' },
      { label: 'Working Capital Employed', val: capitalTurnover.workingCapitalEmployed, fmt: 'inr', note: 'Closing Stock + Receivables − Payables' },
      { label: 'Working Capital Turnover Ratio', val: capitalTurnover.workingCapitalTurnoverRatio, fmt: 'ratio', note: 'Sales Turnover / Working Capital Employed' },
      { label: 'Net Profit / (Loss)', val: capitalTurnover.netProfitLoss, fmt: 'inr', note: `Net Margin: ${capitalTurnover.netMarginPercent}%` },
      { label: 'Return on Capital Invested (ROI %)', val: capitalTurnover.roiPercent, fmt: 'pct', note: '(Net Profit / Net Capital Invested) × 100', hl: true },
      { label: 'Closing Stock Valuation', val: capitalTurnover.closingStockValue, fmt: 'inr', note: 'Unsold inventory at cost' },
      { label: 'Pending Buyer Receivables', val: capitalTurnover.totalReceivable, fmt: 'inr', note: 'Yet to collect from buyers' },
      { label: 'Pending Supplier Payables', val: capitalTurnover.totalPayable, fmt: 'inr', note: 'Yet to pay suppliers' },
      { label: 'Cash Balance (Incl. Capital Inflows)', val: capitalTurnover.cashBalanceWithCapital, fmt: 'inr', note: 'Net Capital + Operating Cash Flow' },
    ];
    const rHdr = ws.addRow(ratioCols.map((c) => c.header));
    rHdr.height = 26;
    ratioCols.forEach((col, i) => {
      const cell = rHdr.getCell(i + 1);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: THEMES.cobalt.headerBg } };
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFF' } };
      cell.alignment = { vertical: 'middle', horizontal: i === 1 ? 'right' : 'left' };
      cell.border = headerCellBorder(THEMES.cobalt.accentHex);
    });
    ratioRows.forEach((item, idx) => {
      const row = ws.addRow([item.label, item.val, item.note]);
      row.height = 22;
      const bg = item.hl ? 'E0E7FF' : idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
      const c1 = row.getCell(1);
      c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      c1.border = thinGridBorder();
      applyFormatAndAlignment(c1, 'text', Boolean(item.hl), '0F172A');

      const c2 = row.getCell(2);
      c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      c2.border = thinGridBorder();
      applyFormatAndAlignment(c2, item.fmt, true, item.hl ? '1E3A8A' : '0F172A');

      const c3 = row.getCell(3);
      c3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      c3.border = thinGridBorder();
      applyFormatAndAlignment(c3, 'text', false, '475569');
    });

    ws.addRow([]).height = 12;

    // 4C. Monthly Turnover & Capital Utilization
    const mTurnCols: TableColumnSpec[] = [
      { header: 'Month', format: 'text', minWidth: 14 },
      { header: 'Capital Added', format: 'inr', minWidth: 16 },
      { header: 'Drawings', format: 'inr', minWidth: 15 },
      { header: 'Net Capital Base', format: 'inr', minWidth: 17 },
      { header: 'Sales Turnover', format: 'inr', minWidth: 17 },
      { header: 'Purchase Spend', format: 'inr', minWidth: 17 },
      { header: 'Turnover Ratio', format: 'ratio', minWidth: 15 },
      { header: 'Net Profit / Loss', format: 'inr', minWidth: 17 },
      { header: 'Net Margin %', format: 'pct', minWidth: 13 },
    ];
    addSectionTitle(ws, '3. MONTHLY TURNOVER & CAPITAL UTILIZATION', mTurnCols.length, THEMES.cobalt);
    renderStyledTable(ws, {
      columns: mTurnCols,
      rows: capitalTurnover.monthlyRows.map((m) => [
        m.monthLabel,
        m.capitalAdded,
        m.capitalWithdrawn,
        m.cumulativeNetCapital,
        m.salesTurnover,
        m.purchaseSpend,
        m.monthlyTurnoverRatio,
        m.netProfitLoss,
        m.netMarginPercent,
      ]),
      theme: THEMES.cobalt,
      emptyMessage: 'No monthly turnover activity recorded yet.',
    });

    finalizeSheetLayout(ws, mTurnCols);
  }

  // =========================================================================
  // 5. ALL 12 OPERATIONAL SHEETS (STYLED EXCEL TABLES WITH AUTO-FILTER & TOTALS)
  // =========================================================================

  // Purchases
  createThemedSheet(
    wb,
    'Purchases',
    `${data.settings.firmName} — Purchases Register`,
    subtitle,
    [
      { header: SHEET_HEADERS.Purchases[0], format: 'date', minWidth: 13 },
      { header: SHEET_HEADERS.Purchases[1], format: 'text', minWidth: 22 },
      { header: SHEET_HEADERS.Purchases[2], format: 'text', minWidth: 18 },
      { header: SHEET_HEADERS.Purchases[3], format: 'kg', minWidth: 14 },
      { header: SHEET_HEADERS.Purchases[4], format: 'inr', minWidth: 14 },
      { header: SHEET_HEADERS.Purchases[5], format: 'inr', minWidth: 16 },
      { header: SHEET_HEADERS.Purchases[6], format: 'inr', minWidth: 16 },
      { header: SHEET_HEADERS.Purchases[7], format: 'inr', minWidth: 16 },
      { header: SHEET_HEADERS.Purchases[8], format: 'center', minWidth: 15 },
      { header: SHEET_HEADERS.Purchases[9], format: 'text', minWidth: 16 },
      { header: SHEET_HEADERS.Purchases[10], format: 'text', minWidth: 16 },
      { header: SHEET_HEADERS.Purchases[11], format: 'text', minWidth: 18 },
      { header: SHEET_HEADERS.Purchases[12], format: 'text', minWidth: 18 },
    ],
    data.purchases.map((p) => [
      p.date,
      p.supplier,
      p.material,
      p.weightKg,
      p.ratePerKg,
      p.total,
      p.paid,
      p.balance,
      p.paymentMode,
      p.paymentRef,
      p.proofId,
      p.batchId || '',
      p.rackBox || '',
    ]),
    THEMES.cobalt,
    {
      totalRow: [
        'TOTAL',
        `${data.purchases.length} bills`,
        '',
        round2(data.purchases.reduce((s, p) => s + p.weightKg, 0)),
        '',
        round2(data.purchases.reduce((s, p) => s + p.total, 0)),
        round2(data.purchases.reduce((s, p) => s + p.paid, 0)),
        round2(data.purchases.reduce((s, p) => s + p.balance, 0)),
        '',
        '',
        '',
        '',
        '',
      ],
      highlightCell: (val, colIdx) => {
        if (colIdx === 7 && Number(val) > 0) return { textColor: 'BE123C', bold: true };
        return null;
      },
    }
  );

  // Sales
  createThemedSheet(
    wb,
    'Sales',
    `${data.settings.firmName} — Sales Invoices Register`,
    subtitle,
    [
      { header: SHEET_HEADERS.Sales[0], format: 'date', minWidth: 13 },
      { header: SHEET_HEADERS.Sales[1], format: 'text', minWidth: 22 },
      { header: SHEET_HEADERS.Sales[2], format: 'text', minWidth: 18 },
      { header: SHEET_HEADERS.Sales[3], format: 'kg', minWidth: 14 },
      { header: SHEET_HEADERS.Sales[4], format: 'inr', minWidth: 14 },
      { header: SHEET_HEADERS.Sales[5], format: 'inr', minWidth: 16 },
      { header: SHEET_HEADERS.Sales[6], format: 'inr', minWidth: 16 },
      { header: SHEET_HEADERS.Sales[7], format: 'inr', minWidth: 16 },
      { header: SHEET_HEADERS.Sales[8], format: 'center', minWidth: 15 },
      { header: SHEET_HEADERS.Sales[9], format: 'text', minWidth: 16 },
      { header: SHEET_HEADERS.Sales[10], format: 'text', minWidth: 16 },
      { header: SHEET_HEADERS.Sales[11], format: 'text', minWidth: 18 },
      { header: SHEET_HEADERS.Sales[12], format: 'text', minWidth: 18 },
    ],
    data.sales.map((s) => [
      s.date,
      s.buyer,
      s.material,
      s.weightKg,
      s.ratePerKg,
      s.total,
      s.received,
      s.balance,
      s.paymentMode,
      s.paymentRef,
      s.proofId,
      s.batchId || '',
      s.rackBox || '',
    ]),
    THEMES.emerald,
    {
      totalRow: [
        'TOTAL',
        `${data.sales.length} bills`,
        '',
        round2(data.sales.reduce((s, r) => s + r.weightKg, 0)),
        '',
        round2(data.sales.reduce((s, r) => s + r.total, 0)),
        round2(data.sales.reduce((s, r) => s + r.received, 0)),
        round2(data.sales.reduce((s, r) => s + r.balance, 0)),
        '',
        '',
        '',
        '',
        '',
      ],
      highlightCell: (val, colIdx) => {
        if (colIdx === 6 && Number(val) > 0) return { textColor: '047857', bold: true };
        if (colIdx === 7 && Number(val) > 0) return { textColor: 'C2410C', bold: true };
        return null;
      },
    }
  );

  // Available_Stock
  createThemedSheet(
    wb,
    'Available_Stock',
    `${data.settings.firmName} — Available Stock Batches (Rack / Box)`,
    subtitle,
    [
      { header: SHEET_HEADERS.Available_Stock[0], format: 'text', minWidth: 18 },
      { header: SHEET_HEADERS.Available_Stock[1], format: 'date', minWidth: 13 },
      { header: SHEET_HEADERS.Available_Stock[2], format: 'text', minWidth: 18 },
      { header: SHEET_HEADERS.Available_Stock[3], format: 'text', minWidth: 18 },
      { header: SHEET_HEADERS.Available_Stock[4], format: 'kg', minWidth: 14 },
      { header: SHEET_HEADERS.Available_Stock[5], format: 'kg', minWidth: 14 },
      { header: SHEET_HEADERS.Available_Stock[6], format: 'kg', minWidth: 14 },
      { header: SHEET_HEADERS.Available_Stock[7], format: 'inr', minWidth: 14 },
      { header: SHEET_HEADERS.Available_Stock[8], format: 'inr', minWidth: 16 },
      { header: SHEET_HEADERS.Available_Stock[9], format: 'center', minWidth: 13 },
      { header: SHEET_HEADERS.Available_Stock[10], format: 'text', minWidth: 18 },
      { header: SHEET_HEADERS.Available_Stock[11], format: 'center', minWidth: 14 },
    ],
    data.stockBatches.map((b) => [
      b.batchId,
      b.date,
      b.material,
      b.rackBox,
      b.initialKg,
      b.consumedKg,
      b.remainingKg,
      b.ratePerKg,
      b.stockValue,
      b.sourceType,
      b.gatePassNo,
      b.status,
    ]),
    THEMES.amber,
    {
      totalRow: [
        'TOTAL',
        `${data.stockBatches.length} batches`,
        '',
        '',
        round2(data.stockBatches.reduce((s, b) => s + b.initialKg, 0)),
        round2(data.stockBatches.reduce((s, b) => s + b.consumedKg, 0)),
        round2(data.stockBatches.reduce((s, b) => s + b.remainingKg, 0)),
        '',
        round2(data.stockBatches.reduce((s, b) => s + b.stockValue, 0)),
        '',
        '',
        '',
      ],
      highlightCell: (val, colIdx) => {
        if (colIdx === 11) {
          const s = String(val);
          if (s === 'Available') return { fill: 'ECFDF5', textColor: '047857', bold: true };
          if (s === 'Low Stock') return { fill: 'FEF3C7', textColor: 'B45309', bold: true };
          if (s === 'Depleted') return { fill: 'FFF1F2', textColor: 'BE123C', bold: true };
        }
        return null;
      },
    }
  );

  // Gate_Log
  createThemedSheet(
    wb,
    'Gate_Log',
    `${data.settings.firmName} — Gate In / Out Weighbridge Log`,
    subtitle,
    [
      { header: SHEET_HEADERS.Gate_Log[0], format: 'date', minWidth: 13 },
      { header: SHEET_HEADERS.Gate_Log[1], format: 'center', minWidth: 10 },
      { header: SHEET_HEADERS.Gate_Log[2], format: 'center', minWidth: 12 },
      { header: SHEET_HEADERS.Gate_Log[3], format: 'text', minWidth: 18 },
      { header: SHEET_HEADERS.Gate_Log[4], format: 'center', minWidth: 15 },
      { header: SHEET_HEADERS.Gate_Log[5], format: 'text', minWidth: 16 },
      { header: SHEET_HEADERS.Gate_Log[6], format: 'text', minWidth: 20 },
      { header: SHEET_HEADERS.Gate_Log[7], format: 'text', minWidth: 18 },
      { header: SHEET_HEADERS.Gate_Log[8], format: 'kg', minWidth: 14 },
      { header: SHEET_HEADERS.Gate_Log[9], format: 'kg', minWidth: 14 },
      { header: SHEET_HEADERS.Gate_Log[10], format: 'kg', minWidth: 14 },
      { header: SHEET_HEADERS.Gate_Log[11], format: 'text', minWidth: 18 },
      { header: SHEET_HEADERS.Gate_Log[12], format: 'text', minWidth: 18 },
      { header: SHEET_HEADERS.Gate_Log[13], format: 'text', minWidth: 16 },
      { header: SHEET_HEADERS.Gate_Log[14], format: 'text', minWidth: 24 },
    ],
    data.gateLogs.map((g) => [
      g.date,
      g.time,
      g.direction,
      g.gatePassNo,
      g.vehicleNo,
      g.driverName,
      g.partyName,
      g.material,
      g.grossKg,
      g.tareKg,
      g.netScaleKg,
      g.rackBox,
      g.batchId,
      g.photoId,
      g.notes,
    ]),
    THEMES.teal,
    {
      totalRow: [
        'TOTAL',
        '',
        `${data.gateLogs.length} passes`,
        '',
        '',
        '',
        '',
        '',
        round2(data.gateLogs.reduce((s, g) => s + g.grossKg, 0)),
        round2(data.gateLogs.reduce((s, g) => s + g.tareKg, 0)),
        round2(data.gateLogs.reduce((s, g) => s + g.netScaleKg, 0)),
        '',
        '',
        '',
        '',
      ],
    }
  );

  // Recovery
  createThemedSheet(
    wb,
    'Recovery',
    `${data.settings.firmName} — Copper Recovery & Furnace Log`,
    subtitle,
    [
      { header: SHEET_HEADERS.Recovery[0], format: 'date', minWidth: 13 },
      { header: SHEET_HEADERS.Recovery[1], format: 'text', minWidth: 22 },
      { header: SHEET_HEADERS.Recovery[2], format: 'kg', minWidth: 15 },
      { header: SHEET_HEADERS.Recovery[3], format: 'kg', minWidth: 16 },
      { header: SHEET_HEADERS.Recovery[4], format: 'pct', minWidth: 15 },
      { header: SHEET_HEADERS.Recovery[5], format: 'inr', minWidth: 16 },
      { header: SHEET_HEADERS.Recovery[6], format: 'text', minWidth: 28 },
    ],
    data.recovery.map((r) => [
      r.date,
      r.inputMaterial,
      r.inputKg,
      r.copperOutputKg,
      r.recoveryPercent,
      r.recoveryCost,
      r.notes,
    ]),
    THEMES.copper,
    {
      totalRow: [
        'TOTAL',
        `${data.recovery.length} batches`,
        round2(data.recovery.reduce((s, r) => s + r.inputKg, 0)),
        round2(data.recovery.reduce((s, r) => s + r.copperOutputKg, 0)),
        round2(metrics.averageRecoveryPercent),
        round2(data.recovery.reduce((s, r) => s + r.recoveryCost, 0)),
        `Target: ${data.settings.targetRecoveryPercent}%`,
      ],
    }
  );

  // Parties
  createThemedSheet(
    wb,
    'Parties',
    `${data.settings.firmName} — Suppliers & Buyers Directory`,
    subtitle,
    [
      { header: SHEET_HEADERS.Parties[0], format: 'text', minWidth: 24 },
      { header: SHEET_HEADERS.Parties[1], format: 'center', minWidth: 13 },
      { header: SHEET_HEADERS.Parties[2], format: 'center', minWidth: 16 },
      { header: SHEET_HEADERS.Parties[3], format: 'text', minWidth: 28 },
      { header: SHEET_HEADERS.Parties[4], format: 'inr', minWidth: 16 },
      { header: SHEET_HEADERS.Parties[5], format: 'inr', minWidth: 16 },
    ],
    data.parties.map((p) => [
      p.name,
      p.type,
      p.phone,
      p.address,
      p.creditLimit,
      p.sheetBalance,
    ]),
    THEMES.indigo
  );

  // Payments
  createThemedSheet(
    wb,
    'Payments',
    `${data.settings.firmName} — Payment & Proof Register`,
    subtitle,
    [
      { header: SHEET_HEADERS.Payments[0], format: 'date', minWidth: 13 },
      { header: SHEET_HEADERS.Payments[1], format: 'center', minWidth: 13 },
      { header: SHEET_HEADERS.Payments[2], format: 'center', minWidth: 13 },
      { header: SHEET_HEADERS.Payments[3], format: 'text', minWidth: 22 },
      { header: SHEET_HEADERS.Payments[4], format: 'inr', minWidth: 16 },
      { header: SHEET_HEADERS.Payments[5], format: 'center', minWidth: 15 },
      { header: SHEET_HEADERS.Payments[6], format: 'text', minWidth: 18 },
      { header: SHEET_HEADERS.Payments[7], format: 'center', minWidth: 15 },
      { header: SHEET_HEADERS.Payments[8], format: 'text', minWidth: 18 },
      { header: SHEET_HEADERS.Payments[9], format: 'text', minWidth: 26 },
    ],
    data.payments.map((pay) => [
      pay.date,
      pay.direction,
      pay.linkedType,
      pay.partyName,
      pay.amount,
      pay.paymentMode,
      pay.referenceNo,
      pay.proofType,
      pay.proofId,
      pay.notes,
    ]),
    THEMES.emerald,
    {
      totalRow: [
        'TOTAL',
        `${data.payments.length} txns`,
        '',
        '',
        round2(data.payments.reduce((s, p) => s + p.amount, 0)),
        '',
        '',
        '',
        '',
        '',
      ],
      highlightCell: (val, colIdx) => {
        if (colIdx === 1) {
          if (String(val) === 'Received') return { fill: 'ECFDF5', textColor: '047857', bold: true };
          if (String(val) === 'Paid') return { fill: 'FFF1F2', textColor: 'BE123C', bold: true };
        }
        return null;
      },
    }
  );

  // Expenses
  createThemedSheet(
    wb,
    'Expenses',
    `${data.settings.firmName} — Operating Expenses Register`,
    subtitle,
    [
      { header: SHEET_HEADERS.Expenses[0], format: 'date', minWidth: 13 },
      { header: SHEET_HEADERS.Expenses[1], format: 'text', minWidth: 20 },
      { header: SHEET_HEADERS.Expenses[2], format: 'inr', minWidth: 16 },
      { header: SHEET_HEADERS.Expenses[3], format: 'text', minWidth: 30 },
      { header: SHEET_HEADERS.Expenses[4], format: 'center', minWidth: 15 },
      { header: SHEET_HEADERS.Expenses[5], format: 'text', minWidth: 16 },
      { header: SHEET_HEADERS.Expenses[6], format: 'text', minWidth: 18 },
    ],
    data.expenses.map((e) => [
      e.date,
      e.category,
      e.amount,
      e.notes,
      e.paymentMode,
      e.paymentRef,
      e.proofId,
    ]),
    THEMES.rose,
    {
      totalRow: [
        'TOTAL',
        `${data.expenses.length} entries`,
        round2(data.expenses.reduce((s, e) => s + e.amount, 0)),
        '',
        '',
        '',
        '',
      ],
    }
  );

  // Employees
  createThemedSheet(
    wb,
    'Employees',
    `${data.settings.firmName} — Staff & Salary Structure`,
    subtitle,
    [
      { header: SHEET_HEADERS.Employees[0], format: 'text', minWidth: 15 },
      { header: SHEET_HEADERS.Employees[1], format: 'text', minWidth: 20 },
      { header: SHEET_HEADERS.Employees[2], format: 'text', minWidth: 18 },
      { header: SHEET_HEADERS.Employees[3], format: 'text', minWidth: 18 },
      { header: SHEET_HEADERS.Employees[4], format: 'center', minWidth: 14 },
      { header: SHEET_HEADERS.Employees[5], format: 'date', minWidth: 13 },
      { header: SHEET_HEADERS.Employees[6], format: 'center', minWidth: 16 },
      { header: SHEET_HEADERS.Employees[7], format: 'inr', minWidth: 14 },
      { header: SHEET_HEADERS.Employees[8], format: 'inr', minWidth: 14 },
      { header: SHEET_HEADERS.Employees[9], format: 'inr', minWidth: 15 },
      { header: SHEET_HEADERS.Employees[10], format: 'inr', minWidth: 14 },
      { header: SHEET_HEADERS.Employees[11], format: 'inr', minWidth: 14 },
      { header: SHEET_HEADERS.Employees[12], format: 'inr', minWidth: 15 },
      { header: SHEET_HEADERS.Employees[13], format: 'text', minWidth: 20 },
      { header: SHEET_HEADERS.Employees[14], format: 'center', minWidth: 12 },
    ],
    data.employees.map((emp) => [
      emp.employeeId,
      emp.name,
      emp.role,
      emp.department,
      emp.phone,
      emp.joiningDate,
      emp.payType,
      emp.basicRate,
      emp.hraAllowance,
      emp.foodTravelAllowance,
      emp.overtimeRatePerHr,
      emp.pfEsiDeduction,
      emp.advanceBalance,
      emp.bankOrUpi,
      emp.status,
    ]),
    THEMES.indigo
  );

  // Salary_Ledger
  createThemedSheet(
    wb,
    'Salary_Ledger',
    `${data.settings.firmName} — Staff Salary & Advance Payouts`,
    subtitle,
    [
      { header: SHEET_HEADERS.Salary_Ledger[0], format: 'date', minWidth: 13 },
      { header: SHEET_HEADERS.Salary_Ledger[1], format: 'center', minWidth: 12 },
      { header: SHEET_HEADERS.Salary_Ledger[2], format: 'center', minWidth: 14 },
      { header: SHEET_HEADERS.Salary_Ledger[3], format: 'text', minWidth: 14 },
      { header: SHEET_HEADERS.Salary_Ledger[4], format: 'text', minWidth: 20 },
      { header: SHEET_HEADERS.Salary_Ledger[5], format: 'text', minWidth: 16 },
      { header: SHEET_HEADERS.Salary_Ledger[6], format: 'center', minWidth: 14 },
      { header: SHEET_HEADERS.Salary_Ledger[7], format: 'int', minWidth: 12 },
      { header: SHEET_HEADERS.Salary_Ledger[8], format: 'int', minWidth: 12 },
      { header: SHEET_HEADERS.Salary_Ledger[9], format: 'int', minWidth: 12 },
      { header: SHEET_HEADERS.Salary_Ledger[10], format: 'inr', minWidth: 15 },
      { header: SHEET_HEADERS.Salary_Ledger[11], format: 'inr', minWidth: 13 },
      { header: SHEET_HEADERS.Salary_Ledger[12], format: 'inr', minWidth: 14 },
      { header: SHEET_HEADERS.Salary_Ledger[13], format: 'inr', minWidth: 14 },
      { header: SHEET_HEADERS.Salary_Ledger[14], format: 'inr', minWidth: 15 },
      { header: SHEET_HEADERS.Salary_Ledger[15], format: 'inr', minWidth: 15 },
      { header: SHEET_HEADERS.Salary_Ledger[16], format: 'center', minWidth: 14 },
      { header: SHEET_HEADERS.Salary_Ledger[17], format: 'text', minWidth: 16 },
      { header: SHEET_HEADERS.Salary_Ledger[18], format: 'text', minWidth: 16 },
      { header: SHEET_HEADERS.Salary_Ledger[19], format: 'text', minWidth: 24 },
    ],
    data.salaryLedger.map((sal) => [
      sal.date,
      sal.salaryMonth,
      sal.entryType,
      sal.employeeId,
      sal.employeeName,
      sal.role,
      sal.payType,
      sal.unitsWorked,
      sal.workingDays,
      sal.overtimeHours,
      sal.grossEarned,
      sal.bonus,
      sal.advanceDeducted,
      sal.otherDeduction,
      sal.netPayable,
      sal.paidAmount,
      sal.paymentMode,
      sal.paymentRef,
      sal.proofId,
      sal.notes,
    ]),
    THEMES.indigo,
    {
      totalRow: [
        'TOTAL',
        '',
        `${data.salaryLedger.length} entries`,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        round2(data.salaryLedger.reduce((s, r) => s + r.grossEarned, 0)),
        round2(data.salaryLedger.reduce((s, r) => s + r.bonus, 0)),
        round2(data.salaryLedger.reduce((s, r) => s + r.advanceDeducted, 0)),
        round2(data.salaryLedger.reduce((s, r) => s + r.otherDeduction, 0)),
        round2(data.salaryLedger.reduce((s, r) => s + r.netPayable, 0)),
        round2(data.salaryLedger.reduce((s, r) => s + r.paidAmount, 0)),
        '',
        '',
        '',
        '',
      ],
    }
  );

  // Capital_Investment
  createThemedSheet(
    wb,
    'Capital_Investment',
    `${data.settings.firmName} — Capital Investment & Drawings Register`,
    subtitle,
    [
      { header: SHEET_HEADERS.Capital_Investment[0], format: 'date', minWidth: 13 },
      { header: SHEET_HEADERS.Capital_Investment[1], format: 'center', minWidth: 24 },
      { header: SHEET_HEADERS.Capital_Investment[2], format: 'text', minWidth: 24 },
      { header: SHEET_HEADERS.Capital_Investment[3], format: 'inr', minWidth: 18 },
      { header: SHEET_HEADERS.Capital_Investment[4], format: 'center', minWidth: 15 },
      { header: SHEET_HEADERS.Capital_Investment[5], format: 'text', minWidth: 18 },
      { header: SHEET_HEADERS.Capital_Investment[6], format: 'text', minWidth: 30 },
    ],
    data.capitalEntries.map((cap) => [
      cap.date,
      cap.entryType,
      cap.investorOrSource,
      cap.amount,
      cap.paymentMode,
      cap.paymentRef,
      cap.notes,
    ]),
    THEMES.cobalt,
    {
      totalRow: [
        'NET CAPITAL',
        `${data.capitalEntries.length} entries`,
        'Inflows minus Outflows',
        capitalTurnover.netCapitalInvested,
        '',
        '',
        '',
      ],
      highlightCell: (_val, colIdx, row) => {
        if (colIdx === 1 || colIdx === 3) {
          const type = String(row[1]) as AllSheetData['capitalEntries'][number]['entryType'];
          if (isCapitalInflow(type)) return { textColor: '047857', bold: true };
          return { textColor: 'BE123C', bold: true };
        }
        return null;
      },
    }
  );

  // Settings
  createThemedSheet(
    wb,
    'Settings',
    `${data.settings.firmName} — Firm Configuration & Targets`,
    subtitle,
    [
      { header: SHEET_HEADERS.Settings[0], format: 'text', minWidth: 28 },
      { header: SHEET_HEADERS.Settings[1], format: 'text', minWidth: 36 },
    ],
    data.settingRows.map((row) => [row.key, row.value]),
    THEMES.slate
  );

  const rawBuffer = await wb.xlsx.writeBuffer();
  const buffer =
    rawBuffer instanceof ArrayBuffer
      ? rawBuffer
      : new Uint8Array(rawBuffer as ArrayLike<number>).buffer;
  const fileName = `${filenamePrefix || 'APT_Google_Sheets_Report'}_${today}.xlsx`;
  triggerBrowserXlsxDownload(buffer, fileName);
}

function formatKgText(val: number): string {
  return `${round2(val).toLocaleString('en-IN', { maximumFractionDigits: 2 })} kg`;
}

/**
 * Also supports downloading a live linked Google Sheet directly as .xlsx via Google export URL
 * (or falls back cleanly to opening Google Sheets export if CORS blocks fetch).
 */
export function buildGoogleSheetDownloadUrl(spreadsheetId: string, format: 'xlsx' | 'pdf' = 'xlsx'): string {
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/export?format=${format}`;
}
