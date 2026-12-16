import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Share2, ShoppingCart, ShieldCheck, Boxes, MapPin, RefreshCw } from 'lucide-react';
import { SUGGESTED_MATERIALS, SUGGESTED_RACKS_BOXES } from '../config';
import {
  ActivePaymentMode,
  AppSettings,
  GateLogRecord,
  PartyRecord,
  PaymentMode,
  PurchaseRecord,
  StoredPaymentProof,
} from '../types';
import { WorkflowCarryover } from '../utils/workflow';
import {
  daysSinceDate,
  formatDisplayDate,
  formatINR,
  formatKg,
  getTodayISO,
  round2,
} from '../utils/formatters';
import { buildPurchaseInvoicePayload, InvoicePayload } from '../utils/pdfGenerator';
import {
  generateProofId,
  resolveOrSynthesizeProof,
  savePaymentProof,
} from '../services/proofStore';
import { generateBatchId } from '../services/gatePhotoStore';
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

export interface PurchaseFormInput {
  date: string;
  supplier: string;
  material: string;
  weightKg: number;
  ratePerKg: number;
  paid: number;
  paymentMode: PaymentMode;
  paymentRef: string;
  proofId: string;
  batchId?: string;
  rackBox?: string;
  gatePassNo?: string;
}

interface PurchasesScreenProps {
  purchases: PurchaseRecord[];
  gateLogs?: GateLogRecord[];
  parties: PartyRecord[];
  settings: AppSettings;
  existingMaterials: string[];
  overdueDays: number;
  saving: boolean;
  autoOpenAdd: boolean;
  onAutoOpenHandled: () => void;
  carryover?: WorkflowCarryover | null;
  onCarryoverHandled?: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
  onAdd: (input: PurchaseFormInput) => Promise<boolean>;
  onUpdate: (rowNumber: number, input: PurchaseFormInput) => Promise<boolean>;
  onDelete: (rowNumber: number) => Promise<boolean>;
}

type FilterMode = 'all' | 'pending' | 'paid';

