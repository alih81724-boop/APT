import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Boxes,
  CheckCircle2,
  Clock,
  Copy,
  Flame,
  GitBranch,
  IndianRupee,
  Link2Off,
  MapPin,
  MinusCircle,
  Scale,
  ShieldCheck,
  ShoppingCart,
  Truck,
  X,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import { NavTab } from '../types';
import { formatDisplayDate, formatINR, formatKg } from '../utils/formatters';
import {
  OrderCycleStage,
  OrderStageKey,
  OrderStageStatus,
  SaleOrderCycleMap,
} from '../utils/orderCycleMapper';
import { WorkflowCarryover } from '../utils/workflow';

export type CycleFilterMode =
  | 'all'
  | 'complete'
  | 'pending_gate_out'
  | 'pending_payment'
  | 'missing_upstream';

function stageIcon(key: OrderStageKey) {
  switch (key) {
    case 'gate_in':
      return Truck;
    case 'purchase':
      return ShoppingCart;
    case 'recovery':
      return Flame;
    case 'stock':
      return Boxes;
    case 'sale':
      return IndianRupee;
    case 'gate_out':
      return Scale;
    case 'payment':
      return ShieldCheck;
  }
}

function statusMeta(status: OrderStageStatus): {
  label: string;
  textClass: string;
  surfaceClass: string;
  iconBgClass: string;
  connectorClass: string;
  StatusIcon: React.ComponentType<{ className?: string }>;
} {
  switch (status) {
    case 'completed':
      return {
        label: 'Mapped',
        textClass: 'text-emerald-800',
        surfaceClass: 'bg-emerald-50/70 border-emerald-200',
        iconBgClass: 'bg-emerald-700 text-white',
        connectorClass: 'bg-emerald-400',
        StatusIcon: CheckCircle2,
      };
    case 'partial':
      return {
        label: 'Partial',
        textClass: 'text-amber-800',
        surfaceClass: 'bg-amber-50/70 border-amber-200',
        iconBgClass: 'bg-amber-600 text-white',
        connectorClass: 'bg-amber-300',
        StatusIcon: Clock,
      };
    case 'pending':
      return {
        label: 'Action Pending',
        textClass: 'text-orange-800',
        surfaceClass: 'bg-orange-50/80 border-orange-200',
        iconBgClass: 'bg-[#C2410C] text-white',
        connectorClass: 'bg-orange-300',
        StatusIcon: Clock,
      };
    case 'skipped':
      return {
        label: 'Direct Sale',
        textClass: 'text-slate-600',
        surfaceClass: 'bg-slate-50 border-slate-200',
        iconBgClass: 'bg-slate-400 text-white',
        connectorClass: 'bg-slate-300',
        StatusIcon: MinusCircle,
      };
    case 'unlinked':
    default:
      return {
        label: 'Unlinked',
        textClass: 'text-slate-600',
        surfaceClass: 'bg-slate-50/80 border-slate-200 border-dashed',
        iconBgClass: 'bg-slate-500 text-white',
        connectorClass: 'bg-slate-200',
        StatusIcon: Link2Off,
      };
  }
}

