import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Flame, Link2, CheckCircle2 } from 'lucide-react';
import { SUGGESTED_MATERIALS } from '../config';
import { PartyRecord, PurchaseRecord, RecoveryRecord, StockBatchRecord } from '../types';
import { WorkflowCarryover } from '../utils/workflow';
import {
  formatDisplayDate,
  formatINR,
  formatKg,
  formatPercent,
  getTodayISO,
  round2,
} from '../utils/formatters';
import { FormModal } from '../components/FormModal';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import {
  DatePreset,
  getDatePresetRange,
  isDateWithinRange,
  LedgerFilterBar,
} from '../components/LedgerFilterBar';

interface RecoveryScreenProps {
  recovery: RecoveryRecord[];
  parties: PartyRecord[];
  purchases: PurchaseRecord[];
  stockBatches?: StockBatchRecord[];
  existingMaterials: string[];
  targetRecoveryPercent: number;
  saving: boolean;
  autoOpenAdd: boolean;
  onAutoOpenHandled: () => void;
  carryover?: WorkflowCarryover | null;
  onCarryoverHandled?: () => void;
  onAdd: (input: {
    date: string;
    inputMaterial: string;
    inputKg: number;
    copperOutputKg: number;
    recoveryCost: number;
    notes: string;
    sourceBatchId?: string;
  }) => Promise<boolean>;
  onUpdate: (
    rowNumber: number,
    input: {
      date: string;
      inputMaterial: string;
      inputKg: number;
      copperOutputKg: number;
      recoveryCost: number;
      notes: string;
    }
  ) => Promise<boolean>;
  onDelete: (rowNumber: number) => Promise<boolean>;
}

type FilterMode = 'all' | 'above' | 'below';

