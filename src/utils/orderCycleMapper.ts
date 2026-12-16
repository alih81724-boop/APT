import {
  GateLogRecord,
  PaymentRecord,
  PurchaseRecord,
  RecoveryRecord,
  SaleRecord,
  StockBatchRecord,
} from '../types';
import { daysSinceDate, round2 } from './formatters';

export type OrderStageStatus = 'completed' | 'partial' | 'pending' | 'skipped' | 'unlinked';

export type OrderStageKey =
  | 'gate_in'
  | 'purchase'
  | 'recovery'
  | 'stock'
  | 'sale'
  | 'gate_out'
  | 'payment';

export interface OrderCycleStage {
  key: OrderStageKey;
  stepNo: number;
  label: string;
  shortLabel: string;
  status: OrderStageStatus;
  primaryText: string;
  secondaryText: string;
  date?: string;
  referenceCode?: string;
  weightKg?: number;
  amount?: number;
  actionLabel?: string;
}

export interface SaleOrderCycleMap {
  sale: SaleRecord;
  orderCode: string;
  batch: StockBatchRecord | null;
  recovery: RecoveryRecord | null;
  upstreamScrapBatch: StockBatchRecord | null;
  purchase: PurchaseRecord | null;
  gateIn: GateLogRecord | null;
  gateOut: GateLogRecord | null;
  buyerSettlements: PaymentRecord[];
  stages: OrderCycleStage[];
  completedStagesCount: number;
  applicableStagesCount: number;
  completionPercent: number;
  isFullyMapped: boolean;
  isGateOutDone: boolean;
  isPaymentSettled: boolean;
  isOverdue: boolean;
  hasUpstreamTrace: boolean;
  gateOutWeightDiffKg: number | null;
  estimatedCostRatePerKg: number;
  estimatedBatchCost: number;
  estimatedGrossProfit: number;
  estimatedMarginPercent: number;
}

function norm(val?: string | null): string {
  return (val || '').trim().toLowerCase();
}

function extractTrailingNumber(code?: string): string {
  if (!code) return '';
  const m = code.trim().match(/(\d+)$/);
  return m ? m[1] : '';
}

function extractBatchIdFromText(text?: string): string {
  if (!text) return '';
  const match = text.match(/APT-[A-Z]+-\d{6}-\d+/i);
  return match ? match[0] : '';
}

function findMatchingRecoveryForBatch(
  batch: StockBatchRecord | null,
  sale: SaleRecord,
  recoveryList: RecoveryRecord[]
): RecoveryRecord | null {
  const batchId = norm(batch?.batchId || sale.batchId);
  const isRecoveryBatch =
    batch?.sourceType === 'Recovery' || batchId.startsWith('apt-r-');

  if (!isRecoveryBatch || recoveryList.length === 0) return null;

  // 1. Exact trailing batch number match in notes (e.g. APT-R-261209-105 <-> "Batch #105")
  const suffixNum = extractTrailingNumber(batch?.batchId || sale.batchId);
  if (suffixNum) {
    const byNote = recoveryList.find((r) => {
      const n = norm(r.notes);
      return (
        n.includes(`#${suffixNum}`) ||
        n.includes(`batch ${suffixNum}`) ||
        n.includes(batchId)
      );
    });
    if (byNote) return byNote;
  }

  // 2. Exact date + copper output weight match with Stock Batch initialKg
  if (batch) {
    const byDateAndOutput = recoveryList.find(
      (r) =>
        r.date === batch.date &&
        Math.abs(r.copperOutputKg - batch.initialKg) <= 0.5
    );
    if (byDateAndOutput) return byDateAndOutput;

    const byOutputOnly = recoveryList.find(
      (r) => Math.abs(r.copperOutputKg - batch.initialKg) <= 0.5
    );
    if (byOutputOnly) return byOutputOnly;

    const byDateOnly = recoveryList.find((r) => r.date === batch.date);
    if (byDateOnly) return byDateOnly;
  }

  // 3. Fallback: latest recovery run on or before sale date
  const priorRuns = recoveryList
    .filter((r) => !sale.date || !r.date || r.date <= sale.date)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return priorRuns[0] || null;
}

