import React, { useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  Plus,
  Banknote,
  Smartphone,
  Landmark,
  FileCheck2,
  ArrowDownLeft,
  ArrowUpRight,
  Trash2,
  Eye,
  Search,
  Calendar,
  RotateCcw,
  Link2,
  CheckCircle2,
} from 'lucide-react';
import {
  ActivePaymentMode,
  AllSheetData,
  PaymentProofType,
  PaymentRecord,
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
} from '../components/LedgerFilterBar';

export interface StandalonePaymentInput {
  date: string;
  direction: 'Received' | 'Paid';
  linkedType: 'Purchase' | 'Sale' | 'Expense' | 'Settlement';
  partyName: string;
  amount: number;
  paymentMode: ActivePaymentMode;
  referenceNo: string;
  proofType: PaymentProofType;
  proofId: string;
  notes: string;
}

interface PaymentsScreenProps {
  data: AllSheetData;
  saving: boolean;
  autoOpenAdd: boolean;
  onAutoOpenHandled: () => void;
  carryover?: WorkflowCarryover | null;
  onCarryoverHandled?: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
  onAddPayment: (input: StandalonePaymentInput) => Promise<boolean>;
  onDeletePayment: (rowNumber: number) => Promise<boolean>;
}

interface UnifiedPaymentItem {
  uid: string;
  source: 'Payments' | 'Purchase' | 'Sale' | 'Expense';
  rowNumber: number;
  date: string;
  direction: 'Received' | 'Paid';
  partyName: string;
  subtitle: string;
  amount: number;
  paymentMode: ActivePaymentMode;
  referenceNo: string;
  proofId: string;
  proofType?: PaymentProofType;
  notes?: string;
  deletableRecord?: PaymentRecord;
}

type ModeFilter = 'ALL' | ActivePaymentMode;
type DirectionFilter = 'ALL' | 'Received' | 'Paid';

