import { AllSheetData, NavTab } from '../types';

export type WorkflowPhase =
  | 'Inbound & Inventory'
  | 'Processing & Dispatch'
  | 'Accounts & Payroll'
  | 'Review & Admin';

export interface WorkflowStepMeta {
  stepNumber: number;
  tab: NavTab;
  title: string;
  shortTitle: string;
  phase: WorkflowPhase;
  roleSummary: string;
  keyInputs: string;
  autoEffect: string;
  sheetTab: string;
  prevTab: NavTab;
  nextTab: NavTab;
  nextLabel: string;
  nextReason: string;
  alternateNextTab?: NavTab;
  alternateNextLabel?: string;
}

export interface WorkflowCarryover {
  sourceTab: NavTab;
  sourceLabel: string;
  sourceSummary?: string;
  referenceCode?: string; // Gate Pass No, Batch ID, or Invoice Ref
  saleRowNumber?: number;
  date?: string;
  partyName?: string;
  material?: string;
  weightKg?: number;
  ratePerKg?: number;
  amount?: number;
  batchId?: string;
  rackBox?: string;
  gatePassNo?: string;
  gateDirection?: 'Gate In' | 'Gate Out';
  paymentDirection?: 'Received' | 'Paid';
  linkedType?: 'Purchase' | 'Sale' | 'Expense' | 'Settlement';
  expenseCategory?: string;
  notes?: string;
  alreadySyncedNote?: string;
}

export interface NextStepPromptState {
  id: string;
  sourceTab: NavTab;
  savedTitle: string;
  savedDetail?: string;
  nextTab: NavTab;
  nextLabel: string;
  nextReason: string;
  alternateTab?: NavTab;
  alternateLabel?: string;
  carryover?: WorkflowCarryover;
}

/**
 * Canonical 11-stage daily operational pipeline for Arsh Prime Trading (APT).
 * Used both by the User Guide Process Flow Chart diagram and the post-entry
 * "Redirect to Next Page" workflow controls across every screen.
 */
