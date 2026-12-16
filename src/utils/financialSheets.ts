import { AllSheetData, CapitalEntryType } from '../types';
import { calculateDashboardMetrics } from './calculations';
import { round2 } from './formatters';

export interface SaleMarginRow {
  rowNumber: number;
  date: string;
  buyer: string;
  material: string;
  batchId: string;
  weightKg: number;
  sellRatePerKg: number;
  revenue: number;
  costRatePerKg: number;
  costSource: 'Batch Cost' | 'Avg Cost' | 'Unmapped';
  estimatedCost: number;
  grossProfit: number;
  marginPercent: number;
}

export interface MonthlyFinancialRow {
  monthKey: string; // YYYY-MM
  monthLabel: string;
  salesCount: number;
  soldWeightKg: number;
  salesTurnover: number;
  purchaseSpend: number;
  cogs: number;
  grossProfit: number;
  grossMarginPercent: number;
  recoveryCost: number;
  operatingExpenses: number;
  netProfitLoss: number;
  netMarginPercent: number;
  capitalAdded: number;
  capitalWithdrawn: number;
  netCapitalFlow: number;
  cumulativeNetCapital: number;
  monthlyTurnoverRatio: number;
}

export interface NetProfitLossMarginReport {
  salesTurnover: number;
  cogs: number;
  grossProfit: number;
  grossMarginPercent: number;
  recoveryCost: number;
  staffSalaryCost: number;
  otherOperatingExpenses: number;
  totalOperatingExpenses: number;
  totalIndirectAndProcessingCost: number;
  netProfitLoss: number;
  netMarginPercent: number;
  statusLabel: 'Net Profit' | 'Net Loss' | 'Break-Even';
  purchaseSpend: number;
  closingStockValue: number;
  totalSoldKg: number;
  avgSellRatePerKg: number;
  avgCostRatePerKg: number;
  monthlyRows: MonthlyFinancialRow[];
  saleMarginRows: SaleMarginRow[];
}

export interface CapitalTurnoverReport {
  capitalIntroduced: number;
  additionalWorkingCapital: number;
  partnerLoanIn: number;
  totalCapitalAdded: number;
  drawings: number;
  loanRepayments: number;
  totalCapitalWithdrawn: number;
  netCapitalInvested: number;
  closingStockValue: number;
  totalReceivable: number;
  totalPayable: number;
  operatingCashFlow: number;
  cashBalanceWithCapital: number;
  workingCapitalEmployed: number;
  businessTurnover: number;
  purchaseTurnover: number;
  totalTradeVolume: number;
  soldWeightKg: number;
  purchasedWeightKg: number;
  capitalTurnoverRatio: number;
  tradeVolumeTurnoverRatio: number;
  workingCapitalTurnoverRatio: number;
  roiPercent: number;
  netProfitLoss: number;
  netMarginPercent: number;
  monthlyRows: MonthlyFinancialRow[];
}

export function isCapitalInflow(entryType: CapitalEntryType): boolean {
  return (
    entryType === 'Capital Introduced' ||
    entryType === 'Additional Working Capital' ||
    entryType === 'Partner Loan In'
  );
}