export const RecoveryScreen: React.FC<RecoveryScreenProps> = ({
  recovery,
  parties,
  purchases,
  stockBatches = [],
  existingMaterials,
  targetRecoveryPercent,
  saving,
  autoOpenAdd,
  onAutoOpenHandled,
  carryover,
  onCarryoverHandled,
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
  const [editing, setEditing] = useState<RecoveryRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RecoveryRecord | null>(null);

  const [date, setDate] = useState(getTodayISO());
  const [inputMaterial, setInputMaterial] = useState('');
  const [inputKg, setInputKg] = useState('');
  const [copperOutputKg, setCopperOutputKg] = useState('');
  const [recoveryCost, setRecoveryCost] = useState('');
  const [notes, setNotes] = useState('');
  const [linkedBatchId, setLinkedBatchId] = useState('');
  const [carryoverBanner, setCarryoverBanner] = useState('');
  const [formError, setFormError] = useState('');

  const scrapStockBatches = useMemo(() => {
    return [...stockBatches]
      .filter((b) => b.remainingKg > 0.01)
      .sort((a, b) => {
        const aPure = a.material.trim().toLowerCase() === 'copper' ? 1 : 0;
        const bPure = b.material.trim().toLowerCase() === 'copper' ? 1 : 0;
        if (aPure !== bPure) return aPure - bPure;
        return (b.date || '').localeCompare(a.date || '') || b.rowNumber - a.rowNumber;
      });
  }, [stockBatches]);

  const selectedSourceBatch = useMemo(() => {
    if (!linkedBatchId) return null;
    return stockBatches.find((b) => b.batchId === linkedBatchId) || null;
  }, [stockBatches, linkedBatchId]);

  const applySourceBatch = (batchId: string) => {
    setLinkedBatchId(batchId);
    if (!batchId) return;
    const match = stockBatches.find((b) => b.batchId === batchId);
    if (!match) return;
    setInputMaterial(match.material);
    setInputKg(String(match.remainingKg));
    const refParts = [
      `Source Batch: ${match.batchId}`,
      match.rackBox ? `Rack: ${match.rackBox}` : '',
      match.gatePassNo ? `Gate: ${match.gatePassNo}` : `Source: ${match.sourceType}`,
    ].filter(Boolean);
    setNotes(refParts.join(' · '));
  };

  const openAddModal = () => {
    setEditing(null);
    setDate(getTodayISO());
    setInputMaterial('');
    setInputKg('');
    setCopperOutputKg('');
    setRecoveryCost('0');
    setNotes('');
    setLinkedBatchId('');
    setCarryoverBanner('');
    setFormError('');
    setModalOpen(true);
  };

  useEffect(() => {
    if (autoOpenAdd) {
      openAddModal();
      onAutoOpenHandled();
    }
  }, [autoOpenAdd, onAutoOpenHandled]);

  useEffect(() => {
    if (!carryover) return;
    setEditing(null);
    setDate(carryover.date || getTodayISO());
    setCopperOutputKg('');
    setRecoveryCost('0');
    setFormError('');
    setCarryoverBanner(carryover.sourceSummary || 'Pre-filled from Available Stock batch');

    const matched = carryover.batchId
      ? stockBatches.find((b) => b.batchId === carryover.batchId)
      : undefined;

    if (matched) {
      setLinkedBatchId(matched.batchId);
      setInputMaterial(matched.material);
      setInputKg(String(matched.remainingKg));
      const refParts = [
        `Source Batch: ${matched.batchId}`,
        matched.rackBox ? `Rack: ${matched.rackBox}` : '',
        matched.gatePassNo ? `Gate: ${matched.gatePassNo}` : `Source: ${matched.sourceType}`,
      ].filter(Boolean);
      setNotes(carryover.notes || refParts.join(' · '));
    } else {
      setLinkedBatchId(carryover.batchId || '');
      setInputMaterial(carryover.material || '');
      setInputKg(carryover.weightKg && carryover.weightKg > 0 ? String(carryover.weightKg) : '');
      const fallbackParts = [
        carryover.batchId ? `Source Batch: ${carryover.batchId}` : '',
        carryover.rackBox ? `Rack: ${carryover.rackBox}` : '',
        carryover.partyName ? `Party: ${carryover.partyName}` : '',
      ].filter(Boolean);
      setNotes(carryover.notes || fallbackParts.join(' · '));
    }

    setModalOpen(true);
    onCarryoverHandled?.();
  }, [carryover, stockBatches, onCarryoverHandled]);

  const openEditModal = (rec: RecoveryRecord) => {
    setEditing(rec);
    setDate(rec.date || getTodayISO());
    setInputMaterial(rec.inputMaterial);
    setInputKg(String(rec.inputKg));
    setCopperOutputKg(String(rec.copperOutputKg));
    setRecoveryCost(String(rec.recoveryCost));
    setNotes(rec.notes);
    setLinkedBatchId('');
    setCarryoverBanner('');
    setFormError('');
    setModalOpen(true);
  };

  const scrapMaterialOptions = useMemo(() => {
    const set = new Set<string>([
      ...existingMaterials.filter((m) => m.toLowerCase() !== 'copper'),
      ...SUGGESTED_MATERIALS.filter((m) => m.toLowerCase() !== 'copper'),
    ]);
    return Array.from(set);
  }, [existingMaterials]);

  const partySelectOptions = useMemo(() => {
    const map = new Map<string, { value: string; label: string }>();
    parties
      .filter((p) => p.type === 'Supplier' || p.type === 'Both')
      .forEach((p) => {
        const name = p.name.trim();
        if (name) map.set(name.toLowerCase(), { value: name, label: `${name} (${p.type})` });
      });
    purchases.forEach((p) => {
      const name = p.supplier.trim();
      if (name && !map.has(name.toLowerCase())) {
        map.set(name.toLowerCase(), { value: name, label: `${name} (Supplier)` });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.value.localeCompare(b.value));
  }, [parties, purchases]);

  // Materials supplied by each party so Party filter matches source scrap batches cleanly
  const materialsBySupplier = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const p of purchases) {
      const sKey = p.supplier.trim().toLowerCase();
      const mKey = p.material.trim().toLowerCase();
      if (!sKey || !mKey) continue;
      const set = map.get(sKey) || new Set<string>();
      set.add(mKey);
      map.set(sKey, set);
    }
    return map;
  }, [purchases]);

  const filterItemOptions = useMemo(() => {
    const map = new Map<string, string>();
    recovery.forEach((r) => {
      const m = r.inputMaterial.trim();
      if (m) map.set(m.toLowerCase(), m);
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [recovery]);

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
    const supplierMaterials = partyKey ? materialsBySupplier.get(partyKey) : undefined;

    return [...recovery]
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.rowNumber - a.rowNumber)
      .filter((r) => {
        if (!isDateWithinRange(r.date, fromDate, toDate)) return false;
        if (itemKey && r.inputMaterial.trim().toLowerCase() !== itemKey) return false;
        if (partyKey) {
          const notesMatch = r.notes.toLowerCase().includes(partyKey);
          const materialMatch = supplierMaterials?.has(r.inputMaterial.trim().toLowerCase()) ?? false;
          if (!notesMatch && !materialMatch) return false;
        }
        if (filter === 'above' && r.recoveryPercent < targetRecoveryPercent) return false;
        if (filter === 'below' && r.recoveryPercent >= targetRecoveryPercent) return false;
        if (!q) return true;
        return (
          r.inputMaterial.toLowerCase().includes(q) ||
          r.notes.toLowerCase().includes(q) ||
          r.date.toLowerCase().includes(q)
        );
      });
  }, [
    recovery,
    search,
    filter,
    targetRecoveryPercent,
    fromDate,
    toDate,
    selectedParty,
    selectedItem,
    materialsBySupplier,
  ]);

  const totals = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    let totalCost = 0;
    for (const r of filtered) {
      totalIn += r.inputKg;
      totalOut += r.copperOutputKg;
      totalCost += r.recoveryCost;
    }
    const avgPct = totalIn > 0 ? round2((totalOut / totalIn) * 100) : 0;
    return {
      totalIn: round2(totalIn),
      totalOut: round2(totalOut),
      totalCost: round2(totalCost),
      avgPct,
    };
  }, [filtered]);

  const numIn = Number(inputKg) || 0;
  const numOut = Number(copperOutputKg) || 0;
  const numCost = Number(recoveryCost) || 0;
  const calcPct = numIn > 0 ? round2((numOut / numIn) * 100) : 0;
  const isCalcOnTarget = calcPct >= targetRecoveryPercent;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!date.trim()) {
      setFormError('Please select a date.');
      return;
    }
    if (!inputMaterial.trim()) {
      setFormError('Please enter input scrap material.');
      return;
    }
    if (numIn <= 0) {
      setFormError('Input weight (kg) must be greater than 0.');
      return;
    }
    if (!editing && selectedSourceBatch && numIn > selectedSourceBatch.remainingKg + 0.01) {
      setFormError(
        `Input weight (${formatKg(numIn)}) exceeds remaining stock in batch ${selectedSourceBatch.batchId} (${formatKg(
          selectedSourceBatch.remainingKg
        )}).`
      );
      return;
    }
    if (numOut < 0) {
      setFormError('Copper output cannot be negative.');
      return;
    }
    if (numOut > numIn) {
      setFormError('Copper output (kg) cannot exceed input scrap weight (kg).');
      return;
    }
    if (numCost < 0) {
      setFormError('Recovery cost cannot be negative.');
      return;
    }

    const payload = {
      date,
      inputMaterial: inputMaterial.trim(),
      inputKg: numIn,
      copperOutputKg: numOut,
      recoveryCost: numCost,
      notes: notes.trim(),
      sourceBatchId: !editing && linkedBatchId ? linkedBatchId : undefined,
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
      {/* Burnished Copper-Flame Module Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#7C2D12] via-[#C2410C] to-[#D97706] text-white p-5 sm:p-6 shadow-md shadow-orange-950/15">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'radial-gradient(circle at 90% 18%, rgba(253, 224, 71, 0.52), transparent 44%), radial-gradient(circle at 12% 92%, rgba(234, 88, 12, 0.45), transparent 44%)',
          }}
        />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <Flame className="w-6 h-6 text-amber-100" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                Copper Recovery
              </h1>
              <p className="text-xs sm:text-sm text-amber-100/90 mt-0.5">
                Track scrap input, pure copper output, and yield performance vs {targetRecoveryPercent}% target
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openAddModal}
            className="min-h-[48px] px-5 py-3 rounded-xl bg-white hover:bg-amber-50 active:scale-[0.99] text-[#9A3412] font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-all shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Add Recovery</span>
          </button>
        </div>
      </div>

      {/* Color-Tinted Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-gradient-to-br from-amber-50/90 to-white border border-amber-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-amber-800">Scrap Input</p>
          <p className="mt-1 text-lg font-extrabold font-mono-num text-slate-900">
            {formatKg(totals.totalIn)}
          </p>
        </div>
        <div className="bg-gradient-to-br from-orange-50/90 to-white border border-orange-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-[#C2410C]">Copper Output</p>
          <p className="mt-1 text-lg font-extrabold font-mono-num text-[#9A3412]">
            {formatKg(totals.totalOut)}
          </p>
        </div>
        <div
          className={`rounded-2xl p-4 shadow-xs border ${
            totals.totalIn === 0
              ? 'bg-white border-slate-200'
              : totals.avgPct >= targetRecoveryPercent
              ? 'bg-gradient-to-br from-emerald-50/90 to-white border-emerald-200/90'
              : 'bg-gradient-to-br from-rose-50/90 to-white border-rose-200/90'
          }`}
        >
          <p
            className={`text-xs font-bold ${
              totals.totalIn === 0
                ? 'text-slate-600'
                : totals.avgPct >= targetRecoveryPercent
                ? 'text-emerald-700'
                : 'text-rose-700'
            }`}
          >
            Average Yield
          </p>
          <p
            className={`mt-1 text-lg font-extrabold font-mono-num ${
              totals.totalIn === 0
                ? 'text-slate-900'
                : totals.avgPct >= targetRecoveryPercent
                ? 'text-emerald-800'
                : 'text-rose-700'
            }`}
          >
            {formatPercent(totals.avgPct)}
          </p>
        </div>
        <div className="bg-gradient-to-br from-violet-50/90 to-white border border-violet-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-violet-700">Recovery Cost</p>
          <p className="mt-1 text-lg font-extrabold font-mono-num text-violet-950">
            {formatINR(totals.totalCost)}
          </p>
        </div>
      </div>

      {/* Date, Party, Item Type & Yield Filters */}
      <LedgerFilterBar
        title="Recovery Filters"
        accent="amber"
        datePreset={datePreset}
        fromDate={fromDate}
        toDate={toDate}
        onSelectDatePreset={handleSelectDatePreset}
        onFromDateChange={handleFromDateChange}
        onToDateChange={handleToDateChange}
        partyLabel="Party (Scrap Supplier)"
        partyAllLabel="All Suppliers"
        partyOptions={partySelectOptions}
        selectedParty={selectedParty}
        onPartyChange={setSelectedParty}
        itemLabel="Item Type (Scrap)"
        itemAllLabel="All Item Types"
        itemOptions={filterItemOptions}
        selectedItem={selectedItem}
        onItemChange={setSelectedItem}
        search={search}
        searchPlaceholder="Search material, notes, or date..."
        onSearchChange={setSearch}
        hasActiveFilters={hasActiveFilters}
        onReset={handleResetFilters}
        summaryText={`Showing ${filtered.length} of ${recovery.length} recovery batches`}
        hintText={
          selectedParty !== 'ALL'
            ? 'Matched by scrap materials supplied by this party or mentioned in batch notes.'
            : undefined
        }
        statusSlot={
          <div className="flex items-center gap-1 p-1 bg-amber-50/90 border border-amber-200/70 rounded-xl shrink-0">
            {(['all', 'above', 'below'] as FilterMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setFilter(mode)}
                className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                  filter === mode
                    ? 'bg-gradient-to-r from-[#C2410C] to-[#F59E0B] text-white shadow-xs'
                    : 'text-slate-600 hover:text-amber-900'
                }`}
              >
                {mode === 'all'
                  ? 'All'
                  : mode === 'above'
                  ? `≥ ${targetRecoveryPercent}%`
                  : `< ${targetRecoveryPercent}%`}
              </button>
            ))}
          </div>
        }
      />

      {/* Entries List */}
      {filtered.length === 0 ? (
        <div className="bg-white/95 border border-amber-200/80 rounded-2xl px-6 py-12 text-center shadow-xs">
          <p className="text-base font-bold text-slate-900">
            {recovery.length === 0 ? 'No recovery batches yet' : 'No matching batches'}
          </p>
          <p className="text-sm text-slate-500 mt-1">
            {recovery.length === 0
              ? 'Log a scrap-to-copper recovery batch to automatically update scrap stock, copper stock, and recovery yield.'
              : 'Try clearing your search or changing the yield filter.'}
          </p>
          {recovery.length === 0 && (
            <button
              type="button"
              onClick={openAddModal}
              className="mt-4 min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#C2410C] to-[#D97706] text-white text-sm font-semibold hover:from-[#9A3412] hover:to-[#B45309] cursor-pointer"
            >
              + Add First Recovery Batch
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const onTarget = item.recoveryPercent >= targetRecoveryPercent;
            const yieldBarWidth = Math.min(100, Math.max(4, Math.round(item.recoveryPercent)));
            return (
              <div
                key={item.rowNumber}
                className="bg-white/95 border border-slate-200/90 hover:border-amber-300 rounded-2xl p-4 sm:p-5 transition-colors shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <span className="font-mono-num font-medium">{formatDisplayDate(item.date)}</span>
                      <span aria-hidden="true">·</span>
                      <span className={onTarget ? 'font-bold text-emerald-700' : 'font-bold text-rose-700'}>
                        {onTarget ? 'Above target' : 'Below target'}
                      </span>
                    </div>
                    <h3 className="mt-1 text-base font-bold text-slate-900 truncate">
                      {item.inputMaterial}
                    </h3>
                    <p className="mt-1 text-xs sm:text-sm text-slate-600 font-mono-num">
                      Input {formatKg(item.inputKg)} → <strong className="text-[#C2410C]">Copper {formatKg(item.copperOutputKg)}</strong>
                    </p>
                    {item.notes && (
                      <p className="mt-1.5 text-xs text-slate-500">{item.notes}</p>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    <p
                      className={`text-lg font-extrabold font-mono-num ${
                        onTarget ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatPercent(item.recoveryPercent)}
                    </p>
                    <p className="text-xs text-slate-500 font-mono-num mt-0.5">
                      Cost {formatINR(item.recoveryCost)}
                    </p>
                  </div>
                </div>

                {/* Visual Yield Meter */}
                <div className="mt-3 h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      onTarget
                        ? 'bg-gradient-to-r from-[#059669] to-[#10B981]'
                        : 'bg-gradient-to-r from-[#E11D48] to-[#F97316]'
                    }`}
                    style={{ width: `${yieldBarWidth}%` }}
                  />
                </div>

                <div className="mt-3.5 pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl bg-amber-50/80 border border-amber-200 hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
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
            );
          })}
        </div>
      )}

      {/* Add / Edit Recovery Modal */}
      <FormModal
        isOpen={modalOpen}
        title={editing ? 'Edit Recovery Batch' : 'Add Recovery Batch'}
        subtitle="Recovery % is calculated automatically (Copper Output ÷ Input × 100)"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {carryoverBanner && !editing && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                <strong>Linked from previous step:</strong> {carryoverBanner}
              </span>
            </div>
          )}

          {!editing && scrapStockBatches.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
                <Link2 className="w-3.5 h-3.5 text-[#C2410C]" />
                <span>Link Input Scrap Batch from Available Stock (Auto-Fill &amp; Deduct)</span>
              </label>
              <select
                value={linkedBatchId}
                onChange={(e) => applySourceBatch(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-amber-300 rounded-xl text-xs font-mono-num text-slate-900 focus:outline-none focus:border-[#C2410C]"
              >
                <option value="">-- Select Stock Batch ID to process in furnace (Optional) --</option>
                {scrapStockBatches.map((b) => (
                  <option key={b.batchId} value={b.batchId}>
                    {b.batchId} · {b.material} · {b.rackBox || 'Yard'} · Avail {formatKg(b.remainingKg)}
                    {b.gatePassNo ? ` (${b.gatePassNo})` : ` (${b.sourceType})`}
                  </option>
                ))}
              </select>
              {selectedSourceBatch && (
                <p className="text-[11px] text-amber-900 font-medium">
                  Saving this recovery will automatically deduct{' '}
                  <strong className="font-mono-num">{formatKg(numIn)}</strong> from{' '}
                  <strong className="font-mono-num">{selectedSourceBatch.batchId}</strong> (Remaining:{' '}
                  <strong className="font-mono-num">{formatKg(selectedSourceBatch.remainingKg)}</strong>) and add the
                  pure Copper output to Vault Rack 1.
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
              <label className="block text-sm font-medium text-stone-800 mb-1.5">
                Input Scrap Material
              </label>
              <input
                type="text"
                required
                list="recovery-materials-list"
                value={inputMaterial}
                onChange={(e) => setInputMaterial(e.target.value)}
                placeholder="e.g. Copper Wire Scrap"
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
              />
              <datalist id="recovery-materials-list">
                {scrapMaterialOptions.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="block text-sm font-medium text-stone-800 mb-1.5">
                Input Weight (kg)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                value={inputKg}
                onChange={(e) => setInputKg(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[48px] px-3.5 py-2.5 font-mono-num bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-stone-800 mb-1.5">
                Copper Output (kg)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                value={copperOutputKg}
                onChange={(e) => setCopperOutputKg(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[48px] px-3.5 py-2.5 font-mono-num bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
              />
            </div>
          </div>

          {/* Auto-Calculated Recovery % */}
          <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs text-stone-500">Calculated Recovery %</p>
              <p className="text-xs text-stone-500 mt-0.5">Target: {targetRecoveryPercent}%</p>
            </div>
            <div className="text-right">
              <p
                className={`text-xl font-bold font-mono-num ${
                  numIn <= 0
                    ? 'text-stone-900'
                    : isCalcOnTarget
                    ? 'text-emerald-700'
                    : 'text-red-700'
                }`}
              >
                {formatPercent(calcPct)}
              </p>
              {numIn > 0 && (
                <p
                  className={`text-xs font-semibold ${
                    isCalcOnTarget ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {isCalcOnTarget ? 'Above Target' : 'Below Target'}
                </p>
              )}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-stone-800 mb-1.5">
              Recovery Cost (₹)
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              required
              value={recoveryCost}
              onChange={(e) => setRecoveryCost(e.target.value)}
              placeholder="Fuel, labour, furnace cost"
              className="w-full min-h-[48px] px-3.5 py-2.5 font-mono-num bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-stone-800 mb-1.5">
              Notes (Optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Batch notes, moisture, furnace remarks..."
              className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
            />
          </div>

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
              className="min-h-[48px] px-4 py-3 rounded-xl bg-gradient-to-r from-[#C2410C] to-[#D97706] hover:from-[#9A3412] hover:to-[#B45309] text-white font-semibold text-sm disabled:opacity-60 cursor-pointer shadow-xs"
            >
              {saving ? 'Saving...' : editing ? 'Update Batch' : 'Save Batch'}
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Recovery Batch?"
        description={
          deleteTarget
            ? `Delete recovery batch of ${deleteTarget.inputMaterial} (${formatKg(
                deleteTarget.inputKg
              )} → ${formatKg(deleteTarget.copperOutputKg)}, ${formatPercent(
                deleteTarget.recoveryPercent
              )}) on ${formatDisplayDate(deleteTarget.date)}?`
            : ''
        }
        deleting={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