export const PaymentsScreen: React.FC<PaymentsScreenProps> = ({
  data,
  saving,
  autoOpenAdd,
  onAutoOpenHandled,
  carryover,
  onCarryoverHandled,
  onNotify,
  onAddPayment,
  onDeletePayment,
}) => {
  const [modeFilter, setModeFilter] = useState<ModeFilter>('ALL');
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('ALL');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedParty, setSelectedParty] = useState('ALL');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PaymentRecord | null>(null);
  const [viewingProof, setViewingProof] = useState<{
    proof: StoredPaymentProof;
    directionLabel: string;
    phone?: string;
  } | null>(null);

  // New Payment Form state
  const [date, setDate] = useState(getTodayISO());
  const [direction, setDirection] = useState<'Received' | 'Paid'>('Received');
  const [linkedType, setLinkedType] = useState<'Purchase' | 'Sale' | 'Expense' | 'Settlement'>(
    'Settlement'
  );
  const [linkedRefKey, setLinkedRefKey] = useState('');
  const [carryoverBanner, setCarryoverBanner] = useState('');
  const [partyName, setPartyName] = useState('');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [proofDraft, setProofDraft] = useState<PaymentProofDraft>({
    mode: 'UPI',
    referenceNo: '',
    proofType: 'screenshot',
    imageDataUrl: '',
    signerName: '',
  });
  const [formError, setFormError] = useState('');

  const referenceOptions = useMemo(() => {
    const items: Array<{
      key: string;
      label: string;
      direction: 'Received' | 'Paid';
      linkedType: 'Purchase' | 'Sale' | 'Settlement';
      partyName: string;
      amount: number;
      notes: string;
    }> = [];

    const pendingSales = [...data.sales]
      .filter((s) => s.balance > 0.01)
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.rowNumber - a.rowNumber)
      .slice(0, 25);

    for (const s of pendingSales) {
      items.push({
        key: `sale:${s.rowNumber}`,
        label: `[Pending Sale · Money In] ${formatDisplayDate(s.date)} · ${s.buyer} · Bal ${formatINR(s.balance)} (${s.material}${s.batchId ? ` · ${s.batchId}` : ''})`,
        direction: 'Received',
        linkedType: 'Sale',
        partyName: s.buyer,
        amount: s.balance,
        notes: `Sale Settlement · ${s.material} (${s.weightKg} kg)${s.batchId ? ` · Batch ${s.batchId}` : ''}`,
      });
    }

    const pendingPurchases = [...data.purchases]
      .filter((p) => p.balance > 0.01)
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.rowNumber - a.rowNumber)
      .slice(0, 25);

    for (const p of pendingPurchases) {
      items.push({
        key: `purchase:${p.rowNumber}`,
        label: `[Pending Purchase · Money Out] ${formatDisplayDate(p.date)} · ${p.supplier} · Bal ${formatINR(p.balance)} (${p.material}${p.batchId ? ` · ${p.batchId}` : ''})`,
        direction: 'Paid',
        linkedType: 'Purchase',
        partyName: p.supplier,
        amount: p.balance,
        notes: `Purchase Settlement · ${p.material} (${p.weightKg} kg)${p.batchId ? ` · Batch ${p.batchId}` : ''}`,
      });
    }

    const recentGateOuts = [...data.gateLogs]
      .filter((g) => g.direction === 'Gate Out')
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.rowNumber - a.rowNumber)
      .slice(0, 15);

    for (const g of recentGateOuts) {
      const matchedSale = data.sales.find(
        (s) =>
          s.buyer.trim().toLowerCase() === g.partyName.trim().toLowerCase() &&
          ((g.batchId && s.batchId && s.batchId.toLowerCase() === g.batchId.toLowerCase()) ||
            s.date === g.date)
      );
      items.push({
        key: `gate:${g.rowNumber}`,
        label: `[Gate Out ${g.gatePassNo}] ${formatDisplayDate(g.date)} · ${g.partyName} · ${g.material} (${g.netScaleKg} kg)${matchedSale && matchedSale.balance > 0 ? ` · Bal ${formatINR(matchedSale.balance)}` : ''}`,
        direction: 'Received',
        linkedType: 'Sale',
        partyName: g.partyName,
        amount: matchedSale ? (matchedSale.balance > 0 ? matchedSale.balance : matchedSale.total) : 0,
        notes: `Gate Out ${g.gatePassNo} · ${g.material} (${g.netScaleKg} kg)${g.batchId ? ` · Batch ${g.batchId}` : ''}`,
      });
    }

    return items;
  }, [data.sales, data.purchases, data.gateLogs]);

  const applyLinkedReference = (key: string) => {
    setLinkedRefKey(key);
    if (!key) {
      setLinkedType('Settlement');
      return;
    }
    const found = referenceOptions.find((r) => r.key === key);
    if (!found) return;
    setDirection(found.direction);
    setLinkedType(found.linkedType);
    setPartyName(found.partyName);
    if (found.amount > 0) {
      setAmount(String(found.amount));
    }
    setNotes(found.notes);
  };

  const openAddModal = () => {
    setDate(getTodayISO());
    setDirection('Received');
    setLinkedType('Settlement');
    setLinkedRefKey('');
    setCarryoverBanner('');
    setPartyName('');
    setAmount('');
    setNotes('');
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

  useEffect(() => {
    if (!carryover) return;
    setDate(carryover.date || getTodayISO());
    setDirection(carryover.paymentDirection || 'Received');
    setLinkedType(carryover.linkedType || 'Settlement');
    setLinkedRefKey('');
    setPartyName(carryover.partyName || '');
    setAmount(carryover.amount && carryover.amount > 0 ? String(carryover.amount) : '');
    setNotes(carryover.notes || '');
    setCarryoverBanner(carryover.sourceSummary || 'Pre-filled from previous workflow step');
    setProofDraft({
      mode: 'UPI',
      referenceNo: '',
      proofType: 'screenshot',
      imageDataUrl: '',
      signerName: '',
    });
    setFormError('');
    setModalOpen(true);
    onCarryoverHandled?.();
  }, [carryover, onCarryoverHandled]);

  // Unified verified payment stream across Payments, Purchases, Sales, and Expenses
  const unifiedPayments = useMemo<UnifiedPaymentItem[]>(() => {
    const items: UnifiedPaymentItem[] = [];

    for (const p of data.payments) {
      if (p.amount <= 0) continue;
      items.push({
        uid: `pay-${p.rowNumber}`,
        source: 'Payments',
        rowNumber: p.rowNumber,
        date: p.date,
        direction: p.direction,
        partyName: p.partyName,
        subtitle: p.notes || `${p.linkedType} Payment`,
        amount: p.amount,
        paymentMode: p.paymentMode,
        referenceNo: p.referenceNo,
        proofId: p.proofId,
        proofType: p.proofType,
        notes: p.notes,
        deletableRecord: p,
      });
    }

    for (const s of data.sales) {
      if (s.received <= 0) continue;
      const mode: ActivePaymentMode =
        s.paymentMode && s.paymentMode !== 'Unpaid' ? s.paymentMode : 'Cash';
      items.push({
        uid: `sale-${s.rowNumber}`,
        source: 'Sale',
        rowNumber: s.rowNumber,
        date: s.date,
        direction: 'Received',
        partyName: s.buyer,
        subtitle: `Sale · ${s.material} (${s.weightKg} kg)`,
        amount: s.received,
        paymentMode: mode,
        referenceNo: s.paymentRef || `APT-S-${s.rowNumber}`,
        proofId: s.proofId,
        notes: `${s.material} · ${s.weightKg} kg @ ${formatINR(s.ratePerKg)}/kg`,
      });
    }

    for (const p of data.purchases) {
      if (p.paid <= 0) continue;
      const mode: ActivePaymentMode =
        p.paymentMode && p.paymentMode !== 'Unpaid' ? p.paymentMode : 'Cash';
      items.push({
        uid: `purchase-${p.rowNumber}`,
        source: 'Purchase',
        rowNumber: p.rowNumber,
        date: p.date,
        direction: 'Paid',
        partyName: p.supplier,
        subtitle: `Purchase · ${p.material} (${p.weightKg} kg)`,
        amount: p.paid,
        paymentMode: mode,
        referenceNo: p.paymentRef || `APT-P-${p.rowNumber}`,
        proofId: p.proofId,
        notes: `${p.material} · ${p.weightKg} kg @ ${formatINR(p.ratePerKg)}/kg`,
      });
    }

    for (const e of data.expenses) {
      if (e.amount <= 0) continue;
      const mode: ActivePaymentMode =
        e.paymentMode && e.paymentMode !== 'Unpaid' ? e.paymentMode : 'Cash';
      items.push({
        uid: `expense-${e.rowNumber}`,
        source: 'Expense',
        rowNumber: e.rowNumber,
        date: e.date,
        direction: 'Paid',
        partyName: e.category,
        subtitle: e.notes || 'Business Expense',
        amount: e.amount,
        paymentMode: mode,
        referenceNo: e.paymentRef || `APT-E-${e.rowNumber}`,
        proofId: e.proofId,
        notes: e.notes,
      });
    }

    return items.sort(
      (a, b) => (b.date || '').localeCompare(a.date || '') || b.rowNumber - a.rowNumber
    );
  }, [data.payments, data.sales, data.purchases, data.expenses]);

  const partyOptions = useMemo(() => {
    const set = new Set<string>();
    data.parties.forEach((p) => p.name && set.add(p.name.trim()));
    unifiedPayments.forEach((u) => u.partyName && set.add(u.partyName.trim()));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [data.parties, unifiedPayments]);

  const handleSelectDatePreset = (preset: Exclude<DatePreset, 'custom'>) => {
    setDatePreset(preset);
    const range = getDatePresetRange(preset);
    setFromDate(range.from);
    setToDate(range.to);
  };

  const hasActiveFilters =
    modeFilter !== 'ALL' ||
    directionFilter !== 'ALL' ||
    Boolean(fromDate) ||
    Boolean(toDate) ||
    selectedParty !== 'ALL' ||
    Boolean(search.trim());

  const handleResetFilters = () => {
    setModeFilter('ALL');
    setDirectionFilter('ALL');
    setDatePreset('all');
    setFromDate('');
    setToDate('');
    setSelectedParty('ALL');
    setSearch('');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const partyKey = selectedParty !== 'ALL' ? selectedParty.trim().toLowerCase() : '';
    return unifiedPayments.filter((item) => {
      if (!isDateWithinRange(item.date, fromDate, toDate)) return false;
      if (modeFilter !== 'ALL' && item.paymentMode !== modeFilter) return false;
      if (directionFilter !== 'ALL' && item.direction !== directionFilter) return false;
      if (partyKey && item.partyName.trim().toLowerCase() !== partyKey) return false;
      if (!q) return true;
      return (
        item.partyName.toLowerCase().includes(q) ||
        item.referenceNo.toLowerCase().includes(q) ||
        item.paymentMode.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.date.toLowerCase().includes(q)
      );
    });
  }, [unifiedPayments, fromDate, toDate, modeFilter, directionFilter, selectedParty, search]);

  const stats = useMemo(() => {
    let totalAmount = 0;
    let onlineAmount = 0;
    let cashAmount = 0;
    let onlineCount = 0;
    let cashCount = 0;
    let verifiedCount = 0;

    for (const item of filtered) {
      totalAmount += item.amount;
      if (item.paymentMode === 'Cash') {
        cashAmount += item.amount;
        cashCount += 1;
      } else {
        onlineAmount += item.amount;
        onlineCount += 1;
      }
      if (item.referenceNo || item.proofId) {
        verifiedCount += 1;
      }
    }

    const totalCount = filtered.length;
    const coveragePct = totalCount > 0 ? round2((verifiedCount / totalCount) * 100) : 100;
    const onlinePct = totalAmount > 0 ? round2((onlineAmount / totalAmount) * 100) : 0;
    const cashPct = totalAmount > 0 ? round2((cashAmount / totalAmount) * 100) : 0;

    return {
      totalAmount: round2(totalAmount),
      onlineAmount: round2(onlineAmount),
      cashAmount: round2(cashAmount),
      onlineCount,
      cashCount,
      verifiedCount,
      totalCount,
      coveragePct,
      onlinePct,
      cashPct,
    };
  }, [filtered]);

  const openProofViewer = (item: UnifiedPaymentItem) => {
    const matchedParty = data.parties.find(
      (p) => p.name.trim().toLowerCase() === item.partyName.trim().toLowerCase()
    );
    const directionLabel =
      item.direction === 'Received'
        ? `Received from ${item.source === 'Sale' ? 'Buyer (Sale)' : 'Party'}`
        : `Paid to ${item.source === 'Expense' ? 'Expense' : 'Supplier / Party'}`;
    const resolved = resolveOrSynthesizeProof({
      proofId: item.proofId,
      mode: item.paymentMode,
      referenceNo: item.referenceNo,
      partyName: item.partyName,
      amount: item.amount,
      date: item.date,
      directionLabel,
      proofType: item.proofType,
      notes: item.notes || item.subtitle,
    });
    setViewingProof({
      proof: resolved,
      directionLabel,
      phone: matchedParty?.phone,
    });
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const numAmt = Number(amount) || 0;
    if (!date.trim()) {
      setFormError('Please select a payment date.');
      return;
    }
    if (!partyName.trim()) {
      setFormError('Please enter party or receiver name.');
      return;
    }
    if (numAmt <= 0) {
      setFormError('Payment amount must be greater than 0.');
      return;
    }
    if (!proofDraft.referenceNo.trim()) {
      setFormError(
        proofDraft.mode === 'Cash'
          ? 'Cash proof required: enter or generate a Cash Voucher / Receipt Number.'
          : `Online proof required: enter the ${proofDraft.mode} UTR / Reference Number.`
      );
      return;
    }
    if (!proofDraft.imageDataUrl) {
      setFormError(
        proofDraft.mode === 'Cash'
          ? 'Cash proof image required: sign the Digital Cash Voucher or upload a photo of the cash receipt.'
          : `Proof image required: upload the ${proofDraft.mode} payment screenshot or bank confirmation.`
      );
      return;
    }

    const proofId = generateProofId(proofDraft.mode);
    const refNo = proofDraft.referenceNo.trim();

    savePaymentProof({
      id: proofId,
      mode: proofDraft.mode,
      proofType: proofDraft.proofType,
      referenceNo: refNo,
      partyName: partyName.trim(),
      amount: numAmt,
      date,
      notes: notes.trim(),
      imageDataUrl: proofDraft.imageDataUrl,
      createdAt: new Date().toISOString(),
    });

    const ok = await onAddPayment({
      date,
      direction,
      linkedType,
      partyName: partyName.trim(),
      amount: numAmt,
      paymentMode: proofDraft.mode,
      referenceNo: refNo,
      proofType: proofDraft.proofType,
      proofId,
      notes: notes.trim(),
    });

    if (ok) {
      setModalOpen(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const ok = await onDeletePayment(deleteTarget.rowNumber);
    if (ok) {
      setDeleteTarget(null);
    }
  };

  const getModeVisual = (mode: ActivePaymentMode) => {
    if (mode === 'Cash') {
      return {
        icon: Banknote,
        bg: 'bg-amber-100 text-[#C2410C]',
        text: 'text-[#C2410C]',
      };
    }
    if (mode === 'UPI') {
      return {
        icon: Smartphone,
        bg: 'bg-emerald-100 text-emerald-700',
        text: 'text-emerald-700',
      };
    }
    if (mode === 'Cheque') {
      return {
        icon: FileCheck2,
        bg: 'bg-indigo-100 text-indigo-700',
        text: 'text-indigo-700',
      };
    }
    return {
      icon: Landmark,
      bg: 'bg-blue-100 text-blue-700',
      text: 'text-blue-700',
    };
  };

  return (
    <div className="space-y-5">
      {/* Emerald-Sapphire Vault Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0F172A] via-[#065F46] to-[#0284C7] text-white p-5 sm:p-6 shadow-md shadow-emerald-950/15">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'radial-gradient(circle at 90% 18%, rgba(52, 211, 153, 0.55), transparent 45%), radial-gradient(circle at 12% 90%, rgba(56, 189, 248, 0.45), transparent 45%)',
          }}
        />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6 text-emerald-200" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                Payments &amp; Proof Vault
              </h1>
              <p className="text-xs sm:text-sm text-emerald-100/90 mt-0.5">
                Verified Cash vouchers, UPI screenshots, Bank UTRs, and Cheque proofs across all ledgers
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openAddModal}
            className="min-h-[48px] px-5 py-3 rounded-xl bg-white hover:bg-emerald-50 active:scale-[0.99] text-emerald-950 font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-all shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Record Payment + Proof</span>
          </button>
        </div>
      </div>

      {/* Cash vs Online Verified KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-gradient-to-br from-emerald-50/90 to-white border border-emerald-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-emerald-700">Verified Payments</p>
          <p className="mt-1 text-lg sm:text-xl font-extrabold font-mono-num text-emerald-950">
            {formatINR(stats.totalAmount)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-600 font-mono-num">
            {stats.totalCount} total {stats.totalCount === 1 ? 'record' : 'records'}
          </p>
        </div>

        <div className="bg-gradient-to-br from-sky-50/90 to-white border border-sky-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-blue-700">Online (UPI / Bank / Cheque)</p>
          <p className="mt-1 text-lg sm:text-xl font-extrabold font-mono-num text-blue-950">
            {formatINR(stats.onlineAmount)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-600 font-mono-num">
            {stats.onlineCount} proofs · {stats.onlinePct}% share
          </p>
        </div>

        <div className="bg-gradient-to-br from-amber-50/90 to-white border border-amber-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-[#C2410C]">Cash (Signed / Slip)</p>
          <p className="mt-1 text-lg sm:text-xl font-extrabold font-mono-num text-[#9A3412]">
            {formatINR(stats.cashAmount)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-600 font-mono-num">
            {stats.cashCount} vouchers · {stats.cashPct}% share
          </p>
        </div>

        <div className="bg-gradient-to-br from-teal-50/90 to-white border border-teal-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-teal-700">Proof Coverage</p>
          <p className="mt-1 text-lg sm:text-xl font-extrabold font-mono-num text-teal-900">
            {stats.coveragePct.toFixed(0)}%
          </p>
          <p className="mt-0.5 text-[11px] text-slate-600 font-mono-num">
            {stats.verifiedCount} of {stats.totalCount} verified
          </p>
        </div>
      </div>

      {/* Filters Panel */}
      <section className="bg-white/95 border border-emerald-200/80 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
            <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <Calendar className="w-3.5 h-3.5" />
            </div>
            <span>Payment Proof Filters ({filtered.length} shown)</span>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="min-h-[34px] px-3 py-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-900 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>

        {/* Mode & Direction Segmented Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'Cash', 'UPI', 'Bank Transfer', 'Cheque'] as ModeFilter[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setModeFilter(mode)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  modeFilter === mode
                    ? 'bg-gradient-to-r from-[#047857] to-[#0284C7] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-emerald-50 hover:text-emerald-900'
                }`}
              >
                {mode === 'ALL' ? 'All Modes' : mode}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl">
            {(['ALL', 'Received', 'Paid'] as DirectionFilter[]).map((dir) => (
              <button
                key={dir}
                type="button"
                onClick={() => setDirectionFilter(dir)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  directionFilter === dir
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {dir === 'ALL' ? 'All Flow' : dir === 'Received' ? 'Money In' : 'Money Out'}
              </button>
            ))}
          </div>
        </div>

        {/* Date Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All Dates' },
              { id: 'today', label: 'Today' },
              { id: '7d', label: '7 Days' },
              { id: 'month', label: 'This Month' },
              { id: '30d', label: '30 Days' },
            ] as Array<{ id: Exclude<DatePreset, 'custom'>; label: string }>
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => handleSelectDatePreset(p.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                datePreset === p.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Date inputs, Party, Search */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setDatePreset(e.target.value || toDate ? 'custom' : 'all');
              }}
              className="w-full min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono-num text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setDatePreset(fromDate || e.target.value ? 'custom' : 'all');
              }}
              className="w-full min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono-num text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Party / Category</label>
            <select
              value={selectedParty}
              onChange={(e) => setSelectedParty(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
            >
              <option value="ALL">All Parties ({partyOptions.length})</option>
              {partyOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Search UTR / Ref</label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="UTR, voucher, party..."
                className="w-full min-h-[42px] pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Unified Payment Proofs List */}
      {filtered.length === 0 ? (
        <div className="bg-white/95 border border-emerald-200/80 rounded-2xl px-6 py-12 text-center shadow-xs">
          <p className="text-base font-bold text-slate-900">No matching payment proofs</p>
          <p className="text-sm text-slate-500 mt-1">
            Record a new Cash or Online payment with proof, or reset your filters.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="mt-4 min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#047857] to-[#0284C7] text-white text-sm font-semibold cursor-pointer"
          >
            + Record Payment + Proof
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const visual = getModeVisual(item.paymentMode);
            const ModeIcon = visual.icon;
            const isIn = item.direction === 'Received';

            return (
              <div
                key={item.uid}
                className="bg-white/95 border border-slate-200/90 hover:border-emerald-300 rounded-2xl p-4 sm:p-5 transition-colors shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${visual.bg}`}
                    >
                      <ModeIcon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                        <span className="font-mono-num font-medium">
                          {formatDisplayDate(item.date)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-bold ${visual.text}`}>{item.paymentMode}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-slate-700">{item.source}</span>
                      </div>
                      <h3 className="mt-1 text-base font-bold text-slate-900 truncate">
                        {item.partyName}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-600 truncate">{item.subtitle}</p>
                      <p className="mt-1 text-xs font-mono-num text-slate-600">
                        Ref: <span className="font-semibold text-slate-800">{item.referenceNo}</span>
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p
                      className={`text-base sm:text-lg font-extrabold font-mono-num inline-flex items-center gap-1 ${
                        isIn ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {isIn ? (
                        <ArrowDownLeft className="w-4 h-4 shrink-0" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {isIn ? '+' : '-'}
                        {formatINR(item.amount)}
                      </span>
                    </p>
                    <p className="text-xs font-semibold text-slate-500 mt-0.5">
                      {isIn ? 'Money In' : 'Money Out'}
                    </p>
                  </div>
                </div>

                <div className="mt-3.5 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openProofViewer(item)}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#047857] to-[#0284C7] hover:from-[#065F46] hover:to-[#0369A1] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>View &amp; Download Proof</span>
                  </button>

                  {item.deletableRecord ? (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item.deletableRecord!)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-rose-50/80 border border-rose-200 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">
                      Linked from {item.source} ledger
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Record Standalone Payment + Mandatory Proof Modal */}
      <FormModal
        isOpen={modalOpen}
        title="Record Payment with Proof"
        subtitle="Cash or Online settlement logged in the Payments Proof Vault"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmitPayment} className="space-y-4">
          {carryoverBanner && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                <strong>Linked from previous step:</strong> {carryoverBanner}
              </span>
            </div>
          )}

          {referenceOptions.length > 0 && (
            <div className="p-3.5 rounded-xl bg-sky-50/80 border border-sky-200 space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-sky-950">
                <Link2 className="w-3.5 h-3.5 text-sky-700" />
                <span>Link Pending Sale / Purchase / Gate Out (Auto-Fill Party &amp; Balance)</span>
              </label>
              <select
                value={linkedRefKey}
                onChange={(e) => applyLinkedReference(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-sky-300 rounded-xl text-xs font-mono-num text-slate-900 focus:outline-none focus:border-sky-700"
              >
                <option value="">-- Select pending bill or Gate Out pass (Optional) --</option>
                {referenceOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Direction Selector */}
          <div className="grid grid-cols-2 gap-2.5 p-1 bg-slate-100 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setDirection('Received')}
              className={`min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                direction === 'Received'
                  ? 'bg-gradient-to-r from-[#047857] to-[#0D9488] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowDownLeft className="w-4 h-4" />
              <span>Money Received (In)</span>
            </button>
            <button
              type="button"
              onClick={() => setDirection('Paid')}
              className={`min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                direction === 'Paid'
                  ? 'bg-gradient-to-r from-[#BE123C] to-[#EA580C] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowUpRight className="w-4 h-4" />
              <span>Money Paid (Out)</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-stone-800 mb-1.5">Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-emerald-700"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-stone-800 mb-1.5">
                {direction === 'Received' ? 'Received From (Party)' : 'Paid To (Party)'}
              </label>
              <input
                type="text"
                required
                list="payments-parties-list"
                value={partyName}
                onChange={(e) => setPartyName(e.target.value)}
                placeholder="Party or person name"
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-emerald-700"
              />
              <datalist id="payments-parties-list">
                {partyOptions.map((p) => (
                  <option key={p} value={p} />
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
              className="w-full min-h-[48px] px-3.5 py-2.5 font-mono-num bg-stone-50 border border-stone-300 rounded-xl text-base text-stone-900 focus:outline-none focus:bg-white focus:border-emerald-700"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-stone-800 mb-1.5">
              Remarks / Bill Reference (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Part settlement for invoice APT-S-002"
              className="w-full min-h-[46px] px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-sm text-stone-900 focus:outline-none focus:bg-white focus:border-emerald-700"
            />
          </div>

          <PaymentProofInput
            amount={Number(amount) || 0}
            date={date}
            partyName={partyName}
            directionLabel={direction === 'Received' ? 'Payment Received from Party' : 'Payment Paid to Party'}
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
              className="min-h-[48px] px-4 py-3 rounded-xl bg-gradient-to-r from-[#047857] to-[#0284C7] hover:from-[#065F46] hover:to-[#0369A1] text-white font-semibold text-sm disabled:opacity-60 cursor-pointer shadow-xs"
            >
              {saving ? 'Saving...' : 'Save Payment & Proof'}
            </button>
          </div>
        </form>
      </FormModal>

      <PaymentProofModal
        proof={viewingProof?.proof || null}
        directionLabel={viewingProof?.directionLabel}
        partyPhone={viewingProof?.phone}
        settings={data.settings}
        onClose={() => setViewingProof(null)}
        onNotify={onNotify}
      />

      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Payment Record?"
        description={
          deleteTarget
            ? `Delete ${deleteTarget.direction.toLowerCase()} payment of ${formatINR(
                deleteTarget.amount
              )} (${deleteTarget.paymentMode}) for ${deleteTarget.partyName} on ${formatDisplayDate(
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
