import React, { useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Package,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Users,
} from 'lucide-react';

export type DatePreset = 'all' | 'today' | '7d' | '30d' | 'month' | 'custom';

export function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getDatePresetRange(preset: Exclude<DatePreset, 'custom'>): {
  from: string;
  to: string;
} {
  const today = new Date();
  const to = toLocalIsoDate(today);
  if (preset === 'all') return { from: '', to: '' };
  if (preset === 'today') return { from: to, to };
  if (preset === '7d') {
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6);
    return { from: toLocalIsoDate(start), to };
  }
  if (preset === '30d') {
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
    return { from: toLocalIsoDate(start), to };
  }
  const start = new Date(today.getFullYear(), today.getMonth(), 1);
  return { from: toLocalIsoDate(start), to };
}

export function isDateWithinRange(
  dateStr: string,
  fromDate: string,
  toDate: string
): boolean {
  const d = (dateStr || '').slice(0, 10);
  if (!d) return !fromDate && !toDate;
  if (fromDate && d < fromDate) return false;
  if (toDate && d > toDate) return false;
  return true;
}

export interface PartyOption {
  value: string;
  label: string;
}

export type FilterAccent = 'copper' | 'blue' | 'emerald' | 'amber' | 'rose' | 'teal' | 'indigo';

const ACCENT_MAP: Record<
  FilterAccent,
  {
    iconBg: string;
    activePreset: string;
    activeText: string;
    ring: string;
    border: string;
  }
> = {
  copper: {
    iconBg: 'bg-orange-100 text-orange-700',
    activePreset: 'bg-gradient-to-r from-[#C2410C] to-[#EA580C] text-white shadow-xs',
    activeText: 'text-orange-700',
    ring: 'focus:border-orange-600 focus:ring-2 focus:ring-orange-500/15',
    border: 'border-orange-200/80',
  },
  blue: {
    iconBg: 'bg-blue-100 text-blue-700',
    activePreset: 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-xs',
    activeText: 'text-blue-700',
    ring: 'focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15',
    border: 'border-blue-200/80',
  },
  emerald: {
    iconBg: 'bg-emerald-100 text-emerald-700',
    activePreset: 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-xs',
    activeText: 'text-emerald-700',
    ring: 'focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/15',
    border: 'border-emerald-200/80',
  },
  amber: {
    iconBg: 'bg-amber-100 text-amber-800',
    activePreset: 'bg-gradient-to-r from-amber-600 to-orange-600 text-white shadow-xs',
    activeText: 'text-amber-800',
    ring: 'focus:border-amber-600 focus:ring-2 focus:ring-amber-500/15',
    border: 'border-amber-200/80',
  },
  rose: {
    iconBg: 'bg-rose-100 text-rose-700',
    activePreset: 'bg-gradient-to-r from-rose-600 to-pink-600 text-white shadow-xs',
    activeText: 'text-rose-700',
    ring: 'focus:border-rose-600 focus:ring-2 focus:ring-rose-500/15',
    border: 'border-rose-200/80',
  },
  teal: {
    iconBg: 'bg-teal-100 text-teal-700',
    activePreset: 'bg-gradient-to-r from-teal-600 to-cyan-600 text-white shadow-xs',
    activeText: 'text-teal-700',
    ring: 'focus:border-teal-600 focus:ring-2 focus:ring-teal-500/15',
    border: 'border-teal-200/80',
  },
  indigo: {
    iconBg: 'bg-indigo-100 text-indigo-700',
    activePreset: 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs',
    activeText: 'text-indigo-700',
    ring: 'focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/15',
    border: 'border-indigo-200/80',
  },
};

