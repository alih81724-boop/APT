import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Database,
  Download,
  FileBarChart2,
  Flame,
  IndianRupee,
  LayoutDashboard,
  Lock,
  MapPin,
  Package,
  Receipt,
  Scale,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Truck,
  Users,
} from 'lucide-react';
import { SHEET_HEADERS } from '../data/seedData';
import { AllSheetData, NavTab, SheetName, StockBatchRecord } from '../types';
import { formatDisplayDate, formatINR, formatKg, round2 } from '../utils/formatters';
import {
  getStageRecordCount,
  WORKFLOW_STEPS,
  WorkflowPhase,
  WorkflowStepMeta,
} from '../utils/workflow';

interface UserGuideScreenProps {
  data: AllSheetData;
  autoRedirectEnabled: boolean;
  onToggleAutoRedirect: (enabled: boolean) => void;
  onNavigate: (tab: NavTab) => void;
  onDownloadUserGuide: () => void;
}

type PhaseFilter = 'all' | WorkflowPhase;

const PHASE_FILTERS: Array<{ id: PhaseFilter; label: string }> = [
  { id: 'all', label: 'Full Process (11 Steps)' },
  { id: 'Inbound & Inventory', label: 'Inbound & Stock' },
  { id: 'Processing & Dispatch', label: 'Recovery & Sales' },
  { id: 'Accounts & Payroll', label: 'Accounts & Salary' },
  { id: 'Review & Admin', label: 'Reports & Dashboard' },
];

const TAB_ICON_MAP: Record<NavTab, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  stock: Package,
  gate: Truck,
  purchases: ShoppingCart,
  sales: IndianRupee,
  payments: ShieldCheck,
  recovery: Flame,
  parties: Users,
  payroll: Briefcase,
  expenses: Receipt,
  reports: FileBarChart2,
  guide: BookOpen,
  settings: Settings,
};

const PHASE_ACCENT: Record<
  WorkflowPhase,
  {
    nodeRing: string;
    numBg: string;
    labelText: string;
    arrowStroke: string;
  }
> = {
  'Inbound & Inventory': {
    nodeRing: 'border-sky-200 hover:border-sky-400',
    numBg: 'bg-sky-700 text-white',
    labelText: 'text-sky-800',
    arrowStroke: '#0284C7',
  },
  'Processing & Dispatch': {
    nodeRing: 'border-amber-200 hover:border-amber-400',
    numBg: 'bg-amber-600 text-white',
    labelText: 'text-amber-800',
    arrowStroke: '#D97706',
  },
  'Accounts & Payroll': {
    nodeRing: 'border-indigo-200 hover:border-indigo-400',
    numBg: 'bg-indigo-700 text-white',
    labelText: 'text-indigo-800',
    arrowStroke: '#4F46E5',
  },
  'Review & Admin': {
    nodeRing: 'border-emerald-200 hover:border-emerald-400',
    numBg: 'bg-emerald-700 text-white',
    labelText: 'text-emerald-800',
    arrowStroke: '#059669',
  },
};

const AUTO_SYNC_LINKS = [
  {
    from: '01. Gate In (Kanta Scale)',
    to: 'Available_Stock + Purchases',
    rule: 'Net Kanta Scale kg creates a tracked Rack/Box Batch ID and carries forward to pre-fill Purchases with zero double-counting.',
  },
  {
    from: '02. Scrap Purchase',
    to: 'Available_Stock + Parties',
    rule: 'Links Gate In pass (updating existing batch rate/kg) or creates a new Batch ID, and adds unpaid balance to Supplier Payable.',
  },
  {
    from: '04. Copper Recovery',
    to: 'Available_Stock + Sales',
    rule: 'Deducts input scrap kg from the linked source Batch ID, adds Pure Copper into Vault Rack 1, and carries it forward to Sales.',
  },
  {
    from: '05. Batch-Locked Sale',
    to: 'Available_Stock + Gate Out',
    rule: 'Deducts exact kg from the selected Batch ID, updates Buyer Receivable, and pre-fills Gate Out Expected Weight for mismatch checks.',
  },
  {
    from: '08. Staff Salary Payout',
    to: 'Employees + Expenses',
    rule: 'Auto-adjusts Worker Advance Khata and syncs disbursement under Staff Salary with anti-duplicate protection.',
  },
];