function findUpstreamScrapForRecovery(
  recovery: RecoveryRecord,
  stockBatches: StockBatchRecord[],
  purchases: PurchaseRecord[]
): { batch: StockBatchRecord | null; purchase: PurchaseRecord | null } {
  // Check if notes explicitly mention a source batch ID (e.g. "APT-B-...")
  const explicitBatchId = extractBatchIdFromText(recovery.notes);
  if (explicitBatchId) {
    const matchedBatch =
      stockBatches.find((b) => norm(b.batchId) === norm(explicitBatchId)) || null;
    const matchedPurchase =
      purchases.find((p) => norm(p.batchId) === norm(explicitBatchId)) || null;
    if (matchedBatch || matchedPurchase) {
      return { batch: matchedBatch, purchase: matchedPurchase };
    }
  }

  const inputMat = norm(recovery.inputMaterial);

  // Match purchase of the same input scrap material on or before recovery date
  const candidatePurchases = purchases
    .filter(
      (p) =>
        norm(p.material) === inputMat &&
        (!recovery.date || !p.date || p.date <= recovery.date)
    )
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const purchase = candidatePurchases[0] || null;

  let batch: StockBatchRecord | null = null;
  if (purchase?.batchId) {
    batch =
      stockBatches.find((b) => norm(b.batchId) === norm(purchase.batchId)) || null;
  }
  if (!batch) {
    const candidateBatches = stockBatches
      .filter(
        (b) =>
          norm(b.material) === inputMat &&
          b.sourceType !== 'Recovery' &&
          (!recovery.date || !b.date || b.date <= recovery.date)
      )
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    batch = candidateBatches[0] || null;
  }

  return { batch, purchase };
}

function findMatchingGateIn(
  batch: StockBatchRecord | null,
  purchase: PurchaseRecord | null,
  gateLogs: GateLogRecord[]
): GateLogRecord | null {
  const gateIns = gateLogs.filter((g) => g.direction === 'Gate In');
  if (gateIns.length === 0) return null;

  // 1. Direct Gate Pass No link from Available_Stock
  if (batch?.gatePassNo?.trim()) {
    const byPass = gateIns.find(
      (g) => norm(g.gatePassNo) === norm(batch.gatePassNo)
    );
    if (byPass) return byPass;
  }

  // 2. Batch ID match (from stock batch or purchase)
  const targetBatchIds = [batch?.batchId, purchase?.batchId]
    .map((id) => norm(id))
    .filter(Boolean);

  if (targetBatchIds.length > 0) {
    const byBatch = gateIns.find((g) => targetBatchIds.includes(norm(g.batchId)));
    if (byBatch) return byBatch;
  }

  // 3. Supplier + Material + Date/Weight match on Purchase
  if (purchase) {
    const byPurchaseSignature = gateIns.find(
      (g) =>
        norm(g.partyName) === norm(purchase.supplier) &&
        norm(g.material) === norm(purchase.material) &&
        Math.abs(g.netScaleKg - purchase.weightKg) <= 5
    );
    if (byPurchaseSignature) return byPurchaseSignature;
  }

  return null;
}

function findMatchingGateOut(
  sale: SaleRecord,
  gateLogs: GateLogRecord[]
): GateLogRecord | null {
  const gateOuts = gateLogs.filter((g) => g.direction === 'Gate Out');
  if (gateOuts.length === 0) return null;

  const saleBatch = norm(sale.batchId);
  const saleBuyer = norm(sale.buyer);
  const saleMaterial = norm(sale.material);

  // 1. Exact Batch ID + Buyer + Weight match
  if (saleBatch) {
    const exactAll = gateOuts.find(
      (g) =>
        norm(g.batchId) === saleBatch &&
        norm(g.partyName) === saleBuyer &&
        Math.abs(g.netScaleKg - sale.weightKg) <= 1
    );
    if (exactAll) return exactAll;

    // 2. Batch ID + Buyer match (allows highlighting slight weighbridge weight difference)
    const byBatchAndBuyer = gateOuts.find(
      (g) => norm(g.batchId) === saleBatch && norm(g.partyName) === saleBuyer
    );
    if (byBatchAndBuyer) return byBatchAndBuyer;

    // 3. Batch ID + Date >= Sale Date
    const byBatchAndDate = gateOuts.find(
      (g) =>
        norm(g.batchId) === saleBatch &&
        (!sale.date || !g.date || g.date >= sale.date)
    );
    if (byBatchAndDate) return byBatchAndDate;
  }

  // 4. Buyer + Material + Exact/Close Weight + Date >= Sale Date
  const byBuyerAndWeight = gateOuts.find(
    (g) =>
      norm(g.partyName) === saleBuyer &&
      norm(g.material) === saleMaterial &&
      Math.abs(g.netScaleKg - sale.weightKg) <= 2 &&
      (!sale.date || !g.date || g.date >= sale.date)
  );
  if (byBuyerAndWeight) return byBuyerAndWeight;

  return null;
}

