import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  ShoppingCart,
  IndianRupee,
  Flame,
  Users,
  Receipt,
  Settings,
  RefreshCw,
  Lock,
  Menu,
  FileBarChart2,
  BookOpen,
  ShieldCheck,
  Package,
  Truck,
  Plus,
  X,
  Briefcase,
} from 'lucide-react';
import {
  clearSessionSheetConfig,
  DEFAULT_SETTINGS,
  loadSessionSheetConfig,
  saveSessionSheetConfig,
} from './config';
import {
  clearGoogleAccessToken,
  getGoogleAccessToken,
  googleLogout,
  googleSignIn,
  initGoogleAuth,
} from './services/googleAuth';
import {
  clearAllDataInGoogleSheet,
  createAptSpreadsheet,
  ensureAptSheetStructure,
  extractSpreadsheetId,
} from './services/googleSheetsDirect';
import {
  addSheetRow,
  buildCapitalRow,
  buildEmployeeRow,
  buildExpenseRow,
  buildGateLogRow,
  buildPartyRow,
  buildPaymentRow,
  buildPurchaseRow,
  buildRecoveryRow,
  buildSalaryRow,
  buildSaleRow,
  buildStockBatchRow,
  clearFirebaseLedgerData,
  clearLocalLedgerData,
  deleteSheetRow,
  isAnyLiveSheetConnected,
  isDirectGoogleSheetActive,
  isFirebaseBackendActive,
  loadAllSheetData,
  saveAllSettings,
  updateSheetRow,
} from './services/sheetsApi';
import { generateBatchId } from './services/gatePhotoStore';
import {
  AllSheetData,
  AppSettings,
  CapitalEntryType,
  EmployeeRecord,
  NavTab,
  PartyType,
  PaymentMode,
  SheetConfig,
  StockBatchRecord,
  ToastMessage,
} from './types';
import { clearSessionAuth, isSessionUnlocked, lockSession } from './utils/auth';
import { calculateDashboardMetrics } from './utils/calculations';
import { formatINR, round2 } from './utils/formatters';
import { downloadGoogleSheetsWorkbookReport } from './utils/sheetsWorkbookExport';
import { downloadUserGuidePdf } from './utils/userGuidePdf';
import {
  getWorkflowMeta,
  loadAutoRedirectPreference,
  NextStepPromptState,
  saveAutoRedirectPreference,
  WorkflowCarryover,
} from './utils/workflow';
import { AptLogo } from './components/AptLogo';
import {
  ConfirmSheetActionModal,
  SheetConfirmRequest,
} from './components/ConfirmSheetActionModal';
import { LoginScreen } from './components/LoginScreen';
import { NextStepPrompt } from './components/NextStepPrompt';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ToastContainer } from './components/ToastContainer';
import { WorkflowNavBar } from './components/WorkflowNavBar';
import { DashboardScreen } from './screens/DashboardScreen';
import { StockBatchFormInput, StockScreen } from './screens/StockScreen';
import { GateEntryInput, GateScreen } from './screens/GateScreen';
import { PurchaseFormInput, PurchasesScreen } from './screens/PurchasesScreen';
import { SaleFormInput, SalesScreen } from './screens/SalesScreen';
import { PaymentsScreen, StandalonePaymentInput } from './screens/PaymentsScreen';
import { RecoveryScreen } from './screens/RecoveryScreen';
import { PartiesScreen } from './screens/PartiesScreen';
import {
  EmployeeFormInput,
  PayrollScreen,
  SalaryPayoutFormInput,
} from './screens/PayrollScreen';
import { ExpenseFormInput, ExpensesScreen } from './screens/ExpensesScreen';
import { ReportsScreen } from './screens/ReportsScreen';
import { UserGuideScreen } from './screens/UserGuideScreen';
import { SettingsScreen } from './screens/SettingsScreen';

const INITIAL_DATA: AllSheetData = {
  purchases: [],
  sales: [],
  recovery: [],
  parties: [],
  expenses: [],
  payments: [],
  stockBatches: [],
  gateLogs: [],
  employees: [],
  salaryLedger: [],
  capitalEntries: [],
  settingRows: [],
  settings: DEFAULT_SETTINGS,
};

const SIDEBAR_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  activeClass: string;
  idleIconClass: string;
}> = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    activeClass: 'bg-gradient-to-r from-[#EA580C] to-[#D97706] text-white shadow-md shadow-orange-950/40',
    idleIconClass: 'text-orange-400',
  },
  {
    id: 'stock',
    label: 'Available Stock',
    icon: Package,
    activeClass: 'bg-gradient-to-r from-[#B45309] to-[#EA580C] text-white shadow-md shadow-amber-950/40',
    idleIconClass: 'text-amber-300',
  },
  {
    id: 'gate',
    label: 'Gate In / Out',
    icon: Truck,
    activeClass: 'bg-gradient-to-r from-[#0F766E] to-[#1D4ED8] text-white shadow-md shadow-cyan-950/40',
    idleIconClass: 'text-cyan-400',
  },
  {
    id: 'purchases',
    label: 'Purchases',
    icon: ShoppingCart,
    activeClass: 'bg-gradient-to-r from-[#1D4ED8] to-[#0284C7] text-white shadow-md shadow-blue-950/40',
    idleIconClass: 'text-sky-400',
  },
  {
    id: 'sales',
    label: 'Sales',
    icon: IndianRupee,
    activeClass: 'bg-gradient-to-r from-[#047857] to-[#0D9488] text-white shadow-md shadow-emerald-950/40',
    idleIconClass: 'text-emerald-400',
  },
  {
    id: 'payments',
    label: 'Payments & Proofs',
    icon: ShieldCheck,
    activeClass: 'bg-gradient-to-r from-[#065F46] to-[#0284C7] text-white shadow-md shadow-teal-950/40',
    idleIconClass: 'text-teal-300',
  },
  {
    id: 'recovery',
    label: 'Recovery',
    icon: Flame,
    activeClass: 'bg-gradient-to-r from-[#C2410C] to-[#F59E0B] text-white shadow-md shadow-amber-950/40',
    idleIconClass: 'text-amber-400',
  },
  {
    id: 'parties',
    label: 'Parties',
    icon: Users,
    activeClass: 'bg-gradient-to-r from-[#4338CA] to-[#7C3AED] text-white shadow-md shadow-indigo-950/40',
    idleIconClass: 'text-indigo-400',
  },
  {
    id: 'payroll',
    label: 'Staff & Salary',
    icon: Briefcase,
    activeClass: 'bg-gradient-to-r from-[#312E81] to-[#C2410C] text-white shadow-md shadow-indigo-950/40',
    idleIconClass: 'text-violet-300',
  },
  {
    id: 'expenses',
    label: 'Expenses',
    icon: Receipt,
    activeClass: 'bg-gradient-to-r from-[#BE123C] to-[#E11D48] text-white shadow-md shadow-rose-950/40',
    idleIconClass: 'text-rose-400',
  },
  {
    id: 'reports',
    label: 'Reports & Ledger',
    icon: FileBarChart2,
    activeClass: 'bg-gradient-to-r from-[#0F766E] to-[#0284C7] text-white shadow-md shadow-teal-950/40',
    idleIconClass: 'text-teal-400',
  },
  {
    id: 'guide',
    label: 'User Guide & Flow',
    icon: BookOpen,
    activeClass: 'bg-gradient-to-r from-[#C2410C] to-[#D97706] text-white shadow-md shadow-amber-950/40',
    idleIconClass: 'text-amber-300',
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: Settings,
    activeClass: 'bg-gradient-to-r from-[#334155] to-[#1D4ED8] text-white shadow-md shadow-slate-950/40',
    idleIconClass: 'text-slate-400',
  },
];

