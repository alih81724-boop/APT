import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Share2,
  IndianRupee,
  ShieldCheck,
  Boxes,
  MapPin,
  Lock,
  AlertTriangle,
  GitBranch,
  List,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { SUGGESTED_MATERIALS } from '../config';
import {
  ActivePaymentMode,
  AppSettings,
  GateLogRecord,
  MaterialStockSummary,
  NavTab,
  PartyRecord,
  PaymentMode,
  PaymentRecord,
  PurchaseRecord,
  RecoveryRecord,
  SaleRecord,
  StockBatchRecord,
  StoredPaymentProof,
} from '../types';
import {
  daysSinceDate,
  formatDisplayDate,
  formatINR,
  formatKg,
  getTodayISO,
  round2,
} from '../utils/formatters';
import { buildSaleInvoicePayload, InvoicePayload } from '../utils/pdfGenerator';
import {
  generateProofId,
  resolveOrSynthesizeProof,
  savePaymentProof,
} from '../services/proofStore';
import { FormModal } from '../components/FormModal';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { InvoiceShareModal } from '../components/InvoiceShareModal';
import { PaymentProofDraft, PaymentProofInput } from '../components/PaymentProofInput';
import { PaymentProofModal } from '../components/PaymentProofModal';
import {
  DatePreset,
  getDatePresetRange,
  isDateWithinRange,
  LedgerFilterBar,
} from '../components/LedgerFilterBar';
import {
  SaleOrderCycleBoard,
  SaleOrderCycleModal,
} from '../components/SaleOrderCycleView';
import {
  buildAllSaleOrderCycles,
  SaleOrderCycleMap,
} from '../utils/orderCycleMapper';
import { WorkflowCarryover } from '../utils/workflow';

export interface SaleFormInput {
  date: string;
  buyer: string;
  material: string;
  weightKg: number;
  ratePerKg: number;
  received: number;
  paymentMode: PaymentMode;
  paymentRef: string;
  proofId: string;
  batchId?: string;
  rackBox?: string;
}

interface SalesScreenProps {
  sales: SaleRecord[];
  purchases: PurchaseRecord[];
  recovery: RecoveryRecord[];
  gateLogs: GateLogRecord[];
  payments: PaymentRecord[];
  parties: PartyRecord[];
  settings: AppSettings;
  materialStocks: MaterialStockSummary[];
  stockBatches: StockBatchRecord[];
  overdueDays: number;
  saving: boolean;
  autoOpenAdd: boolean;
  onAutoOpenHandled: () => void;
  preselectedBatch?: StockBatchRecord | null;
  onPreselectedBatchHandled?: () => void;
  onNavigateWithCarryover: (tab: NavTab, carryover?: WorkflowCarryover) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
  onAdd: (input: SaleFormInput) => Promise<boolean>;
  onUpdate: (rowNumber: number, input: SaleFormInput) => Promise<boolean>;
  onDelete: (rowNumber: number) => Promise<boolean>;
}

type FilterMode = 'all' | 'pending' | 'received';
type SalesViewMode = 'ledger' | 'order_cycle';

