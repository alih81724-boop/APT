import { DEFAULT_SETTINGS, isConfiguredUrl } from '../config';
import { buildEmptySheetRows, SHEET_HEADERS } from '../data/seedData';
import {
  ActivePaymentMode,
  AllSheetData,
  AppSettings,
  CapitalEntryType,
  CapitalRecord,
  EmployeeRecord,
  EmployeeStatus,
  ExpenseRecord,
  GateDirection,
  GateLogRecord,
  PartyRecord,
  PartyType,
  PaymentMode,
  PaymentProofType,
  PaymentRecord,
  PurchaseRecord,
  RecoveryRecord,
  SalaryEntryType,
  SalaryPayType,
  SalaryRecord,
  SaleRecord,
  SettingRow,
  SheetConfig,
  SheetName,
  StockBatchRecord,
  StockBatchSource,
  StockBatchStatus,
} from '../types';
import { normalizeDateInput, round2, toNumber } from '../utils/formatters';
import { auth } from './firebaseClient';
import {
  addRowToFirestore,
  clearOperationalRowsInFirestore,
  deleteRowFromFirestore,
  isFirebaseCloudReady,
  loadAllFromFirestore,
  updateRowInFirestore,
} from './firestoreLedger';
import { getGoogleAccessToken } from './googleAuth';
import {
  appendRowToGoogleSheet,
  deleteRowFromGoogleSheet,
  readAllTabsFromGoogleSheet,
  updateRowInGoogleSheet,
} from './googleSheetsDirect';

export { SHEET_HEADERS };

interface ReadResponse {
  rows?: unknown[][];
  error?: string;
}

interface WriteResponse {
  ok?: boolean;
  success?: boolean;
  error?: string;
}

const LOCAL_LEDGER_STORAGE_KEY = 'apt_local_ledger_rows_v1';
const TARGET_50_MIGRATED_KEY = 'apt_recovery_target_50_migrated_v1';
const DUMMY_PURGED_KEY = 'apt_dummy_data_purged_v1';

const KNOWN_DUMMY_MARKERS = [
  'prf-bnk-sample-',
  'prf-upi-sample-',
  'prf-csh-sample-',
  'prf-chq-sample-',
  'gat-in-sample-',
  'gat-out-sample-',
  'prf-bnk-sal-01',
  'prf-upi-sal-02',
  'prf-csh-sal-03',
  'prf-upi-adv-04',
  'bharat scrap traders',
  'shree balaji metal works',
  'al-noor cable recyclers',
  'prime conductors pvt ltd',
  'hindustan wire industries',
  'apex copper alloys',
  'apt-b-261107-01',
  'apt-b-261115-02',
  'apt-b-261122-03',
  'apt-b-261128-04',
  'apt-b-261204-05',
  'apt-b-261208-06',
  'apt-b-261210-07',
  'apt-b-261212-08',
  'apt-r-261110-101',
  'apt-r-261118-102',
  'apt-r-261125-103',
  'apt-r-261201-104',
  'apt-r-261209-105',
  'apt-gin-261210-107',
  'apt-gin-261212-108',
  'apt-gout-261213-201',
  'batch #101 - clean bare bright stripping',
  'batch #102 - furnace smelting run a',
  'batch #103 - granulator & insulation burn',
  'batch #104 - high-grade coil separation',
  'batch #105 - premium millberry recovery',
  'imran ansari',
  'ramesh yadav',
  'salman qureshi',
  'dinesh chauhan',
  'mukesh paswan',
  'sandeep kumar',
  'monthly godown & yard lease',
  'diesel & refractory lining supplies',
  'sorting, stripping & smelting crew wages',
  '3-phase commercial power bill',
  'tempo freight for noida & faridabad deliveries',
  'hdpe sacks, steel strapping & weighbridge slips',
  'wire stripper blades & blower servicing',
  'weighbridge calibration & dispatch stationery',
];

function isDummySeedRow(row: unknown[]): boolean {
  const joined = row.map((c) => String(c ?? '').trim().toLowerCase()).join(' | ');
  return KNOWN_DUMMY_MARKERS.some((marker) => joined.includes(marker));
}

function purgeDummyRowsFromSheet(rows: unknown[][] | undefined, header: string[]): unknown[][] {
  if (!Array.isArray(rows) || rows.length === 0) return [header];
  const kept: unknown[][] = [Array.isArray(rows[0]) && rows[0].length > 0 ? rows[0] : header];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (Array.isArray(r) && !isDummySeedRow(r)) {
      kept.push(r);
    }
  }
  return kept;
}

function purgeDummyVaultEntries(): void {
  try {
    const proofRaw = localStorage.getItem('apt_payment_proof_vault_v1');
    if (proofRaw) {
      const parsed = JSON.parse(proofRaw) as Record<string, unknown>;
      const cleaned: Record<string, unknown> = {};
      Object.entries(parsed).forEach(([k, v]) => {
        const lower = k.toLowerCase();
        if (
          !lower.includes('-sample-') &&
          lower !== 'prf-bnk-sal-01' &&
          lower !== 'prf-upi-sal-02' &&
          lower !== 'prf-csh-sal-03' &&
          lower !== 'prf-upi-adv-04'
        ) {
          cleaned[k] = v;
        }
      });
      localStorage.setItem('apt_payment_proof_vault_v1', JSON.stringify(cleaned));
    }
  } catch {
    // Ignore storage cleanup error
  }
  try {
    const gateRaw = localStorage.getItem('apt_gate_photo_vault_v1');
    if (gateRaw) {
      const parsed = JSON.parse(gateRaw) as Record<string, unknown>;
      const cleaned: Record<string, unknown> = {};
      Object.entries(parsed).forEach(([k, v]) => {
        if (!k.toLowerCase().includes('-sample-')) {
          cleaned[k] = v;
        }
      });
      localStorage.setItem('apt_gate_photo_vault_v1', JSON.stringify(cleaned));
    }
  } catch {
    // Ignore storage cleanup error
  }
}