export default function App() {
  const [authenticated, setAuthenticated] = useState<boolean>(() => isSessionUnlocked());
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [sheetConfig, setSheetConfig] = useState<SheetConfig>(() => loadSessionSheetConfig());
  const [data, setData] = useState<AllSheetData>(INITIAL_DATA);
  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [pendingQuickAdd, setPendingQuickAdd] = useState<
    'purchase' | 'sale' | 'recovery' | 'expense' | 'payment' | 'salary' | null
  >(null);
  const [pendingSaleBatch, setPendingSaleBatch] = useState<StockBatchRecord | null>(null);
  const [pendingCarryover, setPendingCarryover] = useState<{
    tab: NavTab;
    data: WorkflowCarryover;
  } | null>(null);
  const [mobileMoreOpen, setMobileMoreOpen] = useState<boolean>(false);
  const [mobileQuickAddOpen, setMobileQuickAddOpen] = useState<boolean>(false);
  const latestStockBatchesRef = useRef<StockBatchRecord[]>([]);
  latestStockBatchesRef.current = data.stockBatches;

  // Post-entry Next-Page Redirect workflow state
  const [nextStepPrompt, setNextStepPrompt] = useState<NextStepPromptState | null>(null);
  const [autoRedirectEnabled, setAutoRedirectEnabled] = useState<boolean>(() =>
    loadAutoRedirectPreference()
  );
  const autoRedirectTimerRef = useRef<number | null>(null);
  const promptDismissTimerRef = useRef<number | null>(null);

  // Firebase & Google Workspace Auth state (access token is kept strictly in memory in googleAuth.ts)
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [firebaseConnected, setFirebaseConnected] = useState<boolean>(false);
  const [googleEmail, setGoogleEmail] = useState<string | null>(null);
  const [googleConnected, setGoogleConnected] = useState<boolean>(false);
  const [googleAuthLoading, setGoogleAuthLoading] = useState<boolean>(false);
  const userManuallyLockedRef = useRef<boolean>(false);

  // Explicit confirmation dialog state for all mutating Google Sheets Workspace API calls
  const [sheetConfirmRequest, setSheetConfirmRequest] = useState<SheetConfirmRequest | null>(null);
  const confirmResolverRef = useRef<((accepted: boolean) => void) | null>(null);

  const requestSheetConfirmation = useCallback((req: SheetConfirmRequest): Promise<boolean> => {
    return new Promise((resolve) => {
      confirmResolverRef.current = resolve;
      setSheetConfirmRequest(req);
    });
  }, []);

  const handleConfirmSheetCancel = useCallback(() => {
    setSheetConfirmRequest(null);
    confirmResolverRef.current?.(false);
    confirmResolverRef.current = null;
  }, []);

  const handleConfirmSheetProceed = useCallback(() => {
    setSheetConfirmRequest(null);
    confirmResolverRef.current?.(true);
    confirmResolverRef.current = null;
  }, []);

  const pushToast = useCallback(
    (type: ToastMessage['type'], message: string, detail?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, type, message, detail }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearRedirectTimers = useCallback(() => {
    if (autoRedirectTimerRef.current !== null) {
      window.clearTimeout(autoRedirectTimerRef.current);
      autoRedirectTimerRef.current = null;
    }
    if (promptDismissTimerRef.current !== null) {
      window.clearTimeout(promptDismissTimerRef.current);
      promptDismissTimerRef.current = null;
    }
  }, []);

  const dismissNextStepPrompt = useCallback(() => {
    clearRedirectTimers();
    setNextStepPrompt(null);
  }, [clearRedirectTimers]);

  const handleToggleAutoRedirect = useCallback((enabled: boolean) => {
    setAutoRedirectEnabled(enabled);
    saveAutoRedirectPreference(enabled);
    if (!enabled && autoRedirectTimerRef.current !== null) {
      window.clearTimeout(autoRedirectTimerRef.current);
      autoRedirectTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearRedirectTimers();
  }, [clearRedirectTimers]);

  const deliverCarryoverToTab = useCallback(
    (targetTab: NavTab, carryover?: WorkflowCarryover) => {
      clearRedirectTimers();
      setNextStepPrompt(null);
      setMobileMoreOpen(false);
      setMobileQuickAddOpen(false);

      if (carryover) {
        if (targetTab === 'sales' && carryover.batchId) {
          const matched = latestStockBatchesRef.current.find(
            (b) => b.batchId.trim().toLowerCase() === carryover.batchId!.trim().toLowerCase()
          );
          if (matched) {
            setPendingSaleBatch(matched);
          } else {
            const wt = carryover.weightKg || 0;
            const rate = carryover.ratePerKg || 0;
            setPendingSaleBatch({
              rowNumber: 0,
              batchId: carryover.batchId,
              date: carryover.date || '',
              material: carryover.material || 'Copper',
              rackBox: carryover.rackBox || 'Vault Rack 1 - Box 01',
              initialKg: wt,
              consumedKg: 0,
              remainingKg: wt,
              ratePerKg: rate,
              stockValue: round2(wt * rate),
              sourceType: carryover.sourceTab === 'recovery' ? 'Recovery' : 'Purchase',
              gatePassNo: carryover.gatePassNo || '',
              status: wt > 0 ? 'Available' : 'Depleted',
            });
          }
          setPendingCarryover(null);
        } else {
          setPendingCarryover({ tab: targetTab, data: carryover });
        }
      } else {
        setPendingCarryover(null);
      }

      setActiveTab(targetTab);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [clearRedirectTimers]
  );

  const triggerNextStepPrompt = useCallback(
    (
      sourceTab: NavTab,
      savedTitle: string,
      overrides?: {
        nextTab?: NavTab;
        nextLabel?: string;
        nextReason?: string;
        alternateTab?: NavTab;
        alternateLabel?: string;
        carryover?: WorkflowCarryover;
      }
    ) => {
      clearRedirectTimers();
      const meta = getWorkflowMeta(sourceTab);
      const targetTab = overrides?.nextTab ?? meta.nextTab;
      const prompt: NextStepPromptState = {
        id: `${Date.now()}`,
        sourceTab,
        savedTitle,
        nextTab: targetTab,
        nextLabel: overrides?.nextLabel ?? meta.nextLabel,
        nextReason: overrides?.nextReason ?? meta.nextReason,
        alternateTab: overrides?.alternateTab ?? meta.alternateNextTab,
        alternateLabel: overrides?.alternateLabel ?? meta.alternateNextLabel,
        carryover: overrides?.carryover,
      };
      setNextStepPrompt(prompt);

      if (autoRedirectEnabled) {
        autoRedirectTimerRef.current = window.setTimeout(() => {
          deliverCarryoverToTab(targetTab, overrides?.carryover);
        }, 1400);
      } else {
        promptDismissTimerRef.current = window.setTimeout(() => {
          setNextStepPrompt((prev) => (prev?.id === prompt.id ? null : prev));
        }, 14000);
      }
    },
    [autoRedirectEnabled, clearRedirectTimers, deliverCarryoverToTab]
  );

  // Listen to persistent Firebase Auth state so users stay signed in across reloads
  useEffect(() => {
    const unsubscribe = initGoogleAuth({
      onUserChanged: (user, hasSheetToken) => {
        setAuthReady(true);
        if (user) {
          setGoogleEmail(user.email || user.displayName || null);
          setGoogleConnected(hasSheetToken);
          setFirebaseConnected(Boolean(user.emailVerified));
          // Auto-unlock APT when Firebase remembers the signed-in user (unless manually locked)
          if (!userManuallyLockedRef.current) {
            setAuthenticated(true);
          }
        } else {
          setGoogleEmail(null);
          setGoogleConnected(false);
          setFirebaseConnected(false);
        }
      },
      onAuthSuccess: (user) => {
        setGoogleEmail(user.email || user.displayName || null);
        setGoogleConnected(true);
        setFirebaseConnected(Boolean(user.emailVerified));
      },
      onAuthFailure: () => {
        setGoogleConnected(false);
      },
    });
    return () => unsubscribe();
  }, []);

  const handleAuthExpired = useCallback(() => {
    clearGoogleAccessToken();
    setGoogleConnected(false);
    pushToast(
      'error',
      'Google Sheets session expired',
      'Please click "Sign in with Google" to reconnect your spreadsheet.'
    );
  }, [pushToast]);

  const refreshData = useCallback(
    async (configOverride?: SheetConfig, silent = false) => {
      const cfg = configOverride ?? sheetConfig;
      setLoading(true);
      try {
        const loaded = await loadAllSheetData(cfg);
        setData(loaded);
        if (!silent && isAnyLiveSheetConnected(cfg)) {
          pushToast(
            'info',
            isDirectGoogleSheetActive(cfg)
              ? 'Data synced from Google Sheet'
              : isFirebaseBackendActive()
              ? 'Data synced from Firebase Cloud'
              : 'Data synced'
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load ledger data.';
        if (msg === 'GOOGLE_AUTH_EXPIRED') {
          handleAuthExpired();
        } else {
          pushToast('error', 'Error, try again', msg);
        }
      } finally {
        setLoading(false);
      }
    },
    [sheetConfig, pushToast, handleAuthExpired]
  );

  // Auto-load data once auth readiness is resolved and user has unlocked APT
  useEffect(() => {
    if (authenticated && authReady) {
      refreshData(undefined, true);
    }
  }, [authenticated, authReady, refreshData]);

  const metrics = useMemo(() => calculateDashboardMetrics(data), [data]);

  const existingMaterials = useMemo(() => {
    const set = new Set<string>();
    data.purchases.forEach((p) => p.material && set.add(p.material));
    data.sales.forEach((s) => s.material && set.add(s.material));
    data.recovery.forEach((r) => r.inputMaterial && set.add(r.inputMaterial));
    data.stockBatches.forEach((b) => b.material && set.add(b.material));
    return Array.from(set);
  }, [data]);

  const isSheetConnected = isAnyLiveSheetConnected(sheetConfig);

  // Unified One-Click Google Sign-In handler (unlocks APT + connects linked Google Sheet)
  const handleGoogleSignIn = useCallback(async () => {
    setGoogleAuthLoading(true);
    try {
      const session = await googleSignIn({
        loginHint: googleEmail || data.settings.email,
      });
      userManuallyLockedRef.current = false;
      setAuthenticated(true);
      setGoogleEmail(session.user.email || session.user.displayName || null);
      setGoogleConnected(true);

      if (sheetConfig.spreadsheetId?.trim()) {
        const info = await ensureAptSheetStructure(
          session.accessToken,
          sheetConfig.spreadsheetId.trim()
        );
        const updatedConfig: SheetConfig = {
          ...sheetConfig,
          spreadsheetId: info.spreadsheetId,
          spreadsheetTitle: info.title,
        };
        setSheetConfig(updatedConfig);
        saveSessionSheetConfig(updatedConfig);
        await refreshData(updatedConfig, true);
        pushToast('success', 'Connected to Google Sheet', `Synced "${info.title}"`);
      } else {
        await refreshData(sheetConfig, true);
        pushToast(
          'success',
          'Signed in with Google',
          'Click "Create APT Google Sheet" or link an existing Google Sheet.'
        );
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Google sign-in failed.';
      pushToast('error', 'Google sign-in unsuccessful', detail);
      throw err;
    } finally {
      setGoogleAuthLoading(false);
    }
  }, [googleEmail, data.settings.email, sheetConfig, refreshData, pushToast]);

  // Smart Sync button: if a Google Sheet is linked but the in-memory OAuth token cleared after reload,
  // refresh it in one click using login_hint and sync immediately.
  const handleManualSync = useCallback(async () => {
    if (sheetConfig.spreadsheetId?.trim() && !getGoogleAccessToken()) {
      await handleGoogleSignIn().catch(() => undefined);
      return;
    }
    await refreshData(undefined, false);
  }, [sheetConfig.spreadsheetId, handleGoogleSignIn, refreshData]);

  const handleGoogleSignOut = useCallback(async () => {
    await googleLogout();
    setGoogleEmail(null);
    setGoogleConnected(false);
    await refreshData(sheetConfig, true);
    pushToast('info', 'Disconnected from Google account');
  }, [sheetConfig, refreshData, pushToast]);

  // Create a brand new clean 11-tab Google Sheet (with explicit user confirmation)
  const handleCreateGoogleSheet = useCallback(async () => {
    const accessToken = getGoogleAccessToken();
    if (!accessToken) {
      pushToast('error', 'Sign in with Google first', 'Please sign in to create a Google Sheet.');
      return;
    }

    const confirmed = await requestSheetConfirmation({
      title: 'Create New Blank APT Google Sheet?',
      description:
        'This will create a clean 12-tab spreadsheet named "APT - Arsh Prime Trading Ledger" in your Google Sheets account with Row 1 column headers and default firm settings (zero dummy data).',
      details: [
        'Creates 12 tabs: Purchases, Sales, Recovery, Parties, Expenses, Payments, Available_Stock, Gate_Log, Employees, Salary_Ledger, Capital_Investment, Settings',
        'Writes Row 1 headers and Arsh Prime Trading profile settings only',
        'Automatically connects APT to sync all future entries with this sheet',
      ],
      confirmLabel: 'Create Blank Sheet',
    });

    if (!confirmed) return;

    setSaving(true);
    try {
      const info = await createAptSpreadsheet(accessToken);
      const nextConfig: SheetConfig = {
        ...sheetConfig,
        spreadsheetId: info.spreadsheetId,
        spreadsheetTitle: info.title,
      };
      setSheetConfig(nextConfig);
      saveSessionSheetConfig(nextConfig);
      await refreshData(nextConfig, true);
      pushToast(
        'success',
        'Google Sheet created & connected',
        `"${info.title}" is ready for your live ledger entries.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create Google Sheet.';
      if (msg === 'GOOGLE_AUTH_EXPIRED') {
        handleAuthExpired();
      } else {
        pushToast('error', 'Could not create Google Sheet', msg);
      }
    } finally {
      setSaving(false);
    }
  }, [sheetConfig, requestSheetConfirmation, refreshData, pushToast, handleAuthExpired]);

  // Link an existing Google Sheet URL or ID (checks/adds missing tabs with confirmation)
  const handleConnectExistingGoogleSheet = useCallback(
    async (sheetUrlOrId: string) => {
      const accessToken = getGoogleAccessToken();
      if (!accessToken) {
        pushToast('error', 'Sign in with Google first');
        return;
      }

      const spreadsheetId = extractSpreadsheetId(sheetUrlOrId);
      if (!spreadsheetId) {
        pushToast(
          'error',
          'Invalid Google Sheet link',
          'Paste a full Google Sheets URL or a valid Spreadsheet ID.'
        );
        return;
      }

      const confirmed = await requestSheetConfirmation({
        title: 'Connect Existing Google Sheet?',
        description:
          'APT will verify this spreadsheet and add any missing ledger tabs (Purchases, Sales, Recovery, Parties, Expenses, Payments, Available_Stock, Gate_Log, Employees, Salary_Ledger, Capital_Investment, Settings) with Row 1 headers if empty. Existing data rows will not be deleted.',
        details: [`Spreadsheet ID: ${spreadsheetId}`],
        confirmLabel: 'Connect & Sync Sheet',
      });

      if (!confirmed) return;

      setSaving(true);
      try {
        const info = await ensureAptSheetStructure(accessToken, spreadsheetId);
        const nextConfig: SheetConfig = {
          ...sheetConfig,
          spreadsheetId: info.spreadsheetId,
          spreadsheetTitle: info.title,
        };
        setSheetConfig(nextConfig);
        saveSessionSheetConfig(nextConfig);
        await refreshData(nextConfig, true);
        pushToast('success', 'Connected to Google Sheet', `Synced "${info.title}"`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to connect to that Google Sheet.';
        if (msg === 'GOOGLE_AUTH_EXPIRED') {
          handleAuthExpired();
        } else {
          pushToast('error', 'Could not connect Google Sheet', msg);
        }
      } finally {
        setSaving(false);
      }
    },
    [sheetConfig, requestSheetConfirmation, refreshData, pushToast, handleAuthExpired]
  );

  const handleDisconnectGoogleSheet = useCallback(async () => {
    const nextConfig: SheetConfig = {
      ...sheetConfig,
      spreadsheetId: '',
      spreadsheetTitle: '',
    };
    setSheetConfig(nextConfig);
    saveSessionSheetConfig(nextConfig);
    await refreshData(nextConfig, true);
    pushToast(
      'info',
      'Unlinked Google Sheet',
      isFirebaseBackendActive()
        ? 'Continuing live sync with Firebase Cloud.'
        : 'Switched back to local browser ledger mode.'
    );
  }, [sheetConfig, refreshData, pushToast]);

  // Clear all ledger data rows across Firebase Cloud / Google Sheet / local browser storage
  const handleClearAllData = useCallback(async () => {
    const accessToken = getGoogleAccessToken();
    const isDirect = Boolean(sheetConfig.spreadsheetId?.trim()) && Boolean(accessToken);
    const isFirebase = isFirebaseBackendActive();

    if (isDirect || isFirebase) {
      const confirmed = await requestSheetConfirmation({
        title: isDirect
          ? 'Clear All Ledger Rows from Cloud & Google Sheet?'
          : 'Clear All Ledger Rows from Firebase Cloud?',
        description:
          'This will permanently delete all operational rows across Purchases, Sales, Recovery, Parties, Expenses, Payments, Available_Stock, Gate_Log, Employees, Salary_Ledger, and Capital_Investment while keeping your Business Settings intact.',
        details: [
          'Clears all 11 operational ledger tabs',
          'Preserves Firm Profile and Recovery Target Settings',
          'This action cannot be undone.',
        ],
        confirmLabel: 'Clear All Cloud Data',
        tone: 'danger',
      });

      if (!confirmed) return;

      setSaving(true);
      try {
        if (isDirect && accessToken && sheetConfig.spreadsheetId) {
          await clearAllDataInGoogleSheet(accessToken, sheetConfig.spreadsheetId);
        }
        if (isFirebase) {
          await clearFirebaseLedgerData();
        }
        clearLocalLedgerData();
        await refreshData(sheetConfig, true);
        pushToast(
          'success',
          'All cloud ledger data cleared',
          'All 11 operational ledger tabs are now completely clean and ready for fresh entries.'
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to clear cloud ledger data.';
        if (msg === 'GOOGLE_AUTH_EXPIRED') {
          handleAuthExpired();
        } else {
          pushToast('error', 'Error clearing cloud data', msg);
        }
      } finally {
        setSaving(false);
      }
      return;
    }

    const confirmed = await requestSheetConfirmation({
      title: 'Clear All Local Ledger Data?',
      description:
        'This will permanently remove all locally stored entries across Purchases, Sales, Stock, Gate Log, Recovery, Parties, Payroll, Capital Investment, Payments, and Expenses while keeping your firm settings.',
      details: ['All 11 operational ledger tabs will be reset to empty.', 'Firm profile and target recovery settings will remain saved.'],
      confirmLabel: 'Clear Local Data',
      tone: 'danger',
    });

    if (!confirmed) return;

    clearLocalLedgerData();
    await refreshData(sheetConfig, true);
    pushToast('success', 'All local ledger data cleared', 'Your workspace is now completely clean.');
  }, [sheetConfig, requestSheetConfirmation, refreshData, pushToast, handleAuthExpired]);

  // Generic mutation wrapper: enforces explicit user confirmation before any Workspace Google Sheets mutation
  const runSaveMutation = useCallback(
    async (
      action: () => Promise<void>,
      options: {
        successMsg?: string;
        confirm?: SheetConfirmRequest;
        alreadyConfirmed?: boolean;
        nextStep?: {
          sourceTab: NavTab;
          nextTab?: NavTab;
          nextLabel?: string;
          nextReason?: string;
          alternateTab?: NavTab;
          alternateLabel?: string;
          carryover?: WorkflowCarryover;
        };
      } = {}
    ): Promise<boolean> => {
      // If the user linked a Google Sheet and their in-memory token cleared after a reload,
      // renew it smoothly with login_hint so this save writes directly to their live Google Sheet.
      if (sheetConfig.spreadsheetId?.trim() && !getGoogleAccessToken()) {
        try {
          const session = await googleSignIn({
            loginHint: googleEmail || data.settings.email,
          });
          setGoogleEmail(session.user.email || session.user.displayName || null);
          setGoogleConnected(true);
        } catch (err) {
          const detail = err instanceof Error ? err.message : 'Could not resume Google Sheet session.';
          pushToast('error', 'Google Sheet sync paused', detail);
          return false;
        }
      }

      if (isDirectGoogleSheetActive(sheetConfig) && !options.alreadyConfirmed && options.confirm) {
        const accepted = await requestSheetConfirmation(options.confirm);
        if (!accepted) return false;
      }

      setSaving(true);
      try {
        await action();
        await refreshData(undefined, true);
        const msg = options.successMsg || 'Saved successfully';
        pushToast('success', msg);
        if (options.nextStep) {
          triggerNextStepPrompt(options.nextStep.sourceTab, msg, options.nextStep);
        }
        return true;
      } catch (err) {
        const detail = err instanceof Error ? err.message : 'Could not save to Google Sheet.';
        if (detail === 'GOOGLE_AUTH_EXPIRED') {
          handleAuthExpired();
        } else {
          pushToast('error', 'Error, try again', detail);
        }
        return false;
      } finally {
        setSaving(false);
      }
    },
    [
      sheetConfig,
      googleEmail,
      data.settings.email,
      requestSheetConfirmation,
      refreshData,
      pushToast,
      handleAuthExpired,
      triggerNextStepPrompt,
    ]
  );

  // Purchase handlers (updates existing Gate In batch if linked, else auto-creates tracked Batch row in Available_Stock)
  const handleAddPurchase = (input: PurchaseFormInput) => {
    const batchId = input.batchId?.trim() || generateBatchId('B');
    const rackBox = input.rackBox?.trim() || 'Rack A - Box 01';
    const enrichedInput: PurchaseFormInput = { ...input, batchId, rackBox };
    const existingBatch = data.stockBatches.find(
      (b) => b.batchId.trim().toLowerCase() === batchId.toLowerCase()
    );
    const pendingBalance = round2(Math.max(0, input.weightKg * input.ratePerKg - input.paid));

    return runSaveMutation(
      async () => {
        await addSheetRow(sheetConfig, 'Purchases', buildPurchaseRow(enrichedInput));
        if (existingBatch) {
          await updateSheetRow(
            sheetConfig,
            'Available_Stock',
            existingBatch.rowNumber,
            buildStockBatchRow({
              batchId: existingBatch.batchId,
              date: input.date,
              material: input.material,
              rackBox,
              initialKg: input.weightKg,
              consumedKg: existingBatch.consumedKg,
              ratePerKg: input.ratePerKg,
              sourceType: 'Purchase',
              gatePassNo: input.gatePassNo?.trim() || existingBatch.gatePassNo,
            })
          );
        } else {
          await addSheetRow(
            sheetConfig,
            'Available_Stock',
            buildStockBatchRow({
              batchId,
              date: input.date,
              material: input.material,
              rackBox,
              initialKg: input.weightKg,
              consumedKg: 0,
              ratePerKg: input.ratePerKg,
              sourceType: 'Purchase',
              gatePassNo: input.gatePassNo?.trim() || '',
            })
          );
        }
      },
      {
        successMsg: existingBatch
          ? `Purchase saved · Linked Gate Batch ${batchId} updated in ${rackBox} (no duplicate stock)`
          : `Purchase saved · Batch ${batchId} (+${input.weightKg} kg) stored in ${rackBox}`,
        nextStep: {
          sourceTab: 'purchases',
          carryover: {
            sourceTab: 'purchases',
            sourceLabel: 'Purchases',
            sourceSummary: `Purchase from ${input.supplier} · ${input.material} (${input.weightKg} kg) · Batch ${batchId} in ${rackBox}`,
            referenceCode: batchId,
            date: input.date,
            partyName: input.supplier,
            material: input.material,
            weightKg: input.weightKg,
            ratePerKg: input.ratePerKg,
            amount: pendingBalance,
            batchId,
            rackBox,
            gatePassNo: input.gatePassNo?.trim() || existingBatch?.gatePassNo || '',
          },
        },
        confirm: {
          title: existingBatch
            ? 'Add Purchase & Update Linked Gate Stock Batch?'
            : 'Add Purchase & Stock Batch to Google Sheet?',
          description: existingBatch
            ? `Confirm writing this purchase to Purchases and updating existing Gate In batch ${batchId} in Available_Stock with the billed rate (preventing duplicate stock).`
            : 'Confirm writing this purchase record to Purchases and automatically registering its tracked Rack/Box batch in Available_Stock.',
          details: [
            `Supplier: ${input.supplier}`,
            `Material: ${input.material} (${input.weightKg} kg @ ${formatINR(input.ratePerKg)}/kg)`,
            `Stock Batch: ${batchId} · Location: ${rackBox}${input.gatePassNo ? ` · Gate Pass: ${input.gatePassNo}` : ''}`,
            `Total: ${formatINR(input.weightKg * input.ratePerKg)} · Paid: ${formatINR(input.paid)} (${input.paymentMode}${input.paymentRef ? ` · ${input.paymentRef}` : ''})`,
          ],
          confirmLabel: 'Save to Google Sheet',
        },
      }
    );
  };

  const handleUpdatePurchase = (rowNumber: number, input: PurchaseFormInput) =>
    runSaveMutation(
      async () => {
        await updateSheetRow(sheetConfig, 'Purchases', rowNumber, buildPurchaseRow(input));
        if (input.batchId?.trim()) {
          const matchedBatch = data.stockBatches.find(
            (b) => b.batchId.trim().toLowerCase() === input.batchId!.trim().toLowerCase()
          );
          if (matchedBatch) {
            await updateSheetRow(
              sheetConfig,
              'Available_Stock',
              matchedBatch.rowNumber,
              buildStockBatchRow({
                batchId: matchedBatch.batchId,
                date: input.date,
                material: input.material,
                rackBox: input.rackBox?.trim() || matchedBatch.rackBox,
                initialKg: input.weightKg,
                consumedKg: matchedBatch.consumedKg,
                ratePerKg: input.ratePerKg,
                sourceType: matchedBatch.sourceType,
                gatePassNo: matchedBatch.gatePassNo,
              })
            );
          }
        }
      },
      {
        nextStep: { sourceTab: 'purchases' },
        confirm: {
          title: `Update Purchase Row #${rowNumber}?`,
          description: 'Confirm overwriting this purchase entry and syncing its linked Available_Stock batch.',
          details: [
            `Supplier: ${input.supplier} · Material: ${input.material}`,
            `Weight: ${input.weightKg} kg · Batch: ${input.batchId || '—'} · Rack: ${input.rackBox || '—'}`,
          ],
          confirmLabel: 'Update Google Sheet',
        },
      }
    );

  const handleDeletePurchase = (rowNumber: number) =>
    runSaveMutation(
      async () => {
        await deleteSheetRow(sheetConfig, 'Purchases', rowNumber);
      },
      { successMsg: 'Deleted successfully', alreadyConfirmed: true }
    );

  // Sale handlers (with anti-theft Batch ID consumption deduction in Available_Stock)
  const handleAddSale = (input: SaleFormInput) => {
    const matchedBatch = input.batchId?.trim()
      ? data.stockBatches.find(
          (b) => b.batchId.trim().toLowerCase() === input.batchId!.trim().toLowerCase()
        )
      : undefined;

    return runSaveMutation(
      async () => {
        await addSheetRow(sheetConfig, 'Sales', buildSaleRow(input));
        if (matchedBatch) {
          const nextConsumed = round2(matchedBatch.consumedKg + input.weightKg);
          await updateSheetRow(
            sheetConfig,
            'Available_Stock',
            matchedBatch.rowNumber,
            buildStockBatchRow({
              batchId: matchedBatch.batchId,
              date: matchedBatch.date,
              material: matchedBatch.material,
              rackBox: matchedBatch.rackBox,
              initialKg: matchedBatch.initialKg,
              consumedKg: nextConsumed,
              ratePerKg: matchedBatch.ratePerKg,
              sourceType: matchedBatch.sourceType,
              gatePassNo: matchedBatch.gatePassNo,
            })
          );
        }
      },
      {
        successMsg: matchedBatch
          ? `Sale saved · −${input.weightKg} kg deducted from Batch ${matchedBatch.batchId} (${matchedBatch.rackBox})`
          : `Sale saved · −${input.weightKg} kg deducted from ${input.material} stock`,
        nextStep: {
          sourceTab: 'sales',
          carryover: {
            sourceTab: 'sales',
            sourceLabel: 'Sales',
            sourceSummary: `Sale to ${input.buyer} · ${input.material} (${input.weightKg} kg)${input.batchId ? ` · Batch ${input.batchId}` : ''}`,
            referenceCode: input.batchId || '',
            date: input.date,
            partyName: input.buyer,
            material: input.material,
            weightKg: input.weightKg,
            ratePerKg: input.ratePerKg,
            amount: round2(Math.max(0, input.weightKg * input.ratePerKg - input.received)),
            batchId: input.batchId || '',
            rackBox: matchedBatch?.rackBox || '',
            gateDirection: 'Gate Out',
            paymentDirection: 'Received',
            linkedType: 'Sale',
            notes: `Linked Sale · ${input.buyer} · ${input.material} (${input.weightKg} kg)${input.batchId ? ` · Batch ${input.batchId}` : ''}`,
          },
        },
        confirm: {
          title: 'Add Batch-Locked Sale to Google Sheet?',
          description: matchedBatch
            ? `Confirm writing this sale to Sales and deducting ${input.weightKg} kg from Batch ${matchedBatch.batchId} in Available_Stock.`
            : 'Confirm writing this new sale invoice with payment proof to the Sales tab.',
          details: [
            `Buyer: ${input.buyer}`,
            `Material: ${input.material} (${input.weightKg} kg @ ${formatINR(input.ratePerKg)}/kg)`,
            ...(matchedBatch
              ? [
                  `Consumed Batch: ${matchedBatch.batchId} (${matchedBatch.rackBox})`,
                  `Batch Remaining After Sale: ${round2(Math.max(0, matchedBatch.remainingKg - input.weightKg))} kg`,
                ]
              : []),
            `Total: ${formatINR(input.weightKg * input.ratePerKg)} · Received: ${formatINR(input.received)} (${input.paymentMode}${input.paymentRef ? ` · ${input.paymentRef}` : ''})`,
          ],
          confirmLabel: 'Save & Deduct Stock',
        },
      }
    );
  };

  const handleUpdateSale = (rowNumber: number, input: SaleFormInput) => {
    const oldSale = data.sales.find((s) => s.rowNumber === rowNumber);

    return runSaveMutation(
      async () => {
        await updateSheetRow(sheetConfig, 'Sales', rowNumber, buildSaleRow(input));

        const oldBatchId = (oldSale?.batchId || '').trim().toLowerCase();
        const newBatchId = (input.batchId || '').trim().toLowerCase();

        if (oldSale && oldBatchId && oldBatchId === newBatchId) {
          const deltaKg = round2(input.weightKg - oldSale.weightKg);
          if (Math.abs(deltaKg) > 0.001) {
            const batch = data.stockBatches.find(
              (b) => b.batchId.trim().toLowerCase() === oldBatchId
            );
            if (batch) {
              await updateSheetRow(
                sheetConfig,
                'Available_Stock',
                batch.rowNumber,
                buildStockBatchRow({
                  batchId: batch.batchId,
                  date: batch.date,
                  material: batch.material,
                  rackBox: batch.rackBox,
                  initialKg: batch.initialKg,
                  consumedKg: Math.max(0, round2(batch.consumedKg + deltaKg)),
                  ratePerKg: batch.ratePerKg,
                  sourceType: batch.sourceType,
                  gatePassNo: batch.gatePassNo,
                })
              );
            }
          }
        } else {
          if (oldSale && oldBatchId) {
            const oldBatch = data.stockBatches.find(
              (b) => b.batchId.trim().toLowerCase() === oldBatchId
            );
            if (oldBatch) {
              await updateSheetRow(
                sheetConfig,
                'Available_Stock',
                oldBatch.rowNumber,
                buildStockBatchRow({
                  batchId: oldBatch.batchId,
                  date: oldBatch.date,
                  material: oldBatch.material,
                  rackBox: oldBatch.rackBox,
                  initialKg: oldBatch.initialKg,
                  consumedKg: Math.max(0, round2(oldBatch.consumedKg - oldSale.weightKg)),
                  ratePerKg: oldBatch.ratePerKg,
                  sourceType: oldBatch.sourceType,
                  gatePassNo: oldBatch.gatePassNo,
                })
              );
            }
          }
          if (newBatchId) {
            const newBatch = data.stockBatches.find(
              (b) => b.batchId.trim().toLowerCase() === newBatchId
            );
            if (newBatch) {
              await updateSheetRow(
                sheetConfig,
                'Available_Stock',
                newBatch.rowNumber,
                buildStockBatchRow({
                  batchId: newBatch.batchId,
                  date: newBatch.date,
                  material: newBatch.material,
                  rackBox: newBatch.rackBox,
                  initialKg: newBatch.initialKg,
                  consumedKg: round2(newBatch.consumedKg + input.weightKg),
                  ratePerKg: newBatch.ratePerKg,
                  sourceType: newBatch.sourceType,
                  gatePassNo: newBatch.gatePassNo,
                })
              );
            }
          }
        }
      },
      {
        nextStep: { sourceTab: 'sales' },
        confirm: {
          title: `Update Sale Row #${rowNumber}?`,
          description: 'Confirm overwriting this sale record and recalculating linked batch consumption.',
          details: [
            `Buyer: ${input.buyer} · Material: ${input.material}`,
            `Weight: ${input.weightKg} kg · Batch: ${input.batchId || '—'} · Received: ${formatINR(input.received)}`,
          ],
          confirmLabel: 'Update Google Sheet',
        },
      }
    );
  };

  const handleDeleteSale = (rowNumber: number) => {
    const oldSale = data.sales.find((s) => s.rowNumber === rowNumber);

    return runSaveMutation(
      async () => {
        await deleteSheetRow(sheetConfig, 'Sales', rowNumber);
        if (oldSale?.batchId?.trim()) {
          const matchedBatch = data.stockBatches.find(
            (b) => b.batchId.trim().toLowerCase() === oldSale.batchId!.trim().toLowerCase()
          );
          if (matchedBatch) {
            await updateSheetRow(
              sheetConfig,
              'Available_Stock',
              matchedBatch.rowNumber,
              buildStockBatchRow({
                batchId: matchedBatch.batchId,
                date: matchedBatch.date,
                material: matchedBatch.material,
                rackBox: matchedBatch.rackBox,
                initialKg: matchedBatch.initialKg,
                consumedKg: Math.max(0, round2(matchedBatch.consumedKg - oldSale.weightKg)),
                ratePerKg: matchedBatch.ratePerKg,
                sourceType: matchedBatch.sourceType,
                gatePassNo: matchedBatch.gatePassNo,
              })
            );
          }
        }
      },
      {
        successMsg: oldSale?.batchId
          ? `Sale deleted · ${oldSale.weightKg} kg restored to Batch ${oldSale.batchId}`
          : 'Deleted successfully',
        alreadyConfirmed: true,
      }
    );
  };

  // Stock Batch (Available_Stock) direct CRUD handlers
  const handleAddStockBatch = (input: StockBatchFormInput) =>
    runSaveMutation(
      async () => {
        await addSheetRow(sheetConfig, 'Available_Stock', buildStockBatchRow(input));
      },
      {
        successMsg: `Batch ${input.batchId} stored in ${input.rackBox}`,
        nextStep: {
          sourceTab: 'stock',
          carryover: {
            sourceTab: 'stock',
            sourceLabel: 'Available Stock',
            sourceSummary: `Stock Batch ${input.batchId} · ${input.material} (${round2(Math.max(0, input.initialKg - input.consumedKg))} kg) in ${input.rackBox}`,
            referenceCode: input.batchId,
            date: input.date,
            material: input.material,
            weightKg: round2(Math.max(0, input.initialKg - input.consumedKg)),
            ratePerKg: input.ratePerKg,
            batchId: input.batchId,
            rackBox: input.rackBox,
            gatePassNo: input.gatePassNo,
          },
        },
        confirm: {
          title: 'Add Stock Batch to Available_Stock?',
          description: 'Confirm creating this tracked warehouse Rack/Box batch in Available_Stock.',
          details: [
            `Batch ID: ${input.batchId} · Material: ${input.material}`,
            `Location: ${input.rackBox} · Weight: ${input.initialKg} kg`,
          ],
          confirmLabel: 'Save Stock Batch',
        },
      }
    );

  const handleUpdateStockBatch = (rowNumber: number, input: StockBatchFormInput) =>
    runSaveMutation(
      async () => {
        await updateSheetRow(sheetConfig, 'Available_Stock', rowNumber, buildStockBatchRow(input));
      },
      {
        successMsg: `Batch ${input.batchId} updated (${input.rackBox})`,
        nextStep: { sourceTab: 'stock' },
        confirm: {
          title: `Update Stock Batch ${input.batchId}?`,
          description: 'Confirm updating this Rack/Box stock batch in Available_Stock.',
          details: [
            `Material: ${input.material} · Location: ${input.rackBox}`,
            `Remaining: ${round2(Math.max(0, input.initialKg - input.consumedKg))} kg`,
          ],
          confirmLabel: 'Update Stock Batch',
        },
      }
    );

  const handleDeleteStockBatch = (rowNumber: number) =>
    runSaveMutation(
      async () => {
        await deleteSheetRow(sheetConfig, 'Available_Stock', rowNumber);
      },
      { successMsg: 'Stock batch removed', alreadyConfirmed: true }
    );

  // Gate In / Gate Out Weighbridge handlers
  const handleAddGateEntry = (input: GateEntryInput) => {
    const willCreateBatch =
      input.direction === 'Gate In' && Boolean(input.createStockBatch) && input.netScaleKg > 0;
    const finalBatchId = input.batchId.trim() || (willCreateBatch ? generateBatchId('G') : '');
    const finalRackBox = input.rackBox.trim() || (willCreateBatch ? 'Rack A - Box 01' : '');

    return runSaveMutation(
      async () => {
        await addSheetRow(
          sheetConfig,
          'Gate_Log',
          buildGateLogRow({
            ...input,
            batchId: finalBatchId,
            rackBox: finalRackBox,
          })
        );
        if (willCreateBatch) {
          await addSheetRow(
            sheetConfig,
            'Available_Stock',
            buildStockBatchRow({
              batchId: finalBatchId,
              date: input.date,
              material: input.material,
              rackBox: finalRackBox,
              initialKg: input.netScaleKg,
              consumedKg: 0,
              ratePerKg: input.batchRatePerKg || 0,
              sourceType: 'Gate In',
              gatePassNo: input.gatePassNo,
            })
          );
        }
      },
      {
        successMsg: willCreateBatch
          ? `${input.gatePassNo} logged · ${input.netScaleKg} kg added to ${finalRackBox} (${finalBatchId})`
          : `${input.direction} ${input.gatePassNo} logged (${input.netScaleKg} kg scale weight)`,
        nextStep:
          input.direction === 'Gate Out'
            ? (() => {
                const matchedSale = data.sales.find(
                  (s) =>
                    s.buyer.trim().toLowerCase() === input.partyName.trim().toLowerCase() &&
                    ((finalBatchId &&
                      s.batchId &&
                      s.batchId.trim().toLowerCase() === finalBatchId.toLowerCase()) ||
                      s.date === input.date)
                );
                const dueAmt = matchedSale
                  ? matchedSale.balance > 0
                    ? matchedSale.balance
                    : matchedSale.total
                  : 0;
                return {
                  sourceTab: 'gate' as NavTab,
                  nextTab: 'payments' as NavTab,
                  nextLabel: 'Payments & Proofs',
                  nextReason: 'Record buyer payment receipt or settlement for this dispatched load.',
                  alternateTab: 'sales' as NavTab,
                  alternateLabel: 'Sales',
                  carryover: {
                    sourceTab: 'gate' as NavTab,
                    sourceLabel: 'Gate Out',
                    sourceSummary: `Gate Out ${input.gatePassNo} · ${input.partyName} · ${input.material} (${input.netScaleKg} kg kanta scale)`,
                    referenceCode: input.gatePassNo,
                    date: input.date,
                    partyName: input.partyName,
                    material: input.material,
                    weightKg: input.netScaleKg,
                    amount: dueAmt,
                    batchId: finalBatchId,
                    rackBox: finalRackBox,
                    gatePassNo: input.gatePassNo,
                    paymentDirection: 'Received' as const,
                    linkedType: 'Sale' as const,
                    notes: `Gate Out ${input.gatePassNo} · ${input.material} (${input.netScaleKg} kg)${finalBatchId ? ` · Batch ${finalBatchId}` : ''}`,
                  },
                };
              })()
            : {
                sourceTab: 'gate',
                nextTab: 'purchases',
                nextLabel: 'Purchases',
                nextReason: 'Log supplier purchase invoice and rate/kg for this incoming weighed load.',
                alternateTab: 'stock',
                alternateLabel: 'Available Stock',
                carryover: {
                  sourceTab: 'gate',
                  sourceLabel: 'Gate In',
                  sourceSummary: `Gate In ${input.gatePassNo} · ${input.partyName} · ${input.material} · Kanta Net ${input.netScaleKg} kg`,
                  referenceCode: input.gatePassNo,
                  date: input.date,
                  partyName: input.partyName,
                  material: input.material,
                  weightKg: input.netScaleKg,
                  ratePerKg: input.batchRatePerKg || 0,
                  batchId: finalBatchId,
                  rackBox: finalRackBox,
                  gatePassNo: input.gatePassNo,
                  notes: input.notes,
                },
              },
        confirm: {
          title: `Record ${input.direction} (${input.gatePassNo}) in Google Sheet?`,
          description: willCreateBatch
            ? 'Confirm writing this weighbridge photo log to Gate_Log and creating its tracked Rack/Box batch in Available_Stock.'
            : 'Confirm writing this weighbridge photo log to the Gate_Log tab.',
          details: [
            `${input.direction} · Vehicle: ${input.vehicleNo} · Party: ${input.partyName}`,
            `Material: ${input.material} · Kanta Net Weight: ${input.netScaleKg} kg`,
            ...(finalBatchId ? [`Batch ID: ${finalBatchId} · Location: ${finalRackBox}`] : []),
          ],
          confirmLabel: 'Save Gate Log',
        },
      }
    );
  };

  const handleDeleteGateEntry = (rowNumber: number) =>
    runSaveMutation(
      async () => {
        await deleteSheetRow(sheetConfig, 'Gate_Log', rowNumber);
      },
      { successMsg: 'Gate log entry deleted', alreadyConfirmed: true }
    );

  // Standalone Payment + Proof handlers
  const handleAddPayment = (input: StandalonePaymentInput) =>
    runSaveMutation(
      async () => {
        await addSheetRow(sheetConfig, 'Payments', buildPaymentRow(input));
      },
      {
        successMsg: 'Payment & proof saved successfully',
        nextStep: {
          sourceTab: 'payments',
          carryover: {
            sourceTab: 'payments',
            sourceLabel: 'Payments',
            sourceSummary: `${input.direction} ${formatINR(input.amount)} (${input.paymentMode}) recorded for ${input.partyName}`,
            referenceCode: input.referenceNo,
            date: input.date,
            partyName: input.partyName,
            amount: input.amount,
            paymentDirection: input.direction,
            linkedType: input.linkedType,
            notes: input.notes,
          },
        },
        confirm: {
          title: 'Add Verified Payment to Google Sheet?',
          description: 'Confirm writing this verified Cash/Online payment and proof reference to the Payments tab.',
          details: [
            `${input.direction}: ${formatINR(input.amount)} (${input.paymentMode})`,
            `Party: ${input.partyName} · Ref: ${input.referenceNo}`,
          ],
          confirmLabel: 'Save Payment Proof',
        },
      }
    );

  const handleDeletePayment = (rowNumber: number) =>
    runSaveMutation(
      async () => {
        await deleteSheetRow(sheetConfig, 'Payments', rowNumber);
      },
      { successMsg: 'Payment record deleted', alreadyConfirmed: true }
    );

  // Recovery handlers (deducts linked input scrap batch & auto-registers recovered Pure Copper into Available_Stock)
  const handleAddRecovery = (input: {
    date: string;
    inputMaterial: string;
    inputKg: number;
    copperOutputKg: number;
    recoveryCost: number;
    notes: string;
    sourceBatchId?: string;
  }) => {
    const recoveryBatchId = generateBatchId('R');
    const recoveryRack = 'Vault Rack 1 - Box 01';
    const estimatedCopperRate =
      metrics.copperStockKg > 0 ? round2(metrics.copperStockValue / metrics.copperStockKg) : 760;
    const sourceBatch = input.sourceBatchId?.trim()
      ? data.stockBatches.find(
          (b) => b.batchId.trim().toLowerCase() === input.sourceBatchId!.trim().toLowerCase()
        )
      : undefined;

    return runSaveMutation(
      async () => {
        await addSheetRow(sheetConfig, 'Recovery', buildRecoveryRow(input));
        if (sourceBatch) {
          const nextConsumed = Math.min(
            sourceBatch.initialKg,
            round2(sourceBatch.consumedKg + input.inputKg)
          );
          await updateSheetRow(
            sheetConfig,
            'Available_Stock',
            sourceBatch.rowNumber,
            buildStockBatchRow({
              batchId: sourceBatch.batchId,
              date: sourceBatch.date,
              material: sourceBatch.material,
              rackBox: sourceBatch.rackBox,
              initialKg: sourceBatch.initialKg,
              consumedKg: nextConsumed,
              ratePerKg: sourceBatch.ratePerKg,
              sourceType: sourceBatch.sourceType,
              gatePassNo: sourceBatch.gatePassNo,
            })
          );
        }
        if (input.copperOutputKg > 0) {
          await addSheetRow(
            sheetConfig,
            'Available_Stock',
            buildStockBatchRow({
              batchId: recoveryBatchId,
              date: input.date,
              material: 'Copper',
              rackBox: recoveryRack,
              initialKg: input.copperOutputKg,
              consumedKg: 0,
              ratePerKg: estimatedCopperRate,
              sourceType: 'Recovery',
              gatePassNo: '',
            })
          );
        }
      },
      {
        successMsg: sourceBatch
          ? `Recovery saved · −${input.inputKg} kg from ${sourceBatch.batchId} → +${input.copperOutputKg} kg Copper (${recoveryBatchId})`
          : `Recovery saved · Batch ${recoveryBatchId} (+${input.copperOutputKg} kg Copper) stored in ${recoveryRack}`,
        nextStep: {
          sourceTab: 'recovery',
          carryover: {
            sourceTab: 'recovery',
            sourceLabel: 'Copper Recovery',
            sourceSummary: `Recovered ${input.copperOutputKg} kg pure Copper (Batch ${recoveryBatchId} in ${recoveryRack}) from ${input.inputKg} kg ${input.inputMaterial}`,
            referenceCode: recoveryBatchId,
            date: input.date,
            material: 'Copper',
            weightKg: input.copperOutputKg,
            ratePerKg: estimatedCopperRate,
            batchId: recoveryBatchId,
            rackBox: recoveryRack,
            notes: input.notes,
          },
        },
        confirm: {
          title: 'Add Recovery Batch to Google Sheet?',
          description: sourceBatch
            ? `Confirm saving this recovery batch, deducting ${input.inputKg} kg from scrap batch ${sourceBatch.batchId}, and adding pure Copper batch ${recoveryBatchId} to Available_Stock.`
            : 'Confirm appending this recovery batch to Recovery and registering the recovered Copper output in Available_Stock.',
          details: [
            `Input: ${input.inputMaterial} (${input.inputKg} kg)${sourceBatch ? ` from ${sourceBatch.batchId}` : ''} -> Copper Output: ${input.copperOutputKg} kg`,
            `Copper Batch: ${recoveryBatchId} · Location: ${recoveryRack}`,
            `Recovery Cost: ${formatINR(input.recoveryCost)}`,
          ],
          confirmLabel: 'Save to Google Sheet',
        },
      }
    );
  };

  const handleUpdateRecovery = (
    rowNumber: number,
    input: {
      date: string;
      inputMaterial: string;
      inputKg: number;
      copperOutputKg: number;
      recoveryCost: number;
      notes: string;
    }
  ) =>
    runSaveMutation(
      async () => {
        await updateSheetRow(sheetConfig, 'Recovery', rowNumber, buildRecoveryRow(input));
      },
      {
        nextStep: { sourceTab: 'recovery' },
        confirm: {
          title: `Update Recovery Row #${rowNumber}?`,
          description: 'Confirm overwriting this recovery batch in your Google Sheet.',
          details: [
            `Input: ${input.inputMaterial} (${input.inputKg} kg) -> Output: ${input.copperOutputKg} kg`,
          ],
          confirmLabel: 'Update Google Sheet',
        },
      }
    );

  const handleDeleteRecovery = (rowNumber: number) =>
    runSaveMutation(
      async () => {
        await deleteSheetRow(sheetConfig, 'Recovery', rowNumber);
      },
      { successMsg: 'Deleted successfully', alreadyConfirmed: true }
    );

  // Party handlers
  const handleAddParty = (input: {
    name: string;
    type: PartyType;
    phone: string;
    address: string;
    creditLimit: number;
    balance: number;
  }) =>
    runSaveMutation(
      async () => {
        await addSheetRow(sheetConfig, 'Parties', buildPartyRow(input));
      },
      {
        nextStep: { sourceTab: 'parties' },
        confirm: {
          title: 'Add Party to Google Sheet?',
          description: 'Confirm adding this supplier/buyer profile to the Parties tab.',
          details: [`Name: ${input.name} (${input.type})`, `Credit Limit: ${formatINR(input.creditLimit)}`],
          confirmLabel: 'Save to Google Sheet',
        },
      }
    );

  const handleUpdateParty = (
    rowNumber: number,
    input: {
      name: string;
      type: PartyType;
      phone: string;
      address: string;
      creditLimit: number;
      balance: number;
    }
  ) =>
    runSaveMutation(
      async () => {
        await updateSheetRow(sheetConfig, 'Parties', rowNumber, buildPartyRow(input));
      },
      {
        nextStep: { sourceTab: 'parties' },
        confirm: {
          title: `Update Party Row #${rowNumber}?`,
          description: 'Confirm updating this party record in your Google Sheet.',
          details: [`Name: ${input.name} (${input.type})`],
          confirmLabel: 'Update Google Sheet',
        },
      }
    );

  const handleDeleteParty = (rowNumber: number) =>
    runSaveMutation(
      async () => {
        await deleteSheetRow(sheetConfig, 'Parties', rowNumber);
      },
      { successMsg: 'Deleted successfully', alreadyConfirmed: true }
    );

  // Expense handlers
  const handleAddExpense = (input: ExpenseFormInput) =>
    runSaveMutation(
      async () => {
        await addSheetRow(sheetConfig, 'Expenses', buildExpenseRow(input));
      },
      {
        nextStep: { sourceTab: 'expenses' },
        confirm: {
          title: 'Add Expense to Google Sheet?',
          description: 'Confirm writing this expense entry with payment proof to the Expenses tab.',
          details: [
            `Category: ${input.category}`,
            `Amount: ${formatINR(input.amount)} (${input.paymentMode}${input.paymentRef ? ` · ${input.paymentRef}` : ''})`,
          ],
          confirmLabel: 'Save to Google Sheet',
        },
      }
    );

  const handleUpdateExpense = (rowNumber: number, input: ExpenseFormInput) =>
    runSaveMutation(
      async () => {
        await updateSheetRow(sheetConfig, 'Expenses', rowNumber, buildExpenseRow(input));
      },
      {
        nextStep: { sourceTab: 'expenses' },
        confirm: {
          title: `Update Expense Row #${rowNumber}?`,
          description: 'Confirm overwriting this expense entry in your Google Sheet.',
          details: [
            `Category: ${input.category} · Amount: ${formatINR(input.amount)} (${input.paymentMode})`,
          ],
          confirmLabel: 'Update Google Sheet',
        },
      }
    );

  const handleDeleteExpense = (rowNumber: number) =>
    runSaveMutation(
      async () => {
        await deleteSheetRow(sheetConfig, 'Expenses', rowNumber);
      },
      { successMsg: 'Deleted successfully', alreadyConfirmed: true }
    );

  // Employee / Worker Salary Structure & Payroll Handlers
  const handleAddEmployee = (input: EmployeeFormInput) =>
    runSaveMutation(
      async () => {
        await addSheetRow(sheetConfig, 'Employees', buildEmployeeRow(input));
      },
      {
        successMsg: `${input.name} added to Staff Salary Structure`,
        nextStep: { sourceTab: 'payroll' },
        confirm: {
          title: 'Add Employee Salary Structure to Google Sheet?',
          description: 'Confirm saving this worker profile and salary structure to the Employees tab.',
          details: [
            `Worker: ${input.name} (${input.employeeId}) · ${input.role}`,
            `Structure: ${input.payType} @ ${formatINR(input.basicRate)} · Allowances: ${formatINR(
              input.hraAllowance + input.foodTravelAllowance
            )}`,
          ],
          confirmLabel: 'Save Worker Structure',
        },
      }
    );

  const handleUpdateEmployee = (rowNumber: number, input: EmployeeFormInput) =>
    runSaveMutation(
      async () => {
        await updateSheetRow(sheetConfig, 'Employees', rowNumber, buildEmployeeRow(input));
      },
      {
        successMsg: `${input.name}'s salary structure updated`,
        nextStep: { sourceTab: 'payroll' },
        confirm: {
          title: `Update ${input.name}'s Salary Structure?`,
          description: 'Confirm overwriting this employee record in the Employees tab.',
          details: [
            `Worker: ${input.name} (${input.role})`,
            `Pay: ${input.payType} @ ${formatINR(input.basicRate)} · Advance Khata: ${formatINR(
              input.advanceBalance
            )}`,
          ],
          confirmLabel: 'Update Google Sheet',
        },
      }
    );

  const handleDeleteEmployee = (rowNumber: number) =>
    runSaveMutation(
      async () => {
        await deleteSheetRow(sheetConfig, 'Employees', rowNumber);
      },
      { successMsg: 'Employee removed', alreadyConfirmed: true }
    );

  const handleAddSalaryPayout = (
    input: SalaryPayoutFormInput,
    employee: EmployeeRecord | undefined
  ) =>
    runSaveMutation(
      async () => {
        await addSheetRow(sheetConfig, 'Salary_Ledger', buildSalaryRow(input));

        // Auto-sync running Worker Advance Khata balance
        if (employee) {
          let nextAdvance = employee.advanceBalance;
          if (input.entryType === 'Advance' && input.paidAmount > 0) {
            nextAdvance = round2(employee.advanceBalance + input.paidAmount);
          } else if (input.entryType === 'Salary Payout' && input.advanceDeducted > 0) {
            nextAdvance = round2(Math.max(0, employee.advanceBalance - input.advanceDeducted));
          }
          if (Math.abs(nextAdvance - employee.advanceBalance) > 0.001) {
            await updateSheetRow(
              sheetConfig,
              'Employees',
              employee.rowNumber,
              buildEmployeeRow({
                ...employee,
                advanceBalance: nextAdvance,
              })
            );
          }
        }

        // Auto-record salary disbursement in Operating Expenses for accurate Cash & Profit
        if (input.recordInExpenses && input.paidAmount > 0) {
          await addSheetRow(
            sheetConfig,
            'Expenses',
            buildExpenseRow({
              date: input.date,
              category: 'Staff Salary',
              amount: input.paidAmount,
              notes: `${input.entryType} (${input.salaryMonth}) - ${input.employeeName} [${input.role}]${
                input.notes ? ` · ${input.notes}` : ''
              }`,
              paymentMode: input.paymentMode,
              paymentRef: input.paymentRef,
              proofId: input.proofId,
            })
          );
        }
      },
      {
        successMsg: `${input.entryType} of ${formatINR(input.paidAmount)} recorded for ${
          input.employeeName
        }`,
        nextStep: {
          sourceTab: 'payroll',
          carryover:
            input.recordInExpenses && input.paidAmount > 0
              ? {
                  sourceTab: 'payroll',
                  sourceLabel: 'Staff & Salary',
                  date: input.date,
                  partyName: input.employeeName,
                  amount: input.paidAmount,
                  alreadySyncedNote: `${input.entryType} of ${formatINR(input.paidAmount)} for ${input.employeeName} (${input.salaryMonth}) was already auto-synced into Expenses under "Staff Salary". No duplicate entry is needed.`,
                }
              : {
                  sourceTab: 'payroll',
                  sourceLabel: 'Staff & Salary',
                  sourceSummary: `Unsynced ${input.entryType} of ${formatINR(input.paidAmount)} for ${input.employeeName} (${input.salaryMonth})`,
                  date: input.date,
                  partyName: input.employeeName,
                  expenseCategory: 'Staff Salary',
                  amount: input.paidAmount,
                  notes: `${input.entryType} (${input.salaryMonth}) - ${input.employeeName} [${input.role}]${
                    input.notes ? ` · ${input.notes}` : ''
                  }`,
                },
        },
        confirm: {
          title: `Record ${input.entryType} for ${input.employeeName}?`,
          description: input.recordInExpenses
            ? 'Confirm writing this entry to Salary_Ledger, updating worker Advance Khata (if applicable), and syncing to Expenses.'
            : 'Confirm writing this payout entry to the Salary_Ledger tab.',
          details: [
            `Worker: ${input.employeeName} (${input.role}) · Month: ${input.salaryMonth}`,
            `Net Payable: ${formatINR(input.netPayable)} · Paid Now: ${formatINR(
              input.paidAmount
            )} (${input.paymentMode})`,
            ...(input.advanceDeducted > 0
              ? [`Advance Recovered: ${formatINR(input.advanceDeducted)}`]
              : []),
          ],
          confirmLabel: 'Save Salary Entry',
        },
      }
    );

  const handleDeleteSalaryRecord = (rowNumber: number) =>
    runSaveMutation(
      async () => {
        await deleteSheetRow(sheetConfig, 'Salary_Ledger', rowNumber);
      },
      { successMsg: 'Salary record deleted', alreadyConfirmed: true }
    );

  // Capital Investment & Drawings handlers
  const handleAddCapitalEntry = (input: {
    date: string;
    entryType: CapitalEntryType;
    investorOrSource: string;
    amount: number;
    paymentMode: PaymentMode;
    paymentRef: string;
    notes: string;
  }) =>
    runSaveMutation(
      async () => {
        await addSheetRow(sheetConfig, 'Capital_Investment', buildCapitalRow(input));
      },
      {
        successMsg: `${input.entryType} of ${formatINR(input.amount)} saved`,
        confirm: {
          title: `Add ${input.entryType} to Capital_Investment?`,
          description: 'Confirm saving this capital / drawing entry to your ledger.',
          details: [
            `Source / Partner: ${input.investorOrSource}`,
            `Amount: ${formatINR(input.amount)} (${input.paymentMode}${input.paymentRef ? ` · ${input.paymentRef}` : ''})`,
          ],
          confirmLabel: 'Save Capital Entry',
        },
      }
    );

  const handleDeleteCapitalEntry = (rowNumber: number) =>
    runSaveMutation(
      async () => {
        await deleteSheetRow(sheetConfig, 'Capital_Investment', rowNumber);
      },
      { successMsg: 'Capital entry deleted', alreadyConfirmed: true }
    );

  // Settings handlers
  const handleSaveSettings = (next: AppSettings) =>
    runSaveMutation(
      async () => {
        await saveAllSettings(sheetConfig, data.settingRows, next);
      },
      {
        nextStep: { sourceTab: 'settings' },
        confirm: {
          title: 'Update Business Settings in Google Sheet?',
          description: 'Confirm updating your firm profile and alert targets in the Settings tab.',
          details: [
            `Firm: ${next.firmName} · Owner: ${next.owner}`,
            `Target Recovery: ${next.targetRecoveryPercent}% · Overdue: ${next.overdueDays} days`,
          ],
          confirmLabel: 'Save Settings to Sheet',
        },
      }
    );

  const handleUpdateSheetConfig = async (next: SheetConfig) => {
    setSheetConfig(next);
    saveSessionSheetConfig(next);
    await refreshData(next, false);
  };

  const handleQuickAdd = (
    type: 'purchase' | 'sale' | 'recovery' | 'expense' | 'payment' | 'salary'
  ) => {
    setPendingQuickAdd(type);
    if (type === 'purchase') setActiveTab('purchases');
    if (type === 'sale') setActiveTab('sales');
    if (type === 'recovery') setActiveTab('recovery');
    if (type === 'expense') setActiveTab('expenses');
    if (type === 'payment') setActiveTab('payments');
    if (type === 'salary') setActiveTab('payroll');
  };

  const handleSellFromBatch = (batch: StockBatchRecord) => {
    setPendingSaleBatch(batch);
    setActiveTab('sales');
  };

  const handleSendToRecovery = (batch: StockBatchRecord) => {
    deliverCarryoverToTab('recovery', {
      sourceTab: 'stock',
      sourceLabel: 'Available Stock',
      sourceSummary: `Selected Batch ${batch.batchId} · ${batch.material} (${batch.remainingKg} kg available in ${batch.rackBox || 'Yard'})`,
      referenceCode: batch.batchId,
      date: batch.date,
      material: batch.material,
      weightKg: batch.remainingKg,
      batchId: batch.batchId,
      rackBox: batch.rackBox,
      gatePassNo: batch.gatePassNo,
    });
  };

  const handleDownloadUserGuide = useCallback(() => {
    try {
      downloadUserGuidePdf(data.settings);
      pushToast('success', 'APT User Guide PDF downloaded');
    } catch {
      pushToast('error', 'Could not generate User Guide PDF');
    }
  }, [data.settings, pushToast]);

  const handleDownloadSheetsReport = useCallback(async () => {
    try {
      await downloadGoogleSheetsWorkbookReport({ data });
      pushToast('success', 'Google Sheets (.xlsx) report downloaded');
    } catch {
      pushToast('error', 'Could not generate Google Sheets report');
    }
  }, [data, pushToast]);

  const handleLockApp = () => {
    userManuallyLockedRef.current = true;
    lockSession();
    setAuthenticated(false);
  };

  const handleResetSession = async () => {
    userManuallyLockedRef.current = true;
    clearSessionAuth();
    clearSessionSheetConfig();
    await googleLogout().catch(() => undefined);
    setGoogleConnected(false);
    setGoogleEmail(null);
    setAuthenticated(false);
  };

  if (!authenticated) {
    return (
      <LoginScreen
        adminEmail={data.settings.email}
        firmName={data.settings.firmName}
        ownerName={data.settings.owner}
        mobile={data.settings.mobile}
        googleAuthLoading={googleAuthLoading}
        onGoogleLogin={handleGoogleSignIn}
        onAuthenticated={() => {
          userManuallyLockedRef.current = false;
          setAuthenticated(true);
        }}
      />
    );
  }

  const handleNavigateTab = (tab: NavTab) => {
    dismissNextStepPrompt();
    setPendingCarryover(null);
    setActiveTab(tab);
    setMobileMoreOpen(false);
    setMobileQuickAddOpen(false);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const activeNavMeta = SIDEBAR_ITEMS.find((item) => item.id === activeTab);

  const isMoreGroupActive =
    activeTab === 'gate' ||
    activeTab === 'recovery' ||
    activeTab === 'payments' ||
    activeTab === 'parties' ||
    activeTab === 'payroll' ||
    activeTab === 'expenses' ||
    activeTab === 'reports' ||
    activeTab === 'guide' ||
    activeTab === 'settings';

  return (
    <div className="min-h-screen bg-transparent text-slate-900 flex flex-col lg:flex-row">
      <div className="no-print">
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <NextStepPrompt
          prompt={nextStepPrompt}
          autoRedirectEnabled={autoRedirectEnabled}
          onToggleAutoRedirect={handleToggleAutoRedirect}
          onRedirect={(tab) => deliverCarryoverToTab(tab, nextStepPrompt?.carryover)}
          onDismiss={dismissNextStepPrompt}
        />
        <OfflineIndicator />
        <ConfirmSheetActionModal
          request={sheetConfirmRequest}
          busy={saving}
          onCancel={handleConfirmSheetCancel}
          onConfirm={handleConfirmSheetProceed}
        />
      </div>

      {/* Desktop Left Sidebar — Deep Midnight Slate with Module Spectrum */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-gradient-to-b from-[#0F172A] via-[#131C33] to-[#0B1120] border-r border-slate-800/90 z-30 text-white">
        <div className="px-5 py-5 border-b border-slate-800/90">
          <AptLogo
            size="md"
            showWordmark
            inverted
            subtitle={`${data.settings.owner} · Admin`}
          />
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto" aria-label="Main Navigation">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigateTab(item.id)}
                className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-semibold transition-all cursor-pointer ${
                  active
                    ? item.activeClass
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-white' : item.idleIconClass}`} />
                <span className="whitespace-nowrap truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/90 space-y-2">
          <button
            type="button"
            onClick={handleDownloadUserGuide}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#D97706] hover:from-[#C2410C] hover:to-[#B45309] text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all shadow-sm shadow-orange-950/30"
          >
            <BookOpen className="w-4 h-4 text-amber-100 shrink-0" />
            <span>User Guide (PDF)</span>
          </button>
          <button
            type="button"
            onClick={handleManualSync}
            disabled={loading || googleAuthLoading}
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-white/8 border border-slate-700/80 hover:bg-white/14 text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 text-sky-400 ${loading || googleAuthLoading ? 'animate-spin' : ''}`} />
            <span>{loading || googleAuthLoading ? 'Syncing...' : 'Refresh Google Sheet'}</span>
          </button>
          <button
            type="button"
            onClick={handleLockApp}
            className="w-full min-h-[38px] px-3.5 py-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/8 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Lock Admin</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 print-reset-layout flex flex-col min-h-screen">
        {/* Compact Top Bar (Mobile + Desktop) */}
        <header className="no-print sticky top-0 z-30 pt-safe bg-white/94 backdrop-blur-md border-b border-slate-200/90">
          <div className="h-14 px-3.5 sm:px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="lg:hidden shrink-0">
                <AptLogo size="sm" />
              </div>
              <div className="min-w-0">
                <span className="lg:hidden font-display font-bold text-base text-slate-900 truncate block">
                  {activeTab === 'dashboard' ? data.settings.firmName : activeNavMeta?.label || data.settings.firmName}
                </span>
                <span className="hidden lg:block font-display font-bold text-base text-slate-900 truncate">
                  {data.settings.firmName}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <div className="hidden sm:flex items-center gap-2">
                <PWAInstallButton variant="header" />
                <button
                  type="button"
                  onClick={() => handleNavigateTab('guide')}
                  aria-label="Open User Guide and Process Flow Chart"
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200/80 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                >
                  <BookOpen className="w-4 h-4 text-[#C2410C]" />
                  <span>User Guide</span>
                </button>
              </div>
              <button
                type="button"
                onClick={handleManualSync}
                disabled={loading || saving || googleAuthLoading}
                aria-label="Sync Google Sheet"
                className="min-w-[44px] min-h-[44px] sm:min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 active:scale-95 border border-sky-200/80 text-sky-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap transition-all"
              >
                <RefreshCw className={`w-4 h-4 text-sky-600 ${loading || saving || googleAuthLoading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{loading || saving || googleAuthLoading ? 'Syncing...' : 'Sync'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  setMobileQuickAddOpen(true);
                }}
                aria-label="Quick Add Entry"
                className="lg:hidden min-w-[44px] min-h-[44px] px-3 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#D97706] active:scale-95 text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer shadow-xs transition-transform"
              >
                <Plus className="w-4 h-4" />
                <span>Add</span>
              </button>
            </div>
          </div>
          {/* Refined copper-to-mineral spectrum accent hairline */}
          <div className="h-0.5 w-full bg-gradient-to-r from-[#EA580C] via-[#0284C7] to-[#059669]" />
        </header>

        {/* Loading Progress Strip */}
        {(loading || saving) && (
          <div className="no-print h-1 w-full bg-orange-100 overflow-hidden">
            <div className="h-full w-1/2 bg-gradient-to-r from-[#EA580C] via-[#0284C7] to-[#059669] animate-pulse" />
          </div>
        )}

        {/* Screen Body */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-7 pb-24 lg:pb-10 print-reset-layout">
          {activeTab === 'dashboard' && (
            <DashboardScreen
              data={data}
              metrics={metrics}
              isSheetConnected={isSheetConnected}
              googleConnected={googleConnected}
              firebaseConnected={firebaseConnected}
              googleEmail={googleEmail}
              googleAuthLoading={googleAuthLoading}
              linkedSpreadsheetId={sheetConfig.spreadsheetId}
              linkedSpreadsheetTitle={sheetConfig.spreadsheetTitle}
              loading={loading}
              saving={saving}
              onNavigate={setActiveTab}
              onQuickAdd={handleQuickAdd}
              onGoogleSignIn={() => handleGoogleSignIn().catch(() => undefined)}
              onCreateGoogleSheet={handleCreateGoogleSheet}
              onDownloadSheetsReport={handleDownloadSheetsReport}
              onDownloadUserGuide={handleDownloadUserGuide}
            />
          )}

          {activeTab === 'stock' && (
            <StockScreen
              data={data}
              allMetrics={metrics}
              saving={saving}
              carryover={pendingCarryover?.tab === 'stock' ? pendingCarryover.data : null}
              onCarryoverHandled={() => setPendingCarryover(null)}
              onQuickAdd={(type) => handleQuickAdd(type)}
              onSellFromBatch={handleSellFromBatch}
              onSendToRecovery={handleSendToRecovery}
              onAddBatch={handleAddStockBatch}
              onUpdateBatch={handleUpdateStockBatch}
              onDeleteBatch={handleDeleteStockBatch}
              onNotify={(type, msg) => pushToast(type, msg)}
            />
          )}

          {activeTab === 'gate' && (
            <GateScreen
              gateLogs={data.gateLogs}
              stockBatches={data.stockBatches}
              parties={data.parties}
              sales={data.sales}
              existingMaterials={existingMaterials}
              settings={data.settings}
              saving={saving}
              carryover={pendingCarryover?.tab === 'gate' ? pendingCarryover.data : null}
              onCarryoverHandled={() => setPendingCarryover(null)}
              onNotify={(type, msg) => pushToast(type, msg)}
              onAddGateEntry={handleAddGateEntry}
              onDeleteGateEntry={handleDeleteGateEntry}
            />
          )}

          {activeTab === 'purchases' && (
            <PurchasesScreen
              purchases={data.purchases}
              parties={data.parties}
              gateLogs={data.gateLogs}
              settings={data.settings}
              existingMaterials={existingMaterials}
              overdueDays={data.settings.overdueDays}
              saving={saving}
              autoOpenAdd={pendingQuickAdd === 'purchase'}
              onAutoOpenHandled={() => setPendingQuickAdd(null)}
              carryover={pendingCarryover?.tab === 'purchases' ? pendingCarryover.data : null}
              onCarryoverHandled={() => setPendingCarryover(null)}
              onNotify={(type, msg) => pushToast(type, msg)}
              onAdd={handleAddPurchase}
              onUpdate={handleUpdatePurchase}
              onDelete={handleDeletePurchase}
            />
          )}

          {activeTab === 'sales' && (
            <SalesScreen
              sales={data.sales}
              purchases={data.purchases}
              recovery={data.recovery}
              gateLogs={data.gateLogs}
              payments={data.payments}
              parties={data.parties}
              settings={data.settings}
              materialStocks={metrics.materialStocks}
              stockBatches={data.stockBatches}
              overdueDays={data.settings.overdueDays}
              saving={saving}
              autoOpenAdd={pendingQuickAdd === 'sale'}
              onAutoOpenHandled={() => setPendingQuickAdd(null)}
              preselectedBatch={pendingSaleBatch}
              onPreselectedBatchHandled={() => setPendingSaleBatch(null)}
              onNavigateWithCarryover={deliverCarryoverToTab}
              onNotify={(type, msg) => pushToast(type, msg)}
              onAdd={handleAddSale}
              onUpdate={handleUpdateSale}
              onDelete={handleDeleteSale}
            />
          )}

          {activeTab === 'payments' && (
            <PaymentsScreen
              data={data}
              saving={saving}
              autoOpenAdd={pendingQuickAdd === 'payment'}
              onAutoOpenHandled={() => setPendingQuickAdd(null)}
              carryover={pendingCarryover?.tab === 'payments' ? pendingCarryover.data : null}
              onCarryoverHandled={() => setPendingCarryover(null)}
              onNotify={(type, msg) => pushToast(type, msg)}
              onAddPayment={handleAddPayment}
              onDeletePayment={handleDeletePayment}
            />
          )}

          {activeTab === 'recovery' && (
            <RecoveryScreen
              recovery={data.recovery}
              parties={data.parties}
              purchases={data.purchases}
              stockBatches={data.stockBatches}
              existingMaterials={existingMaterials}
              targetRecoveryPercent={data.settings.targetRecoveryPercent}
              saving={saving}
              autoOpenAdd={pendingQuickAdd === 'recovery'}
              onAutoOpenHandled={() => setPendingQuickAdd(null)}
              carryover={pendingCarryover?.tab === 'recovery' ? pendingCarryover.data : null}
              onCarryoverHandled={() => setPendingCarryover(null)}
              onAdd={handleAddRecovery}
              onUpdate={handleUpdateRecovery}
              onDelete={handleDeleteRecovery}
            />
          )}

          {activeTab === 'parties' && (
            <PartiesScreen
              partyBalances={metrics.partyBalances}
              purchases={data.purchases}
              sales={data.sales}
              saving={saving}
              carryover={pendingCarryover?.tab === 'parties' ? pendingCarryover.data : null}
              onCarryoverHandled={() => setPendingCarryover(null)}
              onAdd={handleAddParty}
              onUpdate={handleUpdateParty}
              onDelete={handleDeleteParty}
            />
          )}

          {activeTab === 'payroll' && (
            <PayrollScreen
              employees={data.employees}
              salaryLedger={data.salaryLedger}
              settings={data.settings}
              saving={saving}
              autoOpenPayout={pendingQuickAdd === 'salary'}
              onAutoOpenHandled={() => setPendingQuickAdd(null)}
              onNotify={(type, msg) => pushToast(type, msg)}
              onAddEmployee={handleAddEmployee}
              onUpdateEmployee={handleUpdateEmployee}
              onDeleteEmployee={handleDeleteEmployee}
              onAddSalaryPayout={handleAddSalaryPayout}
              onDeleteSalaryRecord={handleDeleteSalaryRecord}
            />
          )}

          {activeTab === 'expenses' && (
            <ExpensesScreen
              expenses={data.expenses}
              recovery={data.recovery}
              salaryLedger={data.salaryLedger}
              settings={data.settings}
              saving={saving}
              autoOpenAdd={pendingQuickAdd === 'expense'}
              onAutoOpenHandled={() => setPendingQuickAdd(null)}
              carryover={pendingCarryover?.tab === 'expenses' ? pendingCarryover.data : null}
              onCarryoverHandled={() => setPendingCarryover(null)}
              onOpenReports={() => setActiveTab('reports')}
              onNotify={(type, msg) => pushToast(type, msg)}
              onAdd={handleAddExpense}
              onUpdate={handleUpdateExpense}
              onDelete={handleDeleteExpense}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsScreen
              data={data}
              linkedSpreadsheetId={sheetConfig.spreadsheetId}
              saving={saving}
              onQuickAddExpense={() => handleQuickAdd('expense')}
              onAddCapitalEntry={handleAddCapitalEntry}
              onDeleteCapitalEntry={handleDeleteCapitalEntry}
              onNotify={(type, msg) => pushToast(type, msg)}
            />
          )}

          {activeTab === 'guide' && (
            <UserGuideScreen
              data={data}
              autoRedirectEnabled={autoRedirectEnabled}
              onToggleAutoRedirect={handleToggleAutoRedirect}
              onNavigate={handleNavigateTab}
              onDownloadUserGuide={handleDownloadUserGuide}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsScreen
              settings={data.settings}
              sheetConfig={sheetConfig}
              googleEmail={googleEmail}
              googleConnected={googleConnected}
              firebaseConnected={firebaseConnected}
              googleAuthLoading={googleAuthLoading}
              saving={saving}
              loading={loading}
              onGoogleSignIn={() => handleGoogleSignIn().catch(() => undefined)}
              onGoogleSignOut={handleGoogleSignOut}
              onCreateGoogleSheet={handleCreateGoogleSheet}
              onConnectExistingGoogleSheet={handleConnectExistingGoogleSheet}
              onDisconnectGoogleSheet={handleDisconnectGoogleSheet}
              onDownloadSheetsReport={handleDownloadSheetsReport}
              onClearAllData={handleClearAllData}
              onSaveSettings={handleSaveSettings}
              onUpdateSheetConfig={handleUpdateSheetConfig}
              onOpenUserGuide={() => handleNavigateTab('guide')}
              onDownloadUserGuide={handleDownloadUserGuide}
              onLockApp={handleLockApp}
              onResetSession={handleResetSession}
            />
          )}

          {/* Persistent Step-by-Step Next Page Redirect Bar on Every Screen */}
          <WorkflowNavBar activeTab={activeTab} onNavigate={handleNavigateTab} />
        </main>
      </div>

      {/* Mobile Slide-Up "More" Navigation Drawer (Thumb-Zone Ergonomics) */}
      {mobileMoreOpen && (
        <div
          className="no-print lg:hidden fixed inset-0 z-50 flex items-end bg-slate-950/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="More Modules"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMoreOpen(false);
          }}
        >
          <div className="animate-sheet-up w-full max-h-[85dvh] flex flex-col bg-white rounded-t-3xl shadow-2xl overflow-hidden">
            <div className="pt-2.5 pb-1 shrink-0">
              <div className="w-11 h-1.5 bg-slate-300 rounded-full mx-auto" />
            </div>
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100 shrink-0">
              <div>
                <h2 className="text-base font-bold text-slate-900">All Modules &amp; Tools</h2>
                <p className="text-xs text-slate-500">
                  {googleEmail || data.settings.owner} · {data.settings.firmName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                aria-label="Close menu"
                className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto overscroll-contain p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4">
              <div className="grid grid-cols-2 gap-2.5">
                {(
                  [
                    {
                      id: 'gate',
                      label: 'Gate In / Out',
                      sub: 'Camera & Kanta Scale',
                      icon: Truck,
                      tint: 'bg-teal-50 border-teal-200/80 text-teal-800',
                      iconBg: 'bg-teal-600 text-white',
                    },
                    {
                      id: 'recovery',
                      label: 'Recovery',
                      sub: 'Copper Yield Batches',
                      icon: Flame,
                      tint: 'bg-amber-50 border-amber-200/80 text-amber-900',
                      iconBg: 'bg-amber-600 text-white',
                    },
                    {
                      id: 'payments',
                      label: 'Payments & Proofs',
                      sub: 'Cash & Online Receipts',
                      icon: ShieldCheck,
                      tint: 'bg-emerald-50 border-emerald-200/80 text-emerald-900',
                      iconBg: 'bg-emerald-600 text-white',
                    },
                    {
                      id: 'parties',
                      label: 'Parties',
                      sub: 'Suppliers & Buyers',
                      icon: Users,
                      tint: 'bg-indigo-50 border-indigo-200/80 text-indigo-900',
                      iconBg: 'bg-indigo-600 text-white',
                    },
                    {
                      id: 'payroll',
                      label: 'Staff & Salary',
                      sub: 'Rates, OT & Payslips',
                      icon: Briefcase,
                      tint: 'bg-violet-50 border-violet-200/80 text-violet-900',
                      iconBg: 'bg-violet-700 text-white',
                    },
                    {
                      id: 'expenses',
                      label: 'Expenses',
                      sub: 'Transport & Shop Costs',
                      icon: Receipt,
                      tint: 'bg-rose-50 border-rose-200/80 text-rose-900',
                      iconBg: 'bg-rose-600 text-white',
                    },
                    {
                      id: 'reports',
                      label: 'Reports & Ledger',
                      sub: 'Daily Summary & PDF',
                      icon: FileBarChart2,
                      tint: 'bg-sky-50 border-sky-200/80 text-sky-900',
                      iconBg: 'bg-sky-600 text-white',
                    },
                    {
                      id: 'guide',
                      label: 'User Guide & Flow',
                      sub: 'Process Flow Chart',
                      icon: BookOpen,
                      tint: 'bg-orange-50 border-orange-200/80 text-orange-950',
                      iconBg: 'bg-[#C2410C] text-white',
                    },
                  ] as Array<{
                    id: NavTab;
                    label: string;
                    sub: string;
                    icon: React.ComponentType<{ className?: string }>;
                    tint: string;
                    iconBg: string;
                  }>
                ).map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavigateTab(item.id)}
                      className={`min-h-[68px] p-3.5 rounded-2xl border text-left flex items-center gap-3 active:scale-[0.98] transition-all cursor-pointer ${
                        active
                          ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                          : item.tint
                      }`}
                    >
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          active ? 'bg-white/15 text-white' : item.iconBg
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold leading-tight truncate">{item.label}</p>
                        <p className={`text-[11px] mt-0.5 truncate ${active ? 'text-slate-300' : 'opacity-75'}`}>
                          {item.sub}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => handleNavigateTab('settings')}
                className={`w-full min-h-[56px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 active:scale-[0.99] transition-all cursor-pointer ${
                  activeTab === 'settings'
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      activeTab === 'settings' ? 'bg-white/15 text-white' : 'bg-slate-800 text-white'
                    }`}
                  >
                    <Settings className="w-4 h-4" />
                  </div>
                  <div className="text-left min-w-0">
                    <p className="text-sm font-bold leading-tight">Settings &amp; Google Sheet Sync</p>
                    <p className={`text-xs truncate ${activeTab === 'settings' ? 'text-slate-300' : 'text-slate-500'}`}>
                      {sheetConfig.spreadsheetTitle || 'Manage live spreadsheet & business profile'}
                    </p>
                  </div>
                </div>
              </button>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    handleDownloadUserGuide();
                  }}
                  className="min-h-[48px] px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold inline-flex items-center justify-center gap-2 active:scale-95 transition-transform cursor-pointer"
                >
                  <BookOpen className="w-4 h-4 text-[#C2410C] shrink-0" />
                  <span>User Guide PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    handleLockApp();
                  }}
                  className="min-h-[48px] px-3.5 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-2 active:scale-95 transition-transform cursor-pointer"
                >
                  <Lock className="w-4 h-4 text-slate-600 shrink-0" />
                  <span>Lock Admin</span>
                </button>
              </div>
              <div className="flex justify-center">
                <PWAInstallButton variant="card" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Slide-Up Quick Add (+) Sheet */}
      {mobileQuickAddOpen && (
        <div
          className="no-print lg:hidden fixed inset-0 z-50 flex items-end bg-slate-950/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Quick Add Entry"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileQuickAddOpen(false);
          }}
        >
          <div className="animate-sheet-up w-full bg-white rounded-t-3xl shadow-2xl overflow-hidden">
            <div className="pt-2.5 pb-1">
              <div className="w-11 h-1.5 bg-slate-300 rounded-full mx-auto" />
            </div>
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">Quick New Entry</h2>
              <button
                type="button"
                onClick={() => setMobileQuickAddOpen(false)}
                aria-label="Close quick add"
                className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMobileQuickAddOpen(false);
                  handleQuickAdd('purchase');
                }}
                className="min-h-[60px] p-3.5 rounded-2xl bg-blue-600 active:scale-[0.98] text-white text-left flex items-center gap-3 shadow-xs cursor-pointer transition-transform"
              >
                <ShoppingCart className="w-5 h-5 shrink-0" />
                <div>
                  <p className="text-sm font-bold leading-tight">Add Purchase</p>
                  <p className="text-[11px] text-blue-100">Scrap + Rack Batch</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileQuickAddOpen(false);
                  handleQuickAdd('sale');
                }}
                className="min-h-[60px] p-3.5 rounded-2xl bg-emerald-600 active:scale-[0.98] text-white text-left flex items-center gap-3 shadow-xs cursor-pointer transition-transform"
              >
                <IndianRupee className="w-5 h-5 shrink-0" />
                <div>
                  <p className="text-sm font-bold leading-tight">Add Sale</p>
                  <p className="text-[11px] text-emerald-100">Batch-Locked Dispatch</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => handleNavigateTab('gate')}
                className="min-h-[60px] p-3.5 rounded-2xl bg-teal-700 active:scale-[0.98] text-white text-left flex items-center gap-3 shadow-xs cursor-pointer transition-transform"
              >
                <Truck className="w-5 h-5 shrink-0" />
                <div>
                  <p className="text-sm font-bold leading-tight">Gate In / Out</p>
                  <p className="text-[11px] text-teal-100">Camera &amp; Kanta Weight</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileQuickAddOpen(false);
                  handleQuickAdd('recovery');
                }}
                className="min-h-[60px] p-3.5 rounded-2xl bg-amber-600 active:scale-[0.98] text-white text-left flex items-center gap-3 shadow-xs cursor-pointer transition-transform"
              >
                <Flame className="w-5 h-5 shrink-0" />
                <div>
                  <p className="text-sm font-bold leading-tight">Add Recovery</p>
                  <p className="text-[11px] text-amber-100">Log Copper Output</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileQuickAddOpen(false);
                  handleQuickAdd('payment');
                }}
                className="min-h-[56px] p-3 rounded-2xl bg-slate-100 border border-slate-200 active:scale-[0.98] text-slate-900 text-left flex items-center gap-2.5 cursor-pointer transition-transform"
              >
                <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
                <span className="text-xs font-bold leading-tight">Payment Proof</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileQuickAddOpen(false);
                  handleQuickAdd('expense');
                }}
                className="min-h-[56px] p-3 rounded-2xl bg-slate-100 border border-slate-200 active:scale-[0.98] text-slate-900 text-left flex items-center gap-2.5 cursor-pointer transition-transform"
              >
                <Receipt className="w-5 h-5 text-rose-700 shrink-0" />
                <span className="text-xs font-bold leading-tight">Add Expense</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileQuickAddOpen(false);
                  handleQuickAdd('salary');
                }}
                className="col-span-2 min-h-[56px] p-3.5 rounded-2xl bg-indigo-50 border border-indigo-200 active:scale-[0.98] text-indigo-950 text-left flex items-center justify-between gap-2.5 cursor-pointer transition-transform"
              >
                <div className="flex items-center gap-2.5">
                  <Briefcase className="w-5 h-5 text-indigo-700 shrink-0" />
                  <div>
                    <p className="text-xs font-bold leading-tight">Pay Worker Salary / Advance</p>
                    <p className="text-[11px] text-indigo-700/80">Auto-calculated from Salary Structure</p>
                  </div>
                </div>
                <IndianRupee className="w-4 h-4 text-indigo-700 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Navigation Bar (5 thumb-zone tabs) */}
      <nav
        aria-label="Mobile Navigation"
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe shadow-[0_-4px_20px_-6px_rgba(15,23,42,0.08)]"
      >
        <div className="grid grid-cols-5 h-[62px] items-center px-1.5 gap-0.5">
          <button
            type="button"
            onClick={() => handleNavigateTab('dashboard')}
            className={`min-h-[50px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 transition-all ${
              activeTab === 'dashboard' && !mobileMoreOpen
                ? 'bg-orange-50 text-[#C2410C]'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-[11px] font-semibold leading-none mt-0.5">Home</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigateTab('stock')}
            className={`min-h-[50px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 transition-all ${
              activeTab === 'stock' && !mobileMoreOpen
                ? 'bg-amber-50 text-[#B45309]'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Package className="w-5 h-5" />
            <span className="text-[11px] font-semibold leading-none mt-0.5">Stock</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigateTab('purchases')}
            className={`min-h-[50px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 transition-all ${
              activeTab === 'purchases' && !mobileMoreOpen
                ? 'bg-blue-50 text-blue-700'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <ShoppingCart className="w-5 h-5" />
            <span className="text-[11px] font-semibold leading-none mt-0.5">Buy</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigateTab('sales')}
            className={`min-h-[50px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 transition-all ${
              activeTab === 'sales' && !mobileMoreOpen
                ? 'bg-emerald-50 text-emerald-700'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <IndianRupee className="w-5 h-5" />
            <span className="text-[11px] font-semibold leading-none mt-0.5">Sell</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileQuickAddOpen(false);
              setMobileMoreOpen((prev) => !prev);
            }}
            className={`min-h-[50px] rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 transition-all ${
              mobileMoreOpen || isMoreGroupActive
                ? 'bg-slate-900 text-white'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Menu className="w-5 h-5" />
            <span className="text-[11px] font-semibold leading-none mt-0.5">More</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
