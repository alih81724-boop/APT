import React, { useMemo, useState } from 'react';
import { Download, Printer, FileSpreadsheet, Plus, Calendar, Users, Package, RotateCcw, FileBarChart2, ShieldCheck } from 'lucide-react';
import {
  ActivePaymentMode,
  AllSheetData,
  ExpenseRecord,
  StoredPaymentProof,
} from '../types';
import {
  formatDisplayDate,
  formatINR,
  formatKg,
  getTodayISO,
  round2,
} from '../utils/formatters';
import {
  DailyLedgerEntry,
  DailyLedgerGroup,
  downloadDailyLedgerCsv,
  downloadDailyLedgerPdf,
} from '../utils/pdfGenerator';
import {
  buildGoogleSheetDownloadUrl,
  downloadGoogleSheetsWorkbookReport,
} from '../utils/sheetsWorkbookExport';
import { resolveOrSynthesizeProof } from '../services/proofStore';
import { PaymentProofModal } from '../components/PaymentProofModal';

interface ReportsScreenProps {
  data: AllSheetData;
  linkedSpreadsheetId?: string;
  onQuickAddExpense: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

type DatePreset = 'today' | '7d' | 'month' | '30d' | 'all' | 'custom';
type LedgerTypeFilter = 'All' | 'Sale' | 'Purchase' | 'Expense' | 'Recovery Cost' | 'Payment';

const CATEGORY_COLORS = [
  '#EA580C', // Burnished Copper
  '#2563EB', // Cobalt Blue
  '#059669', // Emerald Green
  '#D97706', // Molten Amber
  '#7C3AED', // Royal Violet
  '#E11D48', // Crimson Rose
  '#0891B2', // Ocean Cyan
  '#4F46E5', // Deep Indigo
];

function shiftDaysISO(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function startOfMonthISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export const ReportsScreen: React.FC<ReportsScreenProps> = ({
  data,
  linkedSpreadsheetId,
  onQuickAddExpense,
  onNotify,
}) => {
  const today = getTodayISO();
  const [preset, setPreset] = useState<DatePreset>('month');
  const [fromDate, setFromDate] = useState<string>(startOfMonthISO());
  const [toDate, setToDate] = useState<string>(today);
  const [selectedParty, setSelectedParty] = useState<string>('ALL');
  const [selectedItem, setSelectedItem] = useState<string>('ALL');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<LedgerTypeFilter>('All');
  const [viewingProof, setViewingProof] = useState<{
    proof: StoredPaymentProof;
    directionLabel: string;
  } | null>(null);

  const partyOptions = useMemo(() => {
    const map = new Map<string, { name: string; role?: string }>();
    for (const p of data.parties) {
      const name = p.name.trim();
      if (name) map.set(name.toLowerCase(), { name, role: p.type });
    }
    for (const p of data.purchases) {
      const name = p.supplier.trim();
      if (name && !map.has(name.toLowerCase())) map.set(name.toLowerCase(), { name, role: 'Supplier' });
    }
    for (const s of data.sales) {
      const name = s.buyer.trim();
      if (name && !map.has(name.toLowerCase())) map.set(name.toLowerCase(), { name, role: 'Buyer' });
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [data.parties, data.purchases, data.sales]);

  const itemOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of data.purchases) {
      const m = p.material.trim();
      if (m) map.set(m.toLowerCase(), m);
    }
    for (const s of data.sales) {
      const m = s.material.trim();
      if (m) map.set(m.toLowerCase(), m);
    }
    for (const r of data.recovery) {
      const m = r.inputMaterial.trim();
      if (m) map.set(m.toLowerCase(), m);
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [data.purchases, data.sales, data.recovery]);

  const applyPreset = (next: DatePreset) => {
    setPreset(next);
    if (next === 'today') {
      setFromDate(today);
      setToDate(today);
    } else if (next === '7d') {
      setFromDate(shiftDaysISO(-6));
      setToDate(today);
    } else if (next === 'month') {
      setFromDate(startOfMonthISO());
      setToDate(today);
    } else if (next === '30d') {
      setFromDate(shiftDaysISO(-29));
      setToDate(today);
    } else if (next === 'all') {
      setFromDate('');
      setToDate('');
    }
  };

  const handleResetReportFilters = () => {
    applyPreset('all');
    setSelectedParty('ALL');
    setSelectedItem('ALL');
    setLedgerTypeFilter('All');
  };

  const hasExtraReportFilters =
    selectedParty !== 'ALL' || selectedItem !== 'ALL' || preset !== 'all';

  const isInRange = (dateStr: string): boolean => {
    if (!dateStr) return preset === 'all';
    if (fromDate && dateStr < fromDate) return false;
    if (toDate && dateStr > toDate) return false;
    return true;
  };

  const dateRangeLabel = useMemo(() => {
    const parts: string[] = [];
    if (preset === 'all' || (!fromDate && !toDate)) parts.push('All Dates');
    else if (fromDate && toDate && fromDate === toDate) parts.push(formatDisplayDate(fromDate));
    else if (fromDate && toDate) parts.push(`${formatDisplayDate(fromDate)} to ${formatDisplayDate(toDate)}`);
    else if (fromDate) parts.push(`From ${formatDisplayDate(fromDate)}`);
    else parts.push(`Up to ${formatDisplayDate(toDate)}`);

    if (selectedParty !== 'ALL') parts.push(`Party: ${selectedParty}`);
    if (selectedItem !== 'ALL') parts.push(`Item: ${selectedItem}`);
    return parts.join(' · ');
  }, [preset, fromDate, toDate, selectedParty, selectedItem]);

  const partyKey = selectedParty !== 'ALL' ? selectedParty.trim().toLowerCase() : '';
  const itemKey = selectedItem !== 'ALL' ? selectedItem.trim().toLowerCase() : '';

  // Filtered datasets for the selected date range, party, and item type
  const filteredPurchases = useMemo(
    () =>
      data.purchases.filter((p) => {
        if (!isInRange(p.date)) return false;
        if (partyKey && p.supplier.trim().toLowerCase() !== partyKey) return false;
        if (itemKey && p.material.trim().toLowerCase() !== itemKey) return false;
        return true;
      }),
    [data.purchases, fromDate, toDate, preset, partyKey, itemKey]
  );

  const filteredSales = useMemo(
    () =>
      data.sales.filter((s) => {
        if (!isInRange(s.date)) return false;
        if (partyKey && s.buyer.trim().toLowerCase() !== partyKey) return false;
        if (itemKey && s.material.trim().toLowerCase() !== itemKey) return false;
        return true;
      }),
    [data.sales, fromDate, toDate, preset, partyKey, itemKey]
  );

  const filteredRecovery = useMemo(
    () =>
      partyKey
        ? []
        : data.recovery.filter((r) => {
            if (!isInRange(r.date)) return false;
            if (itemKey && itemKey !== 'copper' && r.inputMaterial.trim().toLowerCase() !== itemKey) {
              return false;
            }
            return true;
          }),
    [data.recovery, fromDate, toDate, preset, partyKey, itemKey]
  );

  const filteredExpenses = useMemo(
    () =>
      partyKey || itemKey
        ? []
        : data.expenses.filter((e) => isInRange(e.date)),
    [data.expenses, fromDate, toDate, preset, partyKey, itemKey]
  );

  // Categorized expenses visual breakdown
  const expenseCategories = useMemo(() => {
    const map = new Map<string, { category: string; amount: number; count: number }>();
    for (const exp of filteredExpenses) {
      const key = (exp.category || 'Other').trim();
      const prev = map.get(key) || { category: key, amount: 0, count: 0 };
      prev.amount = round2(prev.amount + exp.amount);
      prev.count += 1;
      map.set(key, prev);
    }
    const list = Array.from(map.values()).sort((a, b) => b.amount - a.amount);
    const total = round2(list.reduce((s, item) => s + item.amount, 0));
    return {
      total,
      items: list.map((item, idx) => ({
        ...item,
        percent: total > 0 ? round2((item.amount / total) * 100) : 0,
        color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
      })),
    };
  }, [filteredExpenses]);

  // Period financial totals
  const periodTotals = useMemo(() => {
    const salesTotal = round2(filteredSales.reduce((s, r) => s + r.total, 0));
    const salesReceived = round2(filteredSales.reduce((s, r) => s + r.received, 0));
    const purchasesTotal = round2(filteredPurchases.reduce((s, r) => s + r.total, 0));
    const purchasesPaid = round2(filteredPurchases.reduce((s, r) => s + r.paid, 0));
    const expensesTotal = round2(filteredExpenses.reduce((s, r) => s + r.amount, 0));
    const recoveryCostTotal = round2(filteredRecovery.reduce((s, r) => s + r.recoveryCost, 0));
    const cashIn = salesReceived;
    const cashOut = round2(purchasesPaid + expensesTotal + recoveryCostTotal);
    const netCash = round2(cashIn - cashOut);
    return {
      salesTotal,
      salesReceived,
      purchasesTotal,
      purchasesPaid,
      expensesTotal,
      recoveryCostTotal,
      cashIn,
      cashOut,
      netCash,
    };
  }, [filteredSales, filteredPurchases, filteredExpenses, filteredRecovery]);

  // Build Daily Ledger grouped by date (newest first)
  const dailyLedgerGroups = useMemo<DailyLedgerGroup[]>(() => {
    const entries: DailyLedgerEntry[] = [];

    for (const s of filteredSales) {
      entries.push({
        id: `sale-${s.rowNumber}`,
        date: s.date,
        type: 'Sale',
        partyOrCategory: s.buyer,
        description: `${s.material} (${formatKg(s.weightKg)} @ ${formatINR(s.ratePerKg)}/kg)`,
        billAmount: s.total,
        cashIn: s.received,
        cashOut: 0,
        balanceDue: s.balance,
        paymentMode: s.paymentMode,
        paymentRef: s.paymentRef,
        proofId: s.proofId,
      });
    }

    for (const p of filteredPurchases) {
      entries.push({
        id: `purchase-${p.rowNumber}`,
        date: p.date,
        type: 'Purchase',
        partyOrCategory: p.supplier,
        description: `${p.material} (${formatKg(p.weightKg)} @ ${formatINR(p.ratePerKg)}/kg)`,
        billAmount: p.total,
        cashIn: 0,
        cashOut: p.paid,
        balanceDue: p.balance,
        paymentMode: p.paymentMode,
        paymentRef: p.paymentRef,
        proofId: p.proofId,
      });
    }

    for (const e of filteredExpenses as ExpenseRecord[]) {
      entries.push({
        id: `exp-${e.rowNumber}`,
        date: e.date,
        type: 'Expense',
        partyOrCategory: e.category,
        description: e.notes || 'Business expense',
        billAmount: e.amount,
        cashIn: 0,
        cashOut: e.amount,
        balanceDue: 0,
        paymentMode: e.paymentMode,
        paymentRef: e.paymentRef,
        proofId: e.proofId,
      });
    }

    for (const pay of data.payments) {
      if (!isInRange(pay.date)) continue;
      if (partyKey && pay.partyName.trim().toLowerCase() !== partyKey) continue;
      if (itemKey) continue;
      entries.push({
        id: `payment-${pay.rowNumber}`,
        date: pay.date,
        type: 'Payment',
        partyOrCategory: pay.partyName,
        description: pay.notes || `${pay.linkedType} (${pay.paymentMode})`,
        billAmount: pay.amount,
        cashIn: pay.direction === 'Received' ? pay.amount : 0,
        cashOut: pay.direction === 'Paid' ? pay.amount : 0,
        balanceDue: 0,
        paymentMode: pay.paymentMode,
        paymentRef: pay.referenceNo,
        proofId: pay.proofId,
      });
    }

    for (const r of filteredRecovery) {
      if (r.recoveryCost > 0) {
        entries.push({
          id: `rec-${r.rowNumber}`,
          date: r.date,
          type: 'Recovery Cost',
          partyOrCategory: r.inputMaterial,
          description: `${formatKg(r.inputKg)} → ${formatKg(r.copperOutputKg)} copper (${r.recoveryPercent.toFixed(
            2
          )}%)`,
          billAmount: r.recoveryCost,
          cashIn: 0,
          cashOut: r.recoveryCost,
          balanceDue: 0,
        });
      }
    }

    const filteredByType =
      ledgerTypeFilter === 'All'
        ? entries
        : entries.filter((e) => e.type === ledgerTypeFilter);

    const byDate = new Map<string, DailyLedgerEntry[]>();
    for (const entry of filteredByType) {
      const key = entry.date || 'Undated';
      const arr = byDate.get(key) || [];
      arr.push(entry);
      byDate.set(key, arr);
    }

    const sortedDates = Array.from(byDate.keys()).sort((a, b) => b.localeCompare(a));

    return sortedDates.map((dateKey) => {
      const dayEntries = byDate.get(dateKey) || [];
      const totalIn = round2(dayEntries.reduce((s, e) => s + e.cashIn, 0));
      const totalOut = round2(dayEntries.reduce((s, e) => s + e.cashOut, 0));
      return {
        date: dateKey,
        entries: dayEntries,
        totalIn,
        totalOut,
        netCash: round2(totalIn - totalOut),
      };
    });
  }, [filteredSales, filteredPurchases, filteredExpenses, filteredRecovery, data.payments, partyKey, itemKey, fromDate, toDate, preset, ledgerTypeFilter]);

  const totalLedgerCount = useMemo(
    () => dailyLedgerGroups.reduce((sum, g) => sum + g.entries.length, 0),
    [dailyLedgerGroups]
  );

  // Donut SVG ring calculations
  const donutSegments = useMemo(() => {
    const radius = 56;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    return expenseCategories.items.map((item) => {
      const fraction = expenseCategories.total > 0 ? item.amount / expenseCategories.total : 0;
      const strokeLength = fraction * circumference;
      const seg = {
        ...item,
        strokeDasharray: `${strokeLength} ${circumference - strokeLength}`,
        strokeDashoffset: -offset,
      };
      offset += strokeLength;
      return seg;
    });
  }, [expenseCategories]);

  const handleDownloadPdf = () => {
    try {
      downloadDailyLedgerPdf({
        groups: dailyLedgerGroups,
        settings: data.settings,
        dateRangeLabel,
        totals: periodTotals,
      });
      onNotify('success', 'Daily ledger PDF downloaded');
    } catch {
      onNotify('error', 'Could not generate ledger PDF');
    }
  };

  const handleExportCsv = () => {
    try {
      downloadDailyLedgerCsv(dailyLedgerGroups, dateRangeLabel);
      onNotify('success', 'Daily ledger CSV exported');
    } catch {
      onNotify('error', 'Could not export ledger CSV');
    }
  };

  const handleDownloadSheetsWorkbook = () => {
    try {
      downloadGoogleSheetsWorkbookReport({
        data,
        dailyLedgerGroups,
        dateRangeLabel,
      });
      onNotify('success', 'Complete Google Sheets (.xlsx) workbook downloaded');
    } catch {
      onNotify('error', 'Could not generate Google Sheets workbook');
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Print-Only Formal Header */}
      <div className="hidden print-only border-b-2 border-stone-900 pb-4 mb-4">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-bold text-stone-900">
              {data.settings.firmName} — Daily Ledger
            </h1>
            <p className="text-xs text-stone-700 mt-0.5">
              Admin: {data.settings.owner} · Mobile: {data.settings.mobile} · {data.settings.email}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold text-stone-900">Period: {dateRangeLabel}</p>
            <p className="text-xs text-stone-600 mt-0.5">Printed: {formatDisplayDate(today)}</p>
          </div>
        </div>
      </div>

      {/* Deep Teal-Cyan Module Banner */}
      <div className="no-print relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#134E4A] via-[#0F766E] to-[#0284C7] text-white p-5 sm:p-6 shadow-md shadow-teal-950/15">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'radial-gradient(circle at 90% 18%, rgba(56, 189, 248, 0.55), transparent 44%), radial-gradient(circle at 12% 92%, rgba(20, 184, 166, 0.45), transparent 44%)',
          }}
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <FileBarChart2 className="w-6 h-6 text-teal-100" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                Reports &amp; Daily Ledger
              </h1>
              <p className="text-xs sm:text-sm text-teal-100/90 mt-0.5">
                Expense breakdown by category and printable daily cash ledger for {data.settings.owner}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadSheetsWorkbook}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all shadow-sm"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Sheets Report (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white hover:bg-teal-50 text-teal-900 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all shadow-sm"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Ledger PDF</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>CSV</span>
            </button>
            {linkedSpreadsheetId && (
              <a
                href={buildGoogleSheetDownloadUrl(linkedSpreadsheetId, 'xlsx')}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Live Google Sheet</span>
              </a>
            )}
            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>Print</span>
            </button>
          </div>
        </div>
      </div>

      {/* Report Filters: Date Range, Party & Item Type */}
      <section className="no-print bg-white/95 border border-teal-200/80 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
            <div className="w-7 h-7 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center shrink-0">
              <Calendar className="w-3.5 h-3.5" />
            </div>
            <span>Report Filters ({dateRangeLabel})</span>
          </div>
          {hasExtraReportFilters && (
            <button
              type="button"
              onClick={handleResetReportFilters}
              className="min-h-[34px] px-3 py-1 rounded-lg border border-teal-300 bg-teal-50/70 hover:bg-teal-100 text-xs font-semibold text-teal-900 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'today', label: 'Today' },
              { id: '7d', label: '7 Days' },
              { id: 'month', label: 'This Month' },
              { id: '30d', label: '30 Days' },
              { id: 'all', label: 'All Time' },
            ] as Array<{ id: DatePreset; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => applyPreset(item.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                preset === item.id
                  ? 'bg-gradient-to-r from-[#0F766E] to-[#0284C7] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-teal-50 hover:text-teal-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="report-from-date" className="block text-xs font-semibold text-slate-600 mb-1.5">
              From Date
            </label>
            <input
              id="report-from-date"
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPreset('custom');
              }}
              className="w-full min-h-[44px] px-3 py-2 bg-slate-50/90 border border-slate-200 rounded-xl text-sm font-mono-num text-slate-900 focus:outline-none focus:bg-white focus:border-teal-600 focus:ring-2 focus:ring-teal-500/15"
            />
          </div>
          <div>
            <label htmlFor="report-to-date" className="block text-xs font-semibold text-slate-600 mb-1.5">
              To Date
            </label>
            <input
              id="report-to-date"
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPreset('custom');
              }}
              className="w-full min-h-[44px] px-3 py-2 bg-slate-50/90 border border-slate-200 rounded-xl text-sm font-mono-num text-slate-900 focus:outline-none focus:bg-white focus:border-teal-600 focus:ring-2 focus:ring-teal-500/15"
            />
          </div>
          <div>
            <label
              htmlFor="report-party-filter"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-1.5"
            >
              <Users className="w-3.5 h-3.5 text-indigo-500" />
              <span>Party</span>
            </label>
            <select
              id="report-party-filter"
              value={selectedParty}
              onChange={(e) => setSelectedParty(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 bg-slate-50/90 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-teal-600 focus:ring-2 focus:ring-teal-500/15"
            >
              <option value="ALL">All Parties ({partyOptions.length})</option>
              {partyOptions.map((party) => (
                <option key={party.name} value={party.name}>
                  {party.name}
                  {party.role ? ` (${party.role})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="report-item-filter"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-1.5"
            >
              <Package className="w-3.5 h-3.5 text-teal-600" />
              <span>Item Type</span>
            </label>
            <select
              id="report-item-filter"
              value={selectedItem}
              onChange={(e) => setSelectedItem(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 bg-slate-50/90 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:bg-white focus:border-teal-600 focus:ring-2 focus:ring-teal-500/15"
            >
              <option value="ALL">All Item Types ({itemOptions.length})</option>
              {itemOptions.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Period Summary KPI Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-gradient-to-br from-emerald-50/90 to-white border border-emerald-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-emerald-700">Cash In</p>
          <p className="mt-1 text-lg sm:text-xl font-extrabold font-mono-num text-emerald-800">
            {formatINR(periodTotals.cashIn)}
          </p>
          <p className="text-[11px] text-slate-600 mt-0.5 font-mono-num">
            Sales {formatINR(periodTotals.salesTotal)}
          </p>
        </div>

        <div className="bg-gradient-to-br from-orange-50/90 to-white border border-orange-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-[#C2410C]">Cash Out</p>
          <p className="mt-1 text-lg sm:text-xl font-extrabold font-mono-num text-[#9A3412]">
            {formatINR(periodTotals.cashOut)}
          </p>
          <p className="text-[11px] text-slate-600 mt-0.5 font-mono-num">
            Paid {formatINR(periodTotals.purchasesPaid)} + Exp/Rec
          </p>
        </div>

        <div
          className={`rounded-2xl p-4 shadow-xs border ${
            periodTotals.netCash >= 0
              ? 'bg-gradient-to-br from-teal-50/90 to-white border-teal-200/90'
              : 'bg-gradient-to-br from-rose-50/90 to-white border-rose-200/90'
          }`}
        >
          <p className={`text-xs font-bold ${periodTotals.netCash >= 0 ? 'text-teal-700' : 'text-rose-700'}`}>
            Period Net Cash
          </p>
          <p
            className={`mt-1 text-lg sm:text-xl font-extrabold font-mono-num ${
              periodTotals.netCash >= 0 ? 'text-teal-900' : 'text-rose-700'
            }`}
          >
            {formatINR(periodTotals.netCash, true)}
          </p>
          <p className="text-[11px] text-slate-600 mt-0.5 truncate">{dateRangeLabel}</p>
        </div>

        <div className="bg-gradient-to-br from-rose-50/90 to-white border border-rose-200/90 rounded-2xl p-4 shadow-xs">
          <p className="text-xs font-bold text-rose-700">Period Expenses</p>
          <p className="mt-1 text-lg sm:text-xl font-extrabold font-mono-num text-rose-950">
            {formatINR(periodTotals.expensesTotal)}
          </p>
          <p className="text-[11px] text-slate-600 mt-0.5">
            {filteredExpenses.length} expense {filteredExpenses.length === 1 ? 'entry' : 'entries'}
          </p>
        </div>
      </section>

      {/* Visual Summary of Expenses by Category */}
      <section className="bg-white/95 border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
        <div className="px-5 py-4 bg-gradient-to-r from-rose-50/80 via-white to-amber-50/50 border-b border-slate-200/80 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Expenses by Category</h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Visual breakdown for {dateRangeLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onQuickAddExpense}
            className="no-print min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#BE123C] to-[#E11D48] hover:from-[#9F1239] hover:to-[#BE123C] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Expense</span>
          </button>
        </div>

        {expenseCategories.items.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm font-semibold text-slate-800">
              No expenses recorded in {dateRangeLabel}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Add expenses or widen the date range to see your visual category breakdown.
            </p>
          </div>
        ) : (
          <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            {/* Donut Chart SVG */}
            <div className="md:col-span-4 flex flex-col items-center justify-center">
              <div className="relative w-44 h-44">
                <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90" role="img" aria-label="Expense distribution chart">
                  <circle
                    cx="70"
                    cy="70"
                    r="56"
                    fill="none"
                    stroke="#F1F5F9"
                    strokeWidth="18"
                  />
                  {donutSegments.map((seg) => (
                    <circle
                      key={seg.category}
                      cx="70"
                      cy="70"
                      r="56"
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="18"
                      strokeDasharray={seg.strokeDasharray}
                      strokeDashoffset={seg.strokeDashoffset}
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                  <span className="text-[11px] font-semibold text-slate-500">Total</span>
                  <span className="text-sm font-extrabold font-mono-num text-slate-900 leading-tight mt-0.5">
                    {formatINR(expenseCategories.total)}
                  </span>
                </div>
              </div>
              <p className="mt-2 text-xs font-medium text-slate-600">
                {expenseCategories.items.length} active{' '}
                {expenseCategories.items.length === 1 ? 'category' : 'categories'}
              </p>
            </div>

            {/* Category Bar Breakdown */}
            <div className="md:col-span-8 space-y-3.5">
              {expenseCategories.items.map((item) => (
                <div key={item.category} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-sm shrink-0"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                      <span className="font-bold text-slate-900 truncate">{item.category}</span>
                      <span className="text-xs text-slate-500 shrink-0">
                        ({item.count} {item.count === 1 ? 'entry' : 'entries'})
                      </span>
                    </div>
                    <div className="text-right shrink-0 font-mono-num">
                      <span className="font-bold text-slate-900">{formatINR(item.amount)}</span>
                      <span className="ml-2 text-xs font-semibold text-slate-500">{item.percent.toFixed(1)}%</span>
                    </div>
                  </div>
                  <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.max(2, item.percent)}%`,
                        backgroundColor: item.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Printable & Exportable Daily Ledger */}
      <section className="bg-white/95 border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
        <div className="px-5 py-4 bg-gradient-to-r from-teal-50/80 via-white to-sky-50/60 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Daily Ledger ({totalLedgerCount})
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Day-by-day cash flow across Sales, Purchases, Expenses, and Recovery Costs
            </p>
          </div>

          <div className="no-print flex items-center gap-1 p-1 bg-teal-50/90 border border-teal-200/70 rounded-xl overflow-x-auto">
            {(['All', 'Sale', 'Purchase', 'Payment', 'Expense', 'Recovery Cost'] as LedgerTypeFilter[]).map(
              (type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setLedgerTypeFilter(type)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                    ledgerTypeFilter === type
                      ? 'bg-gradient-to-r from-[#0F766E] to-[#0284C7] text-white shadow-xs'
                      : 'text-slate-600 hover:text-teal-900'
                  }`}
                >
                  {type === 'Recovery Cost' ? 'Recovery' : type}
                </button>
              )
            )}
          </div>
        </div>

        {dailyLedgerGroups.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="text-sm font-semibold text-slate-800">
              No daily ledger entries found for {dateRangeLabel}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Try selecting "All Time" or adding purchases, sales, recovery, or expenses.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {dailyLedgerGroups.map((group) => (
              <div key={group.date}>
                {/* Day Header Row */}
                <div className="px-5 py-2.5 bg-gradient-to-r from-slate-50 via-teal-50/40 to-slate-50 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100">
                  <span className="text-xs font-extrabold text-teal-800 font-mono-num">
                    {formatDisplayDate(group.date)}
                  </span>
                  <div className="flex items-center gap-3 text-xs font-mono-num">
                    <span className="text-emerald-700 font-bold">
                      In {formatINR(group.totalIn)}
                    </span>
                    <span className="text-rose-700 font-bold">
                      Out {formatINR(group.totalOut)}
                    </span>
                    <span className="text-slate-900 font-extrabold">
                      Net {formatINR(group.netCash, true)}
                    </span>
                  </div>
                </div>

                {/* Day Entries */}
                <div className="divide-y divide-slate-100">
                  {group.entries.map((entry) => {
                    const typeColor =
                      entry.type === 'Sale'
                        ? 'text-emerald-700'
                        : entry.type === 'Purchase'
                        ? 'text-blue-700'
                        : entry.type === 'Payment'
                        ? 'text-teal-700'
                        : entry.type === 'Expense'
                        ? 'text-rose-700'
                        : 'text-amber-700';

                    const paidAmount = entry.cashIn > 0 ? entry.cashIn : entry.cashOut;
                    const hasProof =
                      paidAmount > 0 &&
                      entry.type !== 'Recovery Cost' &&
                      Boolean(entry.paymentMode && entry.paymentMode !== 'Unpaid');

                    return (
                      <div
                        key={entry.id}
                        className="px-5 py-3 flex items-start justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                            <span className={`font-bold ${typeColor}`}>{entry.type}</span>
                            {hasProof && entry.paymentMode && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-emerald-700">
                                  {entry.paymentMode}
                                </span>
                              </>
                            )}
                            {entry.paymentRef && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-num text-slate-600">
                                  {entry.paymentRef}
                                </span>
                              </>
                            )}
                            {entry.balanceDue > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-num text-[#C2410C] font-semibold">
                                  Due {formatINR(entry.balanceDue)}
                                </span>
                              </>
                            )}
                          </div>
                          <p className="text-sm font-bold text-slate-900 mt-0.5 truncate">
                            {entry.partyOrCategory}
                          </p>
                          <p className="text-xs text-slate-600 mt-0.5">{entry.description}</p>
                        </div>

                        <div className="text-right shrink-0 font-mono-num flex flex-col items-end">
                          {entry.cashIn > 0 && (
                            <p className="text-sm font-bold text-emerald-700">
                              +{formatINR(entry.cashIn)}
                            </p>
                          )}
                          {entry.cashOut > 0 && (
                            <p className="text-sm font-bold text-rose-700">
                              -{formatINR(entry.cashOut)}
                            </p>
                          )}
                          {entry.cashIn === 0 && entry.cashOut === 0 && (
                            <p className="text-sm font-semibold text-slate-500">₹0 cash</p>
                          )}
                          <p className="text-xs text-slate-500 mt-0.5">
                            Bill {formatINR(entry.billAmount)}
                          </p>
                          {hasProof && (
                            <button
                              type="button"
                              onClick={() => {
                                const mode: ActivePaymentMode =
                                  entry.paymentMode && entry.paymentMode !== 'Unpaid'
                                    ? entry.paymentMode
                                    : 'Cash';
                                const directionLabel =
                                  entry.cashIn > 0
                                    ? `Received (${entry.type})`
                                    : `Paid (${entry.type})`;
                                const resolved = resolveOrSynthesizeProof({
                                  proofId: entry.proofId,
                                  mode,
                                  referenceNo: entry.paymentRef || entry.id.toUpperCase(),
                                  partyName: entry.partyOrCategory,
                                  amount: paidAmount,
                                  date: entry.date,
                                  directionLabel,
                                  notes: entry.description,
                                });
                                setViewingProof({ proof: resolved, directionLabel });
                              }}
                              className="no-print mt-1.5 inline-flex items-center gap-1 text-[11px] font-sans font-bold text-teal-700 hover:text-teal-900 cursor-pointer"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>View Proof</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <PaymentProofModal
        proof={viewingProof?.proof || null}
        directionLabel={viewingProof?.directionLabel}
        settings={data.settings}
        onClose={() => setViewingProof(null)}
        onNotify={onNotify}
      />
    </div>
  );
};