function loadInitialSessionStore(): Record<SheetName, unknown[][]> {
  const defaults = buildEmptySheetRows();
  try {
    const raw = localStorage.getItem(LOCAL_LEDGER_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Record<SheetName, unknown[][]>>;
    const loadedSettings =
      Array.isArray(parsed.Settings) && parsed.Settings.length > 0
        ? parsed.Settings
        : defaults.Settings;

    // One-time migration: update legacy 85% default in local cache to 50%
    let migratedSettings = loadedSettings;
    let shouldPersist = false;
    if (localStorage.getItem(TARGET_50_MIGRATED_KEY) !== '1') {
      migratedSettings = loadedSettings.map((row, idx) => {
        if (
          idx > 0 &&
          String(row[0] ?? '').trim().toLowerCase() === 'target_recovery_percent' &&
          String(row[1] ?? '').trim() === '85'
        ) {
          shouldPersist = true;
          return [row[0], String(DEFAULT_SETTINGS.targetRecoveryPercent)];
        }
        return row;
      });
      localStorage.setItem(TARGET_50_MIGRATED_KEY, '1');
    }

    let store: Record<SheetName, unknown[][]> = {
      Purchases: Array.isArray(parsed.Purchases) && parsed.Purchases.length > 0 ? parsed.Purchases : defaults.Purchases,
      Sales: Array.isArray(parsed.Sales) && parsed.Sales.length > 0 ? parsed.Sales : defaults.Sales,
      Recovery: Array.isArray(parsed.Recovery) && parsed.Recovery.length > 0 ? parsed.Recovery : defaults.Recovery,
      Parties: Array.isArray(parsed.Parties) && parsed.Parties.length > 0 ? parsed.Parties : defaults.Parties,
      Expenses: Array.isArray(parsed.Expenses) && parsed.Expenses.length > 0 ? parsed.Expenses : defaults.Expenses,
      Payments: Array.isArray(parsed.Payments) && parsed.Payments.length > 0 ? parsed.Payments : defaults.Payments,
      Available_Stock:
        Array.isArray(parsed.Available_Stock) && parsed.Available_Stock.length > 0
          ? parsed.Available_Stock
          : defaults.Available_Stock,
      Gate_Log:
        Array.isArray(parsed.Gate_Log) && parsed.Gate_Log.length > 0
          ? parsed.Gate_Log
          : defaults.Gate_Log,
      Employees:
        Array.isArray(parsed.Employees) && parsed.Employees.length > 0
          ? parsed.Employees
          : defaults.Employees,
      Salary_Ledger:
        Array.isArray(parsed.Salary_Ledger) && parsed.Salary_Ledger.length > 0
          ? parsed.Salary_Ledger
          : defaults.Salary_Ledger,
      Capital_Investment:
        Array.isArray(parsed.Capital_Investment) && parsed.Capital_Investment.length > 0
          ? parsed.Capital_Investment
          : defaults.Capital_Investment,
      Settings: migratedSettings,
    };

    // One-time migration: strip all legacy dummy/sample records while keeping any real user entries
    if (localStorage.getItem(DUMMY_PURGED_KEY) !== '1') {
      store = {
        Purchases: purgeDummyRowsFromSheet(store.Purchases, SHEET_HEADERS.Purchases),
        Sales: purgeDummyRowsFromSheet(store.Sales, SHEET_HEADERS.Sales),
        Recovery: purgeDummyRowsFromSheet(store.Recovery, SHEET_HEADERS.Recovery),
        Parties: purgeDummyRowsFromSheet(store.Parties, SHEET_HEADERS.Parties),
        Expenses: purgeDummyRowsFromSheet(store.Expenses, SHEET_HEADERS.Expenses),
        Payments: purgeDummyRowsFromSheet(store.Payments, SHEET_HEADERS.Payments),
        Available_Stock: purgeDummyRowsFromSheet(store.Available_Stock, SHEET_HEADERS.Available_Stock),
        Gate_Log: purgeDummyRowsFromSheet(store.Gate_Log, SHEET_HEADERS.Gate_Log),
        Employees: purgeDummyRowsFromSheet(store.Employees, SHEET_HEADERS.Employees),
        Salary_Ledger: purgeDummyRowsFromSheet(store.Salary_Ledger, SHEET_HEADERS.Salary_Ledger),
        Capital_Investment: purgeDummyRowsFromSheet(
          store.Capital_Investment,
          SHEET_HEADERS.Capital_Investment
        ),
        Settings: migratedSettings,
      };
      purgeDummyVaultEntries();
      localStorage.setItem(DUMMY_PURGED_KEY, '1');
      shouldPersist = true;
    }

    if (shouldPersist) {
      localStorage.setItem(LOCAL_LEDGER_STORAGE_KEY, JSON.stringify(store));
    }

    return store;
  } catch {
    return defaults;
  }
}

function persistSessionStore(store: Record<SheetName, unknown[][]>): void {
  try {
    localStorage.setItem(LOCAL_LEDGER_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

// Local ledger store starts completely clean (zero dummy data) and persists real user entries locally
// across reloads even before connecting a live Google Sheet.
let sessionRowsStore: Record<SheetName, unknown[][]> = loadInitialSessionStore();

export function clearLocalLedgerData(): void {
  const currentSettings =
    Array.isArray(sessionRowsStore.Settings) && sessionRowsStore.Settings.length > 0
      ? sessionRowsStore.Settings
      : buildEmptySheetRows().Settings;
  sessionRowsStore = {
    ...buildEmptySheetRows(),
    Settings: currentSettings,
  };
  persistSessionStore(sessionRowsStore);
}

export async function clearFirebaseLedgerData(): Promise<void> {
  const user = auth.currentUser;
  if (user && user.emailVerified) {
    await clearOperationalRowsInFirestore(user);
  }
}

export function isFirebaseBackendActive(): boolean {
  return isFirebaseCloudReady();
}

export function isDirectGoogleSheetActive(config: SheetConfig): boolean {
  return Boolean(config.spreadsheetId?.trim()) && Boolean(getGoogleAccessToken());
}

export function isAppsScriptConfigured(config: SheetConfig): boolean {
  return isConfiguredUrl(config.webAppUrl) && config.token.trim().length > 0;
}

export function isAnyLiveSheetConnected(config: SheetConfig): boolean {
  return isFirebaseBackendActive() || isDirectGoogleSheetActive(config) || isAppsScriptConfigured(config);
}

async function fetchSheetRowsAppsScript(config: SheetConfig, sheet: SheetName): Promise<unknown[][]> {
  const separator = config.webAppUrl.includes('?') ? '&' : '?';
  const url = `${config.webAppUrl}${separator}token=${encodeURIComponent(
    config.token
  )}&sheet=${encodeURIComponent(sheet)}`;

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
    });
  } catch {
    throw new Error(
      `Could not reach Google Sheet (${sheet}). Check Web App URL, internet connection, and Apps Script access set to "Anyone".`
    );
  }

  if (!res.ok) {
    throw new Error(`Sheet read failed (${sheet}): HTTP ${res.status}`);
  }

  const text = await res.text();
  let data: ReadResponse;
  try {
    data = JSON.parse(text) as ReadResponse;
  } catch {
    throw new Error(
      `Invalid response from Apps Script for ${sheet}. Make sure the Web App returns JSON and is deployed for "Anyone".`
    );
  }

  if (data.error) {
    throw new Error(`Sheet error (${sheet}): ${data.error}`);
  }

  return Array.isArray(data.rows) ? data.rows : [];
}

async function postSheetAction(
  config: SheetConfig,
  payload:
    | { sheet: SheetName; action: 'add'; row: (string | number)[] }
    | { sheet: SheetName; action: 'update'; rowNumber: number; row: (string | number)[] }
    | { sheet: SheetName; action: 'delete'; rowNumber: number }
): Promise<void> {
  const firebaseUser = auth.currentUser && auth.currentUser.emailVerified ? auth.currentUser : null;

  // Always update local session cache for immediate offline consistency
  const applyLocalMutation = () => {
    const rows = [...sessionRowsStore[payload.sheet]];
    if (payload.action === 'add') {
      rows.push(payload.row);
    } else if (payload.action === 'update') {
      const idx = payload.rowNumber - 1;
      if (idx >= 1 && idx < rows.length) {
        rows[idx] = payload.row;
      }
    } else if (payload.action === 'delete') {
      const idx = payload.rowNumber - 1;
      if (idx >= 1 && idx < rows.length) {
        rows.splice(idx, 1);
      }
    }
    sessionRowsStore = { ...sessionRowsStore, [payload.sheet]: rows };
    persistSessionStore(sessionRowsStore);
  };

  // 1. Firebase Firestore Backend (when signed in with verified Google account)
  if (firebaseUser) {
    if (payload.action === 'add') {
      await addRowToFirestore(firebaseUser, payload.sheet, payload.row);
    } else if (payload.action === 'update') {
      await updateRowInFirestore(firebaseUser, payload.sheet, payload.rowNumber, payload.row);
    } else if (payload.action === 'delete') {
      await deleteRowFromFirestore(firebaseUser, payload.sheet, payload.rowNumber);
    }
    applyLocalMutation();
  }

  // 2. Direct Google Sheets API v4 (OAuth) if linked & active
  const accessToken = getGoogleAccessToken();
  if (config.spreadsheetId?.trim() && accessToken) {
    const spreadsheetId = config.spreadsheetId.trim();
    if (payload.action === 'add') {
      await appendRowToGoogleSheet(accessToken, spreadsheetId, payload.sheet, payload.row);
    } else if (payload.action === 'update') {
      await updateRowInGoogleSheet(
        accessToken,
        spreadsheetId,
        payload.sheet,
        payload.rowNumber,
        payload.row
      );
    } else if (payload.action === 'delete') {
      await deleteRowFromGoogleSheet(accessToken, spreadsheetId, payload.sheet, payload.rowNumber);
    }
    if (!firebaseUser) {
      applyLocalMutation();
    }
    return;
  }

  if (firebaseUser) {
    return;
  }

  // 3. Local Session Store fallback (when not signed in to Firebase and no Apps Script configured)
  if (!isAppsScriptConfigured(config)) {
    applyLocalMutation();
    return;
  }

  // 3. Google Apps Script Web App fallback
  const body = JSON.stringify({
    token: config.token,
    ...payload,
  });

  try {
    const res = await fetch(config.webAppUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      redirect: 'follow',
      body,
    });

    if (!res.ok) {
      throw new Error(`Sheet save failed: HTTP ${res.status}`);
    }

    const text = await res.text();
    if (text.trim()) {
      try {
        const parsed = JSON.parse(text) as WriteResponse;
        if (parsed.error) {
          throw new Error(parsed.error);
        }
      } catch (err) {
        if (err instanceof Error && !err.message.includes('JSON')) {
          throw err;
        }
      }
    }
  } catch (err) {
    if (err instanceof TypeError) {
      try {
        await fetch(config.webAppUrl, {
          method: 'POST',
          mode: 'no-cors',
          headers: {
            'Content-Type': 'text/plain;charset=utf-8',
          },
          body,
        });
        await new Promise((resolve) => setTimeout(resolve, 650));
        return;
      } catch {
        throw new Error('Network error while saving to Google Sheet. Please check connection and try again.');
      }
    }
    throw err instanceof Error ? err : new Error('Error saving to Google Sheet, try again.');
  }
}

