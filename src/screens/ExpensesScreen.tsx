import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  FileBarChart2,
  Receipt,
  ShieldCheck,
  Link2,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';
import { EXPENSE_CATEGORIES } from '../config';
import {
  ActivePaymentMode,
  AppSettings,
  ExpenseRecord,
  PaymentMode,
  RecoveryRecord,
  SalaryRecord,
  StoredPaymentProof,
} from '../types';
import { WorkflowCarryover } from '../utils/workflow';
import { formatDisplayDate, formatINR, getTodayISO, round2 } from '../utils/formatters';
import {
  generateProofId,
  resolveOrSynthesizeProof,
  savePaymentProof,
} from '../services/proofStore';
import { FormModal } from '../components/FormModal';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { PaymentProofDraft, PaymentProofInput } from '../components/PaymentProofInput';
import { PaymentProofModal } from '../components/PaymentProofModal';
import {
  DatePreset,
  getDatePresetRange,
  isDateWithinRange,
  LedgerFilterBar,
} from '../components/LedgerFilterBar';

export interface ExpenseFormInput {
  date: string;
  category: string;
  amount: number;
  notes: string;
  paymentMode: PaymentMode;
  paymentRef: string;
  proofId: string;
}

interface ExpensesScreenProps {
  expenses: ExpenseRecord[];
  recovery?: RecoveryRecord[];
  salaryLedger?: SalaryRecord[];
  settings: AppSettings;
  saving: boolean;
  autoOpenAdd: boolean;
  onAutoOpenHandled: () => void;
  carryover?: WorkflowCarryover | null;
  onCarryoverHandled?: () => void;
  onOpenReports: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
  onAdd: (input: ExpenseFormInput) => Promise<boolean>;
  onUpdate: (rowNumber: number, input: ExpenseFormInput) => Promise<boolean>;
  onDelete: (rowNumber: number) => Promise<boolean>;
}

