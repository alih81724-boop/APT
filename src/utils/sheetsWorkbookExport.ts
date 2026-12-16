import * as XLSX from 'xlsx';
import { SHEET_HEADERS } from '../data/seedData';
import { AllSheetData } from '../types';
import { calculateDashboardMetrics } from './calculations';
import { buildProfitLossAndCapitalReports, isCapitalInflow } from './financialSheets';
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
  const { profitLoss, capitalTurnover } = buildProfitLossAndCapitalReports(data);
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
    ['Total Sales Turnover (INR)', round2(metrics.totalSales)],
    ['Cost of Goods Sold - COGS (INR)', round2(profitLoss.cogs)],
    ['Gross Profit (INR)', round2(profitLoss.grossProfit)],
    ['Gross Profit Margin (%)', round2(profitLoss.grossMarginPercent)],
    ['Total Purchases Cost (INR)', round2(metrics.totalPurchases)],
    ['Total Operating Expenses (INR)', round2(metrics.totalExpenses)],
    ['Total Recovery Cost (INR)', round2(metrics.totalRecoveryCost)],
    ['Net Profit / Loss (INR)', round2(profitLoss.netProfitLoss)],
    ['Net Profit / Loss Margin (%)', round2(profitLoss.netMarginPercent)],
    ['Net Capital Invested (INR)', round2(capitalTurnover.netCapitalInvested)],
    ['Capital Turnover Ratio (x)', round2(capitalTurnover.capitalTurnoverRatio)],
    ['Return on Capital - ROI (%)', round2(capitalTurnover.roiPercent)],
    ['Live Operating Cash Position (INR)', round2(metrics.cashPosition)],
    ['Total Receivable from Buyers (INR)', round2(metrics.totalReceivable)],
    ['Total Payable to Suppliers (INR)', round2(metrics.totalPayable)],
    ['Average Copper Recovery (%)', round2(metrics.averageRecoveryPercent)],
    ['Target Copper Recovery (%)', round2(data.settings.targetRecoveryPercent)],
    ['Total Employees', data.employees.length],
    ['Salary Ledger Entries', data.salaryLedger.length],
    ['Capital Investment Entries', data.capitalEntries.length],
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

  // 3. Net Profit / Loss & Margin Sheet
  const plRows: (string | number)[][] = [
    ['APT — NET PROFIT / LOSS & MARGIN SHEET', '', '', '', '', '', '', '', ''],
    ['Generated Date', today, 'Firm', data.settings.firmName],
    [],
    ['OVERALL P&L & MARGIN STATEMENT', 'Amount (INR)', '% of Sales Turnover', 'Notes'],
    ['1. Total Sales Turnover (Revenue)', profitLoss.salesTurnover, 100, `${profitLoss.totalSoldKg} kg sold @ avg ₹${profitLoss.avgSellRatePerKg}/kg`],
    ['2. Less: Cost of Goods Sold (COGS)', profitLoss.cogs, profitLoss.salesTurnover > 0 ? round2((profitLoss.cogs / profitLoss.salesTurnover) * 100) : 0, `Avg material cost ₹${profitLoss.avgCostRatePerKg}/kg`],
    ['3. Gross Profit & Gross Margin %', profitLoss.grossProfit, profitLoss.grossMarginPercent, 'Sales Turnover minus COGS'],
    ['4. Less: Copper Recovery / Processing Cost', profitLoss.recoveryCost, profitLoss.salesTurnover > 0 ? round2((profitLoss.recoveryCost / profitLoss.salesTurnover) * 100) : 0, 'Smelting, furnace & stripping direct costs'],
    ['5. Less: Staff Salary Expenses', profitLoss.staffSalaryCost, profitLoss.salesTurnover > 0 ? round2((profitLoss.staffSalaryCost / profitLoss.salesTurnover) * 100) : 0, 'Synced worker salary & wages'],
    ['6. Less: Other Operating Expenses', profitLoss.otherOperatingExpenses, profitLoss.salesTurnover > 0 ? round2((profitLoss.otherOperatingExpenses / profitLoss.salesTurnover) * 100) : 0, 'Rent, electricity, freight, maintenance & shop bills'],
    ['7. NET PROFIT / (LOSS) & NET MARGIN %', profitLoss.netProfitLoss, profitLoss.netMarginPercent, profitLoss.statusLabel],
    [],
    ['MONTHLY PROFIT / LOSS & MARGIN BREAKDOWN'],
    [
      'Month',
      'Sales Bills',
      'Sold Qty (kg)',
      'Sales Turnover (INR)',
      'Est. COGS (INR)',
      'Gross Profit (INR)',
      'Gross Margin (%)',
      'Recovery Cost (INR)',
      'Operating Expenses (INR)',
      'Net Profit / Loss (INR)',
      'Net Margin (%)',
    ],
    ...profitLoss.monthlyRows.map((m) => [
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
    [],
    ['DEAL-WISE SALES MARGIN SHEET'],
    [
      'Date',
      'Buyer',
      'Material',
      'Batch ID',
      'Weight (kg)',
      'Sell Rate (INR/kg)',
      'Sale Value (INR)',
      'Cost Rate (INR/kg)',
      'Cost Basis',
      'Est. Cost (INR)',
      'Gross Margin (INR)',
      'Margin (%)',
    ],
    ...profitLoss.saleMarginRows.map((s) => [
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
  ];
  appendSheet(wb, 'Net_Profit_Loss_Margin', plRows);

  // 4. Capital Investment & Turnover Sheet
  const capitalTurnoverRows: (string | number)[][] = [
    ['APT — CAPITAL INVESTMENT & TURNOVER SHEET', '', '', ''],
    ['Generated Date', today, 'Firm', data.settings.firmName],
    [],
    ['CAPITAL STRUCTURE SUMMARY', 'Amount (INR)', 'Notes'],
    ['Capital Introduced (Opening / Owner Equity)', capitalTurnover.capitalIntroduced, 'Initial & equity capital added'],
    ['Additional Working Capital Added', capitalTurnover.additionalWorkingCapital, 'Top-up business funds'],
    ['Partner / Unsecured Loan Inflow', capitalTurnover.partnerLoanIn, 'Short/long term loan into business'],
    ['Total Capital Inflows', capitalTurnover.totalCapitalAdded, 'Total funds injected'],
    ['Less: Drawings / Profit Withdrawals', capitalTurnover.drawings, 'Owner withdrawals'],
    ['Less: Loan Repayments', capitalTurnover.loanRepayments, 'Principal repayments'],
    ['Total Capital Outflows', capitalTurnover.totalCapitalWithdrawn, 'Total funds taken out'],
    ['NET CAPITAL INVESTED IN BUSINESS', capitalTurnover.netCapitalInvested, 'Total Inflows minus Outflows'],
    [],
    ['TURNOVER & RETURN METRICS', 'Value', 'Formula / Meaning'],
    ['Total Sales Turnover (INR)', capitalTurnover.businessTurnover, `${capitalTurnover.soldWeightKg} kg total sales`],
    ['Total Purchase Turnover (INR)', capitalTurnover.purchaseTurnover, `${capitalTurnover.purchasedWeightKg} kg total purchases`],
    ['Total Trade Volume (Sales + Purchases) (INR)', capitalTurnover.totalTradeVolume, 'Combined buy + sell volume'],
    ['Capital Turnover Ratio (x)', capitalTurnover.capitalTurnoverRatio, 'Sales Turnover / Net Capital Invested'],
    ['Trade Volume Turnover Ratio (x)', capitalTurnover.tradeVolumeTurnoverRatio, 'Total Trade Volume / Net Capital Invested'],
    ['Working Capital Employed (INR)', capitalTurnover.workingCapitalEmployed, 'Closing Stock + Buyer Receivables - Supplier Payables'],
    ['Working Capital Turnover Ratio (x)', capitalTurnover.workingCapitalTurnoverRatio, 'Sales Turnover / Working Capital Employed'],
    ['Net Profit / (Loss) (INR)', capitalTurnover.netProfitLoss, `Net Margin ${capitalTurnover.netMarginPercent}%`],
    ['Return on Capital Invested - ROI (%)', capitalTurnover.roiPercent, '(Net Profit / Net Capital Invested) x 100'],
    ['Closing Stock Valuation (INR)', capitalTurnover.closingStockValue, 'Current unsold inventory at cost'],
    ['Pending Buyer Receivables (INR)', capitalTurnover.totalReceivable, 'Yet to collect from buyers'],
    ['Pending Supplier Payables (INR)', capitalTurnover.totalPayable, 'Yet to pay suppliers'],
    ['Cash Balance (with Capital Inflows) (INR)', capitalTurnover.cashBalanceWithCapital, 'Net Capital + Operating Cash Flow'],
    [],
    ['MONTHLY TURNOVER & CAPITAL UTILIZATION'],
    [
      'Month',
      'Capital Added (INR)',
      'Drawings / Repaid (INR)',
      'Cumulative Net Capital (INR)',
      'Sales Turnover (INR)',
      'Purchase Spend (INR)',
      'Monthly Capital Turnover (x)',
      'Net Profit / Loss (INR)',
      'Net Margin (%)',
    ],
    ...capitalTurnover.monthlyRows.map((m) => [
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
    [],
    ['CAPITAL INVESTMENT REGISTER'],
    ['Date', 'Entry Type', 'Flow', 'Investor / Source', 'Amount (INR)', 'Mode', 'Ref No', 'Notes'],
    ...data.capitalEntries.map((c) => [
      c.date,
      c.entryType,
      isCapitalInflow(c.entryType) ? 'Inflow (+)' : 'Outflow (-)',
      c.investorOrSource,
      c.amount,
      c.paymentMode,
      c.paymentRef,
      c.notes,
    ]),
  ];
  appendSheet(wb, 'Capital_Turnover', capitalTurnoverRows);

  // 5. All 12 APT Operational Sheets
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

  appendSheet(wb, 'Capital_Investment', [
    SHEET_HEADERS.Capital_Investment,
    ...data.capitalEntries.map((cap) => [
      cap.date,
      cap.entryType,
      cap.investorOrSource,
      cap.amount,
      cap.paymentMode,
      cap.paymentRef,
      cap.notes,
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