function isRowEmpty(row: unknown[]): boolean {
  return !row || row.every((cell) => String(cell ?? '').trim() === '');
}

function normalizePaymentMode(raw: unknown, hasAmount: boolean): PaymentMode {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'cash') return 'Cash';
  if (s === 'upi' || s === 'gpay' || s === 'phonepe' || s === 'paytm') return 'UPI';
  if (s === 'bank transfer' || s === 'bank' || s === 'neft' || s === 'rtgs' || s === 'imps') {
    return 'Bank Transfer';
  }
  if (s === 'cheque' || s === 'check') return 'Cheque';
  if (s === 'unpaid' || !hasAmount) return 'Unpaid';
  return 'Cash';
}

function normalizeActivePaymentMode(raw: unknown): ActivePaymentMode {
  const mode = normalizePaymentMode(raw, true);
  return mode === 'Unpaid' ? 'Cash' : mode;
}

function normalizeProofType(raw: unknown, mode: ActivePaymentMode): PaymentProofType {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'screenshot' || s === 'cash_photo' || s === 'cash_signature' || s === 'cheque_photo') {
    return s;
  }
  if (mode === 'Cash') return 'cash_signature';
  if (mode === 'Cheque') return 'cheque_photo';
  return 'screenshot';
}

function parsePurchases(rows: unknown[][]): PurchaseRecord[] {
  const result: PurchaseRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (isRowEmpty(r)) continue;
    const weightKg = toNumber(r[3]);
    const ratePerKg = toNumber(r[4]);
    const total = round2(weightKg * ratePerKg);
    const paid = toNumber(r[6]);
    const balance = round2(total - paid);
    const paymentMode = normalizePaymentMode(r[8], paid > 0);
    result.push({
      rowNumber: i + 1,
      date: normalizeDateInput(r[0]),
      supplier: String(r[1] ?? '').trim(),
      material: String(r[2] ?? '').trim(),
      weightKg,
      ratePerKg,
      total,
      paid,
      balance,
      paymentMode,
      paymentRef: String(r[9] ?? '').trim(),
      proofId: String(r[10] ?? '').trim(),
      batchId: String(r[11] ?? '').trim() || undefined,
      rackBox: String(r[12] ?? '').trim() || undefined,
    });
  }
  return result;
}