export const ExpensesScreen: React.FC<ExpensesScreenProps> = ({
  expenses,
  recovery = [],
  salaryLedger = [],
  settings,
  saving,
  autoOpenAdd,
  onAutoOpenHandled,
  carryover,
  onCarryoverHandled,
  onOpenReports,
  onNotify,
  onAdd,
  onUpdate,
  onDelete,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExpenseRecord | null>(null);
  const [viewingProof, setViewingProof] = useState<StoredPaymentProof | null>(null);

  const [date, setDate] = useState(getTodayISO());
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [linkedRefKey, setLinkedRefKey] = useState('');
  const [carryoverNotice, setCarryoverNotice] = useState('');
  const [modalCarryoverBanner, setModalCarryoverBanner] = useState('');
  const [proofDraft, setProofDraft] = useState<PaymentProofDraft>({
    mode: 'Cash',
    referenceNo: '',
    proofType: 'cash_signature',
    imageDataUrl: '',
    signerName: '',
  });
  const [formError, setFormError] = useState('');

  const referenceOptions = useMemo(() => {
    const items: Array<{
      key: string;
      label: string;
      date: string;
      category: string;
      amount: number;
      notes: string;
    }> = [];

    const existingRefs = new Set(
      expenses.map((e) => e.paymentRef.trim().toLowerCase()).filter(Boolean)
    );

    const unsyncedSalaries = [...salaryLedger]
      .filter((s) => s.paidAmount > 0 && (!s.paymentRef || !existingRefs.has(s.paymentRef.trim().toLowerCase())))
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.rowNumber - a.rowNumber)
      .slice(0, 15);

    for (const s of unsyncedSalaries) {
      items.push({
        key: `sal:${s.rowNumber}`,
        label: `[Payroll · Unsynced] ${formatDisplayDate(s.date)} · ${s.employeeName} (${s.entryType}) · ${formatINR(s.paidAmount)}`,
        date: s.date || getTodayISO(),
        category: 'Staff Salary',
        amount: s.paidAmount,
        notes: `Payroll ${s.salaryMonth} · ${s.employeeName} (${s.entryType})${s.notes ? ` · ${s.notes}` : ''}`,
      });
    }

    const recentRecoveryCosts = [...recovery]
      .filter((r) => r.recoveryCost > 0)
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.rowNumber - a.rowNumber)
      .slice(0, 15);

    for (const r of recentRecoveryCosts) {
      items.push({
        key: `rec:${r.rowNumber}`,
        label: `[Recovery Cost] ${formatDisplayDate(r.date)} · ${r.inputMaterial} (${r.inputKg} kg → ${r.copperOutputKg} kg Cu) · ${formatINR(r.recoveryCost)}`,
        date: r.date || getTodayISO(),
        category: 'Fuel / Furnace',
        amount: r.recoveryCost,
        notes: `Recovery Furnace Cost · ${r.inputMaterial} (${r.inputKg} kg → ${r.copperOutputKg} kg Cu)${r.notes ? ` · ${r.notes}` : ''}`,
      });
    }

    return items;
  }, [expenses, recovery, salaryLedger]);

  const applyLinkedRef = (key: string) => {
    setLinkedRefKey(key);
    if (!key) return;
    const found = referenceOptions.find((r) => r.key === key);
    if (!found) return;
    setDate(found.date);
    setCategory(found.category);
    setAmount(String(found.amount));
    setNotes(found.notes);
  };

  const openAddModal = () => {
    setEditing(null);
    setDate(getTodayISO());
    setCategory(EXPENSE_CATEGORIES[0]);
    setAmount('');
    setNotes('');
    setLinkedRefKey('');
    setModalCarryoverBanner('');
    setProofDraft({
      mode: 'Cash',
      referenceNo: '',
      proofType: 'cash_signature',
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

  useEffect(() => {
    if (!carryover) return;
    if (carryover.alreadySyncedNote) {
      setCarryoverNotice(carryover.alreadySyncedNote);
      onCarryoverHandled?.();
      return;
    }
    if (carryover.amount || carryover.expenseCategory || carryover.notes) {
      setEditing(null);
      setDate(carryover.date || getTodayISO());
      setCategory(carryover.expenseCategory || EXPENSE_CATEGORIES[0]);
      setAmount(carryover.amount && carryover.amount > 0 ? String(carryover.amount) : '');
      setNotes(carryover.notes || '');
      setLinkedRefKey('');
      setModalCarryoverBanner(carryover.sourceSummary || 'Pre-filled from previous workflow step');
      setProofDraft({
        mode: 'Cash',
        referenceNo: '',
        proofType: 'cash_signature',
        imageDataUrl: '',
        signerName: '',
      });
      setFormError('');
      setModalOpen(true);
    }
    onCarryoverHandled?.();
  }, [carryover, onCarryoverHandled]);

  const openEditModal = (rec: ExpenseRecord) => {
    setEditing(rec);
    setDate(rec.date || getTodayISO());
    setCategory(rec.category);
    setAmount(String(rec.amount));
    setNotes(rec.notes);
    setLinkedRefKey('');
    setModalCarryoverBanner('');
    const activeMode: ActivePaymentMode =
      rec.paymentMode && rec.paymentMode !== 'Unpaid' ? rec.paymentMode : 'Cash';
    const existingProof = resolveOrSynthesizeProof({
      proofId: rec.proofId,
      mode: activeMode,
      referenceNo: rec.paymentRef,
      partyName: rec.category,
      amount: rec.amount,
      date: rec.date,
      directionLabel: 'Expense Payment',
      notes: rec.notes,
    });
    setProofDraft({
      mode: activeMode,
      referenceNo: rec.paymentRef || '',
      proofType: existingProof.proofType,
      imageDataUrl: existingProof.imageDataUrl,
      signerName: rec.category,
    });
    setFormError('');
    setModalOpen(true);
  };

  const openProofViewer = (rec: ExpenseRecord) => {
    const activeMode: ActivePaymentMode =
      rec.paymentMode && rec.paymentMode !== 'Unpaid' ? rec.paymentMode : 'Cash';
    const resolved = resolveOrSynthesizeProof({
      proofId: rec.proofId,
      mode: activeMode,
      referenceNo: rec.paymentRef || `APT-E-${rec.rowNumber}`,
      partyName: rec.category,
      amount: rec.amount,
      date: rec.date,
      directionLabel: 'Business Expense Paid',
      notes: rec.notes,
    });
    setViewingProof(resolved);
  };

  const allCategories = useMemo(() => {
    const set = new Set<string>(EXPENSE_CATEGORIES);
    expenses.forEach((e) => {
      if (e.category) set.add(e.category);
    });
    return Array.from(set);
  }, [expenses]);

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
    categoryFilter !== 'ALL' ||
    Boolean(search.trim());

  const handleResetFilters = () => {
    setDatePreset('all');
    setFromDate('');
    setToDate('');
    setCategoryFilter('ALL');
    setSearch('');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...expenses]
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.rowNumber - a.rowNumber)
      .filter((e) => {
        if (!isDateWithinRange(e.date, fromDate, toDate)) return false;
        if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          e.category.toLowerCase().includes(q) ||
          e.notes.toLowerCase().includes(q) ||
          e.date.toLowerCase().includes(q)
        );
      });
  }, [expenses, search, categoryFilter, fromDate, toDate]);

  const summary = useMemo(() => {
    const currentMonthPrefix = getTodayISO().slice(0, 7);
    let total = 0;
    let thisMonth = 0;
    for (const e of filtered) {
      total += e.amount;
      if (e.date.startsWith(currentMonthPrefix)) {
        thisMonth += e.amount;
      }
    }
    return {
      total: round2(total),
      thisMonth: round2(thisMonth),
      count: filtered.length,
    };
  }, [filtered]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const numAmt = Number(amount) || 0;
    if (!date.trim()) {
      setFormError('Please select a date.');
      return;
    }
    if (!category.trim()) {
      setFormError('Please enter an expense category.');
      return;
    }
    if (numAmt <= 0) {
      setFormError('Amount must be greater than 0.');
      return;
    }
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
          ? 'Cash proof image required: sign the Digital Cash Voucher or upload a photo of the cash bill.'
          : `Payment proof image required: upload the ${proofDraft.mode} screenshot or bill receipt.`
      );
      return;
    }

    const finalProofId = editing?.proofId?.trim() || generateProofId(proofDraft.mode);
    const finalRef = proofDraft.referenceNo.trim();

    savePaymentProof({
      id: finalProofId,
      mode: proofDraft.mode,
      proofType: proofDraft.proofType,
      referenceNo: finalRef,
      partyName: category.trim(),
      amount: numAmt,
      date,
      notes: notes.trim(),
      imageDataUrl: proofDraft.imageDataUrl,
      createdAt: new Date().toISOString(),
    });

    const payload: ExpenseFormInput = {
      date,
      category: category.trim(),
      amount: numAmt,
      notes: notes.trim(),
      paymentMode: proofDraft.mode,
      paymentRef: finalRef,
      proofId: finalProofId,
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

  const getCategoryMedallion = (cat: string): string => {
    const key = cat.trim().toLowerCase();
    if (key.includes('transport') || key.includes('freight')) return 'bg-blue-100 text-blue-700';
    if (key.includes('labour') || key.includes('labor') || key.includes('wage')) return 'bg-amber-100 text-amber-800';
    if (key.includes('electric') || key.includes('power')) return 'bg-yellow-100 text-amber-700';
    if (key.includes('rent')) return 'bg-violet-100 text-violet-700';
    if (key.includes('fuel') || key.includes('furnace') || key.includes('gas')) return 'bg-orange-100 text-[#C2410C]';
    if (key.includes('maint') || key.includes('repair')) return 'bg-teal-100 text-teal-700';
    if (key.includes('pack') || key.includes('bag')) return 'bg-indigo-100 text-indigo-700';
    return 'bg-rose-100 text-rose-700';
  };

  return (
    <div className="space-y-5">
      {/* Crimson-Rose Module Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#881337] via-[#BE123C] to-[#E11D48] text-white p-5 sm:p-6 shadow-md shadow-rose-950/15">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'radial-gradient(circle at 90% 18%, rgba(251, 113, 133, 0.55), transparent 44%), radial-gradient(circle at 12% 92%, rgba(244, 63, 94, 0.45), transparent 44%)',
          }}
        />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <Receipt className="w-6 h-6 text-rose-100" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                Expenses
              </h1>
              <p className="text-xs sm:text-sm text-rose-100/90 mt-0.5">
                Track transport, labour, electricity, rent, and daily business costs
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={onOpenReports}
              className="min-h-[46px] px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
            >
              <FileBarChart2 className="w-4 h-4 text-rose-100" />
              <span>Reports &amp; Charts</span>
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="min-h-[46px] px-5 py-2.5 rounded-xl bg-white hover:bg-rose-50 active:scale-[0.99] text-rose-900 font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-all shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Add Expense</span>
            </button>
          </div>
        </div>
      </div>

      {/* Color-Tinted Summary Strip */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-gradient-to-br from-rose-50/90 to-white border border-rose-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-rose-700">Total Expenses</p>
          <p className="mt-1 text-lg font-extrabold font-mono-num text-rose-950">
            {formatINR(summary.total)}
          </p>
        </div>
        <div className="bg-gradient-to-br from-amber-50/90 to-white border border-amber-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-amber-800">This Month</p>
          <p className="mt-1 text-lg font-extrabold font-mono-num text-[#C2410C]">
            {formatINR(summary.thisMonth)}
          </p>
        </div>
        <div className="bg-gradient-to-br from-violet-50/90 to-white border border-violet-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-violet-700">Entries</p>
          <p className="mt-1 text-lg font-extrabold font-mono-num text-violet-950">{summary.count}</p>
        </div>
      </div>

      {/* Anti-Duplicate Carryover Notice (e.g., Salary Already Auto-Synced) */}
      {carryoverNotice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Info className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-emerald-950">Already Synced — No Duplicate Entry Needed</p>
              <p className="text-xs text-emerald-800 mt-0.5">{carryoverNotice}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCarryoverNotice('');
                openAddModal();
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold cursor-pointer"
            >
              + Log Other Expense
            </button>
            <button
              type="button"
              onClick={() => setCarryoverNotice('')}
              aria-label="Dismiss notice"
              className="min-w-[38px] min-h-[38px] rounded-xl bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-100 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Date Range, Expense Category & Search Filters */}
      <LedgerFilterBar
        title="Expense Filters"
        accent="rose"
        datePreset={datePreset}
        fromDate={fromDate}
        toDate={toDate}
        onSelectDatePreset={handleSelectDatePreset}
        onFromDateChange={handleFromDateChange}
        onToDateChange={handleToDateChange}
        itemLabel="Category"
        itemAllLabel="All Categories"
        itemOptions={allCategories}
        selectedItem={categoryFilter}
        onItemChange={setCategoryFilter}
        search={search}
        searchPlaceholder="Search category, notes, or date..."
        onSearchChange={setSearch}
        hasActiveFilters={hasActiveFilters}
        onReset={handleResetFilters}
        summaryText={`Showing ${filtered.length} of ${expenses.length} expenses`}
      />

      {/* Expense List */}
      {filtered.length === 0 ? (
        <div className="bg-white/95 border border-rose-200/80 rounded-2xl px-6 py-12 text-center shadow-xs">
          <p className="text-base font-bold text-slate-900">
            {expenses.length === 0 ? 'No expenses recorded yet' : 'No matching expenses'}
          </p>
          <p className="text-sm text-slate-500 mt-1">
            {expenses.length === 0
              ? 'Log transport, labour, electricity, and other costs to keep cash and profit accurate.'
              : 'Try clearing your search or choosing "All Categories".'}
          </p>
          {expenses.length === 0 && (
            <button
              type="button"
              onClick={openAddModal}
              className="mt-4 min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#BE123C] to-[#E11D48] text-white text-sm font-semibold hover:from-[#9F1239] hover:to-[#BE123C] cursor-pointer"
            >
              + Add First Expense
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <div
              key={item.rowNumber}
              className="bg-white/95 border border-slate-200/90 hover:border-rose-300 rounded-2xl p-4 sm:p-5 transition-colors shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center font-display font-extrabold text-sm shrink-0 ${getCategoryMedallion(
                      item.category
                    )}`}
                    aria-hidden="true"
                  >
                    {(item.category.trim()[0] || 'E').toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500 font-mono-num font-medium">
                      {formatDisplayDate(item.date)}
                    </p>
                    <h3 className="mt-0.5 text-base font-bold text-slate-900 truncate">
                      {item.category}
                    </h3>
                    {item.notes && (
                      <p className="mt-1 text-xs sm:text-sm text-slate-600">{item.notes}</p>
                    )}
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
                  </div>
                </div>
                <p className="text-base sm:text-lg font-extrabold font-mono-num text-rose-800 shrink-0">
                  {formatINR(item.amount)}
                </p>
              </div>

              <div className="mt-3.5 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openProofViewer(item)}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>View Proof</span>
                </button>
                <div className="flex items-center gap-2">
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
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Expense Modal */}
      <FormModal
        isOpen={modalOpen}
        title={editing ? 'Edit Expense' : 'Add Expense'}
        subtitle="Deducted automatically from Cash Position and Estimated Profit"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {modalCarryoverBanner && !editing && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                <strong>Linked from previous step:</strong> {modalCarryoverBanner}
              </span>
            </div>
          )}

          {!editing && referenceOptions.length > 0 && (
            <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200 space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-rose-950">
                <Link2 className="w-3.5 h-3.5 text-rose-700" />
                <span>Reference Recent Recovery Cost or Unsynced Salary (Auto-Fill)</span>
              </label>
              <select
                value={linkedRefKey}
                onChange={(e) => applyLinkedRef(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-rose-300 rounded-xl text-xs font-mono-num text-slate-900 focus:outline-none focus:border-rose-700"
              >
                <option value="">-- Select Recovery furnace cost or unsynced salary (Optional) --</option>
                {referenceOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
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
              <label className="block text-sm font-medium text-stone-800 mb-1.5">Category</label>
              <input
                type="text"
                required
                list="expense-categories-list"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Transport, Labour"
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
              />
              <datalist id="expense-categories-list">
                {allCategories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-stone-800 mb-1.5">Amount (₹)</label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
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
              placeholder="e.g. Tempo freight from market"
              className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-[#9A3412]"
            />
          </div>

          {/* Mandatory Cash / Online Payment Proof */}
          <PaymentProofInput
            amount={Number(amount) || 0}
            date={date}
            partyName={category}
            directionLabel="Business Expense Paid"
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
              className="min-h-[48px] px-4 py-3 rounded-xl bg-gradient-to-r from-[#BE123C] to-[#E11D48] hover:from-[#9F1239] hover:to-[#BE123C] text-white font-semibold text-sm disabled:opacity-60 cursor-pointer shadow-xs"
            >
              {saving ? 'Saving...' : editing ? 'Update Expense' : 'Save Expense'}
            </button>
          </div>
        </form>
      </FormModal>

      <PaymentProofModal
        proof={viewingProof}
        directionLabel="Business Expense Paid"
        settings={settings}
        onClose={() => setViewingProof(null)}
        onNotify={onNotify}
      />

      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Expense?"
        description={
          deleteTarget
            ? `Delete ${deleteTarget.category} expense of ${formatINR(deleteTarget.amount)} on ${formatDisplayDate(
                deleteTarget.date
              )}?`
            : ''
        }
        deleting={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