export function buildCarryoverForStage(
  cycle: SaleOrderCycleMap,
  stageKey: OrderStageKey
): { tab: NavTab; carryover?: WorkflowCarryover } {
  const { sale, batch } = cycle;
  switch (stageKey) {
    case 'gate_out':
      return {
        tab: 'gate',
        carryover: {
          sourceTab: 'sales',
          sourceLabel: `Sales Order ${cycle.orderCode}`,
          sourceSummary: `Dispatch Gate Out for ${sale.buyer} · ${sale.material} (${sale.weightKg} kg)${
            sale.batchId ? ` · Batch ${sale.batchId}` : ''
          }`,
          referenceCode: sale.batchId || cycle.orderCode,
          saleRowNumber: sale.rowNumber,
          date: sale.date,
          partyName: sale.buyer,
          material: sale.material,
          weightKg: sale.weightKg,
          ratePerKg: sale.ratePerKg,
          amount: sale.total,
          batchId: sale.batchId || '',
          rackBox: sale.rackBox || batch?.rackBox || '',
          gateDirection: 'Gate Out',
          notes: `Linked Order ${cycle.orderCode} · Buyer ${sale.buyer} · ${sale.material} (${sale.weightKg} kg)`,
        },
      };
    case 'payment':
      return {
        tab: 'payments',
        carryover: {
          sourceTab: 'sales',
          sourceLabel: `Sales Order ${cycle.orderCode}`,
          sourceSummary: `Collect balance ${formatINR(sale.balance)} from ${sale.buyer} for ${sale.material} (${sale.weightKg} kg)`,
          referenceCode: sale.batchId || cycle.orderCode,
          saleRowNumber: sale.rowNumber,
          date: sale.date,
          partyName: sale.buyer,
          material: sale.material,
          weightKg: sale.weightKg,
          amount: sale.balance > 0 ? sale.balance : sale.total,
          batchId: sale.batchId || '',
          paymentDirection: 'Received',
          linkedType: 'Sale',
          notes: `Settlement for ${cycle.orderCode} (${sale.material} · ${sale.weightKg} kg)`,
        },
      };
    case 'gate_in':
      return { tab: 'gate' };
    case 'purchase':
      return { tab: 'purchases' };
    case 'recovery':
      return { tab: 'recovery' };
    case 'stock':
      return { tab: 'stock' };
    case 'sale':
    default:
      return { tab: 'sales' };
  }
}

interface SaleOrderCycleBoardProps {
  cycles: SaleOrderCycleMap[];
  onInspectCycle: (cycle: SaleOrderCycleMap) => void;
  onJumpToStage: (tab: NavTab, carryover?: WorkflowCarryover) => void;
  onAddSale: () => void;
}