export const WORKFLOW_STEPS: WorkflowStepMeta[] = [
  {
    stepNumber: 1,
    tab: 'gate',
    title: 'Gate In / Out & Kanta Scale',
    shortTitle: 'Gate In / Out',
    phase: 'Inbound & Inventory',
    roleSummary: 'Capture vehicle weighbridge photo, net scale weight, and gate pass ID for arriving scrap or outgoing copper.',
    keyInputs: 'Direction, Vehicle No, Party, Material, Gross/Tare kg, Camera Photo',
    autoEffect: 'Optionally creates a tracked Rack/Box batch directly inside Available_Stock.',
    sheetTab: 'Gate_Log',
    prevTab: 'dashboard',
    nextTab: 'purchases',
    nextLabel: 'Purchases',
    nextReason: 'Record supplier invoice, rate per kg, and payment proof for the weighed material.',
    alternateNextTab: 'payments',
    alternateNextLabel: 'Payments & Proofs',
  },
  {
    stepNumber: 2,
    tab: 'purchases',
    title: 'Scrap Purchases',
    shortTitle: 'Purchases',
    phase: 'Inbound & Inventory',
    roleSummary: 'Log supplier scrap bills with rate/kg, Rack/Box assignment, and verified cash or UPI/bank proof.',
    keyInputs: 'Supplier, Material, Weight (kg), Rate/kg, Rack/Box, Paid Amount & Proof',
    autoEffect: 'Auto-creates a unique Batch ID in Available_Stock and updates supplier payables.',
    sheetTab: 'Purchases',
    prevTab: 'gate',
    nextTab: 'stock',
    nextLabel: 'Available Stock',
    nextReason: 'Verify the newly added Rack/Box batch weight and running stock valuation.',
    alternateNextTab: 'recovery',
    alternateNextLabel: 'Recovery',
  },
  {
    stepNumber: 3,
    tab: 'stock',
    title: 'Available Stock (Racks & Boxes)',
    shortTitle: 'Available Stock',
    phase: 'Inbound & Inventory',
    roleSummary: 'Track every kilogram by Batch ID and physical Rack/Box location to eliminate material loss.',
    keyInputs: 'Batch ID, Material, Rack/Box Location, Initial kg, Remaining kg, Rate/kg',
    autoEffect: 'Live balance reconciles automatically on every Purchase, Recovery, and Sale.',
    sheetTab: 'Available_Stock',
    prevTab: 'purchases',
    nextTab: 'recovery',
    nextLabel: 'Copper Recovery',
    nextReason: 'Send raw scrap batches into furnace/stripping recovery to produce pure Copper.',
    alternateNextTab: 'sales',
    alternateNextLabel: 'Sales',
  },
  {
    stepNumber: 4,
    tab: 'recovery',
    title: 'Copper Recovery Batches',
    shortTitle: 'Recovery',
    phase: 'Processing & Dispatch',
    roleSummary: 'Record scrap input vs pure copper output, track yield % against target, and log smelting costs.',
    keyInputs: 'Input Scrap Material, Input kg, Pure Copper Output kg, Recovery Cost',
    autoEffect: 'Deducts input scrap and auto-adds a pure Copper batch into Vault Rack 1.',
    sheetTab: 'Recovery',
    prevTab: 'stock',
    nextTab: 'sales',
    nextLabel: 'Sales',
    nextReason: 'Dispatch refined Copper from a locked Batch ID and share PDF/WhatsApp invoice.',
    alternateNextTab: 'stock',
    alternateNextLabel: 'Available Stock',
  },
  {
    stepNumber: 5,
    tab: 'sales',
    title: 'Batch-Locked Sales',
    shortTitle: 'Sales',
    phase: 'Processing & Dispatch',
    roleSummary: 'Sell copper or scrap strictly against an existing Batch ID so every kg sold is traceable.',
    keyInputs: 'Buyer, Batch ID, Weight (kg), Rate/kg, Received Amount & Proof',
    autoEffect: 'Deducts sold kg from the selected Available_Stock batch and computes receivable due.',
    sheetTab: 'Sales',
    prevTab: 'recovery',
    nextTab: 'gate',
    nextLabel: 'Gate Out Dispatch',
    nextReason: 'Capture outbound weighbridge kanta photo and seal the Gate Out pass.',
    alternateNextTab: 'payments',
    alternateNextLabel: 'Payments & Proofs',
  },
  {
    stepNumber: 6,
    tab: 'payments',
    title: 'Payments & Verified Proofs',
    shortTitle: 'Payments',
    phase: 'Accounts & Payroll',
    roleSummary: 'Record buyer collections and supplier settlements with cash signatures, UPI screenshots, or UTR numbers.',
    keyInputs: 'Received / Paid, Party, Amount, Mode (Cash/UPI/Bank/Cheque), Visual Proof',
    autoEffect: 'Builds an auditable proof vault and updates live cash flow across the ledger.',
    sheetTab: 'Payments',
    prevTab: 'sales',
    nextTab: 'parties',
    nextLabel: 'Parties Khata',
    nextReason: 'Check updated supplier payables, buyer receivables, and credit limit alerts.',
  },
  {
    stepNumber: 7,
    tab: 'parties',
    title: 'Parties & Credit Limits',
    shortTitle: 'Parties',
    phase: 'Accounts & Payroll',
    roleSummary: 'Maintain supplier and buyer directory with live khata balances, phone quick-dial, and credit caps.',
    keyInputs: 'Party Name, Supplier/Buyer/Both, Phone, Address, Credit Limit',
    autoEffect: 'Flags credit breaches and overdue accounts directly on the Dashboard.',
    sheetTab: 'Parties',
    prevTab: 'payments',
    nextTab: 'payroll',
    nextLabel: 'Staff & Salary',
    nextReason: 'Review worker salary structures, overtime, advances, and monthly payouts.',
    alternateNextTab: 'purchases',
    alternateNextLabel: 'Purchases',
  },
  {
    stepNumber: 8,
    tab: 'payroll',
    title: 'Staff & Salary Structure',
    shortTitle: 'Staff & Salary',
    phase: 'Accounts & Payroll',
    roleSummary: 'Define Monthly, Daily Wage, or Per-Kg Piece Rate pay structures, calculate OT/advances, and issue PDF payslips.',
    keyInputs: 'Worker Structure, Present Days / Kg, OT Hours, Advance Deduction, Proof',
    autoEffect: 'Updates worker Advance Khata and optionally auto-syncs payouts into Expenses.',
    sheetTab: 'Employees + Salary_Ledger',
    prevTab: 'parties',
    nextTab: 'expenses',
    nextLabel: 'Expenses',
    nextReason: 'Review transport, fuel, electricity, and synced staff salary overhead.',
  },
  {
    stepNumber: 9,
    tab: 'expenses',
    title: 'Operating Expenses',
    shortTitle: 'Expenses',
    phase: 'Accounts & Payroll',
    roleSummary: 'Log daily plant costs (transport, fuel, electricity, rent, maintenance) with payment proofs.',
    keyInputs: 'Date, Category, Amount, Payment Mode & Proof, Notes',
    autoEffect: 'Deducts from Cash Position and Estimated Net Profit immediately.',
    sheetTab: 'Expenses',
    prevTab: 'payroll',
    nextTab: 'reports',
    nextLabel: 'Reports & Ledger',
    nextReason: 'Audit daily/monthly cash ledger, expense breakdown, and print closing report.',
  },
  {
    stepNumber: 10,
    tab: 'reports',
    title: 'Reports & Daily Ledger',
    shortTitle: 'Reports',
    phase: 'Review & Admin',
    roleSummary: 'Filter date ranges, inspect category charts, and export formal Daily Ledger PDF or CSV statements.',
    keyInputs: 'Date Range (Today / 7d / Month / Custom), Export PDF / CSV / Print',
    autoEffect: 'Consolidates purchases, sales, recovery, and expenses into one audit sheet.',
    sheetTab: 'All Tabs Summary',
    prevTab: 'expenses',
    nextTab: 'dashboard',
    nextLabel: 'Dashboard',
    nextReason: 'Return to the executive overview to verify net profit, stock value, and alerts.',
  },
  {
    stepNumber: 11,
    tab: 'dashboard',
    title: 'Executive Dashboard',
    shortTitle: 'Dashboard',
    phase: 'Review & Admin',
    roleSummary: 'Live command view of Copper Stock valuation, Cash Position, Recovery Yield %, and Business Health alerts.',
    keyInputs: 'Date Filter, Quick Actions, Live Google Sheets Sync',
    autoEffect: 'Aggregates real-time metrics across all 11 Google Sheet tabs.',
    sheetTab: 'Live Computed View',
    prevTab: 'reports',
    nextTab: 'gate',
    nextLabel: 'Gate In / Out',
    nextReason: 'Begin the next daily operational cycle starting from the weighbridge gate.',
    alternateNextTab: 'purchases',
    alternateNextLabel: 'Purchases',
  },
];