function formatMonthLabel(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey || 'Undated';
  const [y, m] = monthKey.split('-');
  const dt = new Date(Number(y), Number(m) - 1, 1);
  if (Number.isNaN(dt.getTime())) return monthKey;
  return dt.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

function getMonthKey(dateStr: string): string {
  const clean = String(dateStr || '').trim();
  if (/^\d{4}-\d{2}/.test(clean)) return clean.slice(0, 7);
  return 'Undated';
}

export function buildProfitLossAndCapitalReports(data: AllSheetData): {
  profitLoss: NetProfitLossMarginReport;
  capitalTurnover: CapitalTurnoverReport;
} {
  const metrics = calculateDashboardMetrics(data);

  // Material average cost lookup from inventory engine
  const avgCostByMaterial = new Map<string, number>();
  for (const m of metrics.materialStocks) {
    avgCostByMaterial.set(m.material.trim().toLowerCase(), m.avgCostPerKg);
  }

  // Batch lookup by ID
  const batchRateById = new Map<string, number>();
  for (const b of data.stockBatches) {
    if (b.batchId && b.ratePerKg > 0) {
      batchRateById.set(b.batchId.trim().toLowerCase(), b.ratePerKg);
    }
  }

  // Deal-wise sales margin rows
  const saleMarginRows: SaleMarginRow[] = [...data.sales]
    .sort((a, b) => b.date.localeCompare(a.date) || b.rowNumber - a.rowNumber)
    .map((s) => {
      const batchRate = s.batchId ? batchRateById.get(s.batchId.trim().toLowerCase()) : undefined;
      const avgMatRate = avgCostByMaterial.get(s.material.trim().toLowerCase());
      let costRatePerKg = 0;
      let costSource: SaleMarginRow['costSource'] = 'Unmapped';
      if (batchRate && batchRate > 0) {
        costRatePerKg = round2(batchRate);
        costSource = 'Batch Cost';
      } else if (avgMatRate && avgMatRate > 0) {
        costRatePerKg = round2(avgMatRate);
        costSource = 'Avg Cost';
      }
      const estimatedCost = round2(s.weightKg * costRatePerKg);
      const grossProfit = round2(s.total - estimatedCost);
      const marginPercent = s.total > 0 ? round2((grossProfit / s.total) * 100) : 0;
      return {
        rowNumber: s.rowNumber,
        date: s.date,
        buyer: s.buyer,
        material: s.material,
        batchId: s.batchId || '—',
        weightKg: round2(s.weightKg),
        sellRatePerKg: round2(s.ratePerKg),
        revenue: round2(s.total),
        costRatePerKg,
        costSource,
        estimatedCost,
        grossProfit,
        marginPercent,
      };
    });

  // Overall Net Profit / Loss & Margin reconciliation (matches Dashboard metrics 100%)
  const salesTurnover = round2(metrics.totalSales);
  const cogs = round2(metrics.totalCogs);
  const grossProfit = round2(salesTurnover - cogs);
  const grossMarginPercent = salesTurnover > 0 ? round2((grossProfit / salesTurnover) * 100) : 0;
  const recoveryCost = round2(metrics.totalRecoveryCost);

  const staffSalaryCost = round2(
    data.expenses
      .filter((e) => e.category.trim().toLowerCase() === 'staff salary')
      .reduce((sum, e) => sum + e.amount, 0)
  );
  const totalOperatingExpenses = round2(metrics.totalExpenses);
  const otherOperatingExpenses = round2(Math.max(0, totalOperatingExpenses - staffSalaryCost));
  const totalIndirectAndProcessingCost = round2(totalOperatingExpenses + recoveryCost);
  const netProfitLoss = round2(metrics.estimatedProfit);
  const netMarginPercent = round2(metrics.profitMarginPercent);
  const statusLabel: NetProfitLossMarginReport['statusLabel'] =
    netProfitLoss > 0.01 ? 'Net Profit' : netProfitLoss < -0.01 ? 'Net Loss' : 'Break-Even';

  const totalSoldKg = round2(data.sales.reduce((sum, s) => sum + s.weightKg, 0));
  const purchasedWeightKg = round2(data.purchases.reduce((sum, p) => sum + p.weightKg, 0));
  const avgSellRatePerKg = totalSoldKg > 0 ? round2(salesTurnover / totalSoldKg) : 0;
  const avgCostRatePerKg = totalSoldKg > 0 ? round2(cogs / totalSoldKg) : 0;

  // Capital investment breakdown
  let capitalIntroduced = 0;
  let additionalWorkingCapital = 0;
  let partnerLoanIn = 0;
  let drawings = 0;
  let loanRepayments = 0;

  for (const c of data.capitalEntries) {
    if (c.entryType === 'Capital Introduced') capitalIntroduced += c.amount;
    else if (c.entryType === 'Additional Working Capital') additionalWorkingCapital += c.amount;
    else if (c.entryType === 'Partner Loan In') partnerLoanIn += c.amount;
    else if (c.entryType === 'Drawing / Withdrawal') drawings += c.amount;
    else if (c.entryType === 'Loan Repayment') loanRepayments += c.amount;
  }

  capitalIntroduced = round2(capitalIntroduced);
  additionalWorkingCapital = round2(additionalWorkingCapital);
  partnerLoanIn = round2(partnerLoanIn);
  drawings = round2(drawings);
  loanRepayments = round2(loanRepayments);

  const totalCapitalAdded = round2(capitalIntroduced + additionalWorkingCapital + partnerLoanIn);
  const totalCapitalWithdrawn = round2(drawings + loanRepayments);
  const netCapitalInvested = round2(totalCapitalAdded - totalCapitalWithdrawn);

  const closingStockValue = round2(metrics.totalAllStockValue);
  const totalReceivable = round2(metrics.totalReceivable);
  const totalPayable = round2(metrics.totalPayable);
  const operatingCashFlow = round2(metrics.cashPosition);
  const cashBalanceWithCapital = round2(netCapitalInvested + operatingCashFlow);
  const workingCapitalEmployed = round2(closingStockValue + totalReceivable - totalPayable);

  const businessTurnover = salesTurnover;
  const purchaseTurnover = round2(metrics.totalPurchases);
  const totalTradeVolume = round2(businessTurnover + purchaseTurnover);

  const capitalTurnoverRatio =
    netCapitalInvested > 0 ? round2(businessTurnover / netCapitalInvested) : 0;
  const tradeVolumeTurnoverRatio =
    netCapitalInvested > 0 ? round2(totalTradeVolume / netCapitalInvested) : 0;
  const workingCapitalTurnoverRatio =
    workingCapitalEmployed > 0 ? round2(businessTurnover / workingCapitalEmployed) : 0;
  const roiPercent = netCapitalInvested > 0 ? round2((netProfitLoss / netCapitalInvested) * 100) : 0;

  // Monthly breakdown
  interface MonthBucket {
    salesCount: number;
    soldWeightKg: number;
    salesTurnover: number;
    purchaseSpend: number;
    cogs: number;
    recoveryCost: number;
    operatingExpenses: number;
    capitalAdded: number;
    capitalWithdrawn: number;
  }

  const monthMap = new Map<string, MonthBucket>();
  const ensureMonth = (dateStr: string): MonthBucket => {
    const key = getMonthKey(dateStr);
    const existing = monthMap.get(key);
    if (existing) return existing;
    const created: MonthBucket = {
      salesCount: 0,
      soldWeightKg: 0,
      salesTurnover: 0,
      purchaseSpend: 0,
      cogs: 0,
      recoveryCost: 0,
      operatingExpenses: 0,
      capitalAdded: 0,
      capitalWithdrawn: 0,
    };
    monthMap.set(key, created);
    return created;
  };

  for (const row of saleMarginRows) {
    const b = ensureMonth(row.date);
    b.salesCount += 1;
    b.soldWeightKg += row.weightKg;
    b.salesTurnover += row.revenue;
    b.cogs += row.estimatedCost;
  }

  for (const p of data.purchases) {
    const b = ensureMonth(p.date);
    b.purchaseSpend += p.total;
  }

  for (const r of data.recovery) {
    const b = ensureMonth(r.date);
    b.recoveryCost += r.recoveryCost;
  }

  for (const e of data.expenses) {
    const b = ensureMonth(e.date);
    b.operatingExpenses += e.amount;
  }

  for (const c of data.capitalEntries) {
    const b = ensureMonth(c.date);
    if (isCapitalInflow(c.entryType)) b.capitalAdded += c.amount;
    else b.capitalWithdrawn += c.amount;
  }

  const sortedMonthKeysAsc = Array.from(monthMap.keys()).sort((a, b) => {
    if (a === 'Undated') return 1;
    if (b === 'Undated') return -1;
    return a.localeCompare(b);
  });

  let runningNetCapital = 0;
  const monthlyRowsAsc: MonthlyFinancialRow[] = sortedMonthKeysAsc.map((monthKey) => {
    const b = monthMap.get(monthKey)!;
    const mSales = round2(b.salesTurnover);
    const mPurchase = round2(b.purchaseSpend);
    const mCogs = round2(b.cogs);
    const mGross = round2(mSales - mCogs);
    const mGrossMargin = mSales > 0 ? round2((mGross / mSales) * 100) : 0;
    const mRec = round2(b.recoveryCost);
    const mExp = round2(b.operatingExpenses);
    const mNet = round2(mGross - mRec - mExp);
    const mNetMargin = mSales > 0 ? round2((mNet / mSales) * 100) : 0;
    const mCapIn = round2(b.capitalAdded);
    const mCapOut = round2(b.capitalWithdrawn);
    const mCapNet = round2(mCapIn - mCapOut);
    runningNetCapital = round2(runningNetCapital + mCapNet);
    const mTurnoverRatio =
      runningNetCapital > 0 ? round2(mSales / runningNetCapital) : 0;

    return {
      monthKey,
      monthLabel: formatMonthLabel(monthKey),
      salesCount: b.salesCount,
      soldWeightKg: round2(b.soldWeightKg),
      salesTurnover: mSales,
      purchaseSpend: mPurchase,
      cogs: mCogs,
      grossProfit: mGross,
      grossMarginPercent: mGrossMargin,
      recoveryCost: mRec,
      operatingExpenses: mExp,
      netProfitLoss: mNet,
      netMarginPercent: mNetMargin,
      capitalAdded: mCapIn,
      capitalWithdrawn: mCapOut,
      netCapitalFlow: mCapNet,
      cumulativeNetCapital: runningNetCapital,
      monthlyTurnoverRatio: mTurnoverRatio,
    };
  });

  const monthlyRows = [...monthlyRowsAsc].reverse();

  return {
    profitLoss: {
      salesTurnover,
      cogs,
      grossProfit,
      grossMarginPercent,
      recoveryCost,
      staffSalaryCost,
      otherOperatingExpenses,
      totalOperatingExpenses,
      totalIndirectAndProcessingCost,
      netProfitLoss,
      netMarginPercent,
      statusLabel,
      purchaseSpend: purchaseTurnover,
      closingStockValue,
      totalSoldKg,
      avgSellRatePerKg,
      avgCostRatePerKg,
      monthlyRows,
      saleMarginRows,
    },
    capitalTurnover: {
      capitalIntroduced,
      additionalWorkingCapital,
      partnerLoanIn,
      totalCapitalAdded,
      drawings,
      loanRepayments,
      totalCapitalWithdrawn,
      netCapitalInvested,
      closingStockValue,
      totalReceivable,
      totalPayable,
      operatingCashFlow,
      cashBalanceWithCapital,
      workingCapitalEmployed,
      businessTurnover,
      purchaseTurnover,
      totalTradeVolume,
      soldWeightKg: totalSoldKg,
      purchasedWeightKg,
      capitalTurnoverRatio,
      tradeVolumeTurnoverRatio,
      workingCapitalTurnoverRatio,
      roiPercent,
      netProfitLoss,
      netMarginPercent,
      monthlyRows,
    },
  };
}
