import React, { useMemo, useState } from 'react';
import {
  Package,
  Search,
  Download,
  RotateCcw,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  ShoppingCart,
  IndianRupee,
  Flame,
  AlertTriangle,
  LayoutGrid,
  Table2,
  ArrowUpRight,
  ArrowDownLeft,
  Scale,
  Coins,
  Layers,
  Boxes,
  Plus,
  Pencil,
  Trash2,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import { SUGGESTED_MATERIALS, SUGGESTED_RACKS_BOXES } from '../config';
import {
  AllSheetData,
  DashboardMetrics,
  MaterialStockSummary,
  StockBatchRecord,
  StockBatchSource,
} from '../types';
import { generateBatchId } from '../services/gatePhotoStore';
import { calculateDashboardMetrics } from '../utils/calculations';
import { formatDisplayDate, formatINR, formatKg, getTodayISO, round2 } from '../utils/formatters';
import { WorkflowCarryover } from '../utils/workflow';
import { FormModal } from '../components/FormModal';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';

export interface StockBatchFormInput {
  batchId: string;
  date: string;
  material: string;
  rackBox: string;
  initialKg: number;
  consumedKg: number;
  ratePerKg: number;
  sourceType: StockBatchSource;
  gatePassNo: string;
}

interface StockScreenProps {
  data: AllSheetData;
  allMetrics: DashboardMetrics;
  saving: boolean;
  carryover?: WorkflowCarryover | null;
  onCarryoverHandled?: () => void;
  onQuickAdd: (type: 'purchase' | 'sale' | 'recovery') => void;
  onSellFromBatch: (batch: StockBatchRecord) => void;
  onSendToRecovery?: (batch: StockBatchRecord) => void;
  onAddBatch: (input: StockBatchFormInput) => Promise<boolean>;
  onUpdateBatch: (rowNumber: number, input: StockBatchFormInput) => Promise<boolean>;
  onDeleteBatch: (rowNumber: number) => Promise<boolean>;
  onNotify?: (type: 'success' | 'error' | 'info', msg: string) => void;
}

type StockStatusFilter = 'all' | 'in_stock' | 'low' | 'out';
type StockCategoryFilter = 'all' | 'copper' | 'scrap';
type StockSortOption = 'stock_desc' | 'value_desc' | 'stock_asc' | 'name_asc';
type ViewMode = 'batches' | 'cards' | 'table';

interface StockMovementRow {
  id: string;
  date: string;
  type: 'Purchase' | 'Sale' | 'Recovery Input' | 'Recovery Output';
  partyOrNote: string;
  weightDeltaKg: number;
  rateOrCost: number;
  value: number;
}

const LOW_STOCK_THRESHOLD_KG = 100;

function isDateInRange(dateStr: string, fromDate: string, toDate: string): boolean {
  const d = (dateStr || '').slice(0, 10);
  if (!d) return !fromDate && !toDate;
  if (fromDate && d < fromDate) return false;
  if (toDate && d > toDate) return false;
  return true;
}

function isPureCopperName(name: string, isCopperBucket = false): boolean {
  if (isCopperBucket) return true;
  const n = name.trim().toLowerCase();
  if (n.includes('scrap') || n.includes('armature') || n.includes('cable') || n.includes('winding') || n.includes('mix')) {
    return false;
  }
  return n.includes('copper');
}

function getStockStatus(stockKg: number): {
  key: 'in_stock' | 'low' | 'out';
  label: string;
  textClass: string;
  barClass: string;
} {
  if (stockKg < -0.01) {
    return {
      key: 'out',
      label: 'Discrepancy (Negative)',
      textClass: 'text-rose-700',
      barClass: 'from-[#BE123C] to-[#FB7185]',
    };
  }
  if (stockKg <= 0.01) {
    return {
      key: 'out',
      label: 'Depleted / Empty',
      textClass: 'text-slate-500',
      barClass: 'from-slate-300 to-slate-400',
    };
  }
  if (stockKg < LOW_STOCK_THRESHOLD_KG) {
    return {
      key: 'low',
      label: 'Low Stock',
      textClass: 'text-amber-700',
      barClass: 'from-[#D97706] to-[#FBBF24]',
    };
  }
  return {
    key: 'in_stock',
    label: 'Available',
    textClass: 'text-emerald-700',
    barClass: 'from-[#059669] to-[#14B8A6]',
  };
}

export const StockScreen: React.FC<StockScreenProps> = ({
  data,
  allMetrics,
  saving,
  carryover,
  onCarryoverHandled,
  onQuickAdd,
  onSellFromBatch,
  onSendToRecovery,
  onAddBatch,
  onUpdateBatch,
  onDeleteBatch,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StockStatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<StockCategoryFilter>('all');
  const [selectedItem, setSelectedItem] = useState<string>('ALL');
  const [selectedRack, setSelectedRack] = useState<string>('ALL');
  const [selectedParty, setSelectedParty] = useState<string>('ALL');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [sortBy, setSortBy] = useState<StockSortOption>('stock_desc');
  const [viewMode, setViewMode] = useState<ViewMode>('batches');
  const [expandedMaterial, setExpandedMaterial] = useState<string | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [highlightedBatchId, setHighlightedBatchId] = useState<string>('');
  const [carryoverBanner, setCarryoverBanner] = useState<WorkflowCarryover | null>(null);
  const [selectedRefKey, setSelectedRefKey] = useState<string>('');

  React.useEffect(() => {
    if (!carryover) return;
    setViewMode('batches');
    setCarryoverBanner(carryover);
    if (carryover.batchId) {
      setHighlightedBatchId(carryover.batchId);
      setSearch(carryover.batchId);
    }
    onCarryoverHandled?.();
  }, [carryover, onCarryoverHandled]);

  // Batch Add/Edit Modal state
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<StockBatchRecord | null>(null);
  const [deleteBatchTarget, setDeleteBatchTarget] = useState<StockBatchRecord | null>(null);
  const [bId, setBId] = useState('');
  const [bDate, setBDate] = useState(getTodayISO());
  const [bMaterial, setBMaterial] = useState('Copper');
  const [bRackBox, setBRackBox] = useState('Vault Rack 1 - Box 01');
  const [bInitialKg, setBInitialKg] = useState('');
  const [bConsumedKg, setBConsumedKg] = useState('0');
  const [bRatePerKg, setBRatePerKg] = useState('');
  const [bSourceType, setBSourceType] = useState<StockBatchSource>('Opening');
  const [bGatePassNo, setBGatePassNo] = useState('');
  const [batchFormError, setBatchFormError] = useState('');

  const stockBatches = data.stockBatches || [];

  const openAddBatchModal = () => {
    setEditingBatch(null);
    setBId(generateBatchId('B'));
    setBDate(getTodayISO());
    setBMaterial('Copper');
    setBRackBox('Vault Rack 1 - Box 01');
    setBInitialKg('');
    setBConsumedKg('0');
    setBRatePerKg('');
    setBSourceType('Opening');
    setBGatePassNo('');
    setBatchFormError('');
    setBatchModalOpen(true);
  };

  const openEditBatchModal = (batch: StockBatchRecord) => {
    setEditingBatch(batch);
    setBId(batch.batchId);
    setBDate(batch.date || getTodayISO());
    setBMaterial(batch.material);
    setBRackBox(batch.rackBox);
    setBInitialKg(String(batch.initialKg));
    setBConsumedKg(String(batch.consumedKg));
    setBRatePerKg(String(batch.ratePerKg));
    setBSourceType(batch.sourceType);
    setBGatePassNo(batch.gatePassNo || '');
    setBatchFormError('');
    setBatchModalOpen(true);
  };

  const handleBatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBatchFormError('');
    const initKg = Number(bInitialKg) || 0;
    const consKg = Number(bConsumedKg) || 0;
    const rate = Number(bRatePerKg) || 0;
    if (!bId.trim()) {
      setBatchFormError('Batch ID is required.');
      return;
    }
    if (!bMaterial.trim()) {
      setBatchFormError('Material name is required.');
      return;
    }
    if (!bRackBox.trim()) {
      setBatchFormError('Rack / Box location is required.');
      return;
    }
    if (initKg <= 0) {
      setBatchFormError('Initial batch weight must be greater than 0 kg.');
      return;
    }
    if (consKg < 0 || consKg > initKg) {
      setBatchFormError('Consumed weight must be between 0 and Initial weight.');
      return;
    }

    const payload: StockBatchFormInput = {
      batchId: bId.trim(),
      date: bDate,
      material: bMaterial.trim(),
      rackBox: bRackBox.trim(),
      initialKg: initKg,
      consumedKg: consKg,
      ratePerKg: rate,
      sourceType: bSourceType,
      gatePassNo: bGatePassNo.trim(),
    };

    const ok = editingBatch
      ? await onUpdateBatch(editingBatch.rowNumber, payload)
      : await onAddBatch(payload);
    if (ok) {
      setBatchModalOpen(false);
    }
  };

  // Distinct Rack / Box summary tiles
  const rackSummaries = useMemo(() => {
    const map = new Map<string, { rackBox: string; remainingKg: number; value: number; activeBatches: number }>();
    for (const b of stockBatches) {
      const name = b.rackBox.trim() || 'Unassigned Rack';
      const key = name.toLowerCase();
      const prev = map.get(key) || { rackBox: name, remainingKg: 0, value: 0, activeBatches: 0 };
      prev.remainingKg = round2(prev.remainingKg + b.remainingKg);
      prev.value = round2(prev.value + b.stockValue);
      if (b.remainingKg > 0.01) prev.activeBatches += 1;
      map.set(key, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.remainingKg - a.remainingKg);
  }, [stockBatches]);

  const rackOptions = useMemo(() => {
    const set = new Set<string>(SUGGESTED_RACKS_BOXES);
    stockBatches.forEach((b) => b.rackBox && set.add(b.rackBox));
    return Array.from(set);
  }, [stockBatches]);

  const itemOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of allMetrics.materialStocks) {
      map.set(m.material.trim().toLowerCase(), m.material.trim());
    }
    for (const b of stockBatches) {
      if (b.material.trim()) map.set(b.material.trim().toLowerCase(), b.material.trim());
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.toLowerCase() === 'copper') return -1;
      if (b.toLowerCase() === 'copper') return 1;
      return a.localeCompare(b);
    });
  }, [allMetrics.materialStocks, stockBatches]);

  const partyOptions = useMemo(() => {
    const map = new Map<string, string>();
    data.parties.forEach((p) => p.name.trim() && map.set(p.name.trim().toLowerCase(), p.name.trim()));
    data.purchases.forEach((p) => p.supplier.trim() && map.set(p.supplier.trim().toLowerCase(), p.supplier.trim()));
    data.sales.forEach((s) => s.buyer.trim() && map.set(s.buyer.trim().toLowerCase(), s.buyer.trim()));
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [data.parties, data.purchases, data.sales]);

  const globalAvgCostMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const m of allMetrics.materialStocks) {
      if (m.avgCostPerKg > 0) map[m.material.trim().toLowerCase()] = m.avgCostPerKg;
    }
    return map;
  }, [allMetrics.materialStocks]);

  const hasPeriodOrPartyFilter = Boolean(fromDate) || Boolean(toDate) || selectedParty !== 'ALL';

  const scopedData = useMemo<AllSheetData>(() => {
    if (!hasPeriodOrPartyFilter) return data;
    const partyKey = selectedParty !== 'ALL' ? selectedParty.trim().toLowerCase() : '';
    return {
      ...data,
      purchases: data.purchases.filter((p) => {
        if (!isDateInRange(p.date, fromDate, toDate)) return false;
        if (partyKey && p.supplier.trim().toLowerCase() !== partyKey) return false;
        return true;
      }),
      sales: data.sales.filter((s) => {
        if (!isDateInRange(s.date, fromDate, toDate)) return false;
        if (partyKey && s.buyer.trim().toLowerCase() !== partyKey) return false;
        return true;
      }),
      recovery: partyKey ? [] : data.recovery.filter((r) => isDateInRange(r.date, fromDate, toDate)),
    };
  }, [data, hasPeriodOrPartyFilter, fromDate, toDate, selectedParty]);

  const scopedMetrics = useMemo<DashboardMetrics>(() => {
    if (!hasPeriodOrPartyFilter) return allMetrics;
    return calculateDashboardMetrics(scopedData, globalAvgCostMap);
  }, [hasPeriodOrPartyFilter, allMetrics, scopedData, globalAvgCostMap]);

  // Filtered Batches (Rack/Box + Batch ID)
  const filteredBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    const itemKey = selectedItem !== 'ALL' ? selectedItem.trim().toLowerCase() : '';
    const rackKey = selectedRack !== 'ALL' ? selectedRack.trim().toLowerCase() : '';

    const list = stockBatches.filter((b) => {
      if (!isDateInRange(b.date, fromDate, toDate)) return false;
      if (itemKey && b.material.trim().toLowerCase() !== itemKey) return false;
      if (rackKey && b.rackBox.trim().toLowerCase() !== rackKey) return false;

      const isCopper = isPureCopperName(b.material);
      if (categoryFilter === 'copper' && !isCopper) return false;
      if (categoryFilter === 'scrap' && isCopper) return false;

      const st = getStockStatus(b.remainingKg);
      if (statusFilter === 'in_stock' && st.key !== 'in_stock') return false;
      if (statusFilter === 'low' && st.key !== 'low') return false;
      if (statusFilter === 'out' && st.key !== 'out') return false;

      if (!q) return true;
      return (
        b.batchId.toLowerCase().includes(q) ||
        b.material.toLowerCase().includes(q) ||
        b.rackBox.toLowerCase().includes(q) ||
        b.gatePassNo.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'value_desc') return b.stockValue - a.stockValue;
      if (sortBy === 'stock_asc') return a.remainingKg - b.remainingKg;
      if (sortBy === 'name_asc') return a.material.localeCompare(b.material);
      return b.remainingKg - a.remainingKg;
    });
  }, [stockBatches, fromDate, toDate, selectedItem, selectedRack, categoryFilter, statusFilter, search, sortBy]);

  // Filtered Material Summaries (Ledger-level)
  const filteredStocks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const itemKey = selectedItem !== 'ALL' ? selectedItem.trim().toLowerCase() : '';

    const list = scopedMetrics.materialStocks.filter((m) => {
      if (itemKey && m.material.trim().toLowerCase() !== itemKey) return false;
      if (q && !m.material.toLowerCase().includes(q)) return false;

      const isCopper = isPureCopperName(m.material, m.isCopperOutputBucket);
      if (categoryFilter === 'copper' && !isCopper) return false;
      if (categoryFilter === 'scrap' && isCopper) return false;

      const st = getStockStatus(m.stockKg);
      if (statusFilter === 'in_stock' && st.key !== 'in_stock') return false;
      if (statusFilter === 'low' && st.key !== 'low') return false;
      if (statusFilter === 'out' && st.key !== 'out') return false;

      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'value_desc') return b.stockValue - a.stockValue;
      if (sortBy === 'stock_asc') return a.stockKg - b.stockKg;
      if (sortBy === 'name_asc') return a.material.localeCompare(b.material);
      return b.stockKg - a.stockKg;
    });
  }, [scopedMetrics.materialStocks, search, selectedItem, categoryFilter, statusFilter, sortBy]);

  // Top KPIs (reflecting active view: batch-tracked when in batches view, or material ledger totals)
  const kpis = useMemo(() => {
    const activeTrackedKg = round2(filteredBatches.reduce((s, b) => s + b.remainingKg, 0));
    const activeTrackedVal = round2(filteredBatches.reduce((s, b) => s + b.stockValue, 0));
    const activeBatchCount = filteredBatches.filter((b) => b.remainingKg > 0.01).length;

    let copperKg = 0;
    let copperValue = 0;
    let scrapKg = 0;
    let scrapValue = 0;
    for (const m of filteredStocks) {
      if (isPureCopperName(m.material, m.isCopperOutputBucket)) {
        copperKg += m.stockKg;
        copperValue += m.stockValue;
      } else {
        scrapKg += m.stockKg;
        scrapValue += m.stockValue;
      }
    }

    return {
      copperKg: round2(copperKg),
      copperValue: round2(copperValue),
      scrapKg: round2(scrapKg),
      scrapValue: round2(scrapValue),
      totalLedgerKg: round2(copperKg + scrapKg),
      totalLedgerValue: round2(copperValue + scrapValue),
      activeTrackedKg,
      activeTrackedVal,
      activeBatchCount,
      rackCount: rackSummaries.filter((r) => r.remainingKg > 0.01).length,
    };
  }, [filteredBatches, filteredStocks, rackSummaries]);

  const maxStockWeight = useMemo(
    () => Math.max(1, ...filteredStocks.map((m) => Math.max(0, m.stockKg))),
    [filteredStocks]
  );

  const movementsByMaterial = useMemo(() => {
    if (!expandedMaterial) return [] as StockMovementRow[];
    const key = expandedMaterial.trim().toLowerCase();
    const isCopperBucket = key === 'copper';
    const rows: StockMovementRow[] = [];

    for (const p of scopedData.purchases) {
      if (p.material.trim().toLowerCase() === key) {
        rows.push({
          id: `p-${p.rowNumber}`,
          date: p.date,
          type: 'Purchase',
          partyOrNote: `${p.supplier}${p.batchId ? ` · ${p.batchId}` : ''}${p.rackBox ? ` (${p.rackBox})` : ''}`,
          weightDeltaKg: p.weightKg,
          rateOrCost: p.ratePerKg,
          value: p.total,
        });
      }
    }
    for (const s of scopedData.sales) {
      if (s.material.trim().toLowerCase() === key) {
        rows.push({
          id: `s-${s.rowNumber}`,
          date: s.date,
          type: 'Sale',
          partyOrNote: `${s.buyer}${s.batchId ? ` · ${s.batchId}` : ''}${s.rackBox ? ` (${s.rackBox})` : ''}`,
          weightDeltaKg: -s.weightKg,
          rateOrCost: s.ratePerKg,
          value: s.total,
        });
      }
    }
    for (const r of scopedData.recovery) {
      if (r.inputMaterial.trim().toLowerCase() === key) {
        rows.push({
          id: `ri-${r.rowNumber}`,
          date: r.date,
          type: 'Recovery Input',
          partyOrNote: r.notes || `Batch -> ${formatKg(r.copperOutputKg)} Copper`,
          weightDeltaKg: -r.inputKg,
          rateOrCost: r.recoveryCost,
          value: r.recoveryCost,
        });
      }
      if (isCopperBucket && r.copperOutputKg > 0) {
        rows.push({
          id: `ro-${r.rowNumber}`,
          date: r.date,
          type: 'Recovery Output',
          partyOrNote: `From ${r.inputMaterial} (${formatKg(r.inputKg)})`,
          weightDeltaKg: r.copperOutputKg,
          rateOrCost: r.recoveryCost,
          value: r.recoveryCost,
        });
      }
    }
    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, [expandedMaterial, scopedData]);

  const hasAnyFilter =
    Boolean(search.trim()) ||
    statusFilter !== 'all' ||
    categoryFilter !== 'all' ||
    selectedItem !== 'ALL' ||
    selectedRack !== 'ALL' ||
    selectedParty !== 'ALL' ||
    Boolean(fromDate) ||
    Boolean(toDate);

  const handleResetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setCategoryFilter('all');
    setSelectedItem('ALL');
    setSelectedRack('ALL');
    setSelectedParty('ALL');
    setFromDate('');
    setToDate('');
    setSortBy('stock_desc');
  };

  const handleExportCsv = () => {
    const escape = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    if (viewMode === 'batches') {
      if (filteredBatches.length === 0) {
        onNotify?.('info', 'No stock batches to export');
        return;
      }
      const headers = [
        'Batch_ID',
        'Date',
        'Material',
        'Rack_Box',
        'Initial_kg',
        'Consumed_kg',
        'Remaining_kg',
        'Rate_per_kg',
        'Stock_Value_INR',
        'Source_Type',
        'Gate_Pass_No',
        'Status',
      ];
      const rows = filteredBatches.map((b) => [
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
      ]);
      const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `APT-Available-Stock-Batches-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify?.('success', 'Rack/Box Stock Batches CSV exported');
      return;
    }

    if (filteredStocks.length === 0) {
      onNotify?.('info', 'No material stock rows to export');
      return;
    }
    const headers = [
      'Material',
      'Purchased_kg',
      'Copper_Recovered_kg',
      'Recovery_Used_kg',
      'Sold_kg',
      'Available_Stock_kg',
      'Avg_Cost_Per_kg',
      'Stock_Value_INR',
    ];
    const rows = filteredStocks.map((m) => [
      m.material,
      m.purchasedKg,
      m.copperOutputKg,
      m.recoveryInputKg,
      m.soldKg,
      m.stockKg,
      m.avgCostPerKg,
      m.stockValue,
    ]);
    const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `APT-Material-Stock-Valuation-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.('success', 'Material Stock Valuation CSV exported');
  };

  const linkedBatchRecord = useMemo(() => {
    if (!highlightedBatchId) return null;
    const key = highlightedBatchId.trim().toLowerCase();
    return data.stockBatches.find((b) => b.batchId.trim().toLowerCase() === key) || null;
  }, [data.stockBatches, highlightedBatchId]);

  return (
    <div className="space-y-6">
      {carryoverBanner && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold text-emerald-800">
              Linked from {carryoverBanner.sourceLabel}
              {carryoverBanner.referenceCode ? ` · ${carryoverBanner.referenceCode}` : ''}
            </p>
            <p className="text-sm font-bold text-slate-900 mt-0.5 truncate">
              {carryoverBanner.batchId || 'Batch Ready'} · {carryoverBanner.material || 'Material'}{' '}
              {carryoverBanner.weightKg ? `(${formatKg(carryoverBanner.weightKg)})` : ''}{' '}
              {carryoverBanner.rackBox ? `in ${carryoverBanner.rackBox}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {linkedBatchRecord && onSendToRecovery && !isPureCopperName(linkedBatchRecord.material) && (
              <button
                type="button"
                onClick={() => onSendToRecovery(linkedBatchRecord)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                Send Batch to Recovery
              </button>
            )}
            {linkedBatchRecord && (
              <button
                type="button"
                onClick={() => onSellFromBatch(linkedBatchRecord)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                Sell From Batch
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setCarryoverBanner(null);
                setHighlightedBatchId('');
                setSearch('');
              }}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-emerald-300 bg-white hover:bg-emerald-100 text-emerald-900 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Show All Stock
            </button>
          </div>
        </div>
      )}

      {/* Module Header Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0F172A] via-[#7C2D12] to-[#B45309] text-white p-5 sm:p-6 shadow-md shadow-amber-950/15">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'radial-gradient(circle at 88% 18%, rgba(251, 191, 36, 0.55), transparent 45%), radial-gradient(circle at 12% 85%, rgba(16, 185, 129, 0.4), transparent 45%)',
          }}
        />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <Package className="w-6 h-6 text-amber-200" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                Available Stock · Racks, Boxes &amp; Batch IDs
              </h1>
              <p className="text-xs sm:text-sm text-amber-100/90 mt-0.5">
                Synced directly to the <strong>Available_Stock</strong> Google Sheet tab with individual Rack/Box weight tracking
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full md:w-auto shrink-0">
            <button
              type="button"
              onClick={openAddBatchModal}
              className="col-span-2 sm:col-span-1 min-h-[46px] sm:min-h-[44px] px-4 py-2.5 rounded-xl bg-white text-[#9A3412] hover:bg-amber-50 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap transition-colors"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Add Box / Rack Batch</span>
            </button>
            <button
              type="button"
              onClick={() => onQuickAdd('purchase')}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-blue-600/90 hover:bg-blue-500 text-white font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <ShoppingCart className="w-4 h-4 shrink-0" />
              <span>Purchase</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/14 hover:bg-white/22 border border-white/20 text-white font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4-Column Inventory KPI Strip (2x2 on mobile) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-white/95 border border-orange-200/90 rounded-2xl p-3.5 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-snug">Batch-Tracked</p>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-orange-100 text-[#C2410C] flex items-center justify-center shrink-0">
              <Boxes className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <p className="mt-2 sm:mt-2.5 text-lg sm:text-2xl font-extrabold font-mono-num text-[#9A3412] truncate">
            {formatKg(kpis.activeTrackedKg)}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 truncate">
            {kpis.activeBatchCount} batch{kpis.activeBatchCount === 1 ? '' : 'es'} · {kpis.rackCount} racks
          </p>
        </div>

        <div className="bg-white/95 border border-emerald-200/90 rounded-2xl p-3.5 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-snug">Pure Copper</p>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <Flame className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <p className="mt-2 sm:mt-2.5 text-lg sm:text-2xl font-extrabold font-mono-num text-emerald-800 truncate">
            {formatKg(kpis.copperKg)}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 font-mono-num truncate">
            <strong className="text-slate-800">{formatINR(kpis.copperValue)}</strong>
          </p>
        </div>

        <div className="bg-white/95 border border-sky-200/90 rounded-2xl p-3.5 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-snug">Scrap &amp; Raw</p>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
              <Layers className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <p className="mt-2 sm:mt-2.5 text-lg sm:text-2xl font-extrabold font-mono-num text-sky-900 truncate">
            {formatKg(kpis.scrapKg)}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 font-mono-num truncate">
            <strong className="text-slate-800">{formatINR(kpis.scrapValue)}</strong>
          </p>
        </div>

        <div className="bg-white/95 border border-amber-200/90 rounded-2xl p-3.5 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-snug">Stock Valuation</p>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <Coins className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <p className="mt-2 sm:mt-2.5 text-lg sm:text-2xl font-extrabold font-mono-num text-slate-900 truncate">
            {formatINR(viewMode === 'batches' ? kpis.activeTrackedVal : kpis.totalLedgerValue)}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 font-mono-num truncate">
            Total {formatKg(kpis.totalLedgerKg)}
          </p>
        </div>
      </div>

      {/* Warehouse Rack / Box Occupancy Strip (Clickable Quick Filter) */}
      {rackSummaries.length > 0 && (
        <section className="bg-white/95 border border-amber-200/80 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#C2410C]" />
              <h2 className="text-sm font-bold text-slate-900">Warehouse Racks &amp; Boxes (Click to Filter)</h2>
            </div>
            {selectedRack !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSelectedRack('ALL')}
                className="text-xs font-semibold text-[#C2410C] hover:underline cursor-pointer"
              >
                Show All Racks
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {rackSummaries.map((rack) => {
              const active = selectedRack.toLowerCase() === rack.rackBox.toLowerCase();
              return (
                <button
                  key={rack.rackBox}
                  type="button"
                  onClick={() => {
                    setViewMode('batches');
                    setSelectedRack(active ? 'ALL' : rack.rackBox);
                  }}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'bg-gradient-to-br from-[#7C2D12] to-[#B45309] text-white border-[#7C2D12] shadow-sm'
                      : 'bg-slate-50 hover:bg-amber-50/70 border-slate-200 text-slate-900'
                  }`}
                >
                  <p className={`text-xs font-bold truncate ${active ? 'text-amber-100' : 'text-slate-700'}`}>
                    {rack.rackBox}
                  </p>
                  <p className={`text-base font-extrabold font-mono-num mt-1 ${active ? 'text-white' : 'text-slate-900'}`}>
                    {formatKg(rack.remainingKg)}
                  </p>
                  <p className={`text-[11px] font-mono-num mt-0.5 ${active ? 'text-amber-200' : 'text-slate-500'}`}>
                    {rack.activeBatches} active · {formatINR(rack.value)}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Filters & View Switcher */}
      <section className="bg-white/95 border border-slate-200/90 rounded-2xl p-3.5 sm:p-5 space-y-3 sm:space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="hidden sm:flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#C2410C]" />
            <h2 className="text-sm font-bold text-slate-900">Filter by Batch ID, Rack/Box, Material &amp; Date</h2>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2 max-w-full">
            <div className="overflow-x-auto no-scrollbar max-w-full">
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => setViewMode('batches')}
                  className={`min-h-[36px] sm:min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                    viewMode === 'batches'
                      ? 'bg-gradient-to-r from-[#EA580C] to-[#D97706] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Boxes className="w-3.5 h-3.5" />
                  <span>Rack / Batch IDs</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  className={`min-h-[36px] sm:min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                    viewMode === 'cards'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Materials</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`min-h-[36px] sm:min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                    viewMode === 'table'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Table</span>
                </button>
              </div>
            </div>

            {hasAnyFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="min-h-[38px] sm:min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Status & Category Toggles (horizontally scrollable on mobile) */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-3">
          <div className="overflow-x-auto no-scrollbar max-w-full">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl whitespace-nowrap">
              {(
                [
                  { id: 'all', label: 'All Stock' },
                  { id: 'in_stock', label: 'Available' },
                  { id: 'low', label: 'Low (<100 kg)' },
                  { id: 'out', label: 'Depleted' },
                ] as Array<{ id: StockStatusFilter; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatusFilter(opt.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                    statusFilter === opt.id
                      ? 'bg-gradient-to-r from-[#EA580C] to-[#D97706] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto no-scrollbar max-w-full">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl whitespace-nowrap">
              {(
                [
                  { id: 'all', label: 'All Types' },
                  { id: 'copper', label: 'Pure Copper' },
                  { id: 'scrap', label: 'Scrap Only' },
                ] as Array<{ id: StockCategoryFilter; label: string }>
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                    categoryFilter === cat.id
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Search + Collapsible Mobile Dropdowns */}
        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 sm:gap-3">
          <div className="col-span-2 lg:col-span-2 flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Batch ID, Rack/Box, material..."
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-[#C2410C]"
              />
            </div>
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              aria-expanded={mobileFiltersOpen}
              className={`sm:hidden min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                mobileFiltersOpen || selectedRack !== 'ALL' || selectedItem !== 'ALL' || fromDate || toDate
                  ? 'border-orange-300 bg-orange-50 text-[#9A3412]'
                  : 'border-slate-300 bg-slate-50 text-slate-700'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" />
              <span>Filters</span>
              {mobileFiltersOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          <select
            aria-label="Filter by Rack or Box"
            value={selectedRack}
            onChange={(e) => setSelectedRack(e.target.value)}
            className={`${
              mobileFiltersOpen ? 'block' : 'hidden'
            } sm:block col-span-2 sm:col-span-1 min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-[#C2410C]`}
          >
            <option value="ALL">All Racks / Boxes</option>
            {rackSummaries.map((r) => (
              <option key={r.rackBox} value={r.rackBox}>
                {r.rackBox} ({formatKg(r.remainingKg)})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Item Type"
            value={selectedItem}
            onChange={(e) => setSelectedItem(e.target.value)}
            className={`${
              mobileFiltersOpen ? 'block' : 'hidden'
            } sm:block col-span-2 sm:col-span-1 min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-[#C2410C]`}
          >
            <option value="ALL">All Materials</option>
            {itemOptions.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="From Date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className={`${
              mobileFiltersOpen ? 'block' : 'hidden'
            } sm:block min-h-[44px] px-2.5 sm:px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono-num text-slate-900 focus:outline-none focus:bg-white focus:border-[#C2410C]`}
          />

          <input
            type="date"
            aria-label="To Date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className={`${
              mobileFiltersOpen ? 'block' : 'hidden'
            } sm:block min-h-[44px] px-2.5 sm:px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono-num text-slate-900 focus:outline-none focus:bg-white focus:border-[#C2410C]`}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              {viewMode === 'batches' ? (
                <>
                  Showing <strong className="text-slate-900">{filteredBatches.length}</strong> tracked batch
                  {filteredBatches.length === 1 ? '' : 'es'}
                </>
              ) : (
                <>
                  Showing <strong className="text-slate-900">{filteredStocks.length}</strong> material
                  {filteredStocks.length === 1 ? '' : 's'}
                </>
              )}
            </span>
            {viewMode !== 'batches' && (
              <select
                aria-label="Filter by Party"
                value={selectedParty}
                onChange={(e) => setSelectedParty(e.target.value)}
                className="min-h-[32px] px-2 py-1 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800"
              >
                <option value="ALL">All Parties</option>
                {partyOptions.map((party) => (
                  <option key={party} value={party}>
                    {party}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="stock-sort" className="text-slate-600 font-medium">
              Sort by:
            </label>
            <select
              id="stock-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as StockSortOption)}
              className="min-h-[34px] px-2.5 py-1 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#C2410C]"
            >
              <option value="stock_desc">Highest Weight (kg)</option>
              <option value="value_desc">Highest Value (₹)</option>
              <option value="stock_asc">Lowest Weight (kg)</option>
              <option value="name_asc">Material Name (A–Z)</option>
            </select>
          </div>
        </div>
      </section>

      {/* VIEW 1: RACK / BOX & BATCH ID TRACKER */}
      {viewMode === 'batches' ? (
        filteredBatches.length === 0 ? (
          <section className="bg-white/95 border border-slate-200 rounded-2xl p-10 text-center space-y-3 shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 text-[#C2410C] flex items-center justify-center mx-auto">
              <Boxes className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900">No tracked stock batches found</h3>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
              Add a Purchase, Gate In entry, or manual Box/Rack Batch to track exact weight by Batch ID and Rack/Box location.
            </p>
            <div className="pt-2 flex justify-center gap-3">
              <button
                type="button"
                onClick={openAddBatchModal}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#D97706] text-white text-sm font-bold cursor-pointer"
              >
                + Add Box / Rack Batch
              </button>
            </div>
          </section>
        ) : (
          <div className="space-y-3">
            {filteredBatches.map((batch) => {
              const st = getStockStatus(batch.remainingKg);
              const pctRemaining =
                batch.initialKg > 0
                  ? Math.min(100, Math.max(0, Math.round((batch.remainingKg / batch.initialKg) * 100)))
                  : 0;
              return (
                <article
                  key={`${batch.rowNumber}-${batch.batchId}`}
                  className="bg-white/95 border border-slate-200/90 hover:border-amber-300 rounded-2xl p-4 sm:p-5 transition-colors shadow-xs space-y-3.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                        <span className="font-mono-num font-bold text-slate-900">{batch.batchId}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#C2410C] inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          <span>{batch.rackBox}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{formatDisplayDate(batch.date)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{batch.sourceType}</span>
                        {batch.gatePassNo && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num text-teal-700">Gate {batch.gatePassNo}</span>
                          </>
                        )}
                      </div>

                      <h3 className="mt-1 text-base sm:text-lg font-extrabold text-slate-900">
                        {batch.material}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 font-mono-num">
                        <span className={`font-bold ${st.textClass}`}>{st.label}</span>
                        <span aria-hidden="true"> · </span>
                        <span>Initial {formatKg(batch.initialKg)}</span>
                        <span aria-hidden="true"> · </span>
                        <span>Consumed {formatKg(batch.consumedKg)}</span>
                        {batch.ratePerKg > 0 && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>Rate {formatINR(batch.ratePerKg)}/kg</span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="sm:text-right shrink-0">
                      <p className="text-[11px] font-semibold text-slate-500">Remaining in Box/Rack</p>
                      <p className={`text-2xl font-extrabold font-mono-num ${st.textClass}`}>
                        {formatKg(batch.remainingKg)}
                      </p>
                      <p className="text-xs font-bold font-mono-num text-slate-700 mt-0.5">
                        Value {formatINR(batch.stockValue)}
                      </p>
                    </div>
                  </div>

                  {/* Remaining Batch Fill Bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-500">
                      <span>Remaining {pctRemaining}% of original lot</span>
                      <span>
                        {formatKg(batch.remainingKg)} / {formatKg(batch.initialKg)}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${st.barClass} transition-all duration-300`}
                        style={{ width: `${pctRemaining}%` }}
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {batch.remainingKg > 0.01 && (
                        <button
                          type="button"
                          onClick={() => onSellFromBatch(batch)}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#047857] to-[#0D9488] hover:from-[#065F46] hover:to-[#0F766E] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition-all"
                        >
                          <IndianRupee className="w-3.5 h-3.5" />
                          <span>Sell From This Batch</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditBatchModal(batch)}
                        className="min-h-[40px] px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 hover:bg-amber-100 text-[#9A3412] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Move Rack / Edit</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setDeleteBatchTarget(batch)}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : filteredStocks.length === 0 ? (
        <section className="bg-white/95 border border-slate-200 rounded-2xl p-10 text-center space-y-3 shadow-xs">
          <h3 className="text-base font-bold text-slate-900">No matching materials found</h3>
          <button
            type="button"
            onClick={handleResetFilters}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold cursor-pointer"
          >
            Reset Filters
          </button>
        </section>
      ) : viewMode === 'table' ? (
        <section className="bg-white/95 border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                  <th className="py-3.5 px-4">Material</th>
                  <th className="py-3.5 px-3 text-right">Bought (kg)</th>
                  <th className="py-3.5 px-3 text-right">Recovered (+kg)</th>
                  <th className="py-3.5 px-3 text-right">Recovery Used (−kg)</th>
                  <th className="py-3.5 px-3 text-right">Sold (−kg)</th>
                  <th className="py-3.5 px-3 text-right">Available (kg)</th>
                  <th className="py-3.5 px-3 text-right">Avg Cost/kg</th>
                  <th className="py-3.5 px-4 text-right">Stock Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredStocks.map((m) => {
                  const st = getStockStatus(m.stockKg);
                  const isCopper = isPureCopperName(m.material, m.isCopperOutputBucket);
                  return (
                    <tr key={m.material} className="hover:bg-amber-50/40 transition-colors">
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-slate-900">{m.material}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          <span>{isCopper ? 'Pure Copper' : 'Scrap Material'}</span>
                          <span aria-hidden="true"> · </span>
                          <span className={`font-semibold ${st.textClass}`}>{st.label}</span>
                        </p>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono-num text-slate-700">{formatKg(m.purchasedKg)}</td>
                      <td className="py-3.5 px-3 text-right font-mono-num text-emerald-700">
                        {m.copperOutputKg > 0 ? `+${formatKg(m.copperOutputKg)}` : '—'}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono-num text-amber-700">
                        {m.recoveryInputKg > 0 ? `−${formatKg(m.recoveryInputKg)}` : '—'}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono-num text-sky-700">
                        {m.soldKg > 0 ? `−${formatKg(m.soldKg)}` : '—'}
                      </td>
                      <td className={`py-3.5 px-3 text-right font-mono-num font-extrabold ${st.textClass}`}>
                        {formatKg(m.stockKg)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono-num text-slate-700">
                        {m.avgCostPerKg > 0 ? formatINR(m.avgCostPerKg) : '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num font-bold text-slate-900">
                        {formatINR(m.stockValue)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-900 text-white text-sm font-bold">
                  <td className="py-3.5 px-4">Total ({filteredStocks.length} items)</td>
                  <td className="py-3.5 px-3 text-right font-mono-num">
                    {formatKg(round2(filteredStocks.reduce((s, m) => s + m.purchasedKg, 0)))}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono-num text-emerald-300">
                    +{formatKg(round2(filteredStocks.reduce((s, m) => s + m.copperOutputKg, 0)))}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono-num text-amber-300">
                    −{formatKg(round2(filteredStocks.reduce((s, m) => s + m.recoveryInputKg, 0)))}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono-num text-sky-300">
                    −{formatKg(round2(filteredStocks.reduce((s, m) => s + m.soldKg, 0)))}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono-num text-amber-200">
                    {formatKg(kpis.totalLedgerKg)}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono-num text-slate-400">—</td>
                  <td className="py-3.5 px-4 text-right font-mono-num text-white">
                    {formatINR(kpis.totalLedgerValue)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      ) : (
        <div className="space-y-4">
          {filteredStocks.map((item) => {
            const st = getStockStatus(item.stockKg);
            const isCopper = isPureCopperName(item.material, item.isCopperOutputBucket);
            const isExpanded = expandedMaterial === item.material;
            const barPercent = Math.min(
              100,
              Math.max(item.stockKg > 0 ? 5 : 0, Math.round((Math.max(0, item.stockKg) / maxStockWeight) * 100))
            );
            const fillGradient = isCopper ? 'from-[#EA580C] to-[#F59E0B]' : st.barClass;

            return (
              <article
                key={item.material}
                className="bg-white/95 border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs"
              >
                <div className="p-4 sm:p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
                          {item.material}
                        </h3>
                        {item.stockKg < -0.01 && <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        <span>{isCopper ? 'Pure Copper Inventory' : 'Scrap Raw Material'}</span>
                        <span aria-hidden="true"> · </span>
                        <span className={`font-semibold ${st.textClass}`}>{st.label}</span>
                        {item.avgCostPerKg > 0 && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono-num">Avg Cost {formatINR(item.avgCostPerKg)}/kg</span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="sm:text-right shrink-0">
                      <p className={`text-2xl font-extrabold font-mono-num ${st.textClass}`}>
                        {formatKg(item.stockKg)}
                      </p>
                      <p className="text-xs sm:text-sm font-bold font-mono-num text-slate-700 mt-0.5">
                        Valuation {formatINR(item.stockValue)}
                      </p>
                    </div>
                  </div>

                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${fillGradient} transition-all duration-300`}
                      style={{ width: `${barPercent}%` }}
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-xs">
                    <div className="py-2 px-3 rounded-xl bg-blue-50/70">
                      <p className="text-slate-600 font-medium">Purchased In</p>
                      <p className="mt-0.5 text-sm font-bold font-mono-num text-blue-800">+{formatKg(item.purchasedKg)}</p>
                    </div>
                    <div className="py-2 px-3 rounded-xl bg-emerald-50/70">
                      <p className="text-slate-600 font-medium">Recovered Output</p>
                      <p className="mt-0.5 text-sm font-bold font-mono-num text-emerald-800">+{formatKg(item.copperOutputKg)}</p>
                    </div>
                    <div className="py-2 px-3 rounded-xl bg-amber-50/70">
                      <p className="text-slate-600 font-medium">Recovery Consumed</p>
                      <p className="mt-0.5 text-sm font-bold font-mono-num text-amber-900">−{formatKg(item.recoveryInputKg)}</p>
                    </div>
                    <div className="py-2 px-3 rounded-xl bg-slate-100/90">
                      <p className="text-slate-600 font-medium">Sold Out</p>
                      <p className="mt-0.5 text-sm font-bold font-mono-num text-slate-900">−{formatKg(item.soldKg)}</p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setExpandedMaterial((prev) => (prev === item.material ? null : item.material))}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>{isExpanded ? 'Hide Stock Ledger' : 'View Movement History'}</span>
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onQuickAdd('purchase')}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        <span>Buy More</span>
                      </button>
                      {!isCopper && (
                        <button
                          type="button"
                          onClick={() => onQuickAdd('recovery')}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Flame className="w-3.5 h-3.5" />
                          <span>Recover</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onQuickAdd('sale')}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <IndianRupee className="w-3.5 h-3.5" />
                        <span>Sell</span>
                      </button>
                    </div>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-slate-200 bg-slate-50/80 px-4 sm:px-5 py-4">
                    <p className="text-xs font-bold text-slate-700 mb-3">
                      Stock Movement History — {item.material} ({movementsByMaterial.length})
                    </p>
                    {movementsByMaterial.length === 0 ? (
                      <p className="text-xs text-slate-500 py-2">No movement records match active filters.</p>
                    ) : (
                      <div className="divide-y divide-slate-200/70 bg-white rounded-xl border border-slate-200/80 overflow-hidden">
                        {movementsByMaterial.map((mv) => {
                          const isInflow = mv.weightDeltaKg >= 0;
                          return (
                            <div key={mv.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <div
                                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                                    isInflow ? 'bg-emerald-100 text-emerald-700' : 'bg-orange-100 text-orange-700'
                                  }`}
                                >
                                  {isInflow ? <ArrowDownLeft className="w-3.5 h-3.5" /> : <ArrowUpRight className="w-3.5 h-3.5" />}
                                </div>
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-900 truncate">
                                    {mv.type} · {mv.partyOrNote}
                                  </p>
                                  <p className="text-slate-500 font-mono-num mt-0.5">
                                    {formatDisplayDate(mv.date)}
                                    {mv.type === 'Purchase' || mv.type === 'Sale'
                                      ? ` · Rate ${formatINR(mv.rateOrCost)}/kg · Total ${formatINR(mv.value)}`
                                      : mv.value > 0
                                      ? ` · Recovery Cost ${formatINR(mv.value)}`
                                      : ''}
                                  </p>
                                </div>
                              </div>
                              <span className={`font-mono-num font-bold whitespace-nowrap shrink-0 ${isInflow ? 'text-emerald-700' : 'text-rose-700'}`}>
                                {isInflow ? '+' : '−'}
                                {formatKg(Math.abs(mv.weightDeltaKg))}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Move Rack-Box Batch Modal */}
      <FormModal
        isOpen={batchModalOpen}
        title={editingBatch ? 'Move Rack / Edit Stock Batch' : 'Register Stock Batch (Box / Rack)'}
        subtitle="Saved directly to the Available_Stock tab in your Google Sheet"
        onClose={() => setBatchModalOpen(false)}
      >
        <form onSubmit={handleBatchSubmit} className="space-y-4">
          {!editingBatch && (data.purchases.length > 0 || data.gateLogs.some((g) => g.direction === 'Gate In')) && (
            <div className="p-3 rounded-xl bg-sky-50/80 border border-sky-200 space-y-1.5">
              <label
                htmlFor="stock-source-ref"
                className="block text-xs font-bold text-sky-950"
              >
                Import Reference from Purchase / Gate In (Auto-Fill)
              </label>
              <select
                id="stock-source-ref"
                value={selectedRefKey}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedRefKey(val);
                  if (!val) return;
                  if (val.startsWith('P:')) {
                    const rowNum = Number(val.slice(2));
                    const p = data.purchases.find((item) => item.rowNumber === rowNum);
                    if (p) {
                      if (p.batchId) setBId(p.batchId);
                      setBDate(p.date || getTodayISO());
                      setBMaterial(p.material);
                      if (p.rackBox) setBRackBox(p.rackBox);
                      setBInitialKg(String(p.weightKg));
                      setBConsumedKg('0');
                      setBRatePerKg(String(p.ratePerKg));
                      setBSourceType('Purchase');
                    }
                  } else if (val.startsWith('G:')) {
                    const rowNum = Number(val.slice(2));
                    const g = data.gateLogs.find((item) => item.rowNumber === rowNum);
                    if (g) {
                      if (g.batchId) setBId(g.batchId);
                      setBDate(g.date || getTodayISO());
                      setBMaterial(g.material);
                      if (g.rackBox) setBRackBox(g.rackBox);
                      setBInitialKg(String(g.netScaleKg));
                      setBConsumedKg('0');
                      setBSourceType('Gate In');
                      setBGatePassNo(g.gatePassNo);
                    }
                  }
                }}
                className="w-full min-h-[42px] px-3 py-2 bg-white border border-sky-300 rounded-xl text-xs font-mono-num text-slate-900"
              >
                <option value="">-- Optional: Pick Purchase or Gate In Entry --</option>
                {data.gateLogs
                  .filter((g) => g.direction === 'Gate In')
                  .slice(0, 12)
                  .map((g) => (
                    <option key={`G:${g.rowNumber}`} value={`G:${g.rowNumber}`}>
                      Gate In · {g.gatePassNo} · {g.partyName} · {g.material} ({formatKg(g.netScaleKg)})
                    </option>
                  ))}
                {data.purchases.slice(0, 12).map((p) => (
                  <option key={`P:${p.rowNumber}`} value={`P:${p.rowNumber}`}>
                    Purchase · {p.supplier} · {p.material} ({formatKg(p.weightKg)} @ {formatINR(p.ratePerKg)}/kg)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unique Batch ID</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  required
                  value={bId}
                  onChange={(e) => setBId(e.target.value)}
                  className="flex-1 min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono-num font-bold"
                />
                {!editingBatch && (
                  <button
                    type="button"
                    onClick={() => setBId(generateBatchId('B'))}
                    className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 flex items-center justify-center cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4 text-slate-600" />
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
              <input
                type="date"
                required
                value={bDate}
                onChange={(e) => setBDate(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Material</label>
              <input
                type="text"
                required
                list="batch-materials-list"
                value={bMaterial}
                onChange={(e) => setBMaterial(e.target.value)}
                placeholder="e.g. Copper, Copper Wire Scrap"
                className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm"
              />
              <datalist id="batch-materials-list">
                {Array.from(new Set([...SUGGESTED_MATERIALS, ...itemOptions])).map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Rack / Box Location</label>
              <input
                type="text"
                required
                list="batch-rack-list"
                value={bRackBox}
                onChange={(e) => setBRackBox(e.target.value)}
                placeholder="e.g. Vault Rack 1 - Box 02"
                className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold"
              />
              <datalist id="batch-rack-list">
                {rackOptions.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Initial Weight (kg)</label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                value={bInitialKg}
                onChange={(e) => setBInitialKg(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Consumed (kg)</label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                value={bConsumedKg}
                onChange={(e) => setBConsumedKg(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Cost Rate (₹/kg)</label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={bRatePerKg}
                onChange={(e) => setBRatePerKg(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Source Type</label>
              <select
                value={bSourceType}
                onChange={(e) => setBSourceType(e.target.value as StockBatchSource)}
                className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm"
              >
                <option value="Opening">Opening / Manual Box</option>
                <option value="Purchase">Purchase</option>
                <option value="Recovery">Recovery Output</option>
                <option value="Gate In">Gate In Weighbridge</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Gate Pass # (Optional)</label>
              <input
                type="text"
                value={bGatePassNo}
                onChange={(e) => setBGatePassNo(e.target.value)}
                placeholder="e.g. APT-GIN-261213-101"
                className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono-num"
              />
            </div>
          </div>

          {batchFormError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {batchFormError}
            </div>
          )}

          <div className="flex gap-2.5 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#D97706] hover:from-[#C2410C] hover:to-[#B45309] text-white font-bold text-sm cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingBatch ? 'Update Batch & Rack' : 'Save Stock Batch'}
            </button>
            <button
              type="button"
              onClick={() => setBatchModalOpen(false)}
              className="min-h-[46px] px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmDeleteModal
        isOpen={Boolean(deleteBatchTarget)}
        title="Delete Stock Batch?"
        description={
          deleteBatchTarget
            ? `Delete stock batch ${deleteBatchTarget.batchId} (${deleteBatchTarget.material} in ${deleteBatchTarget.rackBox})?`
            : ''
        }
        deleting={saving}
        onCancel={() => setDeleteBatchTarget(null)}
        onConfirm={async () => {
          if (!deleteBatchTarget) return;
          const ok = await onDeleteBatch(deleteBatchTarget.rowNumber);
          if (ok) setDeleteBatchTarget(null);
        }}
      />
    </div>
  );
};