const EXTRA_STEP_MAP: Record<'settings' | 'guide', WorkflowStepMeta> = {
  settings: {
    stepNumber: 0,
    tab: 'settings',
    title: 'Settings & Google Sheet Sync',
    shortTitle: 'Settings',
    phase: 'Review & Admin',
    roleSummary: 'Connect your live 11-tab Google Spreadsheet, configure firm details, and set recovery/overdue thresholds.',
    keyInputs: 'Google Account, Spreadsheet Link, Firm Profile, Target Recovery %',
    autoEffect: 'Syncs firm header across all PDF invoices, payslips, and reports.',
    sheetTab: 'Settings',
    prevTab: 'reports',
    nextTab: 'dashboard',
    nextLabel: 'Dashboard',
    nextReason: 'Return to your live operations Dashboard.',
    alternateNextTab: 'guide',
    alternateNextLabel: 'User Guide',
  },
  guide: {
    stepNumber: 0,
    tab: 'guide',
    title: 'User Guide & Process Flow Chart',
    shortTitle: 'User Guide',
    phase: 'Review & Admin',
    roleSummary: 'Visual step-by-step operational diagram, Google Sheet 11-tab guide, and downloadable PDF manual.',
    keyInputs: 'Interactive Flow Chart, Phase Filter, PDF Export',
    autoEffect: 'Click any stage in the diagram to jump directly to that screen.',
    sheetTab: 'Reference Manual',
    prevTab: 'dashboard',
    nextTab: 'gate',
    nextLabel: 'Start Step 1: Gate In',
    nextReason: 'Begin recording your first operational entry at Gate In / Out.',
    alternateNextTab: 'purchases',
    alternateNextLabel: 'Purchases',
  },
};

export function getWorkflowMeta(tab: NavTab): WorkflowStepMeta {
  if (tab === 'settings' || tab === 'guide') {
    return EXTRA_STEP_MAP[tab];
  }
  return WORKFLOW_STEPS.find((s) => s.tab === tab) || WORKFLOW_STEPS[0];
}

export function getStageRecordCount(tab: NavTab, data: AllSheetData): string {
  switch (tab) {
    case 'gate':
      return `${data.gateLogs.length} logs`;
    case 'purchases':
      return `${data.purchases.length} bills`;
    case 'stock': {
      const activeCount = data.stockBatches.filter((b) => b.remainingKg > 0.01).length;
      return `${activeCount} active batches`;
    }
    case 'recovery':
      return `${data.recovery.length} runs`;
    case 'sales':
      return `${data.sales.length} invoices`;
    case 'payments':
      return `${data.payments.length} proofs`;
    case 'parties':
      return `${data.parties.length} parties`;
    case 'payroll':
      return `${data.employees.length} staff · ${data.salaryLedger.length} payouts`;
    case 'expenses':
      return `${data.expenses.length} entries`;
    case 'reports':
      return `${data.purchases.length + data.sales.length + data.expenses.length} ledger rows`;
    case 'dashboard':
      return 'Live KPIs';
    default:
      return '';
  }
}

const AUTO_REDIRECT_STORAGE_KEY = 'apt_auto_redirect_next_page_v1';

export function loadAutoRedirectPreference(): boolean {
  try {
    return localStorage.getItem(AUTO_REDIRECT_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveAutoRedirectPreference(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_REDIRECT_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage quota errors
  }
}