export const PurchasesScreen: React.FC<PurchasesScreenProps> = ({
  purchases,
  gateLogs = [],
  parties,
  settings,
  existingMaterials,
  overdueDays,
  saving,
  autoOpenAdd,
  onAutoOpenHandled,
  carryover,
  onCarryoverHandled,
  onNotify,
  onAdd,
  onUpdate,
  onDelete,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedParty, setSelectedParty] = useState('ALL');
  const [selectedItem, setSelectedItem] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PurchaseRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PurchaseRecord | null>(null);
  const [shareInvoice, setShareInvoice] = useState<InvoicePayload | null>(null);
  const [viewingProof, setViewingProof] = useState<{
    proof: StoredPaymentProof;
    phone?: string;
  } | null>(null);

  // Form state
  const [date, setDate] = useState(getTodayISO());
  const [supplier, setSupplier] = useState('');
  const [material, setMaterial] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [ratePerKg, setRatePerKg] = useState('');
  const [paid, setPaid] = useState('');
  const [batchId, setBatchId] = useState(() => generateBatchId('B'));
  const [rackBox, setRackBox] = useState(SUGGESTED_RACKS_BOXES[0]);
  const [linkedGatePassNo, setLinkedGatePassNo] = useState('');
  const [linkedGateScaleKg, setLinkedGateScaleKg] = useState<number | null>(null);
  const [proofDraft, setProofDraft] = useState<PaymentProofDraft>({
    mode: 'UPI',
    referenceNo: '',
    proofType: 'screenshot',
    imageDataUrl: '',
    signerName: '',
  });
  const [formError, setFormError] = useState('');

  // Recent Gate In logs sorted newest-first, flagging which ones already have a Purchase bill
  const gateInOptions = useMemo(() => {
    const billedBatchIds = new Set(
      purchases.map((p) => (p.batchId || '').trim().toLowerCase()).filter(Boolean)
    );
    return [...gateLogs]
      .filter((g) => g.direction === 'Gate In')
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.rowNumber - a.rowNumber)
      .map((g) => {
        const batchMatch = g.batchId && billedBatchIds.has(g.batchId.trim().toLowerCase());
        const heuristicMatch = purchases.some(
          (p) =>
            p.date === g.date &&
            p.supplier.trim().toLowerCase() === g.partyName.trim().toLowerCase() &&
            Math.abs(p.weightKg - g.netScaleKg) < 0.05
        );
        return { log: g, isBilled: Boolean(batchMatch || heuristicMatch) };
      });
  }, [gateLogs, purchases]);

  const applyGateInReference = (gatePassNo: string) => {
    setLinkedGatePassNo(gatePassNo);
    if (!gatePassNo) {
      setLinkedGateScaleKg(null);
      return;
    }
    const found = gateLogs.find((g) => g.gatePassNo === gatePassNo);
    if (!found) return;
    if (found.date) setDate(found.date);
    if (found.partyName) setSupplier(found.partyName);
    if (found.material) setMaterial(found.material);
    if (found.netScaleKg > 0) {
      setWeightKg(String(found.netScaleKg));
      setLinkedGateScaleKg(found.netScaleKg);
    }
    if (found.batchId) setBatchId(found.batchId);
    if (found.rackBox) setRackBox(found.rackBox);
  };

  const openAddModal = () => {
    setEditing(null);
    setDate(getTodayISO());
    setSupplier('');
    setMaterial('');
    setWeightKg('');
    setRatePerKg('');
    setPaid('0');
    setBatchId(generateBatchId('B'));
    setRackBox(SUGGESTED_RACKS_BOXES[0]);
    setLinkedGatePassNo('');
    setLinkedGateScaleKg(null);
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
    if (autoOpenAdd) {
      openAddModal();
      onAutoOpenHandled();
    }
  }, [autoOpenAdd, onAutoOpenHandled]);

  // Auto-open pre-filled Purchase modal when redirected from Gate In or Parties
  useEffect(() => {
    if (!carryover) return;
    setEditing(null);
    setDate(carryover.date || getTodayISO());
    setSupplier(carryover.partyName || '');
    setMaterial(carryover.material || '');
    setWeightKg(carryover.weightKg && carryover.weightKg > 0 ? String(carryover.weightKg) : '');
    setRatePerKg(carryover.ratePerKg && carryover.ratePerKg > 0 ? String(carryover.ratePerKg) : '');
    setPaid('0');
    setBatchId(carryover.batchId || generateBatchId('B'));
    setRackBox(carryover.rackBox || SUGGESTED_RACKS_BOXES[0]);
    setLinkedGatePassNo(carryover.gatePassNo || '');
    setLinkedGateScaleKg(
      carryover.gatePassNo && carryover.weightKg && carryover.weightKg > 0
        ? carryover.weightKg
        : null
    );
    setProofDraft({
      mode: 'UPI',
      referenceNo: '',
      proofType: 'screenshot',
      imageDataUrl: '',
      signerName: carryover.partyName || '',
    });
    setFormError('');
    setModalOpen(true);
    onCarryoverHandled?.();
  }, [carryover, onCarryoverHandled]);

  const openEditModal = (rec: PurchaseRecord) => {
    setEditing(rec);
    setDate(rec.date || getTodayISO());
    setSupplier(rec.supplier);
    setMaterial(rec.material);
    setWeightKg(String(rec.weightKg));
    setRatePerKg(String(rec.ratePerKg));
    setPaid(String(rec.paid));
    setBatchId(rec.batchId || generateBatchId('B'));
    setRackBox(rec.rackBox || SUGGESTED_RACKS_BOXES[0]);
    const activeMode: ActivePaymentMode =
      rec.paymentMode && rec.paymentMode !== 'Unpaid' ? rec.paymentMode : 'UPI';
    const existingProof =
      rec.paid > 0
        ? resolveOrSynthesizeProof({
            proofId: rec.proofId,
            mode: activeMode,
            referenceNo: rec.paymentRef,
            partyName: rec.supplier,
            amount: rec.paid,
            date: rec.date,
            directionLabel: 'Purchase Payment to Supplier',
          })
        : null;
    setProofDraft({
      mode: activeMode,
      referenceNo: rec.paymentRef || '',
      proofType: existingProof?.proofType || (activeMode === 'Cash' ? 'cash_signature' : 'screenshot'),
      imageDataUrl: existingProof?.imageDataUrl || '',
      signerName: rec.supplier,
    });
    setFormError('');
    setModalOpen(true);
  };

  const openProofViewer = (rec: PurchaseRecord) => {
    const activeMode: ActivePaymentMode =
      rec.paymentMode && rec.paymentMode !== 'Unpaid' ? rec.paymentMode : 'Cash';
    const matchedParty = parties.find(
      (p) => p.name.trim().toLowerCase() === rec.supplier.trim().toLowerCase()
    );
    const resolved = resolveOrSynthesizeProof({
      proofId: rec.proofId,
      mode: activeMode,
      referenceNo: rec.paymentRef || `APT-P-${rec.rowNumber}`,
      partyName: rec.supplier,
      amount: rec.paid,
      date: rec.date,
      directionLabel: 'Paid to Supplier (Purchase)',
      notes: `${rec.material} · ${formatKg(rec.weightKg)} @ ${formatINR(rec.ratePerKg)}/kg`,
    });
    setViewingProof({ proof: resolved, phone: matchedParty?.phone });
  };

  const supplierOptions = useMemo(() => {
    const names = new Set<string>();
    parties
      .filter((p) => p.type === 'Supplier' || p.type === 'Both')
      .forEach((p) => names.add(p.name));
    purchases.forEach((p) => {
      if (p.supplier) names.add(p.supplier);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [parties, purchases]);

  const materialOptions = useMemo(() => {
    const set = new Set<string>([...SUGGESTED_MATERIALS, ...existingMaterials]);
    return Array.from(set);
  }, [existingMaterials]);

  const filterItemOptions = useMemo(() => {
    const map = new Map<string, string>();
    purchases.forEach((p) => {
      const m = p.material.trim();
      if (m) map.set(m.toLowerCase(), m);
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [purchases]);

  const partySelectOptions = useMemo(
    () => supplierOptions.map((name) => ({ value: name, label: name })),
    [supplierOptions]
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
    return [...purchases]
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.rowNumber - a.rowNumber)
      .filter((p) => {
        if (!isDateWithinRange(p.date, fromDate, toDate)) return false;
        if (partyKey && p.supplier.trim().toLowerCase() !== partyKey) return false;
        if (itemKey && p.material.trim().toLowerCase() !== itemKey) return false;
        if (filter === 'pending' && p.balance <= 0) return false;
        if (filter === 'paid' && p.balance > 0) return false;
        if (!q) return true;
        return (
          p.supplier.toLowerCase().includes(q) ||
          p.material.toLowerCase().includes(q) ||
          p.date.toLowerCase().includes(q) ||
          (p.batchId || '').toLowerCase().includes(q) ||
          (p.rackBox || '').toLowerCase().includes(q)
        );
      });
  }, [purchases, search, filter, fromDate, toDate, selectedParty, selectedItem]);

  const totals = useMemo(() => {
    let weight = 0;
    let amount = 0;
    let paidSum = 0;
    let balanceSum = 0;
    for (const p of filtered) {
      weight += p.weightKg;
      amount += p.total;
      paidSum += p.paid;
      if (p.balance > 0) balanceSum += p.balance;
    }
    return {
      weight: round2(weight),
      amount: round2(amount),
      paid: round2(paidSum),
      balance: round2(balanceSum),
    };
  }, [filtered]);

  const numWeight = Number(weightKg) || 0;
  const numRate = Number(ratePerKg) || 0;
  const numPaid = Number(paid) || 0;
  const calcTotal = round2(numWeight * numRate);
  const calcBalance = round2(calcTotal - numPaid);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!date.trim()) {
      setFormError('Please select a date.');
      return;
    }
    if (!supplier.trim()) {
      setFormError('Please enter supplier name.');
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
    if (numPaid < 0) {
      setFormError('Paid amount cannot be negative.');
      return;
    }

    let finalMode: PaymentMode = 'Unpaid';
    let finalRef = '';
    let finalProofId = '';

    if (numPaid > 0) {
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
        partyName: supplier.trim(),
        amount: numPaid,
        date,
        notes: `${material.trim()} · ${formatKg(numWeight)} @ ${formatINR(numRate)}/kg`,
        imageDataUrl: proofDraft.imageDataUrl,
        createdAt: new Date().toISOString(),
      });
    }

    const payload: PurchaseFormInput = {
      date,
      supplier: supplier.trim(),
      material: material.trim(),
      weightKg: numWeight,
      ratePerKg: numRate,
      paid: numPaid,
      paymentMode: finalMode,
      paymentRef: finalRef,
      proofId: finalProofId,
      batchId: batchId.trim() || generateBatchId('B'),
      rackBox: rackBox.trim() || SUGGESTED_RACKS_BOXES[0],
      gatePassNo: linkedGatePassNo.trim() || undefined,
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
      {/* Cobalt-Indigo Module Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#1E3A8A] via-[#1D4ED8] to-[#0284C7] text-white p-5 sm:p-6 shadow-md shadow-blue-950/15">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'radial-gradient(circle at 92% 18%, rgba(56, 189, 248, 0.55), transparent 44%), radial-gradient(circle at 8% 92%, rgba(99, 102, 241, 0.45), transparent 44%)',
          }}
        />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <ShoppingCart className="w-6 h-6 text-sky-100" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                Purchases
              </h1>
              <p className="text-xs sm:text-sm text-blue-100/90 mt-0.5">
                Track scrap &amp; copper purchases, payments, and supplier balances
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openAddModal}
            className="min-h-[48px] px-5 py-3 rounded-xl bg-white hover:bg-blue-50 active:scale-[0.99] text-blue-900 font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-all shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Add Purchase</span>
          </button>
        </div>
      </div>

      {/* Color-Tinted Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-gradient-to-br from-sky-50/90 to-white border border-sky-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-sky-700">Total Weight</p>
          <p className="mt-1 text-lg font-extrabold font-mono-num text-slate-900">
            {formatKg(totals.weight)}
          </p>
        </div>
        <div className="bg-gradient-to-br from-blue-50/90 to-white border border-blue-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-blue-700">Total Amount</p>
          <p className="mt-1 text-lg font-extrabold font-mono-num text-blue-950">
            {formatINR(totals.amount)}
          </p>
        </div>
        <div className="bg-gradient-to-br from-emerald-50/90 to-white border border-emerald-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-emerald-700">Total Paid</p>
          <p className="mt-1 text-lg font-extrabold font-mono-num text-emerald-800">
            {formatINR(totals.paid)}
          </p>
        </div>
        <div className="bg-gradient-to-br from-orange-50/90 to-white border border-orange-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-[#C2410C]">Total Payable</p>
          <p className="mt-1 text-lg font-extrabold font-mono-num text-[#9A3412]">
            {formatINR(totals.balance)}
          </p>
        </div>
      </div>

      {/* Date, Party, Item Type & Payment Status Filters */}
      <LedgerFilterBar
        title="Purchase Filters"
        accent="blue"
        datePreset={datePreset}
        fromDate={fromDate}
        toDate={toDate}
        onSelectDatePreset={handleSelectDatePreset}
        onFromDateChange={handleFromDateChange}
        onToDateChange={handleToDateChange}
        partyLabel="Party (Supplier)"
        partyAllLabel="All Suppliers"
        partyOptions={partySelectOptions}
        selectedParty={selectedParty}
        onPartyChange={setSelectedParty}
        itemLabel="Item Type"
        itemAllLabel="All Item Types"
        itemOptions={filterItemOptions}
        selectedItem={selectedItem}
        onItemChange={setSelectedItem}
        search={search}
        searchPlaceholder="Search supplier, material, or date..."
        onSearchChange={setSearch}
        hasActiveFilters={hasActiveFilters}
        onReset={handleResetFilters}
        summaryText={`Showing ${filtered.length} of ${purchases.length} purchases`}
        statusSlot={
          <div className="flex items-center gap-1 p-1 bg-blue-50/90 border border-blue-200/70 rounded-xl shrink-0">
            {(['all', 'pending', 'paid'] as FilterMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setFilter(mode)}
                className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                  filter === mode
                    ? 'bg-gradient-to-r from-[#1D4ED8] to-[#0284C7] text-white shadow-xs'
                    : 'text-slate-600 hover:text-blue-900'
                }`}
              >
                {mode === 'all' ? 'All' : mode === 'pending' ? 'Pending Balance' : 'Paid'}
              </button>
            ))}
          </div>
        }
      />

      {/* Entries List */}
      {filtered.length === 0 ? (
        <div className="bg-white/95 border border-blue-200/80 rounded-2xl px-6 py-12 text-center shadow-xs">
          <p className="text-base font-bold text-slate-900">
            {purchases.length === 0 ? 'No purchases recorded yet' : 'No matching purchases'}
          </p>
          <p className="text-sm text-slate-500 mt-1">
            {purchases.length === 0
              ? 'Add your first scrap or copper purchase to calculate average cost and stock.'
              : 'Try clearing the search box or switching the filter.'}
          </p>
          {purchases.length === 0 && (
            <button
              type="button"
              onClick={openAddModal}
              className="mt-4 min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#0284C7] text-white text-sm font-semibold hover:from-[#1E40AF] hover:to-[#0369A1] cursor-pointer"
            >
              + Add First Purchase
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const isOverdue = item.balance > 0 && daysSinceDate(item.date) > overdueDays;
            return (
              <div
                key={item.rowNumber}
                className="bg-white/95 border border-slate-200/90 hover:border-blue-300 rounded-2xl p-4 sm:p-5 transition-colors shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-mono-num font-medium">{formatDisplayDate(item.date)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-blue-700">{item.material}</span>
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
                      {item.supplier}
                    </h3>
                    <p className="mt-1 text-xs sm:text-sm text-slate-600 font-mono-num">
                      {formatKg(item.weightKg)} × {formatINR(item.ratePerKg)}/kg
                    </p>
                    {(item.batchId || item.rackBox) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        {item.batchId && (
                          <span className="font-mono-num font-bold text-indigo-700 inline-flex items-center gap-1">
                            <Boxes className="w-3.5 h-3.5" />
                            <span>{item.batchId}</span>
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
                    {item.paid > 0 && (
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
                  </div>

                  <div className="text-right shrink-0">
                    <p className="text-base sm:text-lg font-extrabold font-mono-num text-slate-900">
                      {formatINR(item.total)}
                    </p>
                    <p className="text-xs text-emerald-700 font-mono-num font-medium mt-0.5">
                      Paid {formatINR(item.paid)}
                    </p>
                    <p
                      className={`text-xs font-bold font-mono-num mt-0.5 ${
                        item.balance > 0 ? 'text-[#C2410C]' : 'text-emerald-700'
                      }`}
                    >
                      {item.balance > 0 ? `Bal ${formatINR(item.balance)}` : 'Paid in full'}
                    </p>
                  </div>
                </div>

                <div className="mt-3.5 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShareInvoice(buildPurchaseInvoicePayload(item, parties))}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#D97706] hover:from-[#C2410C] hover:to-[#B45309] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all shadow-xs"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Share Invoice</span>
                    </button>
                    {item.paid > 0 && (
                      <button
                        type="button"
                        onClick={() => openProofViewer(item)}
                        className="min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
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
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-blue-50/80 border border-blue-200 hover:bg-blue-100 text-blue-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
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

      {/* Add / Edit Purchase Modal */}
      <FormModal
        isOpen={modalOpen}
        title={editing ? 'Edit Purchase' : 'Add Purchase'}
        subtitle="Total and Balance are calculated automatically"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Previous-Step Reference Picker: Import directly from Gate In Kanta Scale */}
          {!editing && gateInOptions.length > 0 && (
            <div className="p-3.5 rounded-xl bg-sky-50/80 border border-sky-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="purchase-gate-ref"
                  className="text-xs font-bold text-sky-950"
                >
                  Link Gate In Entry (Auto-Fill from Kanta Scale)
                </label>
                {linkedGatePassNo && (
                  <span className="text-[11px] font-mono-num font-bold text-emerald-700">
                    Linked · {linkedGatePassNo}
                  </span>
                )}
              </div>
              <select
                id="purchase-gate-ref"
                value={linkedGatePassNo}
                onChange={(e) => applyGateInReference(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-sky-300 rounded-xl text-xs font-mono-num text-slate-900 focus:outline-none focus:border-sky-600"
              >
                <option value="">-- Select Gate In Pass (Optional) --</option>
                {gateInOptions.map(({ log, isBilled }) => (
                  <option key={log.rowNumber} value={log.gatePassNo}>
                    {isBilled ? '[Billed] ' : '[Pending Bill] '}
                    {log.gatePassNo} · {log.partyName} · {log.material} · {formatKg(log.netScaleKg)}
                    {log.batchId ? ` · ${log.batchId}` : ''}
                  </option>
                ))}
              </select>
              {linkedGateScaleKg !== null && numWeight > 0 && Math.abs(numWeight - linkedGateScaleKg) > 0.05 && (
                <p className="text-xs font-semibold text-amber-800">
                  Note: Kanta scale weight on {linkedGatePassNo} was {formatKg(linkedGateScaleKg)} (entered {formatKg(numWeight)}).
                </p>
              )}
            </div>
          )}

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
              <label className="block text-sm font-medium text-stone-800 mb-1.5">Supplier</label>
              <input
                type="text"
                required
                list="purchase-suppliers-list"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                placeholder="Supplier name"
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
              />
              <datalist id="purchase-suppliers-list">
                {supplierOptions.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-stone-800 mb-1.5">Material</label>
            <input
              type="text"
              required
              list="purchase-materials-list"
              value={material}
              onChange={(e) => setMaterial(e.target.value)}
              placeholder="e.g. Copper Wire Scrap, Copper"
              className="w-full min-h-[48px] px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
            />
            <datalist id="purchase-materials-list">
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

          {/* Warehouse Rack / Box & Batch ID Allocation */}
          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/90 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                <Boxes className="w-4 h-4 text-[#C2410C]" />
                <span>Stock Batch &amp; Rack / Box Location</span>
              </p>
              <span className="text-[11px] font-semibold text-amber-800">
                Auto-syncs to Available_Stock
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Stock Batch ID
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={batchId}
                    onChange={(e) => setBatchId(e.target.value)}
                    placeholder="APT-B-..."
                    className="flex-1 min-h-[44px] px-3 py-2 font-mono-num text-sm bg-white border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:border-[#9A3412]"
                  />
                  {!editing && (
                    <button
                      type="button"
                      onClick={() => setBatchId(generateBatchId('B'))}
                      aria-label="Generate new Batch ID"
                      className="min-w-[44px] min-h-[44px] rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-700 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Warehouse Rack / Box
                </label>
                <input
                  type="text"
                  list="purchase-racks-list"
                  value={rackBox}
                  onChange={(e) => setRackBox(e.target.value)}
                  placeholder="e.g. Rack A - Box 01"
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-stone-300 rounded-xl text-stone-900 focus:outline-none focus:border-[#9A3412]"
                />
                <datalist id="purchase-racks-list">
                  {SUGGESTED_RACKS_BOXES.map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-sm font-medium text-stone-800">Paid Amount (₹)</label>
              {calcTotal > 0 && (
                <button
                  type="button"
                  onClick={() => setPaid(String(calcTotal))}
                  className="text-xs font-semibold text-[#9A3412] hover:underline cursor-pointer"
                >
                  Mark Full Paid
                </button>
              )}
            </div>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              required
              value={paid}
              onChange={(e) => setPaid(e.target.value)}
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
            amount={numPaid}
            date={date}
            partyName={supplier}
            directionLabel="Paid to Supplier (Purchase)"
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
              className="min-h-[48px] px-4 py-3 rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#0284C7] hover:from-[#1E40AF] hover:to-[#0369A1] text-white font-semibold text-sm disabled:opacity-60 cursor-pointer shadow-xs"
            >
              {saving ? 'Saving...' : editing ? 'Update Purchase' : 'Save Purchase'}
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
        directionLabel="Paid to Supplier (Purchase)"
        partyPhone={viewingProof?.phone}
        settings={settings}
        onClose={() => setViewingProof(null)}
        onNotify={onNotify}
      />

      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Purchase?"
        description={
          deleteTarget
            ? `Delete purchase from ${deleteTarget.supplier} (${deleteTarget.material}, ${formatKg(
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
