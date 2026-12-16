import {
  AllSheetData,
  BusinessHealthInsight,
  DashboardMetrics,
  MaterialStockSummary,
  PartyComputedBalance,
  PurchaseRecord,
  SaleRecord,
} from '../types';
import { daysSinceDate, formatINR, formatKg, formatPercent, round2 } from './formatters';

function normKey(val: string): string {
  return val.trim().toLowerCase();
}

function isCopperMaterialName(name: string): boolean {
  const n = normKey(name);
  if (!n) return false;
  if (n.includes('scrap') || n.includes('armature') || n.includes('cable') || n.includes('winding') || n.includes('mix')) {
    return false;
  }
  return (
    n === 'copper' ||
    n === 'pure copper' ||
    n === 'recovered copper' ||
    n === 'copper ingot' ||
    n === 'copper cathode' ||
    n === 'copper rod'
  );
}

export function calculateDashboardMetrics(
  data: AllSheetData,
  fallbackAvgCostByMaterial?: Record<string, number>
): DashboardMetrics {
  const { purchases, sales, recovery, parties, expenses, settings } = data;

  // 1. Track material-level purchases, sales, recovery input, and copper output
  interface MaterialBucket {
    displayName: string;
    purchasedKg: number;
    totalPurchaseCost: number;
    soldKg: number;
    recoveryInputKg: number;
    copperOutputKg: number;
  }

  const buckets = new Map<string, MaterialBucket>();

  const getOrCreate = (rawName: string): MaterialBucket => {
    const clean = rawName.trim() || 'Copper';
    const key = normKey(clean);
    const existing = buckets.get(key);
    if (existing) return existing;
    const created: MaterialBucket = {
      displayName: clean,
      purchasedKg: 0,
      totalPurchaseCost: 0,
      soldKg: 0,
      recoveryInputKg: 0,
      copperOutputKg: 0,
    };
    buckets.set(key, created);
    return created;
  };

  let totalPurchases = 0;
  let totalPaid = 0;
  let totalPayable = 0;

  for (const p of purchases) {
    const b = getOrCreate(p.material);
    b.purchasedKg += p.weightKg;
    b.totalPurchaseCost += p.total;
    totalPurchases += p.total;
    totalPaid += p.paid;
    if (p.balance > 0) totalPayable += p.balance;
  }

  let totalSales = 0;
  let totalReceived = 0;
  let totalReceivable = 0;

  for (const s of sales) {
    const b = getOrCreate(s.material);
    b.soldKg += s.weightKg;
    totalSales += s.total;
    totalReceived += s.received;
    if (s.balance > 0) totalReceivable += s.balance;
  }

  let totalRecoveryInputKg = 0;
  let totalCopperOutputKg = 0;
  let totalRecoveryCost = 0;

  for (const r of recovery) {
    const inputBucket = getOrCreate(r.inputMaterial);
    inputBucket.recoveryInputKg += r.inputKg;
    totalRecoveryInputKg += r.inputKg;
    totalCopperOutputKg += r.copperOutputKg;
    totalRecoveryCost += r.recoveryCost;
  }

  // Add recovered copper output to canonical "Copper" bucket
  if (totalCopperOutputKg > 0) {
    const copperBucket = getOrCreate('Copper');
    copperBucket.copperOutputKg += totalCopperOutputKg;
  }

  // First pass: running average purchase cost per kg per material
  const purchaseAvgCostByKey = new Map<string, number>();
  for (const [key, b] of buckets.entries()) {
    if (b.purchasedKg > 0) {
      purchaseAvgCostByKey.set(key, b.totalPurchaseCost / b.purchasedKg);
    }
  }

  // Implied recovery unit cost for Copper ONLY if Copper has no direct purchases
  let impliedRecoveredCopperCostPerKg = 0;
  if (totalCopperOutputKg > 0) {
    let totalInputCostForRecovery = 0;
    for (const r of recovery) {
      const inputKey = normKey(r.inputMaterial);
      const inputAvg =
        purchaseAvgCostByKey.get(inputKey) || fallbackAvgCostByMaterial?.[inputKey] || 0;
      totalInputCostForRecovery += r.inputKg * inputAvg;
    }
    impliedRecoveredCopperCostPerKg =
      (totalInputCostForRecovery + totalRecoveryCost) / totalCopperOutputKg;
  }

  // Build material stock summaries
  const materialStocks: MaterialStockSummary[] = [];
  let totalCogs = 0;
  let copperStockKg = 0;
  let copperStockValue = 0;
  let totalAllStockKg = 0;
  let totalAllStockValue = 0;

  for (const [key, b] of buckets.entries()) {
    const isCopperBucket = key === 'copper';
    const stockKg = round2(b.purchasedKg - b.soldKg - b.recoveryInputKg + b.copperOutputKg);

    let avgCostPerKg = 0;
    let costSource: 'purchase' | 'recovery' | 'none' = 'none';
    if (b.purchasedKg > 0) {
      avgCostPerKg = round2(b.totalPurchaseCost / b.purchasedKg);
      costSource = 'purchase';
    } else if (isCopperBucket && impliedRecoveredCopperCostPerKg > 0) {
      avgCostPerKg = round2(impliedRecoveredCopperCostPerKg);
      costSource = 'recovery';
    } else if (fallbackAvgCostByMaterial && fallbackAvgCostByMaterial[key] > 0) {
      avgCostPerKg = round2(fallbackAvgCostByMaterial[key]);
      costSource = 'purchase';
    }

    const stockValue = round2(Math.max(0, stockKg) * avgCostPerKg);
    const cogs = round2(b.soldKg * avgCostPerKg);
    totalCogs += cogs;

    totalAllStockKg += stockKg;
    totalAllStockValue += stockValue;

    if (isCopperBucket || isCopperMaterialName(b.displayName)) {
      copperStockKg += stockKg;
      copperStockValue += stockValue;
    }

    materialStocks.push({
      material: b.displayName,
      isCopperOutputBucket: isCopperBucket,
      purchasedKg: round2(b.purchasedKg),
      totalPurchaseCost: round2(b.totalPurchaseCost),
      soldKg: round2(b.soldKg),
      recoveryInputKg: round2(b.recoveryInputKg),
      copperOutputKg: round2(b.copperOutputKg),
      stockKg,
      avgCostPerKg,
      costSource,
      stockValue,
      cogs,
    });
  }

  // Sort: Copper first, then highest stock kg descending
  materialStocks.sort((a, b) => {
    if (a.isCopperOutputBucket && !b.isCopperOutputBucket) return -1;
    if (!a.isCopperOutputBucket && b.isCopperOutputBucket) return 1;
    return b.stockKg - a.stockKg;
  });

  // 2. Expenses, Cash Position, Estimated Profit
  const totalExpenses = round2(expenses.reduce((sum, e) => sum + e.amount, 0));
  const cashPosition = round2(totalReceived - totalPaid - totalExpenses);
  const estimatedProfit = round2(totalSales - totalCogs - totalRecoveryCost - totalExpenses);
  const profitMarginPercent = totalSales > 0 ? round2((estimatedProfit / totalSales) * 100) : 0;

  // 3. Recovery performance vs target
  const hasRecoveryData = totalRecoveryInputKg > 0;
  const averageRecoveryPercent = hasRecoveryData
    ? round2((totalCopperOutputKg / totalRecoveryInputKg) * 100)
    : 0;
  const targetRecoveryPercent = settings.targetRecoveryPercent;
  const isRecoveryOnTarget = averageRecoveryPercent >= targetRecoveryPercent;

  // 4. Overdue entries
  const overdueDays = settings.overdueDays;
  const overdueSales: SaleRecord[] = sales.filter(
    (s) => s.balance > 0 && daysSinceDate(s.date) > overdueDays
  );
  const overduePurchases: PurchaseRecord[] = purchases.filter(
    (p) => p.balance > 0 && daysSinceDate(p.date) > overdueDays
  );

  // 5. Party computed balances
  const payableByParty = new Map<string, { amount: number; count: number; overdue: number }>();
  for (const p of purchases) {
    const k = normKey(p.supplier);
    if (!k) continue;
    const prev = payableByParty.get(k) || { amount: 0, count: 0, overdue: 0 };
    prev.amount += p.balance;
    prev.count += 1;
    if (p.balance > 0 && daysSinceDate(p.date) > overdueDays) prev.overdue += 1;
    payableByParty.set(k, prev);
  }

  const receivableByParty = new Map<string, { amount: number; count: number; overdue: number }>();
  for (const s of sales) {
    const k = normKey(s.buyer);
    if (!k) continue;
    const prev = receivableByParty.get(k) || { amount: 0, count: 0, overdue: 0 };
    prev.amount += s.balance;
    prev.count += 1;
    if (s.balance > 0 && daysSinceDate(s.date) > overdueDays) prev.overdue += 1;
    receivableByParty.set(k, prev);
  }

  const pendingBuyersCount = Array.from(receivableByParty.values()).filter((v) => v.amount > 0).length;
  const pendingSuppliersCount = Array.from(payableByParty.values()).filter((v) => v.amount > 0).length;

  const partyBalances: PartyComputedBalance[] = parties.map((party) => {
    const k = normKey(party.name);
    const payInfo = payableByParty.get(k) || { amount: 0, count: 0, overdue: 0 };
    const recInfo = receivableByParty.get(k) || { amount: 0, count: 0, overdue: 0 };
    const payableBalance = round2(payInfo.amount);
    const receivableBalance = round2(recInfo.amount);
    const netBalance = round2(receivableBalance - payableBalance);

    let displayBalance = 0;
    if (party.type === 'Supplier') {
      displayBalance = payableBalance;
    } else if (party.type === 'Buyer') {
      displayBalance = receivableBalance;
    } else {
      displayBalance = round2(receivableBalance + payableBalance);
    }

    const isOverCreditLimit =
      party.creditLimit > 0 && receivableBalance > party.creditLimit;

    return {
      party,
      payableBalance,
      receivableBalance,
      displayBalance,
      netBalance,
      isOverCreditLimit,
      overdueCount: payInfo.overdue + recInfo.overdue,
      purchaseCount: payInfo.count,
      saleCount: recInfo.count,
    };
  });

  // 6. Plain-language Business Health insights (strictly driven by real sheet data)
  const healthInsights: BusinessHealthInsight[] = [];

  const hasAnyTransactions =
    purchases.length > 0 || sales.length > 0 || recovery.length > 0 || expenses.length > 0;

  if (!hasAnyTransactions) {
    healthInsights.push({
      id: 'getting-started',
      severity: 'info',
      title: 'Ready for your first trade entry',
      categoryLabel: 'Setup',
      detail:
        'Record your first copper purchase, sale, or recovery batch to activate live stock valuation, cash flow tracking, profit analytics, and overdue alerts.',
      actionLabel: 'Add Purchase',
      actionTab: 'purchases',
    });
  } else {
    // Insight 1: Recovery performance vs target
    if (hasRecoveryData) {
      const diff = round2(averageRecoveryPercent - targetRecoveryPercent);
      if (isRecoveryOnTarget) {
        healthInsights.push({
          id: 'recovery-good',
          severity: 'good',
          title: `Recovery yield is ${formatPercent(averageRecoveryPercent)} (+${diff.toFixed(2)}% above target)`,
          categoryLabel: 'Recovery Yield',
          detail: `Recovered ${formatKg(totalCopperOutputKg)} pure copper from ${formatKg(
            totalRecoveryInputKg
          )} scrap input, exceeding your ${targetRecoveryPercent}% benchmark.`,
          actionLabel: 'View Recovery',
          actionTab: 'recovery',
        });
      } else {
        healthInsights.push({
          id: 'recovery-low',
          severity: 'alert',
          title: `Recovery yield is ${formatPercent(averageRecoveryPercent)} (${Math.abs(diff).toFixed(
            2
          )}% below target)`,
          categoryLabel: 'Recovery Yield',
          detail: `Average copper output is under your ${targetRecoveryPercent}% benchmark. Inspect recent scrap quality or furnace loss in Recovery records.`,
          actionLabel: 'Review Recovery',
          actionTab: 'recovery',
        });
      }
    }

    // Insight 2: Overdue buyer receivables
    if (overdueSales.length > 0) {
      const overdueSum = round2(overdueSales.reduce((s, r) => s + r.balance, 0));
      healthInsights.push({
        id: 'overdue-sales',
        severity: 'alert',
        title: `${overdueSales.length} buyer payment${overdueSales.length > 1 ? 's are' : ' is'} overdue (> ${overdueDays} days)`,
        categoryLabel: 'Receivables',
        detail: `${formatINR(overdueSum)} remains pending beyond your ${overdueDays}-day credit window. Follow up with buyers to protect working capital.`,
        actionLabel: 'View Sales',
        actionTab: 'sales',
      });
    } else if (totalReceivable > 0) {
      healthInsights.push({
        id: 'receivables-clean',
        severity: 'good',
        title: `All buyer receivables are within ${overdueDays} days`,
        categoryLabel: 'Receivables',
        detail: `${formatINR(totalReceivable)} pending across ${pendingBuyersCount} buyer${
          pendingBuyersCount === 1 ? '' : 's'
        }, with zero overdue invoices.`,
        actionLabel: 'View Sales',
        actionTab: 'sales',
      });
    }

    // Insight 3: Credit limit breaches
    const overLimitParties = partyBalances.filter((pb) => pb.isOverCreditLimit);
    if (overLimitParties.length > 0) {
      const names = overLimitParties
        .slice(0, 2)
        .map((pb) => pb.party.name)
        .join(', ');
      healthInsights.push({
        id: 'credit-limit',
        severity: 'warning',
        title: `${overLimitParties.length} buyer${overLimitParties.length > 1 ? 's' : ''} exceeded credit limit`,
        categoryLabel: 'Credit Risk',
        detail: `${names}${
          overLimitParties.length > 2 ? ` and ${overLimitParties.length - 2} more` : ''
        } crossed their set credit ceiling. Collect payment before the next dispatch.`,
        actionLabel: 'Review Parties',
        actionTab: 'parties',
      });
    }

    // Insight 4: Cash position
    if (cashPosition < 0) {
      healthInsights.push({
        id: 'cash-negative',
        severity: 'warning',
        title: `Cash outflow exceeds inflow by ${formatINR(Math.abs(cashPosition))}`,
        categoryLabel: 'Cash Flow',
        detail:
          totalReceivable > 0
            ? `You hold ${formatINR(totalReceivable)} in pending buyer receivables and ${formatINR(
                totalAllStockValue
              )} in inventory value.`
            : `Supplier payments and expenses (${formatINR(
                totalPaid + totalExpenses
              )}) currently exceed buyer receipts (${formatINR(totalReceived)}).`,
        actionLabel: 'Open Reports',
        actionTab: 'reports',
      });
    } else if (cashPosition > 0) {
      healthInsights.push({
        id: 'cash-positive',
        severity: 'good',
        title: `Net cash surplus of ${formatINR(cashPosition)}`,
        categoryLabel: 'Cash Flow',
        detail: `Collected ${formatINR(totalReceived)} from buyers after paying ${formatINR(
          totalPaid
        )} to suppliers and ${formatINR(totalExpenses)} in operating expenses.`,
      });
    }

    // Insight 5: Overdue payables to suppliers
    if (overduePurchases.length > 0) {
      const overduePaySum = round2(overduePurchases.reduce((s, r) => s + r.balance, 0));
      healthInsights.push({
        id: 'overdue-purchases',
        severity: 'warning',
        title: `${overduePurchases.length} supplier bill${overduePurchases.length > 1 ? 's' : ''} unpaid > ${overdueDays} days`,
        categoryLabel: 'Payables',
        detail: `${formatINR(overduePaySum)} is still due to suppliers past ${overdueDays} days.`,
        actionLabel: 'View Purchases',
        actionTab: 'purchases',
      });
    }

    // Insight 6: Negative stock alert (data mismatch check)
    const negativeStocks = materialStocks.filter((m) => m.stockKg < -0.01);
    if (negativeStocks.length > 0) {
      healthInsights.push({
        id: 'negative-stock',
        severity: 'warning',
        title: `Stock discrepancy in ${negativeStocks.map((m) => m.material).join(', ')}`,
        categoryLabel: 'Inventory Audit',
        detail:
          'Recorded sales or recovery input weight exceeds recorded purchases and copper output. Verify whether an inbound purchase or recovery batch is missing.',
        actionLabel: 'Inspect Stock',
        actionTab: 'stock',
      });
    }
  }

  return {
    copperStockKg: round2(copperStockKg),
    copperStockValue: round2(copperStockValue),
    totalAllStockKg: round2(totalAllStockKg),
    totalAllStockValue: round2(totalAllStockValue),
    totalReceivable: round2(totalReceivable),
    pendingBuyersCount,
    totalPayable: round2(totalPayable),
    pendingSuppliersCount,
    totalReceived: round2(totalReceived),
    totalPaid: round2(totalPaid),
    totalExpenses,
    cashPosition,
    totalSales: round2(totalSales),
    totalPurchases: round2(totalPurchases),
    totalCogs: round2(totalCogs),
    totalRecoveryCost: round2(totalRecoveryCost),
    estimatedProfit,
    profitMarginPercent,
    totalRecoveryInputKg: round2(totalRecoveryInputKg),
    totalCopperOutputKg: round2(totalCopperOutputKg),
    averageRecoveryPercent,
    targetRecoveryPercent,
    isRecoveryOnTarget,
    hasRecoveryData,
    materialStocks,
    partyBalances,
    overdueSales,
    overduePurchases,
    healthInsights,
  };
}