function parseSales(rows: unknown[][]): SaleRecord[] {
  const result: SaleRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (isRowEmpty(r)) continue;
    const weightKg = toNumber(r[3]);
    const ratePerKg = toNumber(r[4]);
    const total = round2(weightKg * ratePerKg);
    const received = toNumber(r[6]);
    const balance = round2(total - received);
    const paymentMode = normalizePaymentMode(r[8], received > 0);
    result.push({
      rowNumber: i + 1,
      date: normalizeDateInput(r[0]),
      buyer: String(r[1] ?? '').trim(),
      material: String(r[2] ?? '').trim(),
      weightKg,
      ratePerKg,
      total,
      received,
      balance,
      paymentMode,
      paymentRef: String(r[9] ?? '').trim(),
      proofId: String(r[10] ?? '').trim(),
      batchId: String(r[11] ?? '').trim() || undefined,
      rackBox: String(r[12] ?? '').trim() || undefined,
    });
  }
  return result;
}

function parseRecovery(rows: unknown[][]): RecoveryRecord[] {
  const result: RecoveryRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (isRowEmpty(r)) continue;
    const inputKg = toNumber(r[2]);
    const copperOutputKg = toNumber(r[3]);
    const recoveryPercent = inputKg > 0 ? round2((copperOutputKg / inputKg) * 100) : 0;
    result.push({
      rowNumber: i + 1,
      date: normalizeDateInput(r[0]),
      inputMaterial: String(r[1] ?? '').trim(),
      inputKg,
      copperOutputKg,
      recoveryPercent,
      recoveryCost: toNumber(r[5]),
      notes: String(r[6] ?? '').trim(),
    });
  }
  return result;
}

function normalizePartyType(raw: unknown): PartyType {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'supplier') return 'Supplier';
  if (s === 'buyer') return 'Buyer';
  if (s === 'both') return 'Both';
  return 'Supplier';
}

function parseParties(rows: unknown[][]): PartyRecord[] {
  const result: PartyRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (isRowEmpty(r)) continue;
    result.push({
      rowNumber: i + 1,
      name: String(r[0] ?? '').trim(),
      type: normalizePartyType(r[1]),
      phone: String(r[2] ?? '').trim(),
      address: String(r[3] ?? '').trim(),
      creditLimit: toNumber(r[4]),
      sheetBalance: toNumber(r[5]),
    });
  }
  return result;
}

function parseExpenses(rows: unknown[][]): ExpenseRecord[] {
  const result: ExpenseRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (isRowEmpty(r)) continue;
    const amount = toNumber(r[2]);
    const paymentMode = normalizePaymentMode(r[4], amount > 0);
    result.push({
      rowNumber: i + 1,
      date: normalizeDateInput(r[0]),
      category: String(r[1] ?? '').trim() || 'Other',
      amount,
      notes: String(r[3] ?? '').trim(),
      paymentMode,
      paymentRef: String(r[5] ?? '').trim(),
      proofId: String(r[6] ?? '').trim(),
    });
  }
  return result;
}

function parsePayments(rows: unknown[][]): PaymentRecord[] {
  const result: PaymentRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (isRowEmpty(r)) continue;
    const rawDir = String(r[1] ?? '').trim().toLowerCase();
    const direction: 'Received' | 'Paid' = rawDir === 'received' || rawDir === 'in' ? 'Received' : 'Paid';
    const rawLinked = String(r[2] ?? '').trim().toLowerCase();
    const linkedType: PaymentRecord['linkedType'] =
      rawLinked === 'purchase'
        ? 'Purchase'
        : rawLinked === 'sale'
        ? 'Sale'
        : rawLinked === 'expense'
        ? 'Expense'
        : 'Settlement';
    const paymentMode = normalizeActivePaymentMode(r[5]);
    result.push({
      rowNumber: i + 1,
      date: normalizeDateInput(r[0]),
      direction,
      linkedType,
      partyName: String(r[3] ?? '').trim(),
      amount: toNumber(r[4]),
      paymentMode,
      referenceNo: String(r[6] ?? '').trim(),
      proofType: normalizeProofType(r[7], paymentMode),
      proofId: String(r[8] ?? '').trim(),
      notes: String(r[9] ?? '').trim(),
    });
  }
  return result;
}

function parseSettings(rows: unknown[][]): { settingRows: SettingRow[]; settings: AppSettings } {
  const settingRows: SettingRow[] = [];
  const map = new Map<string, string>();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (isRowEmpty(r)) continue;
    const key = String(r[0] ?? '').trim();
    const value = String(r[1] ?? '').trim();
    if (!key) continue;
    settingRows.push({ rowNumber: i + 1, key, value });
    map.set(key.toLowerCase(), value);
  }

  const targetRec = toNumber(map.get('target_recovery_percent'));
  const overdue = toNumber(map.get('overdue_days'));

  const settings: AppSettings = {
    firmName: map.get('firm_name') || DEFAULT_SETTINGS.firmName,
    owner: map.get('owner') || DEFAULT_SETTINGS.owner,
    mobile: map.get('mobile') || DEFAULT_SETTINGS.mobile,
    email: map.get('email') || DEFAULT_SETTINGS.email,
    targetRecoveryPercent: targetRec > 0 ? targetRec : DEFAULT_SETTINGS.targetRecoveryPercent,
    overdueDays: overdue > 0 ? overdue : DEFAULT_SETTINGS.overdueDays,
  };

  return { settingRows, settings };
}

function normalizeStockBatchSource(raw: unknown): StockBatchSource {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'recovery') return 'Recovery';
  if (s === 'gate in' || s === 'gate') return 'Gate In';
  if (s === 'opening') return 'Opening';
  return 'Purchase';
}