interface RackZoneDef {
  id: string;
  title: string;
  subtitle: string;
  zoneLabel: string;
  headerClass: string;
  borderClass: string;
  accentText: string;
  barClass: string;
  boxes: Array<{ location: string; shortCode: string; hint: string }>;
}

const WAREHOUSE_RACK_ZONES: RackZoneDef[] = [
  {
    id: 'rack-a',
    title: 'Rack A — Raw Incoming Scrap',
    subtitle: 'Primary unloading bay after Gate In Kanta',
    zoneLabel: 'ZONE 01 · INBOUND',
    headerClass: 'bg-sky-800 text-white',
    borderClass: 'border-sky-200',
    accentText: 'text-sky-800',
    barClass: 'bg-sky-600',
    boxes: [
      { location: 'Rack A - Box 01', shortCode: 'Box 01', hint: 'Copper Wire Scrap' },
      { location: 'Rack A - Box 02', shortCode: 'Box 02', hint: 'Armature / Motor Scrap' },
      { location: 'Rack A - Box 03', shortCode: 'Box 03', hint: 'Burnt Copper / Cable' },
      { location: 'Rack A - Box 04', shortCode: 'Box 04', hint: 'Mixed Incoming Lots' },
    ],
  },
  {
    id: 'rack-b',
    title: 'Rack B — Graded & Ready Scrap',
    subtitle: 'Sorted batches queued for Furnace Recovery',
    zoneLabel: 'ZONE 02 · PRE-FURNACE',
    headerClass: 'bg-[#B45309] text-white',
    borderClass: 'border-amber-200',
    accentText: 'text-[#B45309]',
    barClass: 'bg-amber-600',
    boxes: [
      { location: 'Rack B - Box 01', shortCode: 'Box 01', hint: 'High-Yield Wire Grade' },
      { location: 'Rack B - Box 02', shortCode: 'Box 02', hint: 'Stripped / Peeled Lots' },
      { location: 'Rack B - Box 03', shortCode: 'Box 03', hint: 'Brass / Heavy Scrap' },
      { location: 'Rack B - Box 04', shortCode: 'Box 04', hint: 'Furnace Staging Bin' },
    ],
  },
  {
    id: 'vault-1',
    title: 'Vault Rack 1 — Pure Copper',
    subtitle: 'High-security locked storage ready for Sales',
    zoneLabel: 'ZONE 03 · SECURED VAULT',
    headerClass: 'bg-emerald-800 text-white',
    borderClass: 'border-emerald-200',
    accentText: 'text-emerald-800',
    barClass: 'bg-emerald-600',
    boxes: [
      { location: 'Vault Rack 1 - Box 01', shortCode: 'Box 01', hint: 'Recovered Pure Copper' },
      { location: 'Vault Rack 1 - Box 02', shortCode: 'Box 02', hint: 'Bright Bare Copper' },
      { location: 'Vault Rack 1 - Box 03', shortCode: 'Box 03', hint: 'Packed Dispatch Bundles' },
      { location: 'Vault Rack 1 - Box 04', shortCode: 'Box 04', hint: 'Sealed High-Grade Reserve' },
    ],
  },
];

const STANDARD_LOCATIONS_SET = new Set(
  WAREHOUSE_RACK_ZONES.flatMap((z) => z.boxes.map((b) => b.location.toLowerCase()))
);

const SHEET_TABS_ORDER: SheetName[] = [
  'Gate_Log',
  'Purchases',
  'Available_Stock',
  'Recovery',
  'Sales',
  'Payments',
  'Parties',
  'Employees',
  'Salary_Ledger',
  'Expenses',
  'Settings',
];