export function buildSaleOrderCycleMap(
  sale: SaleRecord,
  context: {
    purchases: PurchaseRecord[];
    recovery: RecoveryRecord[];
    stockBatches: StockBatchRecord[];
    gateLogs: GateLogRecord[];
    payments: PaymentRecord[];
    overdueDays: number;
  }
): SaleOrderCycleMap {
  const { purchases, recovery, stockBatches, gateLogs, payments, overdueDays } =
    context;

  const orderCode = `ORD-S${String(sale.rowNumber).padStart(3, '0')}`;
  const saleBatchKey = norm(sale.batchId);

  // Stage 4: Direct Stock Batch consumed by this sale
  const batch = saleBatchKey
    ? stockBatches.find((b) => norm(b.batchId) === saleBatchKey) || null
    : null;

  // Stage 3: Recovery run (if sold batch came from Recovery)
  const matchedRecovery = findMatchingRecoveryForBatch(batch, sale, recovery);

  // Stage 2: Purchase (direct purchase of sold batch, or upstream scrap purchase fed into Recovery)
  let purchase: PurchaseRecord | null = null;
  let upstreamScrapBatch: StockBatchRecord | null = null;

  if (matchedRecovery) {
    const upstream = findUpstreamScrapForRecovery(
      matchedRecovery,
      stockBatches,
      purchases
    );
    upstreamScrapBatch = upstream.batch;
    purchase = upstream.purchase;
  } else if (saleBatchKey) {
    purchase = purchases.find((p) => norm(p.batchId) === saleBatchKey) || null;
  }

  // Stage 1: Gate In (for direct batch or upstream scrap batch)
  const gateInSourceBatch = upstreamScrapBatch || batch;
  const gateIn = findMatchingGateIn(gateInSourceBatch, purchase, gateLogs);

  // Stage 6: Gate Out
  const gateOut = findMatchingGateOut(sale, gateLogs);

  // Stage 7: Buyer settlements in Payments tab matching this buyer on/after sale date
  const buyerSettlements = payments
    .filter(
      (p) =>
        p.direction === 'Received' &&
        norm(p.partyName) === norm(sale.buyer) &&
        (!sale.date || !p.date || p.date >= sale.date)
    )
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const isGateOutDone = Boolean(gateOut);
  const isPaymentSettled = sale.balance <= 0.01;
  const isOverdue = sale.balance > 0.01 && daysSinceDate(sale.date) > overdueDays;

  // Cost & Margin Estimation
  let estimatedCostRatePerKg = 0;
  if (batch && batch.ratePerKg > 0) {
    estimatedCostRatePerKg = batch.ratePerKg;
  } else if (purchase && purchase.ratePerKg > 0) {
    if (matchedRecovery && matchedRecovery.copperOutputKg > 0) {
      const scrapInputCost = matchedRecovery.inputKg * purchase.ratePerKg;
      estimatedCostRatePerKg = round2(
        (scrapInputCost + matchedRecovery.recoveryCost) /
          matchedRecovery.copperOutputKg
      );
    } else {
      estimatedCostRatePerKg = purchase.ratePerKg;
    }
  }

  const estimatedBatchCost =
    estimatedCostRatePerKg > 0
      ? round2(sale.weightKg * estimatedCostRatePerKg)
      : 0;
  const estimatedGrossProfit =
    estimatedBatchCost > 0 ? round2(sale.total - estimatedBatchCost) : 0;
  const estimatedMarginPercent =
    estimatedBatchCost > 0 && sale.total > 0
      ? round2((estimatedGrossProfit / sale.total) * 100)
      : 0;

  const gateOutWeightDiffKg = gateOut
    ? round2(gateOut.netScaleKg - sale.weightKg)
    : null;

  // Build 7 ordered stages
  const recoveryApplicable = Boolean(
    matchedRecovery ||
      batch?.sourceType === 'Recovery' ||
      saleBatchKey.startsWith('apt-r-')
  );

  const stages: OrderCycleStage[] = [
    {
      key: 'gate_in',
      stepNo: 1,
      label: 'Gate In Weighbridge',
      shortLabel: 'Gate In',
      status: gateIn ? 'completed' : 'unlinked',
      primaryText: gateIn
        ? `${gateIn.gatePassNo} · ${gateIn.vehicleNo || 'Scale Verified'}`
        : 'No inbound gate pass linked',
      secondaryText: gateIn
        ? `${gateIn.netScaleKg.toFixed(1)} kg net · ${gateIn.partyName}`
        : purchase
          ? 'Purchased directly without Gate_Log pass'
          : 'Link Gate In pass via Batch ID',
      date: gateIn?.date,
      referenceCode: gateIn?.gatePassNo,
      weightKg: gateIn?.netScaleKg,
      actionLabel: gateIn ? 'View Gate Log' : 'Open Gate In',
    },
    {
      key: 'purchase',
      stepNo: 2,
      label: 'Raw Material Purchase',
      shortLabel: 'Purchase',
      status: purchase ? 'completed' : 'unlinked',
      primaryText: purchase
        ? `${purchase.supplier} · ${purchase.material}`
        : 'Source purchase not linked',
      secondaryText: purchase
        ? `${purchase.weightKg.toFixed(1)} kg @ ₹${purchase.ratePerKg}/kg`
        : 'Opening or unlinked stock batch',
      date: purchase?.date,
      referenceCode: purchase?.batchId,
      weightKg: purchase?.weightKg,
      amount: purchase?.total,
      actionLabel: 'Open Purchases',
    },
    {
      key: 'recovery',
      stepNo: 3,
      label: 'Copper Recovery',
      shortLabel: 'Recovery',
      status: matchedRecovery
        ? 'completed'
        : recoveryApplicable
          ? 'unlinked'
          : 'skipped',
      primaryText: matchedRecovery
        ? `${matchedRecovery.inputMaterial} → ${matchedRecovery.copperOutputKg.toFixed(1)} kg Cu`
        : recoveryApplicable
          ? 'Recovery batch record not matched'
          : 'Direct Sale (No Smelting)',
      secondaryText: matchedRecovery
        ? `Yield ${matchedRecovery.recoveryPercent.toFixed(1)}% · Input ${matchedRecovery.inputKg.toFixed(1)} kg`
        : recoveryApplicable
          ? 'Check Recovery tab for source run'
          : 'Purchased stock dispatched directly',
      date: matchedRecovery?.date,
      weightKg: matchedRecovery?.copperOutputKg,
      amount: matchedRecovery?.recoveryCost,
      actionLabel: 'Open Recovery',
    },
    {
      key: 'stock',
      stepNo: 4,
      label: 'Stock Batch & Rack',
      shortLabel: 'Stock Rack',
      status: batch ? 'completed' : sale.batchId ? 'partial' : 'unlinked',
      primaryText: batch
        ? `${batch.batchId} · ${batch.rackBox}`
        : sale.batchId
          ? `Batch ${sale.batchId} (Archived)`
          : 'No Batch ID assigned',
      secondaryText: batch
        ? `Left ${batch.remainingKg.toFixed(1)} / ${batch.initialKg.toFixed(1)} kg (${batch.status})`
        : sale.rackBox || 'Assign Batch ID for anti-theft lock',
      date: batch?.date,
      referenceCode: batch?.batchId || sale.batchId,
      weightKg: batch?.remainingKg,
      actionLabel: 'Open Stock',
    },
    {
      key: 'sale',
      stepNo: 5,
      label: 'Sale Order & Invoice',
      shortLabel: 'Sale Bill',
      status: 'completed',
      primaryText: `${sale.buyer} · ${sale.material}`,
      secondaryText: `${sale.weightKg.toFixed(1)} kg @ ₹${sale.ratePerKg}/kg`,
      date: sale.date,
      referenceCode: orderCode,
      weightKg: sale.weightKg,
      amount: sale.total,
    },
    {
      key: 'gate_out',
      stepNo: 6,
      label: 'Gate Out Dispatch',
      shortLabel: 'Gate Out',
      status: gateOut ? 'completed' : 'pending',
      primaryText: gateOut
        ? `${gateOut.gatePassNo} · ${gateOut.vehicleNo || 'Dispatched'}`
        : 'Dispatch Gate Out pending',
      secondaryText: gateOut
        ? `${gateOut.netScaleKg.toFixed(1)} kg kanta net${
            gateOutWeightDiffKg !== null && Math.abs(gateOutWeightDiffKg) > 0.5
              ? ` (${gateOutWeightDiffKg > 0 ? '+' : ''}${gateOutWeightDiffKg} kg diff)`
              : ' · Scale matched'
          }`
        : 'Capture vehicle weighbridge photo & exit pass',
      date: gateOut?.date,
      referenceCode: gateOut?.gatePassNo,
      weightKg: gateOut?.netScaleKg,
      actionLabel: gateOut ? 'View Gate Out' : 'Log Gate Out',
    },
    {
      key: 'payment',
      stepNo: 7,
      label: 'Payment & Proof',
      shortLabel: 'Payment',
      status: isPaymentSettled
        ? 'completed'
        : sale.received > 0 || buyerSettlements.length > 0
          ? 'partial'
          : 'pending',
      primaryText: isPaymentSettled
        ? `Settled · ${sale.paymentMode === 'Unpaid' ? 'Received' : sale.paymentMode}`
        : `Pending ₹${Math.round(sale.balance).toLocaleString('en-IN')}`,
      secondaryText: isPaymentSettled
        ? sale.paymentRef || 'Full invoice payment verified'
        : sale.received > 0
          ? `Received ₹${Math.round(sale.received).toLocaleString('en-IN')} · ${
              isOverdue ? 'Overdue' : 'Part paid'
            }`
          : isOverdue
            ? 'Unpaid & Overdue'
            : 'No receipt recorded yet',
      date: sale.received > 0 ? sale.date : buyerSettlements[0]?.date,
      referenceCode: sale.paymentRef || buyerSettlements[0]?.referenceNo,
      amount: sale.received,
      actionLabel: isPaymentSettled ? 'View Payments' : 'Record Payment',
    },
  ];

  const applicableStages = stages.filter((s) => s.status !== 'skipped');
  const completedStages = applicableStages.filter(
    (s) => s.status === 'completed'
  );
  const completionPercent =
    applicableStages.length > 0
      ? Math.round((completedStages.length / applicableStages.length) * 100)
      : 0;

  const hasUpstreamTrace = Boolean(batch || purchase || matchedRecovery || gateIn);
  const isFullyMapped =
    hasUpstreamTrace && Boolean(batch) && isGateOutDone && isPaymentSettled;

  return {
    sale,
    orderCode,
    batch,
    recovery: matchedRecovery,
    upstreamScrapBatch,
    purchase,
    gateIn,
    gateOut,
    buyerSettlements,
    stages,
    completedStagesCount: completedStages.length,
    applicableStagesCount: applicableStages.length,
    completionPercent,
    isFullyMapped,
    isGateOutDone,
    isPaymentSettled,
    isOverdue,
    hasUpstreamTrace,
    gateOutWeightDiffKg,
    estimatedCostRatePerKg,
    estimatedBatchCost,
    estimatedGrossProfit,
    estimatedMarginPercent,
  };
}

export function buildAllSaleOrderCycles(
  sales: SaleRecord[],
  context: {
    purchases: PurchaseRecord[];
    recovery: RecoveryRecord[];
    stockBatches: StockBatchRecord[];
    gateLogs: GateLogRecord[];
    payments: PaymentRecord[];
    overdueDays: number;
  }
): SaleOrderCycleMap[] {
  return sales.map((sale) => buildSaleOrderCycleMap(sale, context));
}