export function computeBatchStatus(remainingKg: number): StockBatchStatus {
  if (remainingKg <= 0.01) return 'Depleted';
  if (remainingKg < 100) return 'Low Stock';
  return 'Available';
}

function parseStockBatches(rows: unknown[][]): StockBatchRecord[] {
  const result: StockBatchRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (isRowEmpty(r)) continue;
    const initialKg = round2(toNumber(r[4]));
    const consumedKg = round2(toNumber(r[5]));
    const remainingKg = round2(Math.max(0, initialKg - consumedKg));
    const ratePerKg = round2(toNumber(r[7]));
    const stockValue = round2(remainingKg * ratePerKg);
    result.push({
      rowNumber: i + 1,
      batchId: String(r[0] ?? '').trim() || `APT-B-ROW${i + 1}`,
      date: normalizeDateInput(r[1]),
      material: String(r[2] ?? '').trim() || 'Copper',
      rackBox: String(r[3] ?? '').trim() || 'Unassigned Rack',
      initialKg,
      consumedKg,
      remainingKg,
      ratePerKg,
      stockValue,
      sourceType: normalizeStockBatchSource(r[9]),
      gatePassNo: String(r[10] ?? '').trim(),
      status: computeBatchStatus(remainingKg),
    });
  }
  return result;
}

function parseGateLogs(rows: unknown[][]): GateLogRecord[] {
  const result: GateLogRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (isRowEmpty(r)) continue;
    const rawDir = String(r[2] ?? '').trim().toLowerCase();
    const direction: GateDirection = rawDir.includes('out') ? 'Gate Out' : 'Gate In';
    const grossKg = round2(toNumber(r[8]));
    const tareKg = round2(toNumber(r[9]));
    const rawNet = round2(toNumber(r[10]));
    const netScaleKg = rawNet > 0 ? rawNet : round2(Math.max(0, grossKg - tareKg));
    result.push({
      rowNumber: i + 1,
      date: normalizeDateInput(r[0]),
      time: String(r[1] ?? '').trim(),
      direction,
      gatePassNo: String(r[3] ?? '').trim() || `APT-GP-${i + 1}`,
      vehicleNo: String(r[4] ?? '').trim(),
      driverName: String(r[5] ?? '').trim(),
      partyName: String(r[6] ?? '').trim(),
      material: String(r[7] ?? '').trim(),
      grossKg,
      tareKg,
      netScaleKg,
      rackBox: String(r[11] ?? '').trim(),
      batchId: String(r[12] ?? '').trim(),
      photoId: String(r[13] ?? '').trim(),
      notes: String(r[14] ?? '').trim(),
    });
  }
  return result;
}

function normalizeSalaryPayType(raw: unknown): SalaryPayType {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s.includes('daily') || s.includes('day')) return 'Daily Wage';
  if (s.includes('kg') || s.includes('piece')) return 'Per-Kg Piece Rate';
  return 'Monthly';
}

function normalizeEmployeeStatus(raw: unknown): EmployeeStatus {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'on leave' || s === 'leave') return 'On Leave';
  if (s === 'inactive' || s === 'left' || s === 'terminated') return 'Inactive';
  return 'Active';
}

function normalizeSalaryEntryType(raw: unknown): SalaryEntryType {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'advance') return 'Advance';
  if (s === 'bonus') return 'Bonus';
  return 'Salary Payout';
}

function parseEmployees(rows: unknown[][]): EmployeeRecord[] {
  const result: EmployeeRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (isRowEmpty(r)) continue;
    result.push({
      rowNumber: i + 1,
      employeeId: String(r[0] ?? '').trim() || `APT-EMP-${String(i).padStart(3, '0')}`,
      name: String(r[1] ?? '').trim(),
      role: String(r[2] ?? '').trim() || 'Yard Helper / Labour',
      department: String(r[3] ?? '').trim() || 'Yard & Logistics',
      phone: String(r[4] ?? '').trim(),
      joiningDate: normalizeDateInput(r[5]),
      payType: normalizeSalaryPayType(r[6]),
      basicRate: round2(toNumber(r[7])),
      hraAllowance: round2(toNumber(r[8])),
      foodTravelAllowance: round2(toNumber(r[9])),
      overtimeRatePerHr: round2(toNumber(r[10])),
      pfEsiDeduction: round2(toNumber(r[11])),
      advanceBalance: round2(toNumber(r[12])),
      bankOrUpi: String(r[13] ?? '').trim(),
      status: normalizeEmployeeStatus(r[14]),
    });
  }
  return result;
}

function parseSalaryLedger(rows: unknown[][]): SalaryRecord[] {
  const result: SalaryRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (isRowEmpty(r)) continue;
    const paidAmount = round2(toNumber(r[15]));
    const paymentMode = normalizePaymentMode(r[16], paidAmount > 0);
    result.push({
      rowNumber: i + 1,
      date: normalizeDateInput(r[0]),
      salaryMonth: String(r[1] ?? '').trim() || normalizeDateInput(r[0]).slice(0, 7),
      entryType: normalizeSalaryEntryType(r[2]),
      employeeId: String(r[3] ?? '').trim(),
      employeeName: String(r[4] ?? '').trim(),
      role: String(r[5] ?? '').trim(),
      payType: normalizeSalaryPayType(r[6]),
      unitsWorked: round2(toNumber(r[7])),
      workingDays: Math.max(1, round2(toNumber(r[8]) || 26)),
      overtimeHours: round2(toNumber(r[9])),
      grossEarned: round2(toNumber(r[10])),
      bonus: round2(toNumber(r[11])),
      advanceDeducted: round2(toNumber(r[12])),
      otherDeduction: round2(toNumber(r[13])),
      netPayable: round2(toNumber(r[14])),
      paidAmount,
      paymentMode,
      paymentRef: String(r[17] ?? '').trim(),
      proofId: String(r[18] ?? '').trim(),
      notes: String(r[19] ?? '').trim(),
    });
  }
  return result;
}

function normalizeCapitalEntryType(raw: unknown): CapitalEntryType {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s.includes('working')) return 'Additional Working Capital';
  if (s.includes('loan in') || s.includes('partner loan')) return 'Partner Loan In';
  if (s.includes('drawing') || s.includes('withdraw')) return 'Drawing / Withdrawal';
  if (s.includes('repay')) return 'Loan Repayment';
  return 'Capital Introduced';
}

