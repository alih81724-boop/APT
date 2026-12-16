import React, { useMemo, useState } from 'react';
import {
  Plus,
  ArrowUpRight,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Info,
  Users,
  Receipt,
  ArrowRight,
  FileBarChart2,
  BookOpen,
  Download,
  FileSpreadsheet,
  ExternalLink,
  SlidersHorizontal,
  RotateCcw,
  Calendar,
  Package,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { AllSheetData, DashboardMetrics, NavTab } from '../types';
import { calculateDashboardMetrics } from '../utils/calculations';
import { formatINR, formatKg, formatPercent, round2 } from '../utils/formatters';
import { buildSpreadsheetUrl } from '../services/googleSheetsDirect';
import { GoogleSignInButton } from '../components/GoogleSignInButton';

interface DashboardScreenProps {
  data: AllSheetData;
  metrics: DashboardMetrics;
  isSheetConnected: boolean;
  googleConnected: boolean;
  firebaseConnected?: boolean;
  googleEmail?: string | null;
  googleAuthLoading: boolean;
  linkedSpreadsheetId?: string;
  linkedSpreadsheetTitle?: string;
  loading: boolean;
  saving: boolean;
  onNavigate: (tab: NavTab) => void;
  onQuickAdd: (type: 'purchase' | 'sale' | 'recovery' | 'expense' | 'payment') => void;
  onGoogleSignIn: () => Promise<void>;
  onCreateGoogleSheet: () => void;
  onDownloadSheetsReport?: () => void;
  onDownloadUserGuide: () => void;
}

type ChartWindow = '7d' | '6m';
type DatePreset = 'all' | 'today' | '7d' | '30d' | 'month' | 'custom';

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getPresetRange(preset: Exclude<DatePreset, 'custom'>): { from: string; to: string } {
  const today = new Date();
  const to = toIsoDate(today);
  if (preset === 'all') return { from: '', to: '' };
  if (preset === 'today') return { from: to, to };
  if (preset === '7d') {
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6);
    return { from: toIsoDate(start), to };
  }
  if (preset === '30d') {
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
    return { from: toIsoDate(start), to };
  }
  // 'month'
  const start = new Date(today.getFullYear(), today.getMonth(), 1);
  return { from: toIsoDate(start), to };
}

function isDateInRange(dateStr: string, fromDate: string, toDate: string): boolean {
  const d = (dateStr || '').slice(0, 10);
  if (!d) return !fromDate && !toDate;
  if (fromDate && d < fromDate) return false;
  if (toDate && d > toDate) return false;
  return true;
}

function getPastDaysKeys(count: number): Array<{ key: string; label: string }> {
  const out: Array<{ key: string; label: string }> = [];
  const today = new Date();
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const label = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
    out.push({ key: toIsoDate(d), label });
  }
  return out;
}

