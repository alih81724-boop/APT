import React, { useMemo, useState } from 'react';
import {
  Download,
  Printer,
  FileSpreadsheet,
  Plus,
  Calendar,
  Users,
  Package,
  RotateCcw,
  FileBarChart2,
  ShieldCheck,
  TrendingUp,
  Landmark,
  Trash2,
  ArrowUpRight,
  ArrowDownRight,
} from 'lucide-react';
import {
  ActivePaymentMode,
  AllSheetData,
  CapitalEntryType,
  ExpenseRecord,
  PaymentMode,
  StoredPaymentProof,
} from '../types';
import {
  buildProfitLossAndCapitalReports,
  isCapitalInflow,
} from '../utils/financialSheets';
import {
  formatDisplayDate,
  formatINR,
  formatKg,
  formatPercent,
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
  saving?: boolean;
  onQuickAddExpense: () => void;
  onAddCapitalEntry: (input: {
    date: string;
    entryType: CapitalEntryType;
    investorOrSource: string;
    amount: number;
    paymentMode: PaymentMode;
    paymentRef: string;
    notes: string;
  }) => Promise<boolean>;
  onDeleteCapitalEntry: (rowNumber: number) => Promise<boolean>;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

type ReportSheetTab = 'ledger' | 'profit-loss' | 'capital-turnover';
type DatePreset = 'today' | '7d' | 'month' | '30d' | 'all' | 'custom';
type LedgerTypeFilter = 'All' | 'Sale' | 'Purchase' | 'Expense' | 'Recovery Cost' | 'Payment';

const CAPITAL_ENTRY_TYPES: CapitalEntryType[] = [
  'Capital Introduced',
  'Additional Working Capital',
  'Partner Loan In',
  'Drawing / Withdrawal',
  'Loan Repayment',
];

const PAYMENT_MODES: PaymentMode[] = ['Bank Transfer', 'UPI', 'Cash', 'Cheque'];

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
  saving = false,
  onQuickAddExpense,
  onAddCapitalEntry,
  onDeleteCapitalEntry,
  onNotify,
}) => {
  const today = getTodayISO();
  const [activeSubTab, setActiveSubTab] = useState<ReportSheetTab>('ledger');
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

  // Capital Entry Form state
  const [showCapitalForm, setShowCapitalForm] = useState<boolean>(false);
  const [capDate, setCapDate] = useState<string>(today);
  const [capType, setCapType] = useState<CapitalEntryType>('Capital Introduced');
  const [capSource, setCapSource] = useState<string>(data.settings.owner || 'Owner Capital');
  const [capAmount, setCapAmount] = useState<string>('');
  const [capMode, setCapMode] = useState<PaymentMode>('Bank Transfer');
  const [capRef, setCapRef] = useState<string>('');
  const [capNotes, setCapNotes] = useState<string>('');
  const [confirmDeleteCapRow, setConfirmDeleteCapRow] = useState<number | null>(null);

  const financialReports = useMemo(() => buildProfitLossAndCapitalReports(data), [data]);
  const { profitLoss, capitalTurnover } = financialReports;

  const handleCapitalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = round2(Number(capAmount));
    if (!Number.isFinite(amt) || amt <= 0) {
      onNotify('error', 'Enter a valid capital amount greater than ₹0');
      return;
    }
    const ok = await onAddCapitalEntry({
      date: capDate || today,
      entryType: capType,
      investorOrSource: capSource.trim() || data.settings.owner || 'Owner Capital',
      amount: amt,
      paymentMode: capMode,
      paymentRef: capRef.trim(),
      notes: capNotes.trim(),
    });
    if (ok) {
      setCapAmount('');
      setCapRef('');
      setCapNotes('');
      setShowCapitalForm(false);
    }
  };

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

  const handleDownloadSheetsWorkbook = async () => {
    try {
      await downloadGoogleSheetsWorkbookReport({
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

      {/* Report Sub-Tabs Switcher */}
      <div className="no-print bg-white/95 border border-slate-200/90 rounded-2xl p-1.5 shadow-xs flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setActiveSubTab('ledger')}
          className={`flex-1 min-w-[180px] min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
            activeSubTab === 'ledger'
              ? 'bg-gradient-to-r from-[#0F766E] to-[#0284C7] text-white shadow-sm'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <FileBarChart2 className="w-4 h-4 shrink-0" />
          <span>Daily Ledger &amp; Expenses</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('profit-loss')}
          className={`flex-1 min-w-[190px] min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
            activeSubTab === 'profit-loss'
              ? 'bg-gradient-to-r from-[#EA580C] to-[#D97706] text-white shadow-sm'
              : 'text-slate-700 hover:bg-orange-50'
          }`}
        >
          <TrendingUp className="w-4 h-4 shrink-0" />
          <span>Net Profit / Loss &amp; Margin Sheet</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('capital-turnover')}
          className={`flex-1 min-w-[200px] min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
            activeSubTab === 'capital-turnover'
              ? 'bg-gradient-to-r from-[#1D4ED8] to-[#0F766E] text-white shadow-sm'
              : 'text-slate-700 hover:bg-blue-50'
          }`}
        >
          <Landmark className="w-4 h-4 shrink-0" />
          <span>Capital Investment &amp; Turnover Sheet</span>
        </button>
      </div>

      {activeSubTab === 'ledger' && (
        <>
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
        </>
      )}

      {/* TAB 2: NET PROFIT / LOSS & MARGIN SHEET */}
      {activeSubTab === 'profit-loss' && (
        <div className="space-y-6">
          {/* P&L KPI Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-gradient-to-br from-sky-50/90 to-white border border-sky-200/90 rounded-2xl p-4 shadow-xs">
              <p className="text-xs font-bold text-sky-800">Sales Turnover</p>
              <p className="mt-1 text-lg sm:text-xl font-extrabold font-mono-num text-slate-900">
                {formatINR(profitLoss.salesTurnover)}
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5 font-mono-num">
                {formatKg(profitLoss.totalSoldKg)} · Avg {formatINR(profitLoss.avgSellRatePerKg)}/kg
              </p>
            </div>

            <div className="bg-gradient-to-br from-amber-50/90 to-white border border-amber-200/90 rounded-2xl p-4 shadow-xs">
              <p className="text-xs font-bold text-[#B45309]">Gross Profit &amp; Margin</p>
              <p className="mt-1 text-lg sm:text-xl font-extrabold font-mono-num text-slate-900">
                {formatINR(profitLoss.grossProfit, true)}
              </p>
              <p className="text-[11px] font-bold text-amber-800 mt-0.5 font-mono-num">
                Gross Margin: {formatPercent(profitLoss.grossMarginPercent)}
              </p>
            </div>

            <div className="bg-gradient-to-br from-rose-50/90 to-white border border-rose-200/90 rounded-2xl p-4 shadow-xs">
              <p className="text-xs font-bold text-rose-700">Operating + Recovery Cost</p>
              <p className="mt-1 text-lg sm:text-xl font-extrabold font-mono-num text-rose-950">
                {formatINR(profitLoss.totalIndirectAndProcessingCost)}
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5 font-mono-num">
                Exp {formatINR(profitLoss.totalOperatingExpenses)} · Rec {formatINR(profitLoss.recoveryCost)}
              </p>
            </div>

            <div
              className={`rounded-2xl p-4 shadow-xs border ${
                profitLoss.netProfitLoss >= 0
                  ? 'bg-gradient-to-br from-emerald-50 to-white border-emerald-300'
                  : 'bg-gradient-to-br from-rose-50 to-white border-rose-300'
              }`}
            >
              <p
                className={`text-xs font-bold ${
                  profitLoss.netProfitLoss >= 0 ? 'text-emerald-800' : 'text-rose-800'
                }`}
              >
                {profitLoss.statusLabel} &amp; Net Margin
              </p>
              <p
                className={`mt-1 text-lg sm:text-xl font-extrabold font-mono-num ${
                  profitLoss.netProfitLoss >= 0 ? 'text-emerald-800' : 'text-rose-700'
                }`}
              >
                {formatINR(profitLoss.netProfitLoss, true)}
              </p>
              <p
                className={`text-[11px] font-extrabold mt-0.5 font-mono-num ${
                  profitLoss.netProfitLoss >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                Net Margin: {formatPercent(profitLoss.netMarginPercent)}
              </p>
            </div>
          </section>

          {/* P&L Waterfall Statement Table */}
          <section className="bg-white/95 border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 bg-gradient-to-r from-orange-50/80 via-white to-amber-50/60 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Net Profit / Loss &amp; Margin Statement
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Reconciled P&amp;L across Sales, COGS, Copper Recovery Costs, Staff Salary, and Expenses
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadSheetsWorkbook}
                className="no-print min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Download P&amp;L Sheet (.xlsx)</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-5 font-bold">Statement Line Item</th>
                    <th className="py-3 px-4 font-bold text-right">Amount (INR)</th>
                    <th className="py-3 px-4 font-bold text-right">% of Sales</th>
                    <th className="py-3 px-5 font-bold">Calculation Basis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  <tr>
                    <td className="py-3 px-5 font-bold text-slate-900">1. Total Sales Turnover (Revenue)</td>
                    <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900">
                      {formatINR(profitLoss.salesTurnover)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-700">
                      {profitLoss.salesTurnover > 0 ? '100.00%' : '0.00%'}
                    </td>
                    <td className="py-3 px-5 text-xs text-slate-600">
                      {data.sales.length} sale bills · {formatKg(profitLoss.totalSoldKg)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-5 font-medium text-slate-700">2. Less: Cost of Goods Sold (COGS)</td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-rose-700">
                      −{formatINR(profitLoss.cogs)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-600">
                      {profitLoss.salesTurnover > 0
                        ? formatPercent((profitLoss.cogs / profitLoss.salesTurnover) * 100)
                        : '0.00%'}
                    </td>
                    <td className="py-3 px-5 text-xs text-slate-600">
                      Weighted material cost @ avg {formatINR(profitLoss.avgCostRatePerKg)}/kg
                    </td>
                  </tr>
                  <tr className="bg-amber-50/40">
                    <td className="py-3 px-5 font-extrabold text-amber-950">3. Gross Profit &amp; Gross Margin</td>
                    <td className="py-3 px-4 text-right font-mono-num font-extrabold text-amber-950">
                      {formatINR(profitLoss.grossProfit, true)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-extrabold text-amber-800">
                      {formatPercent(profitLoss.grossMarginPercent)}
                    </td>
                    <td className="py-3 px-5 text-xs text-amber-900/80">Sales Turnover minus COGS</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-5 font-medium text-slate-700">4. Less: Recovery / Smelting Cost</td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-rose-700">
                      −{formatINR(profitLoss.recoveryCost)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-600">
                      {profitLoss.salesTurnover > 0
                        ? formatPercent((profitLoss.recoveryCost / profitLoss.salesTurnover) * 100)
                        : '0.00%'}
                    </td>
                    <td className="py-3 px-5 text-xs text-slate-600">
                      {data.recovery.length} recovery batches processed
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-5 font-medium text-slate-700">5. Less: Staff Salary Expenses</td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-rose-700">
                      −{formatINR(profitLoss.staffSalaryCost)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-600">
                      {profitLoss.salesTurnover > 0
                        ? formatPercent((profitLoss.staffSalaryCost / profitLoss.salesTurnover) * 100)
                        : '0.00%'}
                    </td>
                    <td className="py-3 px-5 text-xs text-slate-600">Salary payouts synced to Expenses</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-5 font-medium text-slate-700">6. Less: Other Operating Expenses</td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-rose-700">
                      −{formatINR(profitLoss.otherOperatingExpenses)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-600">
                      {profitLoss.salesTurnover > 0
                        ? formatPercent((profitLoss.otherOperatingExpenses / profitLoss.salesTurnover) * 100)
                        : '0.00%'}
                    </td>
                    <td className="py-3 px-5 text-xs text-slate-600">
                      Yard rent, power, transport, maintenance &amp; misc
                    </td>
                  </tr>
                  <tr className={profitLoss.netProfitLoss >= 0 ? 'bg-emerald-50/70' : 'bg-rose-50/70'}>
                    <td className="py-3.5 px-5 font-extrabold text-slate-900">
                      7. {profitLoss.statusLabel} &amp; Net Margin %
                    </td>
                    <td
                      className={`py-3.5 px-4 text-right font-mono-num font-extrabold text-base ${
                        profitLoss.netProfitLoss >= 0 ? 'text-emerald-800' : 'text-rose-700'
                      }`}
                    >
                      {formatINR(profitLoss.netProfitLoss, true)}
                    </td>
                    <td
                      className={`py-3.5 px-4 text-right font-mono-num font-extrabold text-base ${
                        profitLoss.netProfitLoss >= 0 ? 'text-emerald-800' : 'text-rose-700'
                      }`}
                    >
                      {formatPercent(profitLoss.netMarginPercent)}
                    </td>
                    <td className="py-3.5 px-5 text-xs font-semibold text-slate-700">
                      Matches live Dashboard Net Profit · Closing Stock {formatINR(profitLoss.closingStockValue)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Monthly P&L & Margin Sheet */}
          <section className="bg-white/95 border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 bg-gradient-to-r from-slate-50 via-white to-orange-50/40 border-b border-slate-200/80">
              <h2 className="text-base font-bold text-slate-900">
                Monthly Profit / Loss &amp; Margin Sheet ({profitLoss.monthlyRows.length})
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Month-by-month sales turnover, COGS, gross margin %, expenses, and net margin %
              </p>
            </div>

            {profitLoss.monthlyRows.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-sm font-semibold text-slate-800">No monthly financial entries yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  Record purchases, sales, recovery, or expenses to populate your monthly P&amp;L margin sheet.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4 font-bold">Month</th>
                      <th className="py-3 px-3 font-bold text-right">Sales</th>
                      <th className="py-3 px-3 font-bold text-right">Est. COGS</th>
                      <th className="py-3 px-3 font-bold text-right">Gross Profit</th>
                      <th className="py-3 px-3 font-bold text-right">Gross %</th>
                      <th className="py-3 px-3 font-bold text-right">Exp + Rec</th>
                      <th className="py-3 px-3 font-bold text-right">Net P&amp;L</th>
                      <th className="py-3 px-4 font-bold text-right">Net Margin %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                    {profitLoss.monthlyRows.map((m) => (
                      <tr key={m.monthKey} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
                          {m.monthLabel}
                          <span className="block text-[11px] font-normal text-slate-500 font-mono-num">
                            {m.salesCount} bills · {formatKg(m.soldWeightKg)}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-semibold text-slate-900">
                          {formatINR(m.salesTurnover)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-slate-700">
                          {formatINR(m.cogs)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-semibold text-amber-900">
                          {formatINR(m.grossProfit, true)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-bold text-amber-800">
                          {formatPercent(m.grossMarginPercent)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-rose-700">
                          {formatINR(round2(m.operatingExpenses + m.recoveryCost))}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono-num font-extrabold ${
                            m.netProfitLoss >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {formatINR(m.netProfitLoss, true)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono-num font-extrabold ${
                            m.netProfitLoss >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {formatPercent(m.netMarginPercent)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Deal-Wise Sales Margin Sheet */}
          <section className="bg-white/95 border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 bg-gradient-to-r from-emerald-50/70 via-white to-teal-50/60 border-b border-slate-200/80">
              <h2 className="text-base font-bold text-slate-900">
                Deal-Wise Sales Margin Sheet ({profitLoss.saleMarginRows.length})
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Per-invoice gross margin using linked Stock Batch purchase rate or weighted material average cost
              </p>
            </div>

            {profitLoss.saleMarginRows.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-sm font-semibold text-slate-800">No sales invoices recorded yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  Once sales are recorded, each deal&apos;s profit and margin % will appear here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4 font-bold">Date / Buyer</th>
                      <th className="py-3 px-3 font-bold">Material / Batch</th>
                      <th className="py-3 px-3 font-bold text-right">Weight</th>
                      <th className="py-3 px-3 font-bold text-right">Sell Rate</th>
                      <th className="py-3 px-3 font-bold text-right">Cost Rate</th>
                      <th className="py-3 px-3 font-bold text-right">Sale Value</th>
                      <th className="py-3 px-3 font-bold text-right">Gross Profit</th>
                      <th className="py-3 px-4 font-bold text-right">Margin %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                    {profitLoss.saleMarginRows.map((row) => (
                      <tr key={`${row.rowNumber}-${row.date}`} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <p className="font-bold text-slate-900">{row.buyer}</p>
                          <p className="text-[11px] text-slate-500 font-mono-num">
                            {formatDisplayDate(row.date)}
                          </p>
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-semibold text-slate-800">{row.material}</p>
                          <p className="text-[11px] text-slate-500 font-mono-num">
                            {row.batchId} · {row.costSource}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-slate-800">
                          {formatKg(row.weightKg)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-slate-800">
                          {formatINR(row.sellRatePerKg)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-slate-600">
                          {formatINR(row.costRatePerKg)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-semibold text-slate-900">
                          {formatINR(row.revenue)}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono-num font-bold ${
                            row.grossProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {formatINR(row.grossProfit, true)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono-num font-extrabold ${
                            row.marginPercent >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {formatPercent(row.marginPercent)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: CAPITAL INVESTMENT & TURNOVER SHEET */}
      {activeSubTab === 'capital-turnover' && (
        <div className="space-y-6">
          {/* Capital & Turnover KPI Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-gradient-to-br from-blue-50/90 to-white border border-blue-200/90 rounded-2xl p-4 shadow-xs">
              <p className="text-xs font-bold text-blue-800">Net Capital Invested</p>
              <p className="mt-1 text-lg sm:text-xl font-extrabold font-mono-num text-slate-900">
                {formatINR(capitalTurnover.netCapitalInvested)}
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5 font-mono-num">
                In {formatINR(capitalTurnover.totalCapitalAdded)} · Out {formatINR(capitalTurnover.totalCapitalWithdrawn)}
              </p>
            </div>

            <div className="bg-gradient-to-br from-emerald-50/90 to-white border border-emerald-200/90 rounded-2xl p-4 shadow-xs">
              <p className="text-xs font-bold text-emerald-800">Sales Turnover</p>
              <p className="mt-1 text-lg sm:text-xl font-extrabold font-mono-num text-emerald-900">
                {formatINR(capitalTurnover.businessTurnover)}
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5 font-mono-num">
                Total Trade Volume: {formatINR(capitalTurnover.totalTradeVolume)}
              </p>
            </div>

            <div className="bg-gradient-to-br from-indigo-50/90 to-white border border-indigo-200/90 rounded-2xl p-4 shadow-xs">
              <p className="text-xs font-bold text-indigo-800">Capital Turnover Ratio</p>
              <p className="mt-1 text-lg sm:text-xl font-extrabold font-mono-num text-indigo-950">
                {capitalTurnover.capitalTurnoverRatio.toFixed(2)}x
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5 font-mono-num">
                Trade Vol: {capitalTurnover.tradeVolumeTurnoverRatio.toFixed(2)}x
              </p>
            </div>

            <div
              className={`rounded-2xl p-4 shadow-xs border ${
                capitalTurnover.roiPercent >= 0
                  ? 'bg-gradient-to-br from-teal-50 to-white border-teal-300'
                  : 'bg-gradient-to-br from-rose-50 to-white border-rose-300'
              }`}
            >
              <p
                className={`text-xs font-bold ${
                  capitalTurnover.roiPercent >= 0 ? 'text-teal-800' : 'text-rose-800'
                }`}
              >
                Return on Capital (ROI)
              </p>
              <p
                className={`mt-1 text-lg sm:text-xl font-extrabold font-mono-num ${
                  capitalTurnover.roiPercent >= 0 ? 'text-teal-900' : 'text-rose-700'
                }`}
              >
                {formatPercent(capitalTurnover.roiPercent)}
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5 font-mono-num">
                Net Profit {formatINR(capitalTurnover.netProfitLoss, true)}
              </p>
            </div>
          </section>

          {/* Capital Deployment & Add Entry Bar */}
          <section className="bg-white/95 border border-blue-200/80 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 bg-gradient-to-r from-blue-50/80 via-white to-teal-50/60 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Capital Investment &amp; Turnover Sheet
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Track owner equity, additional working capital, partner loans, drawings, and how fast capital turns into sales
                </p>
              </div>
              <div className="no-print flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCapitalForm((v) => !v)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#0F766E] hover:opacity-95 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>{showCapitalForm ? 'Close Form' : 'Add Capital / Drawing'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSheetsWorkbook}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Export Sheet (.xlsx)</span>
                </button>
              </div>
            </div>

            {showCapitalForm && (
              <form
                onSubmit={handleCapitalSubmit}
                className="no-print p-5 bg-blue-50/40 border-b border-blue-200/70 space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div>
                    <label htmlFor="cap-date" className="block text-xs font-bold text-slate-700 mb-1">
                      Date
                    </label>
                    <input
                      id="cap-date"
                      type="date"
                      value={capDate}
                      onChange={(e) => setCapDate(e.target.value)}
                      required
                      className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-mono-num text-slate-900"
                    />
                  </div>

                  <div>
                    <label htmlFor="cap-type" className="block text-xs font-bold text-slate-700 mb-1">
                      Entry Type
                    </label>
                    <select
                      id="cap-type"
                      value={capType}
                      onChange={(e) => setCapType(e.target.value as CapitalEntryType)}
                      className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-900"
                    >
                      {CAPITAL_ENTRY_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t} {isCapitalInflow(t) ? '(+ Inflow)' : '(- Outflow)'}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="cap-source" className="block text-xs font-bold text-slate-700 mb-1">
                      Investor / Partner / Source
                    </label>
                    <input
                      id="cap-source"
                      type="text"
                      value={capSource}
                      onChange={(e) => setCapSource(e.target.value)}
                      placeholder="e.g. Arsh Ansari / Self / Partner"
                      required
                      className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-900"
                    />
                  </div>

                  <div>
                    <label htmlFor="cap-amount" className="block text-xs font-bold text-slate-700 mb-1">
                      Amount (INR)
                    </label>
                    <input
                      id="cap-amount"
                      type="number"
                      min="1"
                      step="0.01"
                      value={capAmount}
                      onChange={(e) => setCapAmount(e.target.value)}
                      placeholder="e.g. 500000"
                      required
                      className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-mono-num text-slate-900"
                    />
                  </div>

                  <div>
                    <label htmlFor="cap-mode" className="block text-xs font-bold text-slate-700 mb-1">
                      Payment Mode
                    </label>
                    <select
                      id="cap-mode"
                      value={capMode}
                      onChange={(e) => setCapMode(e.target.value as PaymentMode)}
                      className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-900"
                    >
                      {PAYMENT_MODES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="cap-ref" className="block text-xs font-bold text-slate-700 mb-1">
                      Reference / UTR / Cheque No
                    </label>
                    <input
                      id="cap-ref"
                      type="text"
                      value={capRef}
                      onChange={(e) => setCapRef(e.target.value)}
                      placeholder="Optional bank / UPI ref"
                      className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-900"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
                  <div className="flex-1">
                    <label htmlFor="cap-notes" className="block text-xs font-bold text-slate-700 mb-1">
                      Notes
                    </label>
                    <input
                      id="cap-notes"
                      type="text"
                      value={capNotes}
                      onChange={(e) => setCapNotes(e.target.value)}
                      placeholder="Purpose (e.g. Opening stock purchase fund, personal drawing)"
                      className="w-full min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-900"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCapitalForm(false)}
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                    >
                      {saving ? 'Saving...' : 'Save Capital Entry'}
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Capital Structure & Working Capital Breakdown */}
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                  Capital Structure Breakdown
                </div>
                <div className="divide-y divide-slate-100 text-sm">
                  <div className="px-4 py-2.5 flex justify-between">
                    <span className="text-slate-700">Capital Introduced (Owner Equity)</span>
                    <span className="font-mono-num font-bold text-slate-900">
                      {formatINR(capitalTurnover.capitalIntroduced)}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between">
                    <span className="text-slate-700">Additional Working Capital</span>
                    <span className="font-mono-num font-bold text-slate-900">
                      {formatINR(capitalTurnover.additionalWorkingCapital)}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between">
                    <span className="text-slate-700">Partner / Business Loan In</span>
                    <span className="font-mono-num font-bold text-slate-900">
                      {formatINR(capitalTurnover.partnerLoanIn)}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between">
                    <span className="text-rose-700">Less: Drawings / Withdrawals</span>
                    <span className="font-mono-num font-bold text-rose-700">
                      −{formatINR(capitalTurnover.drawings)}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between">
                    <span className="text-rose-700">Less: Loan Repayments</span>
                    <span className="font-mono-num font-bold text-rose-700">
                      −{formatINR(capitalTurnover.loanRepayments)}
                    </span>
                  </div>
                  <div className="px-4 py-3 flex justify-between bg-blue-50/70">
                    <span className="font-extrabold text-blue-950">Net Capital Invested</span>
                    <span className="font-mono-num font-extrabold text-blue-950">
                      {formatINR(capitalTurnover.netCapitalInvested)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                  Where Capital Is Deployed &amp; Turnover
                </div>
                <div className="divide-y divide-slate-100 text-sm">
                  <div className="px-4 py-2.5 flex justify-between">
                    <span className="text-slate-700">Closing Stock Valuation</span>
                    <span className="font-mono-num font-bold text-slate-900">
                      {formatINR(capitalTurnover.closingStockValue)}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between">
                    <span className="text-slate-700">+ Buyer Receivables (To Collect)</span>
                    <span className="font-mono-num font-bold text-emerald-700">
                      {formatINR(capitalTurnover.totalReceivable)}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between">
                    <span className="text-slate-700">− Supplier Payables (Due)</span>
                    <span className="font-mono-num font-bold text-rose-700">
                      −{formatINR(capitalTurnover.totalPayable)}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between bg-slate-50/70">
                    <span className="font-bold text-slate-900">Working Capital Employed</span>
                    <span className="font-mono-num font-extrabold text-slate-900">
                      {formatINR(capitalTurnover.workingCapitalEmployed)}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between">
                    <span className="text-slate-700">Working Capital Turnover</span>
                    <span className="font-mono-num font-bold text-indigo-800">
                      {capitalTurnover.workingCapitalTurnoverRatio.toFixed(2)}x
                    </span>
                  </div>
                  <div className="px-4 py-3 flex justify-between bg-teal-50/70">
                    <span className="font-extrabold text-teal-950">Cash Balance (Incl. Capital)</span>
                    <span className="font-mono-num font-extrabold text-teal-950">
                      {formatINR(capitalTurnover.cashBalanceWithCapital, true)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Monthly Turnover & Capital Sheet */}
          <section className="bg-white/95 border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 bg-gradient-to-r from-slate-50 via-white to-blue-50/40 border-b border-slate-200/80">
              <h2 className="text-base font-bold text-slate-900">
                Monthly Turnover &amp; Capital Sheet ({capitalTurnover.monthlyRows.length})
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Monthly capital inflow/outflow, cumulative capital base, sales &amp; purchase turnover, and monthly turnover ratio
              </p>
            </div>

            {capitalTurnover.monthlyRows.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-sm font-semibold text-slate-800">No monthly turnover entries yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  Add your opening capital investment and trade entries to track monthly turnover speed.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4 font-bold">Month</th>
                      <th className="py-3 px-3 font-bold text-right">Capital Added</th>
                      <th className="py-3 px-3 font-bold text-right">Drawings</th>
                      <th className="py-3 px-3 font-bold text-right">Net Capital Base</th>
                      <th className="py-3 px-3 font-bold text-right">Sales Turnover</th>
                      <th className="py-3 px-3 font-bold text-right">Purchase Spend</th>
                      <th className="py-3 px-3 font-bold text-right">Turnover Ratio</th>
                      <th className="py-3 px-4 font-bold text-right">Net Margin %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                    {capitalTurnover.monthlyRows.map((m) => (
                      <tr key={m.monthKey} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
                          {m.monthLabel}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-emerald-700 font-semibold">
                          {formatINR(m.capitalAdded)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-rose-700">
                          {formatINR(m.capitalWithdrawn)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-bold text-blue-900">
                          {formatINR(m.cumulativeNetCapital)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-bold text-slate-900">
                          {formatINR(m.salesTurnover)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-slate-700">
                          {formatINR(m.purchaseSpend)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num font-extrabold text-indigo-800">
                          {m.monthlyTurnoverRatio.toFixed(2)}x
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono-num font-bold ${
                            m.netProfitLoss >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {formatPercent(m.netMarginPercent)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Capital Investment Register */}
          <section className="bg-white/95 border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 bg-gradient-to-r from-indigo-50/70 via-white to-slate-50 border-b border-slate-200/80 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Capital Investment Register ({data.capitalEntries.length})
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Saved in Firebase Cloud &amp; Capital_Investment tab of your Google Sheet
                </p>
              </div>
              {!showCapitalForm && (
                <button
                  type="button"
                  onClick={() => setShowCapitalForm(true)}
                  className="no-print min-h-[36px] px-3.5 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Entry</span>
                </button>
              )}
            </div>

            {data.capitalEntries.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-sm font-semibold text-slate-800">No capital entries recorded yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  Click &quot;Add Capital / Drawing&quot; above to enter your opening capital investment so Capital Turnover Ratio and ROI % calculate accurately.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {[...data.capitalEntries]
                  .sort((a, b) => b.date.localeCompare(a.date) || b.rowNumber - a.rowNumber)
                  .map((entry) => {
                    const inflow = isCapitalInflow(entry.entryType);
                    return (
                      <div
                        key={entry.rowNumber}
                        className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span
                              className={`inline-flex items-center gap-1 font-bold ${
                                inflow ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {inflow ? (
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              ) : (
                                <ArrowDownRight className="w-3.5 h-3.5" />
                              )}
                              {entry.entryType}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="font-mono-num text-slate-600">
                              {formatDisplayDate(entry.date)}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="font-semibold text-slate-700">{entry.paymentMode}</span>
                            {entry.paymentRef && (
                              <>
                                <span className="text-slate-400">·</span>
                                <span className="font-mono-num text-slate-500">{entry.paymentRef}</span>
                              </>
                            )}
                          </div>
                          <p className="text-sm font-bold text-slate-900 mt-0.5">
                            {entry.investorOrSource}
                          </p>
                          {entry.notes && (
                            <p className="text-xs text-slate-600 mt-0.5">{entry.notes}</p>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          <span
                            className={`text-base font-extrabold font-mono-num ${
                              inflow ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {inflow ? '+' : '−'}
                            {formatINR(entry.amount)}
                          </span>

                          {confirmDeleteCapRow === entry.rowNumber ? (
                            <div className="no-print flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={async () => {
                                  await onDeleteCapitalEntry(entry.rowNumber);
                                  setConfirmDeleteCapRow(null);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCapRow(null)}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Delete ${entry.entryType} entry`}
                              onClick={() => setConfirmDeleteCapRow(entry.rowNumber)}
                              className="no-print min-w-[36px] min-h-[36px] rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </section>
        </div>
      )}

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