function parseCapitalEntries(rows: unknown[][]): CapitalRecord[] {
  const result: CapitalRecord[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (isRowEmpty(r)) continue;
    const amount = round2(toNumber(r[3]));
    const paymentMode = normalizePaymentMode(r[4], amount > 0);
    result.push({
      rowNumber: i + 1,
      date: normalizeDateInput(r[0]),
      entryType: normalizeCapitalEntryType(r[1]),
      investorOrSource: String(r[2] ?? '').trim() || 'Owner Capital',
      amount,
      paymentMode,
      paymentRef: String(r[5] ?? '').trim(),
      notes: String(r[6] ?? '').trim(),
    });
  }
  return result;
}

export async function loadAllSheetData(config: SheetConfig): Promise<AllSheetData> {
  let purchaseRows: unknown[][];
  let saleRows: unknown[][];
  let recoveryRows: unknown[][];
  let partyRows: unknown[][];
  let expenseRows: unknown[][];
  let paymentRows: unknown[][] = [SHEET_HEADERS.Payments];
  let stockBatchRows: unknown[][] = [SHEET_HEADERS.Available_Stock];
  let gateLogRows: unknown[][] = [SHEET_HEADERS.Gate_Log];
  let employeeRows: unknown[][] = [SHEET_HEADERS.Employees];
  let salaryLedgerRows: unknown[][] = [SHEET_HEADERS.Salary_Ledger];
  let capitalRows: unknown[][] = [SHEET_HEADERS.Capital_Investment];
  let settingRawRows: unknown[][];

  const accessToken = getGoogleAccessToken();
  const firebaseUser = auth.currentUser && auth.currentUser.emailVerified ? auth.currentUser : null;

  if (config.spreadsheetId?.trim() && accessToken) {
    const allTabs = await readAllTabsFromGoogleSheet(accessToken, config.spreadsheetId.trim());
    purchaseRows = allTabs.Purchases;
    saleRows = allTabs.Sales;
    recoveryRows = allTabs.Recovery;
    partyRows = allTabs.Parties;
    expenseRows = allTabs.Expenses;
    paymentRows = allTabs.Payments || [SHEET_HEADERS.Payments];
    stockBatchRows = allTabs.Available_Stock || [SHEET_HEADERS.Available_Stock];
    gateLogRows = allTabs.Gate_Log || [SHEET_HEADERS.Gate_Log];
    employeeRows = allTabs.Employees || [SHEET_HEADERS.Employees];
    salaryLedgerRows = allTabs.Salary_Ledger || [SHEET_HEADERS.Salary_Ledger];
    capitalRows = allTabs.Capital_Investment || [SHEET_HEADERS.Capital_Investment];
    settingRawRows = allTabs.Settings;

    // Cache the latest live Google Sheet snapshot locally so reloads show real data immediately.
    sessionRowsStore = {
      Purchases: purchaseRows,
      Sales: saleRows,
      Recovery: recoveryRows,
      Parties: partyRows,
      Expenses: expenseRows,
      Payments: paymentRows,
      Available_Stock: stockBatchRows,
      Gate_Log: gateLogRows,
      Employees: employeeRows,
      Salary_Ledger: salaryLedgerRows,
      Capital_Investment: capitalRows,
      Settings: settingRawRows,
    };
    persistSessionStore(sessionRowsStore);
  } else if (firebaseUser) {
    const cloudTabs = await loadAllFromFirestore(firebaseUser, sessionRowsStore);
    purchaseRows = cloudTabs.Purchases;
    saleRows = cloudTabs.Sales;
    recoveryRows = cloudTabs.Recovery;
    partyRows = cloudTabs.Parties;
    expenseRows = cloudTabs.Expenses;
    paymentRows = cloudTabs.Payments || [SHEET_HEADERS.Payments];
    stockBatchRows = cloudTabs.Available_Stock || [SHEET_HEADERS.Available_Stock];
    gateLogRows = cloudTabs.Gate_Log || [SHEET_HEADERS.Gate_Log];
    employeeRows = cloudTabs.Employees || [SHEET_HEADERS.Employees];
    salaryLedgerRows = cloudTabs.Salary_Ledger || [SHEET_HEADERS.Salary_Ledger];
    capitalRows = cloudTabs.Capital_Investment || [SHEET_HEADERS.Capital_Investment];
    settingRawRows = cloudTabs.Settings;

    sessionRowsStore = {
      Purchases: purchaseRows,
      Sales: saleRows,
      Recovery: recoveryRows,
      Parties: partyRows,
      Expenses: expenseRows,
      Payments: paymentRows,
      Available_Stock: stockBatchRows,
      Gate_Log: gateLogRows,
      Employees: employeeRows,
      Salary_Ledger: salaryLedgerRows,
      Capital_Investment: capitalRows,
      Settings: settingRawRows,
    };
    persistSessionStore(sessionRowsStore);
  } else if (isAppsScriptConfigured(config)) {
    [purchaseRows, saleRows, recoveryRows, partyRows, expenseRows, settingRawRows] =
      await Promise.all([
        fetchSheetRowsAppsScript(config, 'Purchases'),
        fetchSheetRowsAppsScript(config, 'Sales'),
        fetchSheetRowsAppsScript(config, 'Recovery'),
        fetchSheetRowsAppsScript(config, 'Parties'),
        fetchSheetRowsAppsScript(config, 'Expenses'),
        fetchSheetRowsAppsScript(config, 'Settings'),
      ]);
    try {
      paymentRows = await fetchSheetRowsAppsScript(config, 'Payments');
    } catch {
      paymentRows = [SHEET_HEADERS.Payments];
    }
    try {
      stockBatchRows = await fetchSheetRowsAppsScript(config, 'Available_Stock');
    } catch {
      stockBatchRows = [SHEET_HEADERS.Available_Stock];
    }
    try {
      gateLogRows = await fetchSheetRowsAppsScript(config, 'Gate_Log');
    } catch {
      gateLogRows = [SHEET_HEADERS.Gate_Log];
    }
    try {
      employeeRows = await fetchSheetRowsAppsScript(config, 'Employees');
    } catch {
      employeeRows = [SHEET_HEADERS.Employees];
    }
    try {
      salaryLedgerRows = await fetchSheetRowsAppsScript(config, 'Salary_Ledger');
    } catch {
      salaryLedgerRows = [SHEET_HEADERS.Salary_Ledger];
    }
    try {
      capitalRows = await fetchSheetRowsAppsScript(config, 'Capital_Investment');
    } catch {
      capitalRows = [SHEET_HEADERS.Capital_Investment];
    }
  } else {
    purchaseRows = sessionRowsStore.Purchases;
    saleRows = sessionRowsStore.Sales;
    recoveryRows = sessionRowsStore.Recovery;
    partyRows = sessionRowsStore.Parties;
    expenseRows = sessionRowsStore.Expenses;
    paymentRows = sessionRowsStore.Payments || [SHEET_HEADERS.Payments];
    stockBatchRows = sessionRowsStore.Available_Stock || [SHEET_HEADERS.Available_Stock];
    gateLogRows = sessionRowsStore.Gate_Log || [SHEET_HEADERS.Gate_Log];
    employeeRows = sessionRowsStore.Employees || [SHEET_HEADERS.Employees];
    salaryLedgerRows = sessionRowsStore.Salary_Ledger || [SHEET_HEADERS.Salary_Ledger];
    capitalRows = sessionRowsStore.Capital_Investment || [SHEET_HEADERS.Capital_Investment];
    settingRawRows = sessionRowsStore.Settings;
  }

  const { settingRows, settings } = parseSettings(settingRawRows);

  return {
    purchases: parsePurchases(purchaseRows),
    sales: parseSales(saleRows),
    recovery: parseRecovery(recoveryRows),
    parties: parseParties(partyRows),
    expenses: parseExpenses(expenseRows),
    payments: parsePayments(paymentRows),
    stockBatches: parseStockBatches(stockBatchRows),
    gateLogs: parseGateLogs(gateLogRows),
    employees: parseEmployees(employeeRows),
    salaryLedger: parseSalaryLedger(salaryLedgerRows),
    capitalEntries: parseCapitalEntries(capitalRows),
    settingRows,
    settings,
  };
}

