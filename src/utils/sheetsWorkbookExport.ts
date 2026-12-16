import * as XLSX from 'xlsx';
import { SHEET_HEADERS } from '../data/seedData';
import { AllSheetData } from '../types';
import { calculateDashboardMetrics } from './calculations';
import { getTodayISO, round2 } from './formatters';
import { DailyLedgerGroup } from './pdfGenerator';

function setAutoColWidths(ws: XLSX.WorkSheet, rows: (string | number)[][]): void {
  const colWidths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, idx) => {
      const len = String(cell ?? '').length;
      colWidths[idx] = Math.min(42, Math.max(colWidths[idx] || 10, len + 3));
    });
  }
  ws['!cols'] = colWidths.map((wch) => ({ wch }));
}

function appendSheet(wb: XLSX.WorkBook, name: string, rows: (string | number)[][]): void {
  const safeName = name.slice(0, 31);
  const ws = XLSX.utils.aoa_to_sheet(rows);
  setAutoColWidths(ws, rows);
  XLSX.utils.book_append_sheet(wb, ws, safeName);
}

/**
 * Exports a complete Google Sheets-compatible multi-tab Excel (.xlsx) workbook
 * containing Executive Summary, Daily Ledger (when available), and all 11 APT tabs.
 */
export function downloadGoogleSheetsWorkbookReport(options: {
  data: AllSheetData;
  dailyLedgerGroups?: DailyLedgerGroup[];
  dateRangeLabel?: string;
  filenamePrefix?: string;
}): void {
  const { data, dailyLedgerGroups, dateRangeLabel, filenamePrefix } = options;
  const metrics = calculateDashboardMetrics(data);
  const today = getTodayISO();

  const wb = XLSX.utils.book_new();

  // 1. Executive Summary Tab
  const summaryRows: (string | number)[][] = [
    ['APT — Arsh Prime Trading · Complete Business & Google Sheets Report'],
    ['Generated Date', today],
    ['Firm Name', data.settings.firmName],
    ['Owner / Admin', data.settings.owner],
    ['Mobile', data.settings.mobile],
    ['Email', data.settings.email],
    ['Report Scope', dateRangeLabel || 'Full Ledger'],
    [],
    ['KEY PERFORMANCE METRIC', 'VALUE'],
    ['Total Available Stock (kg)', round2(metrics.totalAllStockKg)],
    ['Pure Copper Stock (kg)', round2(metrics.copperStockKg)],
    ['Total Stock Valuation (INR)', round2(metrics.totalAllStockValue)],
    ['Total Sales Revenue (INR)', round2(metrics.totalSales)],
    ['Total Purchases Cost (INR)', round2(metrics.totalPurchases)],
    ['Total Operating Expenses (INR)', round2(metrics.totalExpenses)],
    ['Total Recovery Cost (INR)', round2(metrics.totalRecoveryCost)],
    ['Estimated Net Profit (INR)', round2(metrics.estimatedProfit)],
    ['Live Cash Position (INR)', round2(metrics.cashPosition)],
    ['Total Receivable from Buyers (INR)', round2(metrics.totalReceivable)],
    ['Total Payable to Suppliers (INR)', round2(metrics.totalPayable)],
    ['Average Copper Recovery (%)', round2(metrics.averageRecoveryPercent)],
    ['Target Copper Recovery (%)', round2(data.settings.targetRecoveryPercent)],
    ['Total Employees', data.employees.length],
    ['Salary Ledger Entries', data.salaryLedger.length],
  ];
  appendSheet(wb, 'Executive_Summary', summaryRows);

  // 2. Daily Ledger Tab (filtered or derived from all data)
  const ledgerRows: (string | number)[][] = [
    [
      'Date',
      'Type',
      'Party / Category',
      'Description',
      'Bill Amount (INR)',
      'Cash In (INR)',
      'Cash Out (INR)',
      'Balance Due (INR)',
      'Payment Mode',
      'Reference No',
      'Proof ID',
    ],
  ];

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
  }
  appendSheet(wb, 'Daily_Ledger', ledgerRows);

  // 3. All 11 APT Operational Sheets
  appendSheet(wb, 'Purchases', [
    SHEET_HEADERS.Purchases,
    ...data.purchases.map((p) => [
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
  ]);

  appendSheet(wb, 'Sales', [
    SHEET_HEADERS.Sales,
    ...data.sales.map((s) => [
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
  ]);

  appendSheet(wb, 'Available_Stock', [
    SHEET_HEADERS.Available_Stock,
    ...data.stockBatches.map((b) => [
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
  ]);

  appendSheet(wb, 'Gate_Log', [
    SHEET_HEADERS.Gate_Log,
    ...data.gateLogs.map((g) => [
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
  ]);

  appendSheet(wb, 'Recovery', [
    SHEET_HEADERS.Recovery,
    ...data.recovery.map((r) => [
      r.date,
      r.inputMaterial,
      r.inputKg,
      r.copperOutputKg,
      r.recoveryPercent,
      r.recoveryCost,
      r.notes,
    ]),
  ]);

  appendSheet(wb, 'Parties', [
    SHEET_HEADERS.Parties,
    ...data.parties.map((p) => [
      p.name,
      p.type,
      p.phone,
      p.address,
      p.creditLimit,
      p.sheetBalance,
    ]),
  ]);

  appendSheet(wb, 'Payments', [
    SHEET_HEADERS.Payments,
    ...data.payments.map((pay) => [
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
  ]);

  appendSheet(wb, 'Expenses', [
    SHEET_HEADERS.Expenses,
    ...data.expenses.map((e) => [
      e.date,
      e.category,
      e.amount,
      e.notes,
      e.paymentMode,
      e.paymentRef,
      e.proofId,
    ]),
  ]);

  appendSheet(wb, 'Employees', [
    SHEET_HEADERS.Employees,
    ...data.employees.map((emp) => [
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
  ]);

  appendSheet(wb, 'Salary_Ledger', [
    SHEET_HEADERS.Salary_Ledger,
    ...data.salaryLedger.map((sal) => [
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
  ]);

  appendSheet(wb, 'Settings', [
    SHEET_HEADERS.Settings,
    ...data.settingRows.map((row) => [row.key, row.value]),
  ]);

  const fileName = `${filenamePrefix || 'APT_Google_Sheets_Report'}_${today}.xlsx`;
  XLSX.writeFile(wb, fileName);
}

/**
 * Also supports downloading a live linked Google Sheet directly as .xlsx via Google export URL
 * (or falls back cleanly to opening Google Sheets export if CORS blocks fetch).
 */
export function buildGoogleSheetDownloadUrl(spreadsheetId: string, format: 'xlsx' | 'pdf' = 'xlsx'): string {
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/export?format=${format}`;
}