export interface LedgerFilterBarProps {
  title?: string;
  accent?: FilterAccent;
  // Date range
  datePreset: DatePreset;
  fromDate: string;
  toDate: string;
  onSelectDatePreset: (preset: Exclude<DatePreset, 'custom'>) => void;
  onFromDateChange: (val: string) => void;
  onToDateChange: (val: string) => void;
  // Optional Party select
  partyLabel?: string;
  partyAllLabel?: string;
  partyOptions?: PartyOption[];
  selectedParty?: string;
  onPartyChange?: (val: string) => void;
  // Optional Item Type select
  itemLabel?: string;
  itemAllLabel?: string;
  itemOptions?: string[];
  selectedItem?: string;
  onItemChange?: (val: string) => void;
  // Optional search + right slot (e.g., status segmented control)
  search?: string;
  searchPlaceholder?: string;
  onSearchChange?: (val: string) => void;
  statusSlot?: React.ReactNode;
  // Active state & summary
  hasActiveFilters: boolean;
  onReset: () => void;
  summaryText?: string;
  hintText?: string;
}

const PRESETS: Array<{ id: Exclude<DatePreset, 'custom'>; label: string }> = [
  { id: 'all', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
  { id: 'month', label: 'This Month' },
];

export const LedgerFilterBar: React.FC<LedgerFilterBarProps> = ({
  title = 'Filters',
  accent = 'copper',
  datePreset,
  fromDate,
  toDate,
  onSelectDatePreset,
  onFromDateChange,
  onToDateChange,
  partyLabel = 'Party',
  partyAllLabel = 'All Parties',
  partyOptions,
  selectedParty = 'ALL',
  onPartyChange,
  itemLabel = 'Item Type',
  itemAllLabel = 'All Item Types',
  itemOptions,
  selectedItem = 'ALL',
  onItemChange,
  search,
  searchPlaceholder = 'Search...',
  onSearchChange,
  statusSlot,
  hasActiveFilters,
  onReset,
  summaryText,
  hintText,
}) => {
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const showParty = Boolean(partyOptions && onPartyChange);
  const showItem = Boolean(itemOptions && onItemChange);
  const theme = ACCENT_MAP[accent];

  const drawerActiveCount =
    (fromDate || toDate || datePreset !== 'all' ? 1 : 0) +
    (showParty && selectedParty !== 'ALL' ? 1 : 0) +
    (showItem && selectedItem !== 'ALL' ? 1 : 0);

  const gridColsClass =
    showParty && showItem
      ? 'grid-cols-2 lg:grid-cols-4'
      : showParty || showItem
      ? 'grid-cols-2 sm:grid-cols-3'
      : 'grid-cols-2';

  return (
    <section
      aria-label={title}
      className={`bg-white border ${theme.border} rounded-2xl p-3.5 sm:p-5 flex flex-col gap-3 sm:gap-3.5 shadow-xs`}
    >
      {/* Mobile-only compact header when no search box is present */}
      {!onSearchChange && (
        <div className="flex sm:hidden items-center justify-between gap-2 order-1">
          <div className="flex items-center gap-2 min-w-0">
            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${theme.iconBg}`}>
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 truncate">{title}</h2>
            {drawerActiveCount > 0 && (
              <span className={`text-xs font-bold font-mono-num ${theme.activeText}`}>
                ({drawerActiveCount})
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onReset}
                className="min-h-[40px] px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                aria-label="Reset filters"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileExpanded((prev) => !prev)}
              aria-expanded={mobileExpanded}
              className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                mobileExpanded || drawerActiveCount > 0
                  ? `${theme.border} bg-slate-50 text-slate-900`
                  : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              <span>{mobileExpanded ? 'Hide' : 'Filter'}</span>
              {mobileExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>
      )}

      {/* Search + Mobile Filter Toggle + Status Segmented Control (Top on mobile, bottom on desktop) */}
      {(onSearchChange || statusSlot) && (
        <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 sm:pt-1 order-1 sm:order-3">
          {onSearchChange && (
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={search || ''}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder={searchPlaceholder}
                  className={`w-full min-h-[44px] pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:bg-white transition-colors ${theme.ring}`}
                />
              </div>
              <button
                type="button"
                onClick={() => setMobileExpanded((prev) => !prev)}
                aria-expanded={mobileExpanded}
                className={`sm:hidden min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                  mobileExpanded || drawerActiveCount > 0
                    ? `${theme.border} ${theme.iconBg}`
                    : 'border-slate-300 bg-slate-50 text-slate-700'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4 shrink-0" />
                <span>Filters{drawerActiveCount > 0 ? ` (${drawerActiveCount})` : ''}</span>
                {mobileExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                )}
              </button>
            </div>
          )}
          {statusSlot && (
            <div className="overflow-x-auto no-scrollbar max-w-full sm:overflow-visible">
              {statusSlot}
            </div>
          )}
        </div>
      )}

      {/* Title + Quick Date Presets + Reset (Collapsible on mobile, always visible on sm+) */}
      <div
        className={`${
          mobileExpanded ? 'flex' : 'hidden'
        } sm:flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 order-2 sm:order-1 pt-2 sm:pt-0 border-t border-slate-100 sm:border-t-0`}
      >
        <div className="hidden sm:flex items-center gap-2.5">
          <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${theme.iconBg}`}>
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </div>
          <h2 className="text-sm font-bold text-slate-900">{title}</h2>
          {hasActiveFilters && (
            <span className={`text-xs font-semibold ${theme.activeText}`}>· Active</span>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0 sm:flex-wrap sm:overflow-visible">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectDatePreset(preset.id)}
              className={`min-h-[36px] sm:min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                datePreset === preset.id
                  ? theme.activePreset
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
              }`}
            >
              {preset.label}
            </button>
          ))}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onReset}
              className="min-h-[36px] sm:min-h-[34px] px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Controls: From Date, To Date, Party, Item Type */}
      <div
        className={`${
          mobileExpanded ? 'grid' : 'hidden'
        } sm:grid ${gridColsClass} gap-2.5 sm:gap-3 order-3 sm:order-2`}
      >
        <div>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span>From Date</span>
          </label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => onFromDateChange(e.target.value)}
            className={`w-full min-h-[44px] px-2.5 sm:px-3 py-2 text-sm font-mono-num bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:bg-white transition-colors ${theme.ring}`}
          />
        </div>

        <div>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span>To Date</span>
          </label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => onToDateChange(e.target.value)}
            className={`w-full min-h-[44px] px-2.5 sm:px-3 py-2 text-sm font-mono-num bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:bg-white transition-colors ${theme.ring}`}
          />
        </div>

        {showParty && partyOptions && onPartyChange && (
          <div className="col-span-2 sm:col-span-1">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-1.5">
              <Users className="w-3.5 h-3.5 text-slate-400" />
              <span>{partyLabel}</span>
            </label>
            <select
              value={selectedParty}
              onChange={(e) => onPartyChange(e.target.value)}
              className={`w-full min-h-[44px] px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:bg-white transition-colors ${theme.ring}`}
            >
              <option value="ALL">
                {partyAllLabel} ({partyOptions.length})
              </option>
              {partyOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {showItem && itemOptions && onItemChange && (
          <div className="col-span-2 sm:col-span-1">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-1.5">
              <Package className="w-3.5 h-3.5 text-slate-400" />
              <span>{itemLabel}</span>
            </label>
            <select
              value={selectedItem}
              onChange={(e) => onItemChange(e.target.value)}
              className={`w-full min-h-[44px] px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:bg-white transition-colors ${theme.ring}`}
            >
              <option value="ALL">
                {itemAllLabel} ({itemOptions.length})
              </option>
              {itemOptions.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Optional Active Summary Row */}
      {(summaryText || hintText) && hasActiveFilters && (
        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 order-4">
          {summaryText && <p className="font-mono-num font-medium">{summaryText}</p>}
          {hintText && <p className="text-slate-500">{hintText}</p>}
        </div>
      )}
    </section>
  );
};