// Row builders following the exact column orders specified

export function buildPurchaseRow(input: {
  date: string;
  supplier: string;
  material: string;
  weightKg: number;
  ratePerKg: number;
  paid: number;
  paymentMode?: PaymentMode;
  paymentRef?: string;
  proofId?: string;
  batchId?: string;
  rackBox?: string;
}): (string | number)[] {
  const total = round2(input.weightKg * input.ratePerKg);
  const balance = round2(total - input.paid);
  const mode: PaymentMode = input.paid > 0 ? input.paymentMode || 'Cash' : 'Unpaid';
  return [
    input.date,
    input.supplier.trim(),
    input.material.trim(),
    round2(input.weightKg),
    round2(input.ratePerKg),
    total,
    round2(input.paid),
    balance,
    mode,
    input.paid > 0 ? (input.paymentRef || '').trim() : '',
    input.paid > 0 ? (input.proofId || '').trim() : '',
    (input.batchId || '').trim(),
    (input.rackBox || '').trim(),
  ];
}

export function buildSaleRow(input: {
  date: string;
  buyer: string;
  material: string;
  weightKg: number;
  ratePerKg: number;
  received: number;
  paymentMode?: PaymentMode;
  paymentRef?: string;
  proofId?: string;
  batchId?: string;
  rackBox?: string;
}): (string | number)[] {
  const total = round2(input.weightKg * input.ratePerKg);
  const balance = round2(total - input.received);
  const mode: PaymentMode = input.received > 0 ? input.paymentMode || 'Cash' : 'Unpaid';
  return [
    input.date,
    input.buyer.trim(),
    input.material.trim(),
    round2(input.weightKg),
    round2(input.ratePerKg),
    total,
    round2(input.received),
    balance,
    mode,
    input.received > 0 ? (input.paymentRef || '').trim() : '',
    input.received > 0 ? (input.proofId || '').trim() : '',
    (input.batchId || '').trim(),
    (input.rackBox || '').trim(),
  ];
}

export function buildRecoveryRow(input: {
  date: string;
  inputMaterial: string;
  inputKg: number;
  copperOutputKg: number;
  recoveryCost: number;
  notes: string;
}): (string | number)[] {
  const pct = input.inputKg > 0 ? round2((input.copperOutputKg / input.inputKg) * 100) : 0;
  return [
    input.date,
    input.inputMaterial.trim(),
    round2(input.inputKg),
    round2(input.copperOutputKg),
    Number(pct.toFixed(2)),
    round2(input.recoveryCost),
    input.notes.trim(),
  ];
}

export function buildPartyRow(input: {
  name: string;
  type: PartyType;
  phone: string;
  address: string;
  creditLimit: number;
  balance: number;
}): (string | number)[] {
  return [
    input.name.trim(),
    input.type,
    input.phone.trim(),
    input.address.trim(),
    round2(input.creditLimit),
    round2(input.balance),
  ];
}

export function buildExpenseRow(input: {
  date: string;
  category: string;
  amount: number;
  notes: string;
  paymentMode?: PaymentMode;
  paymentRef?: string;
  proofId?: string;
}): (string | number)[] {
  const mode: PaymentMode = input.amount > 0 ? input.paymentMode || 'Cash' : 'Unpaid';
  return [
    input.date,
    input.category.trim(),
    round2(input.amount),
    input.notes.trim(),
    mode,
    (input.paymentRef || '').trim(),
    (input.proofId || '').trim(),
  ];
}

export function buildPaymentRow(input: {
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
}): (string | number)[] {
  return [
    input.date,
    input.direction,
    input.linkedType,
    input.partyName.trim(),
    round2(input.amount),
    input.paymentMode,
    input.referenceNo.trim(),
    input.proofType,
    input.proofId.trim(),
    input.notes.trim(),
  ];
}

export function buildStockBatchRow(input: {
  batchId: string;
  date: string;
  material: string;
  rackBox: string;
  initialKg: number;
  consumedKg: number;
  ratePerKg: number;
  sourceType: StockBatchSource;
  gatePassNo?: string;
}): (string | number)[] {
  const initialKg = round2(Math.max(0, input.initialKg));
  const consumedKg = round2(Math.max(0, input.consumedKg));
  const remainingKg = round2(Math.max(0, initialKg - consumedKg));
  const ratePerKg = round2(Math.max(0, input.ratePerKg));
  const stockValue = round2(remainingKg * ratePerKg);
  const status = computeBatchStatus(remainingKg);
  return [
    input.batchId.trim(),
    input.date,
    input.material.trim(),
    input.rackBox.trim() || 'Rack A - Box 01',
    initialKg,
    consumedKg,
    remainingKg,
    ratePerKg,
    stockValue,
    input.sourceType,
    (input.gatePassNo || '').trim(),
    status,
  ];
}