export const UserGuideScreen: React.FC<UserGuideScreenProps> = ({
  data,
  autoRedirectEnabled,
  onToggleAutoRedirect,
  onNavigate,
  onDownloadUserGuide,
}) => {
  const [phaseFilter, setPhaseFilter] = useState<PhaseFilter>('all');
  const [selectedTab, setSelectedTab] = useState<NavTab>('gate');
  const [selectedBoxLocation, setSelectedBoxLocation] = useState<string>('Rack A - Box 01');

  const visibleSteps = useMemo(() => {
    if (phaseFilter === 'all') return WORKFLOW_STEPS;
    return WORKFLOW_STEPS.filter((s) => s.phase === phaseFilter);
  }, [phaseFilter]);

  const selectedStep: WorkflowStepMeta = useMemo(() => {
    const found = visibleSteps.find((s) => s.tab === selectedTab);
    return found || visibleSteps[0] || WORKFLOW_STEPS[0];
  }, [visibleSteps, selectedTab]);

  // Split visible steps into rows of 4 for clean horizontal desktop flowchart layout
  const desktopRows = useMemo(() => {
    const rows: WorkflowStepMeta[][] = [];
    for (let i = 0; i < visibleSteps.length; i += 4) {
      rows.push(visibleSteps.slice(i, i + 4));
    }
    return rows;
  }, [visibleSteps]);

  // Group live Available_Stock batches by Rack/Box location for the Warehouse Floorplan Diagram
  const warehouseSummary = useMemo(() => {
    const byLocation = new Map<string, StockBatchRecord[]>();
    const customLocations = new Map<string, string>();
    let totalActiveKg = 0;
    let totalActiveValue = 0;
    let totalActiveBatches = 0;

    for (const batch of data.stockBatches) {
      if (batch.remainingKg <= 0.01) continue;
      const loc = batch.rackBox?.trim() || 'Unassigned Yard';
      const key = loc.toLowerCase();
      const list = byLocation.get(key) || [];
      list.push(batch);
      byLocation.set(key, list);
      if (!STANDARD_LOCATIONS_SET.has(key) && !customLocations.has(key)) {
        customLocations.set(key, loc);
      }
      totalActiveKg += batch.remainingKg;
      totalActiveValue += batch.stockValue;
      totalActiveBatches += 1;
    }

    let maxBoxKg = 100;
    byLocation.forEach((batches) => {
      const sum = batches.reduce((s, b) => s + b.remainingKg, 0);
      if (sum > maxBoxKg) maxBoxKg = sum;
    });

    return {
      byLocation,
      customLocations: Array.from(customLocations.values()).sort((a, b) => a.localeCompare(b)),
      totalActiveKg: round2(totalActiveKg),
      totalActiveValue: round2(totalActiveValue),
      totalActiveBatches,
      maxBoxKg,
    };
  }, [data.stockBatches]);

  const selectedBoxBatches = useMemo(() => {
    return warehouseSummary.byLocation.get(selectedBoxLocation.toLowerCase()) || [];
  }, [warehouseSummary, selectedBoxLocation]);

  const selectedBoxKg = useMemo(
    () => round2(selectedBoxBatches.reduce((s, b) => s + b.remainingKg, 0)),
    [selectedBoxBatches]
  );

  const selectedBoxValue = useMemo(
    () => round2(selectedBoxBatches.reduce((s, b) => s + b.stockValue, 0)),
    [selectedBoxBatches]
  );

  const SelectedIcon = TAB_ICON_MAP[selectedStep.tab];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="rounded-2xl bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#0B1120] text-white p-5 sm:p-7 border border-slate-800">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-amber-300 tracking-wide">
              Operations Manual · End-to-End Process Flow Chart
            </p>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              APT User Guide &amp; Workflow Blueprint
            </h1>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              Follow the 11-step copper trading pipeline from Weighbridge Gate In to Daily Closing Reports.
              Click any block in the flowchart below to inspect its rules or open that page directly.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onDownloadUserGuide}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#D97706] hover:from-[#C2410C] hover:to-[#B45309] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-all shadow-sm"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Download User Guide PDF</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('gate')}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/16 border border-slate-600/80 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
            >
              <span>Start Step 01</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </div>
      </section>

      {/* Interactive Process Flow Chart Diagram */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              End-to-End Business Process Flow Chart
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tap any stage node to inspect inputs, auto-sync triggers, and jump straight to that screen.
            </p>
          </div>

          {/* Interactive Phase Filter */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto no-scrollbar max-w-full">
            {PHASE_FILTERS.map((pf) => (
              <button
                key={pf.id}
                type="button"
                onClick={() => setPhaseFilter(pf.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  phaseFilter === pf.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {pf.label}
              </button>
            ))}
          </div>
        </div>

        {/* Visual Phase Legend (clean unboxed text with color swatches — zero pills) */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-2.5 h-2.5 rounded-xs bg-sky-700 inline-block" aria-hidden="true" />
            Inbound &amp; Inventory
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 inline-block" aria-hidden="true" />
            Processing &amp; Dispatch
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-2.5 h-2.5 rounded-xs bg-indigo-700 inline-block" aria-hidden="true" />
            Accounts &amp; Payroll
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-700 inline-block" aria-hidden="true" />
            Review &amp; Dashboard
          </span>
        </div>

        {/* DESKTOP VISUAL FLOWCHART DIAGRAM (Connected Multi-Row Flow with SVG Arrows) */}
        <div className="hidden lg:block space-y-2 pt-1" role="region" aria-label="Process Flow Chart Diagram">
          {desktopRows.map((row, rowIndex) => {
            const hasNextRow = rowIndex < desktopRows.length - 1;
            return (
              <div key={rowIndex} className="space-y-2">
                <div className="flex items-stretch gap-2">
                  {row.map((step, colIndex) => {
                    const Icon = TAB_ICON_MAP[step.tab];
                    const accent = PHASE_ACCENT[step.phase];
                    const isSelected = selectedStep.tab === step.tab;
                    const countText = getStageRecordCount(step.tab, data);
                    const hasRightArrow = colIndex < row.length - 1;

                    return (
                      <React.Fragment key={step.tab}>
                        <button
                          type="button"
                          onClick={() => setSelectedTab(step.tab)}
                          className={`flex-1 min-w-0 text-left p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                            isSelected
                              ? 'bg-slate-900 border-slate-900 text-white shadow-md'
                              : `bg-slate-50/70 ${accent.nodeRing} text-slate-900`
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`w-7 h-7 rounded-lg text-xs font-extrabold font-mono-num flex items-center justify-center shrink-0 ${
                                isSelected ? 'bg-amber-500 text-slate-950' : accent.numBg
                              }`}
                            >
                              {String(step.stepNumber).padStart(2, '0')}
                            </span>
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                isSelected ? 'text-amber-300' : accent.labelText
                              }`}
                            />
                          </div>

                          <div className="min-w-0">
                            <p
                              className={`text-sm font-bold leading-snug ${
                                isSelected ? 'text-white' : 'text-slate-900'
                              }`}
                            >
                              {step.shortTitle}
                            </p>
                            <p
                              className={`text-xs mt-1 leading-relaxed line-clamp-2 ${
                                isSelected ? 'text-slate-300' : 'text-slate-600'
                              }`}
                            >
                              {step.roleSummary}
                            </p>
                          </div>

                          <div
                            className={`pt-2 border-t text-[11px] font-mono-num flex items-center justify-between gap-2 ${
                              isSelected
                                ? 'border-slate-700 text-slate-300'
                                : 'border-slate-200/80 text-slate-500'
                            }`}
                          >
                            <span className="truncate">{step.sheetTab}</span>
                            <span className="shrink-0 font-semibold">{countText}</span>
                          </div>
                        </button>

                        {hasRightArrow && (
                          <div
                            className="flex items-center justify-center w-7 shrink-0"
                            aria-hidden="true"
                          >
                            <svg
                              width="28"
                              height="20"
                              viewBox="0 0 28 20"
                              fill="none"
                              className="overflow-visible"
                            >
                              <line
                                x1="0"
                                y1="10"
                                x2="21"
                                y2="10"
                                stroke={accent.arrowStroke}
                                strokeWidth="2"
                                strokeLinecap="round"
                              />
                              <polyline
                                points="16,4 23,10 16,16"
                                fill="none"
                                stroke={accent.arrowStroke}
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}

                  {/* Fill empty trailing slots so final row stays aligned to 4-column grid */}
                  {row.length < 4 &&
                    Array.from({ length: 4 - row.length }).map((_, idx) => (
                      <React.Fragment key={`pad-${idx}`}>
                        <div className="w-7 shrink-0" aria-hidden="true" />
                        <div className="flex-1 min-w-0" aria-hidden="true" />
                      </React.Fragment>
                    ))}
                </div>

                {/* Row-to-Row Flow Connector SVG */}
                {hasNextRow && (
                  <div className="w-full h-9 relative" aria-hidden="true">
                    <svg
                      viewBox="0 0 1000 36"
                      preserveAspectRatio="none"
                      className="w-full h-full"
                    >
                      <path
                        d="M 885 0 L 885 16 Q 885 20 881 20 L 122 20 Q 118 20 118 24 L 118 33"
                        fill="none"
                        stroke="#94A3B8"
                        strokeWidth="2"
                        strokeDasharray="6 4"
                      />
                      <polyline
                        points="111,27 118,34 125,27"
                        fill="none"
                        stroke="#475569"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* MOBILE / TABLET VERTICAL FLOWCHART TIMELINE */}
        <div className="lg:hidden space-y-1.5" role="region" aria-label="Process Flow Chart Steps">
          {visibleSteps.map((step, index) => {
            const Icon = TAB_ICON_MAP[step.tab];
            const accent = PHASE_ACCENT[step.phase];
            const isSelected = selectedStep.tab === step.tab;
            const countText = getStageRecordCount(step.tab, data);
            const isLast = index === visibleSteps.length - 1;

            return (
              <div key={step.tab} className="flex flex-col items-center">
                <button
                  type="button"
                  onClick={() => setSelectedTab(step.tab)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                      : `bg-slate-50/70 ${accent.nodeRing} text-slate-900`
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`w-8 h-8 rounded-lg text-xs font-extrabold font-mono-num flex items-center justify-center shrink-0 ${
                        isSelected ? 'bg-amber-500 text-slate-950' : accent.numBg
                      }`}
                    >
                      {String(step.stepNumber).padStart(2, '0')}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold leading-snug truncate">{step.title}</p>
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isSelected ? 'text-amber-300' : accent.labelText
                          }`}
                        />
                      </div>
                      <p
                        className={`text-xs mt-1 leading-relaxed ${
                          isSelected ? 'text-slate-300' : 'text-slate-600'
                        }`}
                      >
                        {step.roleSummary}
                      </p>
                      <div
                        className={`mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num ${
                          isSelected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        <span>{step.phase}</span>
                        <span aria-hidden="true">·</span>
                        <span>{step.sheetTab}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold">{countText}</span>
                      </div>
                    </div>
                  </div>
                </button>

                {!isLast && (
                  <div className="py-1 text-slate-400" aria-hidden="true">
                    <ArrowDown className="w-4 h-4" />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Selected Stage Inspector Bar */}
        <div className="pt-4 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-8 space-y-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-lg bg-slate-900 text-amber-300 font-mono-num text-xs font-extrabold flex items-center justify-center shrink-0">
                {String(selectedStep.stepNumber).padStart(2, '0')}
              </span>
              <SelectedIcon className="w-4 h-4 text-slate-700 shrink-0" />
              <h3 className="text-base font-bold text-slate-900">{selectedStep.title}</h3>
              <span className="text-xs text-slate-500 font-medium">
                · {selectedStep.phase}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
              <div>
                <p className="font-semibold text-slate-500">Key Entries Captured</p>
                <p className="text-slate-800 mt-0.5 leading-relaxed">{selectedStep.keyInputs}</p>
              </div>
              <div>
                <p className="font-semibold text-slate-500">Automatic System Action</p>
                <p className="text-slate-800 mt-0.5 leading-relaxed">{selectedStep.autoEffect}</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-2">
            <button
              type="button"
              onClick={() => onNavigate(selectedStep.tab)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <span>Open {selectedStep.shortTitle}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedTab(selectedStep.nextTab);
              }}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <span>Preview Next: {selectedStep.nextLabel}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        </div>
      </section>

      {/* Interactive Store Warehouse Racks & Boxes Floorplan Diagram */}
      <section
        className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-5"
        aria-label="Store Racks and Boxes Floorplan Diagram"
      >
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <p className="text-xs font-bold text-[#C2410C] tracking-wide">
              LIVE WAREHOUSE STORAGE MAP · ANTI-THEFT BATCH TRACKING
            </p>
            <h2 className="text-lg font-bold text-slate-900 mt-0.5">
              Store Warehouse Racks &amp; Boxes Diagram
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Physical layout from Gate In Weighbridge to Rack A/B Scrap Boxes, Furnace Recovery, Vault Rack 1 Pure Copper, and Gate Out. Tap any Box to inspect its live Batch IDs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="text-right font-mono-num">
              <p className="text-[11px] font-semibold text-slate-500">Live Stored Weight</p>
              <p className="text-sm font-extrabold text-slate-900">
                {formatKg(warehouseSummary.totalActiveKg)} · {warehouseSummary.totalActiveBatches} batches
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Package className="w-3.5 h-3.5 text-amber-300" />
              <span>Open Available Stock</span>
            </button>
          </div>
        </div>

        {/* Physical Yard Material Movement Schematic Strip */}
        <div className="rounded-xl bg-slate-950 text-white p-3.5 sm:p-4">
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-center">
            <div className="flex items-center gap-2.5 p-2.5 rounded-lg bg-slate-900 border border-slate-800">
              <Scale className="w-4 h-4 text-sky-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-sky-300 truncate">1. Gate In Kanta</p>
                <p className="text-[10px] text-slate-400 truncate">Weigh + Photo (G-...)</p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 p-2.5 rounded-lg bg-slate-900 border border-slate-800">
              <Package className="w-4 h-4 text-sky-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-white truncate">2. Rack A &amp; Rack B</p>
                <p className="text-[10px] text-slate-400 truncate">Boxes 01–04 (Scrap)</p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 p-2.5 rounded-lg bg-slate-900 border border-amber-500/40">
              <Flame className="w-4 h-4 text-amber-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-amber-300 truncate">3. Furnace Recovery</p>
                <p className="text-[10px] text-slate-400 truncate">Deduct Scrap → Pure Cu</p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 p-2.5 rounded-lg bg-slate-900 border border-emerald-500/40">
              <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-emerald-300 truncate">4. Vault Rack 1</p>
                <p className="text-[10px] text-slate-400 truncate">Locked Copper (R-...)</p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 p-2.5 rounded-lg bg-slate-900 border border-orange-500/40">
              <Truck className="w-4 h-4 text-orange-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-orange-300 truncate">5. Gate Out Kanta</p>
                <p className="text-[10px] text-slate-400 truncate">Verify Sale Dispatch</p>
              </div>
            </div>
          </div>
        </div>

        {/* 3 Warehouse Rack Cabinets with Interactive Box Compartments */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {WAREHOUSE_RACK_ZONES.map((zone) => {
            const zoneTotalKg = round2(
              zone.boxes.reduce((sum, box) => {
                const batches = warehouseSummary.byLocation.get(box.location.toLowerCase()) || [];
                return sum + batches.reduce((s, b) => s + b.remainingKg, 0);
              }, 0)
            );
            const zoneBatchCount = zone.boxes.reduce((sum, box) => {
              const batches = warehouseSummary.byLocation.get(box.location.toLowerCase()) || [];
              return sum + batches.length;
            }, 0);

            return (
              <div
                key={zone.id}
                className={`rounded-2xl border ${zone.borderClass} bg-slate-50/70 overflow-hidden flex flex-col`}
              >
                {/* Rack Top Header Bar */}
                <div className={`${zone.headerClass} px-4 py-3 flex items-start justify-between gap-2`}>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold tracking-wider opacity-85">
                      {zone.zoneLabel}
                    </p>
                    <h3 className="text-sm font-extrabold leading-snug mt-0.5 truncate">
                      {zone.title}
                    </h3>
                    <p className="text-[11px] opacity-85 truncate">{zone.subtitle}</p>
                  </div>
                  <div className="text-right font-mono-num shrink-0">
                    <p className="text-sm font-extrabold">{formatKg(zoneTotalKg)}</p>
                    <p className="text-[10px] opacity-85">
                      {zoneBatchCount} {zoneBatchCount === 1 ? 'batch' : 'batches'}
                    </p>
                  </div>
                </div>

                {/* 2x2 Physical Box Compartments */}
                <div className="p-3 grid grid-cols-2 gap-2.5 flex-1">
                  {zone.boxes.map((box) => {
                    const batches = warehouseSummary.byLocation.get(box.location.toLowerCase()) || [];
                    const boxKg = round2(batches.reduce((s, b) => s + b.remainingKg, 0));
                    const fillPct =
                      boxKg > 0
                        ? Math.min(100, Math.max(10, Math.round((boxKg / warehouseSummary.maxBoxKg) * 100)))
                        : 0;
                    const isSelected = selectedBoxLocation.toLowerCase() === box.location.toLowerCase();
                    const primaryMat = batches[0]?.material || box.hint;

                    return (
                      <button
                        key={box.location}
                        type="button"
                        onClick={() => setSelectedBoxLocation(box.location)}
                        className={`min-h-[92px] p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                          isSelected
                            ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                            : boxKg > 0
                            ? 'bg-white border-slate-200 hover:border-slate-400 text-slate-900'
                            : 'bg-slate-100/70 border-dashed border-slate-300 hover:border-slate-400 text-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`text-xs font-extrabold font-mono-num ${
                              isSelected ? 'text-amber-300' : zone.accentText
                            }`}
                          >
                            {box.shortCode}
                          </span>
                          <span
                            className={`text-[10px] font-mono-num font-semibold ${
                              isSelected ? 'text-slate-300' : 'text-slate-500'
                            }`}
                          >
                            {batches.length > 0
                              ? `${batches.length} ${batches.length === 1 ? 'lot' : 'lots'}`
                              : 'Empty'}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <p
                            className={`text-sm font-extrabold font-mono-num leading-tight ${
                              isSelected ? 'text-white' : boxKg > 0 ? 'text-slate-900' : 'text-slate-400'
                            }`}
                          >
                            {formatKg(boxKg)}
                          </p>
                          <p
                            className={`text-[11px] truncate mt-0.5 ${
                              isSelected ? 'text-slate-300' : 'text-slate-500'
                            }`}
                          >
                            {primaryMat}
                          </p>
                        </div>

                        <div
                          className={`h-1.5 rounded-full overflow-hidden ${
                            isSelected ? 'bg-slate-700' : 'bg-slate-200/90'
                          }`}
                        >
                          <div
                            className={`h-full rounded-full transition-all ${
                              isSelected ? 'bg-amber-400' : zone.barClass
                            }`}
                            style={{ width: `${fillPct}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Dynamic Shelf for Any Additional Custom Racks / Yard Bins */}
        {warehouseSummary.customLocations.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
            <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#C2410C]" />
              <span>Additional Custom Racks &amp; Yard Bins</span>
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {warehouseSummary.customLocations.map((loc) => {
                const batches = warehouseSummary.byLocation.get(loc.toLowerCase()) || [];
                const locKg = round2(batches.reduce((s, b) => s + b.remainingKg, 0));
                const isSelected = selectedBoxLocation.toLowerCase() === loc.toLowerCase();
                return (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => setSelectedBoxLocation(loc)}
                    className={`min-h-[60px] p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 hover:border-slate-400 text-slate-900'
                    }`}
                  >
                    <p className="text-xs font-bold truncate">{loc}</p>
                    <p
                      className={`text-xs font-mono-num mt-0.5 ${
                        isSelected ? 'text-amber-300' : 'text-slate-600'
                      }`}
                    >
                      {formatKg(locKg)} · {batches.length} {batches.length === 1 ? 'lot' : 'lots'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Selected Box Live Batch Inspector */}
        <div className="pt-4 border-t border-slate-200 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-500">Selected Box Compartment</p>
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#C2410C] shrink-0" />
                <span>{selectedBoxLocation}</span>
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-4 font-mono-num text-xs">
              <div>
                <span className="text-slate-500">Stored Weight: </span>
                <strong className="text-slate-900">{formatKg(selectedBoxKg)}</strong>
              </div>
              <div>
                <span className="text-slate-500">Valuation: </span>
                <strong className="text-[#9A3412]">{formatINR(selectedBoxValue)}</strong>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('stock')}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold font-sans cursor-pointer"
              >
                Manage in Stock →
              </button>
            </div>
          </div>

          {selectedBoxBatches.length === 0 ? (
            <div className="rounded-xl bg-slate-50 border border-dashed border-slate-300 px-4 py-5 text-center text-xs text-slate-500">
              No active stock batches are currently stored in <strong>{selectedBoxLocation}</strong>. Assign this location during Gate In, Purchase, or Recovery to track batches here.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {selectedBoxBatches.map((b) => (
                <div
                  key={`${b.rowNumber}-${b.batchId}`}
                  className="p-3 sm:px-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 text-slate-500 font-mono-num">
                      <span className="font-extrabold text-[#9A3412]">{b.batchId}</span>
                      <span aria-hidden="true">·</span>
                      <span>{b.sourceType}</span>
                      {b.gatePassNo && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Gate {b.gatePassNo}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{formatDisplayDate(b.date)}</span>
                    </div>
                    <p className="text-sm font-bold text-slate-900 mt-0.5">{b.material}</p>
                  </div>
                  <div className="sm:text-right font-mono-num shrink-0">
                    <p className="text-sm font-extrabold text-emerald-800">
                      {formatKg(b.remainingKg)}{' '}
                      <span className="text-xs font-normal text-slate-400">
                        / {formatKg(b.initialKg)}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Value {formatINR(b.stockValue)} @ {formatINR(b.ratePerKg)}/kg
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Batch ID Prefix Coding Key */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs border-t border-slate-100">
            <div>
              <p className="font-mono-num font-bold text-sky-800">G-XXXXXX</p>
              <p className="text-slate-600 mt-0.5">Gate In Kanta weighbridge batch</p>
            </div>
            <div>
              <p className="font-mono-num font-bold text-blue-800">B-XXXXXX</p>
              <p className="text-slate-600 mt-0.5">Scrap Purchase invoice batch</p>
            </div>
            <div>
              <p className="font-mono-num font-bold text-emerald-800">R-XXXXXX</p>
              <p className="text-slate-600 mt-0.5">Furnace Recovery pure Copper</p>
            </div>
            <div>
              <p className="font-mono-num font-bold text-amber-800">OP-XXXXX</p>
              <p className="text-slate-600 mt-0.5">Opening / manual rack audit</p>
            </div>
          </div>
        </div>
      </section>

      {/* Auto-Redirect Setting & Automatic Data Linkages */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Automatic Stock &amp; Ledger Linkages
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                How saving an entry on one screen updates linked sheets automatically.
              </p>
            </div>
            <Database className="w-5 h-5 text-sky-600 shrink-0" />
          </div>

          <div className="divide-y divide-slate-100">
            {AUTO_SYNC_LINKS.map((link) => (
              <div key={link.from} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-900">
                  <span>{link.from}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span className="text-sky-800 font-mono-num">{link.to}</span>
                </div>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{link.rule}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Post-Entry Next Page Redirect Preference */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              After-Entry Next Page Redirect
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Every operational screen in APT now provides an immediate{' '}
              <strong className="text-slate-900">Next Page</strong> redirect option as soon as you save
              an entry, plus a permanent step-by-step workflow navigation bar at the bottom of every page.
            </p>

            <label className="flex items-start gap-3 pt-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoRedirectEnabled}
                onChange={(e) => onToggleAutoRedirect(e.target.checked)}
                className="mt-1 w-4 h-4 accent-[#C2410C] rounded cursor-pointer"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                <strong className="text-slate-900 block">
                  Auto-redirect automatically after saving an entry
                </strong>
                When turned on, APT waits 1.2 seconds after saving an entry and redirects you directly to
                the next page in the flowchart. When off, it displays a quick one-tap redirect prompt so
                you can either move forward or stay to log another entry.
              </span>
            </label>
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            <p className="text-xs font-semibold text-slate-500">Daily Closing Checklist</p>
            <ol className="space-y-1.5 text-xs text-slate-700">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                <span>Log Gate In/Out weights with camera kanta photo for every vehicle.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                <span>Verify every Purchase and Sale is mapped to a Batch ID and Rack/Box.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                <span>Record worker advances, daily expenses, and verified payment proofs.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                <span>Open Reports &amp; Ledger to export the Daily Closing PDF.</span>
              </li>
            </ol>
          </div>
        </div>
      </section>

      {/* 11-Tab Google Sheet Architecture Table */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Connected Google Sheet Structure (11 Live Tabs)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Exact Row 1 headers synced automatically whenever you connect or create your spreadsheet.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Open Sheet Settings</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-4 font-semibold whitespace-nowrap">Sheet Tab</th>
                <th className="py-2.5 px-4 font-semibold whitespace-nowrap text-right">Cols</th>
                <th className="py-2.5 px-4 font-semibold">Row 1 Column Headers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {SHEET_TABS_ORDER.map((sheetName) => {
                const cols = SHEET_HEADERS[sheetName];
                return (
                  <tr key={sheetName} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-bold font-mono-num text-[#9A3412] whitespace-nowrap">
                      {sheetName}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-slate-600 text-right whitespace-nowrap">
                      {cols.length}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 font-mono-num leading-relaxed">
                      {cols.join('  ·  ')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