export const SalesScreen: React.FC<SalesScreenProps> = ({
  sales,
  purchases,
  recovery,
  gateLogs,
  payments,
  parties,
  settings,
  materialStocks,
  stockBatches,
  overdueDays,
  saving,
  autoOpenAdd,
  onAutoOpenHandled,
  preselectedBatch,
  onPreselectedBatchHandled,
  onNavigateWithCarryover,
  onNotify,
  onAdd,
  onUpdate,
  onDelete,
}) => {
  const [viewMode, setViewMode] = useState<SalesViewMode>('ledger');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedParty, setSelectedParty] = useState('ALL');
  const [selectedItem, setSelectedItem] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SaleRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SaleRecord | null>(null);
  const [shareInvoice, setShareInvoice] = useState<InvoicePayload | null>(null);
  const [inspectingCycle, setInspectingCycle] = useState<SaleOrderCycleMap | null>(null);
  const [viewingProof, setViewingProof] = useState<{
    proof: StoredPaymentProof;
    phone?: string;
  } | null>(null);

  const [date, setDate] = useState(getTodayISO());
  const [buyer, setBuyer] = useState('');
  const [material, setMaterial] = useState('Copper');
  const [weightKg, setWeightKg] = useState('');
  const [ratePerKg, setRatePerKg] = useState('');
  const [received, setReceived] = useState('');
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [rackBox, setRackBox] = useState('');
  const [proofDraft, setProofDraft] = useState<PaymentProofDraft>({
    mode: 'UPI',
    referenceNo: '',
    proofType: 'screenshot',
    imageDataUrl: '',
    signerName: '',
  });
  const [formError, setFormError] = useState('');

  const selectableBatches = useMemo(() => {
    const editingBatchKey = (editing?.batchId || '').trim().toLowerCase();
    return [...stockBatches]
      .filter((b) => {
        if (b.remainingKg > 0.01) return true;
        return Boolean(editingBatchKey && b.batchId.trim().toLowerCase() === editingBatchKey);
      })
      .sort((a, b) => b.remainingKg - a.remainingKg);
  }, [stockBatches, editing]);

  const selectedBatch = useMemo(() => {
    const key = selectedBatchId.trim().toLowerCase();
    if (!key) return null;
    return stockBatches.find((b) => b.batchId.trim().toLowerCase() === key) || null;
  }, [stockBatches, selectedBatchId]);

  const maxAllowedBatchWeight = useMemo(() => {
    if (!selectedBatch) return null;
    if (
      editing &&
      editing.batchId &&
      editing.batchId.trim().toLowerCase() === selectedBatch.batchId.trim().toLowerCase()
    ) {
      return round2(selectedBatch.remainingKg + editing.weightKg);
    }
    return round2(selectedBatch.remainingKg);
  }, [selectedBatch, editing]);

  const openAddModal = (lockedBatch?: StockBatchRecord | null) => {
    setEditing(null);
    setDate(getTodayISO());
    setBuyer('');
    if (lockedBatch) {
      setSelectedBatchId(lockedBatch.batchId);
      setMaterial(lockedBatch.material);
      setRackBox(lockedBatch.rackBox);
      setWeightKg(String(round2(lockedBatch.remainingKg)));
    } else {
      const defaultBatch = stockBatches.find((b) => b.remainingKg > 0.01) || null;
      setSelectedBatchId(defaultBatch ? defaultBatch.batchId : '');
      setMaterial(defaultBatch ? defaultBatch.material : 'Copper');
      setRackBox(defaultBatch ? defaultBatch.rackBox : '');
      setWeightKg('');
    }
    setRatePerKg('');
    setReceived('0');
    setProofDraft({
      mode: 'UPI',
      referenceNo: '',
      proofType: 'screenshot',
      imageDataUrl: '',
      signerName: '',
    });
    setFormError('');
    setModalOpen(true);
  };

  useEffect(() => {
    if (preselectedBatch) {
      openAddModal(preselectedBatch);
      onPreselectedBatchHandled?.();
    }
  }, [preselectedBatch]);

  useEffect(() => {
    if (autoOpenAdd) {
      openAddModal();
      onAutoOpenHandled();
    }
  }, [autoOpenAdd, onAutoOpenHandled]);

  const openEditModal = (rec: SaleRecord) => {
    setEditing(rec);
    setDate(rec.date || getTodayISO());
    setBuyer(rec.buyer);
    setMaterial(rec.material);
    setWeightKg(String(rec.weightKg));
    setRatePerKg(String(rec.ratePerKg));
    setReceived(String(rec.received));
    setSelectedBatchId(rec.batchId || '');
    setRackBox(rec.rackBox || '');
    const activeMode: ActivePaymentMode =
      rec.paymentMode && rec.paymentMode !== 'Unpaid' ? rec.paymentMode : 'UPI';
    const existingProof =
      rec.received > 0
        ? resolveOrSynthesizeProof({
            proofId: rec.proofId,
            mode: activeMode,
            referenceNo: rec.paymentRef,
            partyName: rec.buyer,
            amount: rec.received,
            date: rec.date,
            directionLabel: 'Received from Buyer (Sale)',
          })
        : null;
    setProofDraft({
      mode: activeMode,
      referenceNo: rec.paymentRef || '',
      proofType: existingProof?.proofType || (activeMode === 'Cash' ? 'cash_signature' : 'screenshot'),
      imageDataUrl: existingProof?.imageDataUrl || '',
      signerName: rec.buyer,
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleBatchSelectChange = (batchIdValue: string) => {
    setSelectedBatchId(batchIdValue);
    const matched = stockBatches.find(
      (b) => b.batchId.trim().toLowerCase() === batchIdValue.trim().toLowerCase()
    );
    if (matched) {
      setMaterial(matched.material);
      setRackBox(matched.rackBox);
    } else {
      setRackBox('');
    }
  };

  const openProofViewer = (rec: SaleRecord) => {
    const activeMode: ActivePaymentMode =
      rec.paymentMode && rec.paymentMode !== 'Unpaid' ? rec.paymentMode : 'Cash';
    const matchedParty = parties.find(
      (p) => p.name.trim().toLowerCase() === rec.buyer.trim().toLowerCase()
    );
    const resolved = resolveOrSynthesizeProof({
      proofId: rec.proofId,
      mode: activeMode,
      referenceNo: rec.paymentRef || `APT-S-${rec.rowNumber}`,
      partyName: rec.buyer,
      amount: rec.received,
      date: rec.date,
      directionLabel: 'Received from Buyer (Sale)',
      notes: `${rec.material} · ${formatKg(rec.weightKg)} @ ${formatINR(rec.ratePerKg)}/kg`,
    });
    setViewingProof({ proof: resolved, phone: matchedParty?.phone });
  };

  const buyerOptions = useMemo(() => {
    const names = new Set<string>();
    parties
      .filter((p) => p.type === 'Buyer' || p.type === 'Both')
      .forEach((p) => names.add(p.name));
    sales.forEach((s) => {
      if (s.buyer) names.add(s.buyer);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [parties, sales]);

  const materialOptions = useMemo(() => {
    const set = new Set<string>(['Copper', ...materialStocks.map((m) => m.material), ...SUGGESTED_MATERIALS]);
    return Array.from(set);
  }, [materialStocks]);

  const selectedMaterialStock = useMemo(() => {
    const k = material.trim().toLowerCase();
    return materialStocks.find((m) => m.material.toLowerCase() === k);
  }, [material, materialStocks]);

  const filterItemOptions = useMemo(() => {
    const map = new Map<string, string>();
    sales.forEach((s) => {
      const m = s.material.trim();
      if (m) map.set(m.toLowerCase(), m);
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [sales]);

  const partySelectOptions = useMemo(
    () => buyerOptions.map((name) => ({ value: name, label: name })),
    [buyerOptions]
  );

  const handleSelectDatePreset = (preset: Exclude<DatePreset, 'custom'>) => {
    setDatePreset(preset);
    const range = getDatePresetRange(preset);
    setFromDate(range.from);
    setToDate(range.to);
  };

  const handleFromDateChange = (val: string) => {
    setFromDate(val);
    setDatePreset(val || toDate ? 'custom' : 'all');
  };

  const handleToDateChange = (val: string) => {
    setToDate(val);
    setDatePreset(fromDate || val ? 'custom' : 'all');
  };

  const hasActiveFilters =
    Boolean(fromDate) ||
    Boolean(toDate) ||
    selectedParty !== 'ALL' ||
    selectedItem !== 'ALL' ||
    filter !== 'all' ||
    Boolean(search.trim());

  const handleResetFilters = () => {
    setDatePreset('all');
    setFromDate('');
    setToDate('');
    setSelectedParty('ALL');
    setSelectedItem('ALL');
    setFilter('all');
    setSearch('');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const partyKey = selectedParty !== 'ALL' ? selectedParty.trim().toLowerCase() : '';
    const itemKey = selectedItem !== 'ALL' ? selectedItem.trim().toLowerCase() : '';
    return [...sales]
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.rowNumber - a.rowNumber)
      .filter((s) => {
        if (!isDateWithinRange(s.date, fromDate, toDate)) return false;
        if (partyKey && s.buyer.trim().toLowerCase() !== partyKey) return false;
        if (itemKey && s.material.trim().toLowerCase() !== itemKey) return false;
        if (filter === 'pending' && s.balance <= 0) return false;
        if (filter === 'received' && s.balance > 0) return false;
        if (!q) return true;
        return (
          s.buyer.toLowerCase().includes(q) ||
          s.material.toLowerCase().includes(q) ||
          s.date.toLowerCase().includes(q) ||
          (s.batchId || '').toLowerCase().includes(q) ||
          (s.rackBox || '').toLowerCase().includes(q)
        );
      });
  }, [sales, search, filter, fromDate, toDate, selectedParty, selectedItem]);

  const totals = useMemo(() => {
    let weight = 0;
    let amount = 0;
    let receivedSum = 0;
    let balanceSum = 0;
    for (const s of filtered) {
      weight += s.weightKg;
      amount += s.total;
      receivedSum += s.received;
      if (s.balance > 0) balanceSum += s.balance;
    }
    return {
      weight: round2(weight),
      amount: round2(amount),
      received: round2(receivedSum),
      balance: round2(balanceSum),
    };
  }, [filtered]);

  const orderCycles = useMemo(
    () =>
      buildAllSaleOrderCycles(filtered, {
        purchases,
        recovery,
        stockBatches,
        gateLogs,
        payments,
        overdueDays,
      }),
    [filtered, purchases, recovery, stockBatches, gateLogs, payments, overdueDays]
  );

  const cycleBySaleRow = useMemo(() => {
    const map = new Map<number, SaleOrderCycleMap>();
    orderCycles.forEach((c) => map.set(c.sale.rowNumber, c));
    return map;
  }, [orderCycles]);

  const numWeight = Number(weightKg) || 0;
  const numRate = Number(ratePerKg) || 0;
  const numReceived = Number(received) || 0;
  const calcTotal = round2(numWeight * numRate);
  const calcBalance = round2(calcTotal - numReceived);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!date.trim()) {
      setFormError('Please select a date.');
      return;
    }
    if (!buyer.trim()) {
      setFormError('Please enter buyer name.');
      return;
    }
    if (!material.trim()) {
      setFormError('Please enter material name.');
      return;
    }
    if (numWeight <= 0 || numRate <= 0) {
      setFormError('Weight and Rate per kg must be greater than 0.');
      return;
    }
    if (numReceived < 0) {
      setFormError('Received amount cannot be negative.');
      return;
    }

    // Anti-theft batch lock validation
    if (selectableBatches.length > 0 && !selectedBatchId.trim()) {
      setFormError(
        'Anti-theft stock lock: select a Stock Batch ID (Rack / Box) to deduct this sale from.'
      );
      return;
    }
    if (selectedBatch && maxAllowedBatchWeight !== null && numWeight > maxAllowedBatchWeight + 0.01) {
      setFormError(
        `Sale weight (${formatKg(numWeight)}) exceeds Batch ${selectedBatch.batchId} remaining balance (${formatKg(
          maxAllowedBatchWeight
        )} in ${selectedBatch.rackBox}). Reduce weight or split across batches.`
      );
      return;
    }

    let finalMode: PaymentMode = 'Unpaid';
    let finalRef = '';
    let finalProofId = '';

    if (numReceived > 0) {
      if (!proofDraft.referenceNo.trim()) {
        setFormError(
          proofDraft.mode === 'Cash'
            ? 'Payment proof required: enter or generate a Cash Voucher / Receipt Number.'
            : `Payment proof required: enter the ${proofDraft.mode} UTR / Reference Number.`
        );
        return;
      }
      if (!proofDraft.imageDataUrl) {
        setFormError(
          proofDraft.mode === 'Cash'
            ? 'Cash proof image required: sign the Digital Cash Voucher or upload a photo of the cash slip.'
            : `Payment proof image required: upload the ${proofDraft.mode} payment screenshot or receipt photo.`
        );
        return;
      }

      finalMode = proofDraft.mode;
      finalRef = proofDraft.referenceNo.trim();
      finalProofId = editing?.proofId?.trim() || generateProofId(proofDraft.mode);

      savePaymentProof({
        id: finalProofId,
        mode: proofDraft.mode,
        proofType: proofDraft.proofType,
        referenceNo: finalRef,
        partyName: buyer.trim(),
        amount: numReceived,
        date,
        notes: `${material.trim()} · ${formatKg(numWeight)} @ ${formatINR(numRate)}/kg`,
        imageDataUrl: proofDraft.imageDataUrl,
        createdAt: new Date().toISOString(),
      });
    }

    const payload: SaleFormInput = {
      date,
      buyer: buyer.trim(),
      material: material.trim(),
      weightKg: numWeight,
      ratePerKg: numRate,
      received: numReceived,
      paymentMode: finalMode,
      paymentRef: finalRef,
      proofId: finalProofId,
      batchId: selectedBatch ? selectedBatch.batchId : selectedBatchId.trim(),
      rackBox: selectedBatch ? selectedBatch.rackBox : rackBox.trim(),
    };

    const ok = editing ? await onUpdate(editing.rowNumber, payload) : await onAdd(payload);
    if (ok) {
      setModalOpen(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const ok = await onDelete(deleteTarget.rowNumber);
    if (ok) {
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Deep Emerald-Teal Module Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#064E3B] via-[#047857] to-[#0D9488] text-white p-5 sm:p-6 shadow-md shadow-emerald-950/15">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'radial-gradient(circle at 90% 18%, rgba(52, 211, 153, 0.52), transparent 44%), radial-gradient(circle at 10% 92%, rgba(20, 184, 166, 0.45), transparent 44%)',
          }}
        />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <IndianRupee className="w-6 h-6 text-emerald-100" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                Sales
              </h1>
              <p className="text-xs sm:text-sm text-emerald-100/90 mt-0.5">
                Track copper dispatches, buyer receipts, and pending receivables
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                setViewMode((prev) => (prev === 'order_cycle' ? 'ledger' : 'order_cycle'))
              }
              className={`min-h-[48px] px-4 py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                viewMode === 'order_cycle'
                  ? 'bg-emerald-950/90 text-white border border-emerald-300/50 shadow-sm'
                  : 'bg-white/15 hover:bg-white/25 text-white border border-white/25'
              }`}
            >
              <GitBranch className="w-4 h-4" />
              <span>{viewMode === 'order_cycle' ? 'Back to Sales Ledger' : 'Order Cycle Map'}</span>
            </button>
            <button
              type="button"
              onClick={() => openAddModal()}
              className="min-h-[48px] px-5 py-3 rounded-xl bg-white hover:bg-emerald-50 active:scale-[0.99] text-emerald-900 font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-all shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Add Sale</span>
            </button>
          </div>
        </div>
      </div>

      {/* View Switcher: Sales Ledger vs End-to-End Order Cycle Map */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-2.5">
        <div
          role="tablist"
          aria-label="Sales View Mode"
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'ledger'}
            onClick={() => setViewMode('ledger')}
            className={`min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              viewMode === 'ledger'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <List className="w-4 h-4" />
            <span>Sales Ledger ({filtered.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'order_cycle'}
            onClick={() => setViewMode('order_cycle')}
            className={`min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              viewMode === 'order_cycle'
                ? 'bg-emerald-800 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <GitBranch className="w-4 h-4" />
            <span>Order Cycle Mapping ({orderCycles.length})</span>
          </button>
        </div>

        <p className="text-xs text-slate-500 px-2">
          Full 7-stage trace: Gate In → Purchase → Recovery → Stock Rack → Sale → Gate Out → Payment
        </p>
      </div>

      {/* Color-Tinted Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-gradient-to-br from-teal-50/90 to-white border border-teal-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-teal-700">Sold Weight</p>
          <p className="mt-1 text-lg font-extrabold font-mono-num text-slate-900">
            {formatKg(totals.weight)}
          </p>
        </div>
        <div className="bg-gradient-to-br from-blue-50/90 to-white border border-blue-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-blue-700">Total Sales</p>
          <p className="mt-1 text-lg font-extrabold font-mono-num text-blue-950">
            {formatINR(totals.amount)}
          </p>
        </div>
        <div className="bg-gradient-to-br from-emerald-50/90 to-white border border-emerald-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-emerald-700">Total Received</p>
          <p className="mt-1 text-lg font-extrabold font-mono-num text-emerald-800">
            {formatINR(totals.received)}
          </p>
        </div>
        <div className="bg-gradient-to-br from-orange-50/90 to-white border border-orange-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-[#C2410C]">Total Receivable</p>
          <p className="mt-1 text-lg font-extrabold font-mono-num text-[#9A3412]">
            {formatINR(totals.balance)}
          </p>
        </div>
      </div>

      {/* Date, Party, Item Type & Payment Status Filters */}
      <LedgerFilterBar
        title="Sales Filters"
        accent="emerald"
        datePreset={datePreset}
        fromDate={fromDate}
        toDate={toDate}
        onSelectDatePreset={handleSelectDatePreset}
        onFromDateChange={handleFromDateChange}
        onToDateChange={handleToDateChange}
        partyLabel="Party (Buyer)"
        partyAllLabel="All Buyers"
        partyOptions={partySelectOptions}
        selectedParty={selectedParty}
        onPartyChange={setSelectedParty}
        itemLabel="Item Type"
        itemAllLabel="All Item Types"
        itemOptions={filterItemOptions}
        selectedItem={selectedItem}
        onItemChange={setSelectedItem}
        search={search}
        searchPlaceholder="Search buyer, material, or date..."
        onSearchChange={setSearch}
        hasActiveFilters={hasActiveFilters}
        onReset={handleResetFilters}
        summaryText={`Showing ${filtered.length} of ${sales.length} sales`}
        statusSlot={
          <div className="flex items-center gap-1 p-1 bg-emerald-50/90 border border-emerald-200/70 rounded-xl shrink-0">
            {(['all', 'pending', 'received'] as FilterMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setFilter(mode)}
                className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                  filter === mode
                    ? 'bg-gradient-to-r from-[#047857] to-[#0D9488] text-white shadow-xs'
                    : 'text-slate-600 hover:text-emerald-900'
                }`}
              >
                {mode === 'all' ? 'All' : mode === 'pending' ? 'Pending Balance' : 'Received'}
              </button>
            ))}
          </div>
        }
      />

      {/* Entries List OR Full Order Cycle Mapping Board */}
      {viewMode === 'order_cycle' ? (
        <SaleOrderCycleBoard
          cycles={orderCycles}
          onInspectCycle={(cycle) => setInspectingCycle(cycle)}
          onJumpToStage={onNavigateWithCarryover}
          onAddSale={() => openAddModal()}
        />
      ) : filtered.length === 0 ? (
        <div className="bg-white/95 border border-emerald-200/80 rounded-2xl px-6 py-12 text-center shadow-xs">
          <p className="text-base font-bold text-slate-900">
            {sales.length === 0 ? 'No sales recorded yet' : 'No matching sales'}
          </p>
          <p className="text-sm text-slate-500 mt-1">
            {sales.length === 0
              ? 'Record copper or material sales to track receivables, cash inflow, and profit.'
              : 'Try adjusting your search or filter.'}
          </p>
          {sales.length === 0 && (
            <button
              type="button"
              onClick={() => openAddModal()}
              className="mt-4 min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#047857] to-[#0D9488] text-white text-sm font-semibold hover:from-[#065F46] hover:to-[#0F766E] cursor-pointer"
            >
              + Add First Sale
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const isOverdue = item.balance > 0 && daysSinceDate(item.date) > overdueDays;
            const cycle = cycleBySaleRow.get(item.rowNumber);
            return (
              <div
                key={item.rowNumber}
                className="bg-white/95 border border-slate-200/90 hover:border-emerald-300 rounded-2xl p-4 sm:p-5 transition-colors shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-mono-num font-medium">{formatDisplayDate(item.date)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-emerald-700">{item.material}</span>
                      {isOverdue && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-rose-700">
                            Overdue ({daysSinceDate(item.date)}d)
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1 text-base font-bold text-slate-900 truncate">
                      {item.buyer}
                    </h3>
                    <p className="mt-1 text-xs sm:text-sm text-slate-600 font-mono-num">
                      {formatKg(item.weightKg)} × {formatINR(item.ratePerKg)}/kg
                    </p>
                    {(item.batchId || item.rackBox) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        {item.batchId && (
                          <span className="font-mono-num font-bold text-indigo-700 inline-flex items-center gap-1">
                            <Boxes className="w-3.5 h-3.5" />
                            <span>Batch {item.batchId}</span>
                          </span>
                        )}
                        {item.batchId && item.rackBox && (
                          <span className="text-slate-300" aria-hidden="true">·</span>
                        )}
                        {item.rackBox && (
                          <span className="font-semibold text-amber-800 inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5" />
                            <span>{item.rackBox}</span>
                          </span>
                        )}
                      </div>
                    )}
                    {item.received > 0 && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-bold text-emerald-700 inline-flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>{item.paymentMode === 'Unpaid' ? 'Cash' : item.paymentMode}</span>
                        </span>
                        {item.paymentRef && (
                          <>
                            <span className="text-slate-300" aria-hidden="true">·</span>
                            <span className="font-mono-num text-slate-600">{item.paymentRef}</span>
                          </>
                        )}
                      </div>
                    )}
                    {cycle && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold font-mono-num ${
                            cycle.isFullyMapped ? 'text-emerald-700' : 'text-slate-800'
                          }`}
                        >
                          {cycle.isFullyMapped ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 text-amber-700" />
                          )}
                          <span>
                            Cycle {cycle.completedStagesCount}/{cycle.applicableStagesCount}
                          </span>
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span
                          className={
                            cycle.isGateOutDone
                              ? 'text-emerald-700 font-medium'
                              : 'text-[#C2410C] font-medium'
                          }
                        >
                          {cycle.isGateOutDone ? 'Gate Out Verified' : 'Gate Out Pending'}
                        </span>
                        {cycle.purchase && (
                          <>
                            <span className="text-slate-300" aria-hidden="true">·</span>
                            <span className="text-slate-600">
                              Source: {cycle.purchase.supplier}
                            </span>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    <p className="text-base sm:text-lg font-extrabold font-mono-num text-slate-900">
                      {formatINR(item.total)}
                    </p>
                    <p className="text-xs text-emerald-700 font-mono-num font-medium mt-0.5">
                      Recd {formatINR(item.received)}
                    </p>
                    <p
                      className={`text-xs font-bold font-mono-num mt-0.5 ${
                        item.balance > 0 ? 'text-[#C2410C]' : 'text-emerald-700'
                      }`}
                    >
                      {item.balance > 0 ? `Bal ${formatINR(item.balance)}` : 'Settled'}
                    </p>
                  </div>
                </div>

                <div className="mt-3.5 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {cycle && (
                      <button
                        type="button"
                        onClick={() => setInspectingCycle(cycle)}
                        className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                      >
                        <GitBranch className="w-3.5 h-3.5" />
                        <span>Order Cycle</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShareInvoice(buildSaleInvoicePayload(item, parties))}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#047857] to-[#0D9488] hover:from-[#065F46] hover:to-[#0F766E] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all shadow-xs"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Share Invoice</span>
                    </button>
                    {item.received > 0 && (
                      <button
                        type="button"
                        onClick={() => openProofViewer(item)}
                        className="min-h-[42px] px-3.5 py-2 rounded-xl bg-teal-50 border border-teal-200 hover:bg-teal-100 text-teal-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>View Proof</span>
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-50/80 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-rose-50/80 border border-rose-200 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Sale Modal */}
      <FormModal
        isOpen={modalOpen}
        title={editing ? 'Edit Sale' : 'Add Sale'}
        subtitle="Total and Balance are calculated automatically"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-stone-800 mb-1.5">Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-stone-800 mb-1.5">Buyer</label>
              <input
                type="text"
                required
                list="sale-buyers-list"
                value={buyer}
                onChange={(e) => setBuyer(e.target.value)}
                placeholder="Buyer name"
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
              />
              <datalist id="sale-buyers-list">
                {buyerOptions.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Anti-Theft Stock Batch ID & Rack/Box Lock */}
          <div className="p-3.5 rounded-xl bg-emerald-50/75 border border-emerald-200/90 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-emerald-700" />
                <span>Consume From Tracked Stock Batch ID (Anti-Theft Lock)</span>
              </label>
              {selectedBatch && maxAllowedBatchWeight !== null && (
                <button
                  type="button"
                  onClick={() => setWeightKg(String(maxAllowedBatchWeight))}
                  className="text-[11px] font-bold text-emerald-800 hover:underline cursor-pointer"
                >
                  Use Full {formatKg(maxAllowedBatchWeight)}
                </button>
              )}
            </div>

            {selectableBatches.length > 0 ? (
              <>
                <select
                  required
                  value={selectedBatchId}
                  onChange={(e) => handleBatchSelectChange(e.target.value)}
                  className="w-full min-h-[46px] px-3 py-2 text-sm font-medium bg-white border border-emerald-300 rounded-xl text-slate-900 focus:outline-none focus:border-emerald-700"
                >
                  <option value="">-- Select Batch ID &amp; Rack / Box --</option>
                  {selectableBatches.map((b) => (
                    <option key={`${b.batchId}-${b.rowNumber}`} value={b.batchId}>
                      {b.batchId} · {b.material} · {b.rackBox} ({formatKg(b.remainingKg)} left)
                    </option>
                  ))}
                </select>

                {selectedBatch && maxAllowedBatchWeight !== null && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950 bg-white/80 border border-emerald-200/70 rounded-lg px-3 py-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <MapPin className="w-3.5 h-3.5 text-amber-700" />
                      <span>{selectedBatch.rackBox}</span>
                    </span>
                    <span className="font-mono-num font-bold text-emerald-800">
                      Available: {formatKg(maxAllowedBatchWeight)}
                    </span>
                  </div>
                )}

                {selectedBatch &&
                  maxAllowedBatchWeight !== null &&
                  numWeight > maxAllowedBatchWeight + 0.01 && (
                    <p className="text-xs font-semibold text-rose-700 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        Exceeds batch remaining weight ({formatKg(maxAllowedBatchWeight)}). Sale blocked to prevent unaccounted stock removal.
                      </span>
                    </p>
                  )}
              </>
            ) : (
              <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                No open tracked batches in Available_Stock yet. Add a Purchase, Gate In batch, or Stock Batch first for batch-locked sales.
              </p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-sm font-medium text-stone-800">Material</label>
              {selectedMaterialStock && (
                <span className="text-xs font-mono-num text-stone-600">
                  Total in stock: {formatKg(selectedMaterialStock.stockKg)}
                </span>
              )}
            </div>
            <input
              type="text"
              required
              readOnly={Boolean(selectedBatch)}
              list="sale-materials-list"
              value={material}
              onChange={(e) => setMaterial(e.target.value)}
              placeholder="e.g. Copper"
              className={`w-full min-h-[48px] px-3.5 py-2.5 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:border-[#9A3412] ${
                selectedBatch ? 'bg-slate-100 cursor-not-allowed font-semibold' : 'bg-stone-50 focus:bg-white'
              }`}
            />
            <datalist id="sale-materials-list">
              {materialOptions.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="block text-sm font-medium text-stone-800 mb-1.5">
                Weight (kg)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[48px] px-3.5 py-2.5 font-mono-num bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-stone-800 mb-1.5">
                Rate per kg (₹)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                value={ratePerKg}
                onChange={(e) => setRatePerKg(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[48px] px-3.5 py-2.5 font-mono-num bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-sm font-medium text-stone-800">
                Received Amount (₹)
              </label>
              {calcTotal > 0 && (
                <button
                  type="button"
                  onClick={() => setReceived(String(calcTotal))}
                  className="text-xs font-semibold text-[#9A3412] hover:underline cursor-pointer"
                >
                  Mark Full Received
                </button>
              )}
            </div>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              required
              value={received}
              onChange={(e) => setReceived(e.target.value)}
              placeholder="0"
              className="w-full min-h-[48px] px-3.5 py-2.5 font-mono-num bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
            />
          </div>

          {/* Auto-Calculated Preview (Read-Only) */}
          <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-stone-500">Calculated Total</p>
              <p className="mt-0.5 text-lg font-bold font-mono-num text-stone-900">
                {formatINR(calcTotal)}
              </p>
            </div>
            <div>
              <p className="text-xs text-stone-500">Calculated Balance</p>
              <p
                className={`mt-0.5 text-lg font-bold font-mono-num ${
                  calcBalance > 0 ? 'text-[#9A3412]' : 'text-emerald-700'
                }`}
              >
                {formatINR(calcBalance)}
              </p>
            </div>
          </div>

          {/* Mandatory Cash / Online Payment Proof */}
          <PaymentProofInput
            amount={numReceived}
            date={date}
            partyName={buyer}
            directionLabel="Received from Buyer (Sale)"
            value={proofDraft}
            onChange={setProofDraft}
          />

          {formError && (
            <p role="alert" className="text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
              {formError}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="min-h-[48px] px-4 py-3 rounded-xl border border-stone-300 bg-white text-stone-800 font-semibold text-sm hover:bg-stone-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[48px] px-4 py-3 rounded-xl bg-gradient-to-r from-[#047857] to-[#0D9488] hover:from-[#065F46] hover:to-[#0F766E] text-white font-semibold text-sm disabled:opacity-60 cursor-pointer shadow-xs"
            >
              {saving ? 'Saving...' : editing ? 'Update Sale' : 'Save Sale'}
            </button>
          </div>
        </form>
      </FormModal>

      <InvoiceShareModal
        invoice={shareInvoice}
        settings={settings}
        onClose={() => setShareInvoice(null)}
        onNotify={onNotify}
      />

      <PaymentProofModal
        proof={viewingProof?.proof || null}
        directionLabel="Received from Buyer (Sale)"
        partyPhone={viewingProof?.phone}
        settings={settings}
        onClose={() => setViewingProof(null)}
        onNotify={onNotify}
      />

      <SaleOrderCycleModal
        cycle={inspectingCycle}
        firmName={settings.firmName}
        onClose={() => setInspectingCycle(null)}
        onJumpToStage={onNavigateWithCarryover}
        onNotify={onNotify}
      />

      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Sale?"
        description={
          deleteTarget
            ? `Delete sale to ${deleteTarget.buyer} (${deleteTarget.material}, ${formatKg(
                deleteTarget.weightKg
              )}, ${formatINR(deleteTarget.total)}) on ${formatDisplayDate(deleteTarget.date)}?`
            : ''
        }
        deleting={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