export function buildGateLogRow(input: {
  date: string;
  time: string;
  direction: GateDirection;
  gatePassNo: string;
  vehicleNo: string;
  driverName: string;
  partyName: string;
  material: string;
  grossKg: number;
  tareKg: number;
  netScaleKg: number;
  rackBox?: string;
  batchId?: string;
  photoId?: string;
  notes?: string;
}): (string | number)[] {
  const gross = round2(Math.max(0, input.grossKg));
  const tare = round2(Math.max(0, input.tareKg));
  const net = round2(input.netScaleKg > 0 ? input.netScaleKg : Math.max(0, gross - tare));
  return [
    input.date,
    input.time.trim(),
    input.direction,
    input.gatePassNo.trim(),
    input.vehicleNo.trim().toUpperCase(),
    input.driverName.trim(),
    input.partyName.trim(),
    input.material.trim(),
    gross,
    tare,
    net,
    (input.rackBox || '').trim(),
    (input.batchId || '').trim(),
    (input.photoId || '').trim(),
    (input.notes || '').trim(),
  ];
}

export function buildEmployeeRow(input: {
  employeeId: string;
  name: string;
  role: string;
  department: string;
  phone: string;
  joiningDate: string;
  payType: SalaryPayType;
  basicRate: number;
  hraAllowance: number;
  foodTravelAllowance: number;
  overtimeRatePerHr: number;
  pfEsiDeduction: number;
  advanceBalance: number;
  bankOrUpi: string;
  status: EmployeeStatus;
}): (string | number)[] {
  return [
    input.employeeId.trim(),
    input.name.trim(),
    input.role.trim(),
    input.department.trim(),
    input.phone.trim(),
    input.joiningDate,
    input.payType,
    round2(Math.max(0, input.basicRate)),
    round2(Math.max(0, input.hraAllowance)),
    round2(Math.max(0, input.foodTravelAllowance)),
    round2(Math.max(0, input.overtimeRatePerHr)),
    round2(Math.max(0, input.pfEsiDeduction)),
    round2(Math.max(0, input.advanceBalance)),
    input.bankOrUpi.trim(),
    input.status,
  ];
}

export function buildSalaryRow(input: {
  date: string;
  salaryMonth: string;
  entryType: SalaryEntryType;
  employeeId: string;
  employeeName: string;
  role: string;
  payType: SalaryPayType;
  unitsWorked: number;
  workingDays: number;
  overtimeHours: number;
  grossEarned: number;
  bonus: number;
  advanceDeducted: number;
  otherDeduction: number;
  netPayable: number;
  paidAmount: number;
  paymentMode?: PaymentMode;
  paymentRef?: string;
  proofId?: string;
  notes?: string;
}): (string | number)[] {
  const paid = round2(Math.max(0, input.paidAmount));
  const mode: PaymentMode = paid > 0 ? input.paymentMode || 'Cash' : 'Unpaid';
  return [
    input.date,
    input.salaryMonth.trim(),
    input.entryType,
    input.employeeId.trim(),
    input.employeeName.trim(),
    input.role.trim(),
    input.payType,
    round2(Math.max(0, input.unitsWorked)),
    Math.max(1, round2(input.workingDays || 26)),
    round2(Math.max(0, input.overtimeHours)),
    round2(Math.max(0, input.grossEarned)),
    round2(Math.max(0, input.bonus)),
    round2(Math.max(0, input.advanceDeducted)),
    round2(Math.max(0, input.otherDeduction)),
    round2(Math.max(0, input.netPayable)),
    paid,
    mode,
    paid > 0 ? (input.paymentRef || '').trim() : '',
    paid > 0 ? (input.proofId || '').trim() : '',
    (input.notes || '').trim(),
  ];
}

export function buildCapitalRow(input: {
  date: string;
  entryType: CapitalEntryType;
  investorOrSource: string;
  amount: number;
  paymentMode?: PaymentMode;
  paymentRef?: string;
  notes?: string;
}): (string | number)[] {
  const amt = round2(Math.max(0, input.amount));
  const mode: PaymentMode = amt > 0 ? input.paymentMode || 'Bank Transfer' : 'Unpaid';
  return [
    input.date,
    input.entryType,
    input.investorOrSource.trim() || 'Owner Capital',
    amt,
    mode,
    (input.paymentRef || '').trim(),
    (input.notes || '').trim(),
  ];
}

export async function addSheetRow(
  config: SheetConfig,
  sheet: SheetName,
  row: (string | number)[]
): Promise<void> {
  await postSheetAction(config, { sheet, action: 'add', row });
}

export async function updateSheetRow(
  config: SheetConfig,
  sheet: SheetName,
  rowNumber: number,
  row: (string | number)[]
): Promise<void> {
  await postSheetAction(config, { sheet, action: 'update', rowNumber, row });
}

export async function deleteSheetRow(
  config: SheetConfig,
  sheet: SheetName,
  rowNumber: number
): Promise<void> {
  await postSheetAction(config, { sheet, action: 'delete', rowNumber });
}

export async function saveAllSettings(
  config: SheetConfig,
  existingRows: SettingRow[],
  nextSettings: AppSettings
): Promise<void> {
  const entries: Array<[string, string]> = [
    ['Firm_Name', nextSettings.firmName.trim()],
    ['Owner', nextSettings.owner.trim()],
    ['Mobile', nextSettings.mobile.trim()],
    ['Email', nextSettings.email.trim()],
    ['Target_Recovery_Percent', String(nextSettings.targetRecoveryPercent)],
    ['Overdue_Days', String(nextSettings.overdueDays)],
  ];

  const existingByKey = new Map<string, SettingRow>();
  for (const row of existingRows) {
    existingByKey.set(row.key.toLowerCase(), row);
  }

  for (const [key, value] of entries) {
    const match = existingByKey.get(key.toLowerCase());
    if (match) {
      if (match.value !== value) {
        await updateSheetRow(config, 'Settings', match.rowNumber, [key, value]);
      }
    } else {
      await addSheetRow(config, 'Settings', [key, value]);
    }
  }
}