export const SaleOrderCycleBoard: React.FC<SaleOrderCycleBoardProps> = ({
  cycles,
  onInspectCycle,
  onJumpToStage,
  onAddSale,
}) => {
  const [cycleFilter, setCycleFilter] = useState<CycleFilterMode>('all');

  const stats = useMemo(() => {
    let complete = 0;
    let pendingGateOut = 0;
    let pendingPayment = 0;
    let missingUpstream = 0;

    for (const c of cycles) {
      if (c.isFullyMapped) complete += 1;
      if (!c.isGateOutDone) pendingGateOut += 1;
      if (!c.isPaymentSettled) pendingPayment += 1;
      if (!c.hasUpstreamTrace) missingUpstream += 1;
    }

    return {
      total: cycles.length,
      complete,
      pendingGateOut,
      pendingPayment,
      missingUpstream,
    };
  }, [cycles]);

  const visibleCycles = useMemo(() => {
    return cycles.filter((c) => {
      if (cycleFilter === 'complete') return c.isFullyMapped;
      if (cycleFilter === 'pending_gate_out') return !c.isGateOutDone;
      if (cycleFilter === 'pending_payment') return !c.isPaymentSettled;
      if (cycleFilter === 'missing_upstream') return !c.hasUpstreamTrace;
      return true;
    });
  }, [cycles, cycleFilter]);

  return (
    <div className="space-y-4">
      {/* Order Cycle Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              End-to-End Order Cycle Mapping
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Trace every sale order across all 7 stages from Gate In weighbridge and scrap purchase to recovery, rack batch, Gate Out dispatch, and payment settlement.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm font-mono-num shrink-0">
            <div>
              <span className="text-slate-500">Closed Cycles: </span>
              <span className="font-bold text-emerald-700">
                {stats.complete} / {stats.total}
              </span>
            </div>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <div>
              <span className="text-slate-500">Gate Out Pending: </span>
              <span className="font-bold text-[#C2410C]">{stats.pendingGateOut}</span>
            </div>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <div>
              <span className="text-slate-500">Payment Due: </span>
              <span className="font-bold text-amber-800">{stats.pendingPayment}</span>
            </div>
          </div>
        </div>

        {/* Interactive Stage Completeness Filter */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Order cycle status filter"
            className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl"
          >
            {(
              [
                { id: 'all', label: `All Orders (${stats.total})` },
                { id: 'complete', label: `Complete (${stats.complete})` },
                { id: 'pending_gate_out', label: `Pending Gate Out (${stats.pendingGateOut})` },
                { id: 'pending_payment', label: `Pending Payment (${stats.pendingPayment})` },
                { id: 'missing_upstream', label: `Unlinked Source (${stats.missingUpstream})` },
              ] as Array<{ id: CycleFilterMode; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={cycleFilter === tab.id}
                onClick={() => setCycleFilter(tab.id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  cycleFilter === tab.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <span className="text-xs text-slate-500 font-medium">
            Showing {visibleCycles.length} of {cycles.length} mapped orders
          </span>
        </div>
      </div>

      {/* Mapped Order Cards */}
      {visibleCycles.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl px-6 py-12 text-center">
          <p className="text-base font-bold text-slate-900">
            {cycles.length === 0
              ? 'No sales orders to map yet'
              : 'No orders match this cycle filter'}
          </p>
          <p className="text-sm text-slate-500 mt-1">
            {cycles.length === 0
              ? 'Add a sale against a stock batch to view its full upstream and downstream lifecycle.'
              : 'Switch to "All Orders" or adjust the Sales filters above.'}
          </p>
          {cycles.length === 0 && (
            <button
              type="button"
              onClick={onAddSale}
              className="mt-4 min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold cursor-pointer"
            >
              Add First Sale
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {visibleCycles.map((cycle) => {
            const { sale } = cycle;
            return (
              <div
                key={sale.rowNumber}
                className="bg-white border border-slate-200 hover:border-emerald-300 rounded-2xl p-4 sm:p-5 transition-colors"
              >
                {/* Order Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-mono-num font-bold text-slate-900">
                        {cycle.orderCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">{formatDisplayDate(sale.date)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-emerald-700">{sale.material}</span>
                      {sale.batchId && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num font-semibold text-indigo-700">
                            {sale.batchId}
                          </span>
                        </>
                      )}
                    </div>

                    <h3 className="mt-1 text-base sm:text-lg font-bold text-slate-900 truncate">
                      {sale.buyer}
                    </h3>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 font-mono-num">
                      <span>
                        {formatKg(sale.weightKg)} × {formatINR(sale.ratePerKg)}/kg
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="font-bold text-slate-900">{formatINR(sale.total)}</span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span
                        className={
                          cycle.isPaymentSettled
                            ? 'font-semibold text-emerald-700'
                            : 'font-semibold text-[#C2410C]'
                        }
                      >
                        {cycle.isPaymentSettled
                          ? 'Fully Settled'
                          : `Due ${formatINR(sale.balance)}`}
                      </span>
                      {cycle.estimatedBatchCost > 0 && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span
                            className={
                              cycle.estimatedGrossProfit >= 0
                                ? 'font-semibold text-emerald-700'
                                : 'font-semibold text-rose-700'
                            }
                          >
                            Est. Margin {formatINR(cycle.estimatedGrossProfit)} (
                            {cycle.estimatedMarginPercent.toFixed(1)}%)
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Completion Summary & Quick Action */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div className="text-left sm:text-right mr-1">
                      <p className="text-xs font-bold font-mono-num text-slate-900">
                        {cycle.completedStagesCount}/{cycle.applicableStagesCount} Stages Mapped
                      </p>
                      <div className="mt-1 w-28 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            cycle.completionPercent === 100
                              ? 'bg-emerald-600'
                              : cycle.completionPercent >= 65
                                ? 'bg-teal-600'
                                : 'bg-amber-600'
                          }`}
                          style={{ width: `${cycle.completionPercent}%` }}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onInspectCycle(cycle)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      <GitBranch className="w-3.5 h-3.5" />
                      <span>Full Trace</span>
                    </button>
                  </div>
                </div>

                {/* 7-Stage Connected Order Pipeline */}
                <div className="mt-4 pt-4 border-t border-slate-100 overflow-x-auto pb-1">
                  <div className="min-w-[820px] grid grid-cols-7 gap-2">
                    {cycle.stages.map((stage, idx) => {
                      const StageIcon = stageIcon(stage.key);
                      const meta = statusMeta(stage.status);
                      const StatusIcon = meta.StatusIcon;
                      const isActionable =
                        stage.status === 'pending' &&
                        (stage.key === 'gate_out' || stage.key === 'payment');

                      return (
                        <div key={stage.key} className="relative flex flex-col">
                          {/* Connector arrow to next stage */}
                          {idx < cycle.stages.length - 1 && (
                            <div
                              aria-hidden="true"
                              className="hidden sm:flex items-center justify-center absolute -right-2 top-5 z-10 w-3 text-slate-400"
                            >
                              <ArrowRight className="w-3 h-3" />
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              if (isActionable) {
                                const nav = buildCarryoverForStage(cycle, stage.key);
                                onJumpToStage(nav.tab, nav.carryover);
                              } else {
                                onInspectCycle(cycle);
                              }
                            }}
                            className={`h-full text-left rounded-xl border p-2.5 flex flex-col justify-between transition-colors cursor-pointer hover:border-slate-400 ${meta.surfaceClass}`}
                          >
                            <div>
                              <div className="flex items-center justify-between gap-1">
                                <span
                                  className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${meta.iconBgClass}`}
                                >
                                  <StageIcon className="w-3.5 h-3.5" />
                                </span>
                                <span className="text-[11px] font-mono-num text-slate-500">
                                  0{stage.stepNo}
                                </span>
                              </div>

                              <p className="mt-2 text-xs font-bold text-slate-900 leading-tight">
                                {stage.shortLabel}
                              </p>

                              <p className="mt-1 text-[11px] text-slate-700 leading-snug line-clamp-2">
                                {stage.primaryText}
                              </p>
                            </div>

                            <div className="mt-2 pt-1.5 border-t border-black/5 flex items-center justify-between gap-1">
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-semibold ${meta.textClass}`}
                              >
                                <StatusIcon className="w-3 h-3 shrink-0" />
                                <span className="truncate">{meta.label}</span>
                              </span>
                            </div>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Reconciliation & Next Action Footer */}
                <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-600">
                    {cycle.gateOut ? (
                      <span
                        className={`inline-flex items-center gap-1 font-semibold font-mono-num ${
                          cycle.gateOutWeightDiffKg !== null &&
                          Math.abs(cycle.gateOutWeightDiffKg) > 0.5
                            ? 'text-rose-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {cycle.gateOutWeightDiffKg !== null &&
                        Math.abs(cycle.gateOutWeightDiffKg) > 0.5 ? (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          Kanta Check: Billed {formatKg(sale.weightKg)} / Gate Out{' '}
                          {formatKg(cycle.gateOut.netScaleKg)}
                          {cycle.gateOutWeightDiffKg !== null &&
                          Math.abs(cycle.gateOutWeightDiffKg) > 0.5
                            ? ` (Diff ${cycle.gateOutWeightDiffKg > 0 ? '+' : ''}${
                                cycle.gateOutWeightDiffKg
                              } kg)`
                            : ' (Matched)'}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-medium text-[#C2410C]">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>Weighbridge Gate Out not logged yet</span>
                      </span>
                    )}

                    {(sale.rackBox || cycle.batch?.rackBox) && (
                      <>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                          <MapPin className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                          <span>{sale.rackBox || cycle.batch?.rackBox}</span>
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!cycle.isGateOutDone && (
                      <button
                        type="button"
                        onClick={() => {
                          const nav = buildCarryoverForStage(cycle, 'gate_out');
                          onJumpToStage(nav.tab, nav.carryover);
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>Log Gate Out</span>
                      </button>
                    )}

                    {!cycle.isPaymentSettled && (
                      <button
                        type="button"
                        onClick={() => {
                          const nav = buildCarryoverForStage(cycle, 'payment');
                          onJumpToStage(nav.tab, nav.carryover);
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Record Payment</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface SaleOrderCycleModalProps {
  cycle: SaleOrderCycleMap | null;
  firmName: string;
  onClose: () => void;
  onJumpToStage: (tab: NavTab, carryover?: WorkflowCarryover) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export const SaleOrderCycleModal: React.FC<SaleOrderCycleModalProps> = ({
  cycle,
  firmName,
  onClose,
  onJumpToStage,
  onNotify,
}) => {
  if (!cycle) return null;

  const { sale, batch, recovery, purchase, gateIn, gateOut, buyerSettlements } = cycle;

  const handleCopyAuditSummary = async () => {
    const lines = [
      `${firmName} — Order Cycle Audit (${cycle.orderCode})`,
      `Buyer: ${sale.buyer} | Material: ${sale.material} | Date: ${formatDisplayDate(sale.date)}`,
      `Sold: ${formatKg(sale.weightKg)} @ ${formatINR(sale.ratePerKg)}/kg = ${formatINR(sale.total)}`,
      `Mapping Completeness: ${cycle.completedStagesCount}/${cycle.applicableStagesCount} stages (${cycle.completionPercent}%)`,
      '',
      ...cycle.stages.map(
        (s) =>
          `0${s.stepNo}. ${s.label} [${statusMeta(s.status).label}]: ${s.primaryText} (${s.secondaryText})`
      ),
    ];

    if (cycle.estimatedBatchCost > 0) {
      lines.push(
        '',
        `Est. Batch Cost: ${formatINR(cycle.estimatedBatchCost)} | Est. Margin: ${formatINR(
          cycle.estimatedGrossProfit
        )} (${cycle.estimatedMarginPercent.toFixed(1)}%)`
      );
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onNotify('success', `Order cycle summary copied for ${cycle.orderCode}`);
    } catch {
      onNotify('error', 'Could not copy summary to clipboard.');
    }
  };

  const renderStageDetail = (stage: OrderCycleStage) => {
    switch (stage.key) {
      case 'gate_in':
        if (!gateIn) return null;
        return (
          <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono-num text-slate-700 pt-2 border-t border-slate-200/70">
            <div>
              <span className="block text-[11px] text-slate-500">Gate Pass</span>
              <span className="font-semibold text-slate-900">{gateIn.gatePassNo}</span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Vehicle / Driver</span>
              <span className="font-semibold text-slate-900">
                {gateIn.vehicleNo || '—'}
                {gateIn.driverName ? ` · ${gateIn.driverName}` : ''}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Gross / Tare</span>
              <span className="font-semibold text-slate-900">
                {formatKg(gateIn.grossKg)} / {formatKg(gateIn.tareKg)}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Net Kanta Wt</span>
              <span className="font-bold text-emerald-800">{formatKg(gateIn.netScaleKg)}</span>
            </div>
          </div>
        );

      case 'purchase':
        if (!purchase) return null;
        return (
          <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono-num text-slate-700 pt-2 border-t border-slate-200/70">
            <div>
              <span className="block text-[11px] text-slate-500">Supplier</span>
              <span className="font-semibold text-slate-900 font-sans">{purchase.supplier}</span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Source Batch</span>
              <span className="font-semibold text-indigo-700">{purchase.batchId || '—'}</span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Billed Weight &amp; Rate</span>
              <span className="font-semibold text-slate-900">
                {formatKg(purchase.weightKg)} @ {formatINR(purchase.ratePerKg)}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Purchase Total</span>
              <span className="font-bold text-slate-900">{formatINR(purchase.total)}</span>
            </div>
          </div>
        );

      case 'recovery':
        if (!recovery) return null;
        return (
          <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono-num text-slate-700 pt-2 border-t border-slate-200/70">
            <div>
              <span className="block text-[11px] text-slate-500">Input Scrap</span>
              <span className="font-semibold text-slate-900 font-sans">
                {recovery.inputMaterial} ({formatKg(recovery.inputKg)})
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Pure Copper Output</span>
              <span className="font-bold text-emerald-800">
                {formatKg(recovery.copperOutputKg)}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Recovery Yield</span>
              <span className="font-bold text-amber-800">
                {recovery.recoveryPercent.toFixed(1)}%
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Processing Cost</span>
              <span className="font-semibold text-slate-900">
                {formatINR(recovery.recoveryCost)}
              </span>
            </div>
          </div>
        );

      case 'stock':
        if (!batch) return null;
        return (
          <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono-num text-slate-700 pt-2 border-t border-slate-200/70">
            <div>
              <span className="block text-[11px] text-slate-500">Batch ID</span>
              <span className="font-bold text-indigo-700">{batch.batchId}</span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Rack / Box Location</span>
              <span className="font-semibold text-amber-900 font-sans">{batch.rackBox}</span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Initial / Consumed</span>
              <span className="font-semibold text-slate-900">
                {formatKg(batch.initialKg)} / {formatKg(batch.consumedKg)}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Remaining · Cost Rate</span>
              <span className="font-bold text-emerald-800">
                {formatKg(batch.remainingKg)} · {formatINR(batch.ratePerKg)}/kg
              </span>
            </div>
          </div>
        );

      case 'sale':
        return (
          <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono-num text-slate-700 pt-2 border-t border-slate-200/70">
            <div>
              <span className="block text-[11px] text-slate-500">Buyer</span>
              <span className="font-semibold text-slate-900 font-sans">{sale.buyer}</span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Dispatched Qty</span>
              <span className="font-bold text-slate-900">{formatKg(sale.weightKg)}</span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Sale Rate</span>
              <span className="font-semibold text-slate-900">{formatINR(sale.ratePerKg)}/kg</span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Invoice Total</span>
              <span className="font-bold text-emerald-800">{formatINR(sale.total)}</span>
            </div>
          </div>
        );

      case 'gate_out':
        if (!gateOut) return null;
        return (
          <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono-num text-slate-700 pt-2 border-t border-slate-200/70">
            <div>
              <span className="block text-[11px] text-slate-500">Gate Out Pass</span>
              <span className="font-semibold text-slate-900">{gateOut.gatePassNo}</span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Vehicle / Driver</span>
              <span className="font-semibold text-slate-900 font-sans">
                {gateOut.vehicleNo || '—'}
                {gateOut.driverName ? ` · ${gateOut.driverName}` : ''}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Gross / Tare</span>
              <span className="font-semibold text-slate-900">
                {formatKg(gateOut.grossKg)} / {formatKg(gateOut.tareKg)}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Outbound Kanta Wt</span>
              <span
                className={`font-bold ${
                  cycle.gateOutWeightDiffKg !== null &&
                  Math.abs(cycle.gateOutWeightDiffKg) > 0.5
                    ? 'text-rose-700'
                    : 'text-emerald-800'
                }`}
              >
                {formatKg(gateOut.netScaleKg)}
              </span>
            </div>
          </div>
        );

      case 'payment':
        return (
          <div className="mt-2 space-y-2 pt-2 border-t border-slate-200/70 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono-num text-slate-700">
              <div>
                <span className="block text-[11px] text-slate-500">Invoice Total</span>
                <span className="font-semibold text-slate-900">{formatINR(sale.total)}</span>
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Received on Bill</span>
                <span className="font-bold text-emerald-800">{formatINR(sale.received)}</span>
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Balance Due</span>
                <span
                  className={`font-bold ${
                    sale.balance > 0 ? 'text-[#C2410C]' : 'text-emerald-800'
                  }`}
                >
                  {formatINR(sale.balance)}
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-slate-500">Mode / Proof Ref</span>
                <span className="font-semibold text-slate-900">
                  {sale.paymentMode}
                  {sale.paymentRef ? ` · ${sale.paymentRef}` : ''}
                </span>
              </div>
            </div>

            {buyerSettlements.length > 0 && (
              <div className="text-[11px] text-slate-600 pt-1">
                <span className="font-semibold text-slate-800">
                  Recent Buyer Settlements in Payments ({buyerSettlements.length}):{' '}
                </span>
                {buyerSettlements
                  .slice(0, 3)
                  .map(
                    (p) =>
                      `${formatDisplayDate(p.date)} · ${formatINR(p.amount)} (${p.paymentMode}${
                        p.referenceNo ? ` · ${p.referenceNo}` : ''
                      })`
                  )
                  .join(' / ')}
              </div>
            )}
          </div>
        );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Order Cycle Map for ${cycle.orderCode}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-3xl max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 font-mono-num">
              <span className="font-bold text-slate-900">{cycle.orderCode}</span>
              <span aria-hidden="true">·</span>
              <span>{formatDisplayDate(sale.date)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-emerald-700">{sale.material}</span>
              {sale.batchId && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-indigo-700">{sale.batchId}</span>
                </>
              )}
            </div>
            <h2 className="mt-0.5 text-lg font-extrabold text-slate-900 truncate">
              Full Order Cycle Map — {sale.buyer}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCopyAuditSummary}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Copy Audit</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Order Cycle Map"
              className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto overscroll-contain p-5 space-y-5">
          {/* Top Metrics Reconciliation Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5 font-mono-num">
            <div>
              <p className="text-[11px] font-sans font-semibold text-slate-500">Cycle Progress</p>
              <p className="mt-0.5 text-base font-extrabold text-slate-900">
                {cycle.completedStagesCount}/{cycle.applicableStagesCount} ({cycle.completionPercent}%)
              </p>
            </div>
            <div>
              <p className="text-[11px] font-sans font-semibold text-slate-500">Sale Revenue</p>
              <p className="mt-0.5 text-base font-extrabold text-emerald-800">
                {formatINR(sale.total)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-sans font-semibold text-slate-500">Est. Batch Cost</p>
              <p className="mt-0.5 text-base font-extrabold text-slate-900">
                {cycle.estimatedBatchCost > 0 ? formatINR(cycle.estimatedBatchCost) : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-sans font-semibold text-slate-500">Est. Gross Margin</p>
              <p
                className={`mt-0.5 text-base font-extrabold ${
                  cycle.estimatedBatchCost === 0
                    ? 'text-slate-500'
                    : cycle.estimatedGrossProfit >= 0
                      ? 'text-emerald-700'
                      : 'text-rose-700'
                }`}
              >
                {cycle.estimatedBatchCost > 0
                  ? `${formatINR(cycle.estimatedGrossProfit)} (${cycle.estimatedMarginPercent.toFixed(1)}%)`
                  : '—'}
              </p>
            </div>
          </div>

          {/* Vertical 7-Stage Connected Audit Timeline */}
          <div className="space-y-3">
            {cycle.stages.map((stage, idx) => {
              const StageIcon = stageIcon(stage.key);
              const meta = statusMeta(stage.status);
              const StatusIcon = meta.StatusIcon;
              const isLast = idx === cycle.stages.length - 1;

              return (
                <div key={stage.key} className="relative flex gap-3.5">
                  {/* Timeline Rail */}
                  <div className="flex flex-col items-center shrink-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center ${meta.iconBgClass}`}
                    >
                      <StageIcon className="w-4 h-4" />
                    </div>
                    {!isLast && (
                      <div
                        aria-hidden="true"
                        className={`w-0.5 flex-1 my-1 min-h-[24px] ${meta.connectorClass}`}
                      />
                    )}
                  </div>

                  {/* Stage Content Block */}
                  <div className={`flex-1 min-w-0 rounded-xl border p-3.5 ${meta.surfaceClass}`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className="font-mono-num font-bold text-slate-500">
                            Step 0{stage.stepNo}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-bold text-slate-900">{stage.label}</span>
                          {stage.date && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="font-mono-num text-slate-500">
                                {formatDisplayDate(stage.date)}
                              </span>
                            </>
                          )}
                        </div>
                        <p className="mt-1 text-sm font-semibold text-slate-900">
                          {stage.primaryText}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">{stage.secondaryText}</p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-bold ${meta.textClass}`}
                        >
                          <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                          <span>{meta.label}</span>
                        </span>

                        {stage.actionLabel && stage.key !== 'sale' && (
                          <button
                            type="button"
                            onClick={() => {
                              const nav = buildCarryoverForStage(cycle, stage.key);
                              onClose();
                              onJumpToStage(nav.tab, nav.carryover);
                            }}
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                              stage.status === 'pending'
                                ? 'bg-slate-900 hover:bg-slate-800 text-white'
                                : 'bg-white border border-slate-200 hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <span>{stage.actionLabel}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {renderStageDetail(stage)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <p className="text-xs text-slate-600">
            Click any stage action to complete missing Gate Out or Payment records with pre-filled details.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