function getPastMonthsKeys(count: number): Array<{ key: string; label: string }> {
  const out: Array<{ key: string; label: string }> = [];
  const today = new Date();
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const label = d.toLocaleDateString('en-IN', { month: 'short' });
    out.push({ key: `${y}-${m}`, label });
  }
  return out;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  data,
  metrics: allMetrics,
  isSheetConnected,
  googleConnected,
  firebaseConnected = false,
  googleEmail,
  googleAuthLoading,
  linkedSpreadsheetId,
  linkedSpreadsheetTitle,
  loading,
  saving,
  onNavigate,
  onQuickAdd,
  onGoogleSignIn,
  onCreateGoogleSheet,
  onDownloadSheetsReport,
  onDownloadUserGuide,
}) => {
  const [chartWindow, setChartWindow] = useState<ChartWindow>('7d');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Dashboard filters: Date range, Party, Item Type
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [selectedParty, setSelectedParty] = useState<string>('ALL');
  const [selectedItem, setSelectedItem] = useState<string>('ALL');

  const handleSelectDatePreset = (preset: Exclude<DatePreset, 'custom'>) => {
    setDatePreset(preset);
    const range = getPresetRange(preset);
    setFromDate(range.from);
    setToDate(range.to);
    if (preset === 'today' || preset === '7d') {
      setChartWindow('7d');
    } else if (preset === '30d' || preset === 'month') {
      setChartWindow('6m');
    }
  };

  const handleFromDateChange = (val: string) => {
    setFromDate(val);
    setDatePreset(val || toDate ? 'custom' : 'all');
  };

  const handleToDateChange = (val: string) => {
    setToDate(val);
    setDatePreset(fromDate || val ? 'custom' : 'all');
  };

  const handleResetFilters = () => {
    setDatePreset('all');
    setFromDate('');
    setToDate('');
    setSelectedParty('ALL');
    setSelectedItem('ALL');
  };

  // Distinct Party options (from Parties, Purchases, and Sales)
  const partyOptions = useMemo(() => {
    const map = new Map<string, { name: string; role?: string }>();
    for (const p of data.parties) {
      const name = p.name.trim();
      if (name) map.set(name.toLowerCase(), { name, role: p.type });
    }
    for (const p of data.purchases) {
      const name = p.supplier.trim();
      if (name && !map.has(name.toLowerCase())) {
        map.set(name.toLowerCase(), { name, role: 'Supplier' });
      }
    }
    for (const s of data.sales) {
      const name = s.buyer.trim();
      if (name && !map.has(name.toLowerCase())) {
        map.set(name.toLowerCase(), { name, role: 'Buyer' });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [data.parties, data.purchases, data.sales]);

  // Distinct Item Type options (Copper first, then alphabetical)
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
    if (data.recovery.length > 0 && !map.has('copper')) {
      map.set('copper', 'Copper');
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.toLowerCase() === 'copper') return -1;
      if (b.toLowerCase() === 'copper') return 1;
      return a.localeCompare(b);
    });
  }, [data.purchases, data.sales, data.recovery]);

  const hasActiveFilters =
    Boolean(fromDate) || Boolean(toDate) || selectedParty !== 'ALL' || selectedItem !== 'ALL';

  // Preserve running average material cost per kg from full ledger so filtered COGS/valuation stays accurate
  const globalAvgCostByMaterial = useMemo(() => {
    const map: Record<string, number> = {};
    for (const m of allMetrics.materialStocks) {
      if (m.avgCostPerKg > 0) {
        map[m.material.trim().toLowerCase()] = m.avgCostPerKg;
      }
    }
    return map;
  }, [allMetrics.materialStocks]);

  const filteredData = useMemo<AllSheetData>(() => {
    if (!hasActiveFilters) return data;

    const partyKey = selectedParty !== 'ALL' ? selectedParty.trim().toLowerCase() : '';
    const itemKey = selectedItem !== 'ALL' ? selectedItem.trim().toLowerCase() : '';

    const purchases = data.purchases.filter((p) => {
      if (!isDateInRange(p.date, fromDate, toDate)) return false;
      if (partyKey && p.supplier.trim().toLowerCase() !== partyKey) return false;
      if (itemKey && p.material.trim().toLowerCase() !== itemKey) return false;
      return true;
    });

    const sales = data.sales.filter((s) => {
      if (!isDateInRange(s.date, fromDate, toDate)) return false;
      if (partyKey && s.buyer.trim().toLowerCase() !== partyKey) return false;
      if (itemKey && s.material.trim().toLowerCase() !== itemKey) return false;
      return true;
    });

    // Recovery batches are plant-level (exclude when filtered to a single party);
    // when filtered to "Copper", keep all recovery batches since they produce Copper output.
    const recovery = partyKey
      ? []
      : data.recovery.filter((r) => {
          if (!isDateInRange(r.date, fromDate, toDate)) return false;
          if (itemKey && itemKey !== 'copper' && r.inputMaterial.trim().toLowerCase() !== itemKey) {
            return false;
          }
          return true;
        });

    // Operating expenses are firm-level (include only when not narrowing to a single party or item type)
    const expenses =
      partyKey || itemKey
        ? []
        : data.expenses.filter((e) => isDateInRange(e.date, fromDate, toDate));

    const parties = partyKey
      ? data.parties.filter((p) => p.name.trim().toLowerCase() === partyKey)
      : data.parties;

    const payments = itemKey
      ? []
      : (data.payments || []).filter((pay) => {
          if (!isDateInRange(pay.date, fromDate, toDate)) return false;
          if (partyKey && pay.partyName.trim().toLowerCase() !== partyKey) return false;
          return true;
        });

    return {
      ...data,
      purchases,
      sales,
      recovery,
      expenses,
      parties,
      payments,
    };
  }, [data, hasActiveFilters, fromDate, toDate, selectedParty, selectedItem]);

  const metrics = useMemo<DashboardMetrics>(() => {
    if (!hasActiveFilters) return allMetrics;
    const computed = calculateDashboardMetrics(filteredData, globalAvgCostByMaterial);
    if (selectedItem !== 'ALL') {
      const itemKey = selectedItem.trim().toLowerCase();
      return {
        ...computed,
        materialStocks: computed.materialStocks.filter(
          (m) => m.material.trim().toLowerCase() === itemKey
        ),
      };
    }
    return computed;
  }, [hasActiveFilters, allMetrics, filteredData, globalAvgCostByMaterial, selectedItem]);

  // Verified Cash vs Online Proof Breakdown
  const paymentProofSummary = useMemo(() => {
    let cashTotal = 0;
    let onlineTotal = 0;
    let totalProofs = 0;

    const add = (amount: number, mode?: string) => {
      if (amount <= 0) return;
      totalProofs += 1;
      if ((mode || 'Cash') === 'Cash') cashTotal += amount;
      else onlineTotal += amount;
    };

    filteredData.purchases.forEach((p) => add(p.paid, p.paymentMode));
    filteredData.sales.forEach((s) => add(s.received, s.paymentMode));
    filteredData.expenses.forEach((e) => add(e.amount, e.paymentMode));
    filteredData.payments.forEach((pay) => add(pay.amount, pay.paymentMode));

    return {
      cashTotal: round2(cashTotal),
      onlineTotal: round2(onlineTotal),
      totalProofs,
    };
  }, [filteredData]);

  // Recovery radial gauge math
  const gaugeRadius = 44;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const clampedRecovery = Math.min(100, Math.max(0, metrics.averageRecoveryPercent));
  const gaugeDashOffset = gaugeCircumference * (1 - clampedRecovery / 100);

  // Trade & Cash Flow visual chart series (driven by filteredData)
  const chartSeries = useMemo(() => {
    const buckets = chartWindow === '7d' ? getPastDaysKeys(7) : getPastMonthsKeys(6);
    const prefixLen = chartWindow === '7d' ? 10 : 7;

    const map = new Map<string, { label: string; sales: number; purchases: number; expenses: number }>();
    for (const b of buckets) {
      map.set(b.key, { label: b.label, sales: 0, purchases: 0, expenses: 0 });
    }

    for (const s of filteredData.sales) {
      const k = (s.date || '').slice(0, prefixLen);
      const bucket = map.get(k);
      if (bucket) bucket.sales = round2(bucket.sales + s.total);
    }
    for (const p of filteredData.purchases) {
      const k = (p.date || '').slice(0, prefixLen);
      const bucket = map.get(k);
      if (bucket) bucket.purchases = round2(bucket.purchases + p.total);
    }
    for (const e of filteredData.expenses) {
      const k = (e.date || '').slice(0, prefixLen);
      const bucket = map.get(k);
      if (bucket) bucket.expenses = round2(bucket.expenses + e.amount);
    }

    const points = Array.from(map.values());
    const maxVal = Math.max(
      1,
      ...points.flatMap((pt) => [pt.sales, pt.purchases, pt.expenses])
    );
    const hasActivity = points.some((pt) => pt.sales > 0 || pt.purchases > 0 || pt.expenses > 0);
    return { points, maxVal, hasActivity };
  }, [filteredData.sales, filteredData.purchases, filteredData.expenses, chartWindow]);

  const maxStockWeight = useMemo(
    () => Math.max(1, ...metrics.materialStocks.map((m) => Math.max(0, m.stockKg))),
    [metrics.materialStocks]
  );

  return (
    <div className="space-y-6">
      {/* Cloud Backend & Google Sheets Report Banner */}
      {!isSheetConnected ? (
        <div className="bg-gradient-to-r from-amber-50 via-white to-sky-50 border border-amber-200/90 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#EA580C] to-[#D97706] text-white flex items-center justify-center shrink-0 shadow-xs">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">
                {googleConnected
                  ? 'Google Account Connected · Firebase Cloud & Sheets Ready'
                  : linkedSpreadsheetId
                  ? `Signed in${googleEmail ? ` as ${googleEmail}` : ''} · Resume "${linkedSpreadsheetTitle || 'APT Ledger'}" Sync`
                  : 'Sign In to Enable Firebase Cloud Sync'}
              </p>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                {googleConnected
                  ? 'Your ledger syncs with Firebase Cloud automatically, and you can also link a live Google Sheet or download Sheets (.xlsx) reports.'
                  : linkedSpreadsheetId
                  ? 'Your latest synced ledger data is already loaded. Click once to resume live cloud & Google Sheets sync.'
                  : 'Sign in once with Google to store all entries in Firebase Firestore Cloud and download Google Sheets (.xlsx) reports.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {onDownloadSheetsReport && (
              <button
                type="button"
                onClick={onDownloadSheetsReport}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Sheets Report (.xlsx)</span>
              </button>
            )}
            {!googleConnected ? (
              <GoogleSignInButton
                onClick={onGoogleSignIn}
                loading={googleAuthLoading}
                label={linkedSpreadsheetId ? 'Resume Live Sync' : 'Sign in with Google'}
              />
            ) : (
              <>
                <button
                  type="button"
                  disabled={saving || loading}
                  onClick={() => onCreateGoogleSheet()}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#D97706] hover:from-[#C2410C] hover:to-[#B45309] text-white text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60 transition-all shadow-xs"
                >
                  Create APT Google Sheet
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors"
                >
                  Link Existing Sheet
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-gradient-to-r from-emerald-50/90 via-white to-teal-50/70 border border-emerald-200/90 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <p className="text-xs sm:text-sm text-slate-700 truncate">
              {linkedSpreadsheetId ? (
                <>
                  {firebaseConnected ? 'Firebase Cloud + Google Sheet:' : 'Live Google Sheet:'}{' '}
                  <strong className="text-slate-900">
                    {linkedSpreadsheetTitle || 'APT - Arsh Prime Trading Ledger'}
                  </strong>
                </>
              ) : (
                <>
                  <strong className="text-emerald-900">Firebase Cloud Active</strong>
                  {googleEmail ? ` · ${googleEmail}` : ''}
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {onDownloadSheetsReport && (
              <button
                type="button"
                onClick={onDownloadSheetsReport}
                className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Sheets (.xlsx)</span>
              </button>
            )}
            {linkedSpreadsheetId && (
              <a
                href={buildSpreadsheetUrl(linkedSpreadsheetId)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 inline-flex items-center gap-1"
              >
                <span>Open Google Sheet</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Manage
            </button>
          </div>
        </div>
      )}

      {/* Dashboard Filters: Date Range, Party, Item Type */}
      <section
        aria-label="Dashboard Filters"
        className="bg-white/95 border border-orange-200/80 rounded-2xl p-3.5 sm:p-5 space-y-3 sm:space-y-4 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-orange-100 to-amber-100 text-[#C2410C] flex items-center justify-center shrink-0">
                <SlidersHorizontal className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-slate-900 truncate">Dashboard Filters</h2>
              {hasActiveFilters && (
                <span className="text-xs font-semibold text-[#C2410C] shrink-0">
                  · Active
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              aria-expanded={mobileFiltersOpen}
              className={`sm:hidden min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                mobileFiltersOpen || selectedParty !== 'ALL' || selectedItem !== 'ALL' || datePreset === 'custom'
                  ? 'border-orange-300 bg-orange-50 text-[#9A3412]'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
            >
              <span>{mobileFiltersOpen ? 'Less' : 'More'}</span>
              {mobileFiltersOpen ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0 sm:flex-wrap sm:overflow-visible">
            {(
              [
                { id: 'all', label: 'All Time' },
                { id: 'today', label: 'Today' },
                { id: '7d', label: '7 Days' },
                { id: '30d', label: '30 Days' },
                { id: 'month', label: 'This Month' },
              ] as Array<{ id: Exclude<DatePreset, 'custom'>; label: string }>
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectDatePreset(preset.id)}
                className={`min-h-[36px] sm:min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  datePreset === preset.id
                    ? 'bg-gradient-to-r from-[#EA580C] to-[#D97706] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-orange-50 hover:text-[#C2410C]'
                }`}
              >
                {preset.label}
              </button>
            ))}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="min-h-[36px] sm:min-h-[34px] px-3 py-1 rounded-lg border border-orange-300 bg-orange-50/70 hover:bg-orange-100 text-xs font-semibold text-[#9A3412] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        <div
          className={`${
            mobileFiltersOpen ? 'grid' : 'hidden'
          } sm:grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 pt-1 sm:pt-0`}
        >
          {/* From Date */}
          <div>
            <label
              htmlFor="dash-from-date"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-1.5"
            >
              <Calendar className="w-3.5 h-3.5 text-orange-500" />
              <span>From Date</span>
            </label>
            <input
              id="dash-from-date"
              type="date"
              value={fromDate}
              onChange={(e) => handleFromDateChange(e.target.value)}
              className="w-full min-h-[44px] px-2.5 sm:px-3 py-2 text-sm font-mono-num bg-slate-50/90 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:bg-white focus:border-[#EA580C] focus:ring-2 focus:ring-orange-500/15"
            />
          </div>

          {/* To Date */}
          <div>
            <label
              htmlFor="dash-to-date"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-1.5"
            >
              <Calendar className="w-3.5 h-3.5 text-orange-500" />
              <span>To Date</span>
            </label>
            <input
              id="dash-to-date"
              type="date"
              value={toDate}
              onChange={(e) => handleToDateChange(e.target.value)}
              className="w-full min-h-[44px] px-2.5 sm:px-3 py-2 text-sm font-mono-num bg-slate-50/90 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:bg-white focus:border-[#EA580C] focus:ring-2 focus:ring-orange-500/15"
            />
          </div>

          {/* Party Filter */}
          <div className="col-span-2 sm:col-span-1">
            <label
              htmlFor="dash-party-filter"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-1.5"
            >
              <Users className="w-3.5 h-3.5 text-indigo-500" />
              <span>Party</span>
            </label>
            <select
              id="dash-party-filter"
              value={selectedParty}
              onChange={(e) => setSelectedParty(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm bg-slate-50/90 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:bg-white focus:border-[#EA580C] focus:ring-2 focus:ring-orange-500/15"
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

          {/* Item Type Filter */}
          <div className="col-span-2 sm:col-span-1">
            <label
              htmlFor="dash-item-filter"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-1.5"
            >
              <Package className="w-3.5 h-3.5 text-teal-600" />
              <span>Item Type</span>
            </label>
            <select
              id="dash-item-filter"
              value={selectedItem}
              onChange={(e) => setSelectedItem(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm bg-slate-50/90 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:bg-white focus:border-[#EA580C] focus:ring-2 focus:ring-orange-500/15"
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

        {hasActiveFilters && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <p className="font-mono-num">
              Matching: <strong className="text-blue-700">{filteredData.purchases.length}</strong> purchases ·{' '}
              <strong className="text-emerald-700">{filteredData.sales.length}</strong> sales ·{' '}
              <strong className="text-amber-700">{filteredData.recovery.length}</strong> recovery batches
              {selectedParty === 'ALL' && selectedItem === 'ALL' && (
                <>
                  {' '}
                  · <strong className="text-rose-700">{filteredData.expenses.length}</strong> expenses
                </>
              )}
            </p>
            {(selectedParty !== 'ALL' || selectedItem !== 'ALL') && (
              <p className="text-slate-500">
                COGS &amp; stock valuation use full-ledger average cost per kg.
              </p>
            )}
          </div>
        )}
      </section>

      {/* FOCAL ANCHOR — Executive Copper Treasury Banner */}
      <section
        aria-label="Copper Treasury Overview"
        className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#431407] text-white border border-slate-700/80 p-5 sm:p-7 shadow-lg shadow-slate-900/15"
      >
        {/* Atmospheric copper & sapphire glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(circle at 90% 14%, rgba(245, 158, 11, 0.34), transparent 42%), radial-gradient(circle at 12% 90%, rgba(14, 165, 233, 0.24), transparent 44%), radial-gradient(circle at 52% 0%, rgba(16, 185, 129, 0.14), transparent 42%)',
          }}
        />

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Primary Copper Stock & Valuation */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-300">
              <span className="font-bold text-amber-300">{data.settings.firmName}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>Administrator: {data.settings.owner}</span>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-amber-200/90">Total Available Stock (All Materials)</p>
                <button
                  type="button"
                  onClick={() => onNavigate('stock')}
                  className="text-xs font-semibold text-amber-300 hover:text-white inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <span>Stock Page</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="mt-1 text-3xl sm:text-4xl font-extrabold font-mono-num tracking-tight text-white">
                {loading ? '—' : formatKg(metrics.totalAllStockKg)}
              </p>
            </div>

            <div className="pt-3 border-t border-white/12 grid grid-cols-3 gap-3">
              <div>
                <p className="text-[11px] text-slate-300">Pure Copper</p>
                <p className="mt-0.5 text-sm sm:text-base font-bold font-mono-num text-amber-300">
                  {loading ? '—' : formatKg(metrics.copperStockKg)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-300">Scrap / Raw</p>
                <p className="mt-0.5 text-sm sm:text-base font-bold font-mono-num text-sky-200">
                  {loading ? '—' : formatKg(round2(metrics.totalAllStockKg - metrics.copperStockKg))}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-300">Stock Value</p>
                <p className="mt-0.5 text-sm sm:text-base font-bold font-mono-num text-emerald-300">
                  {loading ? '—' : formatINR(metrics.totalAllStockValue)}
                </p>
              </div>
            </div>
          </div>

          {/* Center Profit & Cash Performance */}
          <div className="lg:col-span-4 lg:border-l lg:border-white/12 lg:pl-6 space-y-4">
            <div>
              <p className="text-xs font-semibold text-emerald-200/90">Estimated Net Profit</p>
              <div className="mt-1 flex items-baseline gap-2.5 flex-wrap">
                <p
                  className={`text-2xl sm:text-3xl font-extrabold font-mono-num tracking-tight ${
                    metrics.estimatedProfit > 0
                      ? 'text-emerald-300'
                      : metrics.estimatedProfit < 0
                      ? 'text-rose-300'
                      : 'text-white'
                  }`}
                >
                  {loading ? '—' : formatINR(metrics.estimatedProfit)}
                </p>
                <span className="text-xs font-mono-num text-slate-300">
                  {metrics.totalSales > 0
                    ? `${metrics.profitMarginPercent.toFixed(1)}% margin`
                    : 'No sales yet'}
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-white/12">
              <p className="text-xs font-semibold text-sky-200/90">Live Cash Position</p>
              <p
                className={`mt-1 text-xl font-bold font-mono-num ${
                  metrics.cashPosition >= 0 ? 'text-white' : 'text-rose-300'
                }`}
              >
                {loading ? '—' : formatINR(metrics.cashPosition)}
              </p>
              <p className="mt-0.5 text-xs text-slate-300 font-mono-num">
                In {formatINR(metrics.totalReceived)} · Out{' '}
                {formatINR(metrics.totalPaid + metrics.totalExpenses)}
              </p>
            </div>
          </div>

          {/* Right Recovery Yield Precision Ring */}
          <div className="lg:col-span-3 lg:border-l lg:border-white/12 lg:pl-6 flex items-center lg:flex-col lg:justify-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('recovery')}
              className="relative w-28 h-28 shrink-0 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-full"
              aria-label="View Recovery Details"
            >
              <svg viewBox="0 0 104 104" className="w-full h-full -rotate-90">
                <circle
                  cx="52"
                  cy="52"
                  r={gaugeRadius}
                  fill="none"
                  stroke="rgba(255,255,255,0.14)"
                  strokeWidth="8"
                />
                <circle
                  cx="52"
                  cy="52"
                  r={gaugeRadius}
                  fill="none"
                  stroke={
                    !metrics.hasRecoveryData
                      ? '#64748B'
                      : metrics.isRecoveryOnTarget
                      ? '#34D399'
                      : '#FB7185'
                  }
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={gaugeCircumference}
                  strokeDashoffset={gaugeDashOffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-base font-bold font-mono-num text-white leading-none">
                  {metrics.hasRecoveryData ? formatPercent(metrics.averageRecoveryPercent) : '0.00%'}
                </span>
                <span className="text-[10px] text-amber-200/80 mt-1">
                  Target {metrics.targetRecoveryPercent}%
                </span>
              </div>
            </button>

            <div className="lg:text-center min-w-0">
              <p className="text-xs font-medium text-slate-300">Average Recovery Yield</p>
              <p
                className={`text-sm font-bold mt-0.5 ${
                  !metrics.hasRecoveryData
                    ? 'text-slate-300'
                    : metrics.isRecoveryOnTarget
                    ? 'text-emerald-300'
                    : 'text-rose-300'
                }`}
              >
                {!metrics.hasRecoveryData
                  ? 'No batches logged'
                  : metrics.isRecoveryOnTarget
                  ? 'Above Target Benchmark'
                  : 'Below Target Benchmark'}
              </p>
              <p className="text-xs text-slate-300 font-mono-num mt-0.5">
                {formatKg(metrics.totalCopperOutputKg)} / {formatKg(metrics.totalRecoveryInputKg)}
              </p>
            </div>
          </div>
        </div>

        {/* Quick Command Strip — Vibrant Color-Coded Actions */}
        <div className="relative z-10 mt-6 pt-5 border-t border-white/12 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => onQuickAdd('purchase')}
            className="min-h-[48px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#0284C7] hover:from-[#1D4ED8] hover:to-[#0369A1] active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap shadow-sm shadow-blue-950/40"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>New Purchase</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAdd('sale')}
            className="min-h-[48px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#059669] to-[#0D9488] hover:from-[#047857] hover:to-[#0F766E] active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap shadow-sm shadow-emerald-950/40"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>New Sale</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAdd('recovery')}
            className="min-h-[48px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#D97706] hover:from-[#C2410C] hover:to-[#B45309] active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap shadow-sm shadow-orange-950/40"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Log Recovery</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAdd('expense')}
            className="min-h-[48px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#E11D48] to-[#F43F5E] hover:from-[#BE123C] hover:to-[#E11D48] active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap shadow-sm shadow-rose-950/40"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Log Expense</span>
          </button>
        </div>
      </section>

      {/* 4-Column Financial KPI Strip — Vibrant Mineral Tinted Cards */}
      <section aria-label="Financial Summary" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => onNavigate('sales')}
          className="text-left bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/50 border border-emerald-200/90 hover:border-emerald-400 rounded-2xl p-5 flex flex-col justify-between transition-all cursor-pointer shadow-xs"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-emerald-700">Total Receivable</p>
              <p className="mt-1.5 text-2xl font-extrabold font-mono-num text-emerald-900 tracking-tight">
                {loading ? '—' : formatINR(metrics.totalReceivable)}
              </p>
            </div>
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-3 pt-3 border-t border-emerald-100 text-xs text-slate-600">
            {metrics.pendingBuyersCount} pending buyers ·{' '}
            <span className={metrics.overdueSales.length > 0 ? 'font-bold text-rose-700' : 'text-emerald-700 font-medium'}>
              {metrics.overdueSales.length} overdue
            </span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('purchases')}
          className="text-left bg-gradient-to-br from-orange-50/90 via-white to-amber-50/50 border border-orange-200/90 hover:border-orange-400 rounded-2xl p-5 flex flex-col justify-between transition-all cursor-pointer shadow-xs"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[#C2410C]">Total Payable</p>
              <p className="mt-1.5 text-2xl font-extrabold font-mono-num text-[#9A3412] tracking-tight">
                {loading ? '—' : formatINR(metrics.totalPayable)}
              </p>
            </div>
            <div className="w-8 h-8 rounded-xl bg-orange-100 text-[#C2410C] flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-3 pt-3 border-t border-orange-100 text-xs text-slate-600">
            {metrics.pendingSuppliersCount} pending suppliers ·{' '}
            <span className={metrics.overduePurchases.length > 0 ? 'font-bold text-rose-700' : 'text-[#C2410C] font-medium'}>
              {metrics.overduePurchases.length} overdue
            </span>
          </p>
        </button>

        <div className="bg-gradient-to-br from-blue-50/90 via-white to-sky-50/60 border border-blue-200/90 rounded-2xl p-5 flex flex-col justify-between shadow-xs">
          <div>
            <p className="text-xs font-bold text-blue-700">Total Revenue (Sales)</p>
            <p className="mt-1.5 text-2xl font-extrabold font-mono-num text-blue-950 tracking-tight">
              {loading ? '—' : formatINR(metrics.totalSales)}
            </p>
          </div>
          <p className="mt-3 pt-3 border-t border-blue-100 text-xs text-slate-600 font-mono-num">
            COGS <strong className="text-blue-900">{formatINR(metrics.totalCogs)}</strong>
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('expenses')}
          className="text-left bg-gradient-to-br from-rose-50/90 via-white to-pink-50/50 border border-rose-200/90 hover:border-rose-400 rounded-2xl p-5 flex flex-col justify-between transition-all cursor-pointer shadow-xs"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-rose-700">Operating &amp; Recovery Costs</p>
              <p className="mt-1.5 text-2xl font-extrabold font-mono-num text-rose-950 tracking-tight">
                {loading ? '—' : formatINR(metrics.totalExpenses + metrics.totalRecoveryCost)}
              </p>
            </div>
            <div className="w-8 h-8 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-3 pt-3 border-t border-rose-100 text-xs text-slate-600 font-mono-num">
            Exp {formatINR(metrics.totalExpenses)} · Rec {formatINR(metrics.totalRecoveryCost)}
          </p>
        </button>
      </section>

      {/* Trade Activity Visual Bar Chart */}
      <section className="bg-white/95 border border-slate-200/90 rounded-2xl p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900">Trade Volume &amp; Outflow Trend</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Comparison of Sales revenue, Purchase cost, and Operating expenses
            </p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-3 text-xs font-medium text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#059669]" aria-hidden="true" />
                Sales
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#2563EB]" aria-hidden="true" />
                Purchases
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#E11D48]" aria-hidden="true" />
                Expenses
              </span>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setChartWindow('7d')}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  chartWindow === '7d'
                    ? 'bg-gradient-to-r from-[#0F766E] to-[#0284C7] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                7 Days
              </button>
              <button
                type="button"
                onClick={() => setChartWindow('6m')}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  chartWindow === '6m'
                    ? 'bg-gradient-to-r from-[#0F766E] to-[#0284C7] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                6 Months
              </button>
            </div>
          </div>
        </div>

        {!chartSeries.hasActivity ? (
          <div className="py-10 text-center">
            <p className="text-sm font-semibold text-slate-700">
              No trade activity in this {chartWindow === '7d' ? '7-day' : '6-month'} window yet
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Record purchases, sales, or expenses to populate the live volume chart.
            </p>
          </div>
        ) : (
          <div className="pt-5">
            <div
              className="grid gap-2 items-end h-44"
              style={{ gridTemplateColumns: `repeat(${chartSeries.points.length}, minmax(0, 1fr))` }}
            >
              {chartSeries.points.map((pt) => {
                const sH = Math.round((pt.sales / chartSeries.maxVal) * 100);
                const pH = Math.round((pt.purchases / chartSeries.maxVal) * 100);
                const eH = Math.round((pt.expenses / chartSeries.maxVal) * 100);
                return (
                  <div key={pt.label} className="flex flex-col items-center h-full justify-end gap-2">
                    <div className="w-full flex-1 flex items-end justify-center gap-1 px-0.5">
                      <div
                        title={`Sales: ${formatINR(pt.sales)}`}
                        className="w-2.5 sm:w-3.5 bg-gradient-to-t from-[#047857] to-[#10B981] rounded-t-md transition-all"
                        style={{ height: pt.sales > 0 ? `${Math.max(6, sH)}%` : '3px', opacity: pt.sales > 0 ? 1 : 0.16 }}
                      />
                      <div
                        title={`Purchases: ${formatINR(pt.purchases)}`}
                        className="w-2.5 sm:w-3.5 bg-gradient-to-t from-[#1D4ED8] to-[#38BDF8] rounded-t-md transition-all"
                        style={{ height: pt.purchases > 0 ? `${Math.max(6, pH)}%` : '3px', opacity: pt.purchases > 0 ? 1 : 0.16 }}
                      />
                      <div
                        title={`Expenses: ${formatINR(pt.expenses)}`}
                        className="w-2.5 sm:w-3.5 bg-gradient-to-t from-[#BE123C] to-[#FB7185] rounded-t-md transition-all"
                        style={{ height: pt.expenses > 0 ? `${Math.max(6, eH)}%` : '3px', opacity: pt.expenses > 0 ? 1 : 0.16 }}
                      />
                    </div>
                    <span className="text-[11px] font-mono-num font-medium text-slate-600 truncate max-w-full">
                      {pt.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Two-Column Split: Material-Wise Stock + Business Health Advisory */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Material-Wise Stock Valuation */}
        <section className="lg:col-span-7 bg-white/95 border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 bg-gradient-to-r from-amber-50/80 via-white to-orange-50/50 border-b border-slate-200/80 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Material-Wise Stock &amp; Valuation</h2>
              <p className="text-xs text-slate-600 mt-0.5 font-mono-num">
                Total weight <strong className="text-slate-900">{formatKg(metrics.totalAllStockKg)}</strong> · Inventory value{' '}
                <strong className="text-[#C2410C]">{formatINR(metrics.totalAllStockValue)}</strong>
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('stock')}
                className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-[#9A3412] bg-amber-100/80 hover:bg-amber-200/80 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                Full Stock
              </button>
              <button
                type="button"
                onClick={() => onQuickAdd('purchase')}
                className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-gradient-to-r from-[#2563EB] to-[#0284C7] hover:from-[#1D4ED8] hover:to-[#0369A1] rounded-xl transition-all whitespace-nowrap cursor-pointer shadow-xs"
              >
                + Add Stock
              </button>
            </div>
          </div>

          {metrics.materialStocks.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm font-semibold text-slate-800">No material inventory recorded yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Stock quantities and running average costs calculate automatically from your Purchases, Recovery, and Sales sheets.
              </p>
              <button
                type="button"
                onClick={() => onQuickAdd('purchase')}
                className="mt-4 min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#D97706] text-white text-sm font-semibold hover:from-[#C2410C] hover:to-[#B45309] transition-all cursor-pointer"
              >
                Record First Purchase
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {metrics.materialStocks.map((item) => {
                const barWidth = Math.min(
                  100,
                  Math.max(4, Math.round((Math.max(0, item.stockKg) / maxStockWeight) * 100))
                );
                return (
                  <div key={item.material} className="px-5 py-4 hover:bg-slate-50/80 transition-colors">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {item.material}
                          {item.isCopperOutputBucket && (
                            <span className="ml-2 text-xs font-semibold text-[#C2410C]">
                              · Refined Output
                            </span>
                          )}
                        </p>
                        <p className="mt-1 text-xs text-slate-500 font-mono-num">
                          Bought {formatKg(item.purchasedKg)}
                          {item.copperOutputKg > 0 ? ` · Rec +${formatKg(item.copperOutputKg)}` : ''}
                          {item.recoveryInputKg > 0 ? ` · Used -${formatKg(item.recoveryInputKg)}` : ''}
                          {item.soldKg > 0 ? ` · Sold -${formatKg(item.soldKg)}` : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p
                          className={`text-base font-bold font-mono-num ${
                            item.stockKg < 0
                              ? 'text-rose-700'
                              : item.isCopperOutputBucket
                              ? 'text-[#C2410C]'
                              : 'text-slate-900'
                          }`}
                        >
                          {formatKg(item.stockKg)}
                        </p>
                        <p className="text-xs text-slate-500 font-mono-num mt-0.5">
                          {item.avgCostPerKg > 0
                            ? `${formatINR(item.avgCostPerKg)}/kg · ${formatINR(item.stockValue)}`
                            : 'Avg cost pending'}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2.5 h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          item.stockKg < 0
                            ? 'bg-gradient-to-r from-rose-600 to-red-500'
                            : item.isCopperOutputBucket
                            ? 'bg-gradient-to-r from-[#EA580C] to-[#F59E0B]'
                            : 'bg-gradient-to-r from-[#2563EB] to-[#0EA5E9]'
                        }`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Business Health Advisory */}
        <section className="lg:col-span-5 bg-white/95 border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 bg-gradient-to-r from-indigo-50/80 via-white to-sky-50/50 border-b border-slate-200/80">
            <h2 className="text-base font-bold text-slate-900">Business Health Advisory</h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Automated diagnostics on yield, credit risk, cash flow, and overdue bills
            </p>
          </div>

          <div className="divide-y divide-slate-100">
            {metrics.healthInsights.map((insight) => {
              const Icon =
                insight.severity === 'good'
                  ? CheckCircle2
                  : insight.severity === 'alert'
                  ? AlertCircle
                  : insight.severity === 'warning'
                  ? AlertTriangle
                  : Info;

              const medallionStyle =
                insight.severity === 'good'
                  ? 'bg-emerald-100 text-emerald-700'
                  : insight.severity === 'alert'
                  ? 'bg-rose-100 text-rose-700'
                  : insight.severity === 'warning'
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-sky-100 text-sky-700';

              const labelColor =
                insight.severity === 'good'
                  ? 'text-emerald-700'
                  : insight.severity === 'alert'
                  ? 'text-rose-700'
                  : insight.severity === 'warning'
                  ? 'text-amber-700'
                  : 'text-sky-700';

              return (
                <div key={insight.id} className="p-4 sm:px-5 hover:bg-slate-50/60 transition-colors">
                  <div className="flex items-start gap-3">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${medallionStyle}`}>
                      <Icon className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={`text-[11px] font-bold ${labelColor}`}>
                        {insight.categoryLabel}
                      </p>
                      <p className="text-sm font-bold text-slate-900 leading-snug mt-0.5">
                        {insight.title}
                      </p>
                      <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                        {insight.detail}
                      </p>
                      {insight.actionLabel && insight.actionTab && (
                        <button
                          type="button"
                          onClick={() => onNavigate(insight.actionTab!)}
                          className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#C2410C] hover:text-[#9A3412] min-h-[34px] cursor-pointer"
                        >
                          <span>{insight.actionLabel}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Verified Payment Proof System Spotlight */}
      <section className="rounded-2xl bg-gradient-to-r from-[#0F172A] via-[#065F46] to-[#0284C7] text-white p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6 text-emerald-200" />
          </div>
          <div className="min-w-0">
            <p className="text-sm sm:text-base font-extrabold text-white">
              Cash &amp; Online Payment Proof Vault
            </p>
            <p className="text-xs text-emerald-100/90 mt-0.5 font-mono-num">
              Online (UPI / Bank / Cheque): {formatINR(paymentProofSummary.onlineTotal)} · Cash
              Vouchers: {formatINR(paymentProofSummary.cashTotal)} · {paymentProofSummary.totalProofs}{' '}
              proofs
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onQuickAdd('payment')}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white hover:bg-emerald-50 text-emerald-950 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Record Payment + Proof</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('payments')}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <span>Open Proof Vault</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Bottom Operations & Documentation Strip — Color-Coded Module Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="min-h-[72px] p-4 bg-gradient-to-br from-teal-50/90 to-white border border-teal-200/90 hover:border-teal-400 rounded-2xl flex items-center justify-between gap-3 text-left transition-all cursor-pointer shadow-xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0F766E] to-[#0284C7] text-white flex items-center justify-center shrink-0">
              <FileBarChart2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">Reports &amp; Daily Ledger</p>
              <p className="text-xs text-slate-600 truncate">Sheets (.xlsx), PDF &amp; CSV export</p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-teal-700 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('parties')}
          className="min-h-[72px] p-4 bg-gradient-to-br from-indigo-50/90 to-white border border-indigo-200/90 hover:border-indigo-400 rounded-2xl flex items-center justify-between gap-3 text-left transition-all cursor-pointer shadow-xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#4338CA] to-[#7C3AED] text-white flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">Parties Directory</p>
              <p className="text-xs text-slate-600 truncate">
                {metrics.partyBalances.length} saved suppliers &amp; buyers
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-indigo-700 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('expenses')}
          className="min-h-[72px] p-4 bg-gradient-to-br from-rose-50/90 to-white border border-rose-200/90 hover:border-rose-400 rounded-2xl flex items-center justify-between gap-3 text-left transition-all cursor-pointer shadow-xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#BE123C] to-[#F43F5E] text-white flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">Expenses Register</p>
              <p className="text-xs text-slate-600 font-mono-num truncate">
                Total {formatINR(metrics.totalExpenses)}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-rose-700 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('guide')}
          className="min-h-[72px] p-4 bg-gradient-to-br from-amber-50/90 to-white border border-amber-200/90 hover:border-amber-400 rounded-2xl flex items-center justify-between gap-3 text-left transition-all cursor-pointer shadow-xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#EA580C] to-[#D97706] text-white flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">User Guide &amp; Flow</p>
              <p className="text-xs text-slate-600 truncate">Process flow chart &amp; PDF</p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-[#C2410C] shrink-0" />
        </button>
      </section>
    </div>
  );
};
