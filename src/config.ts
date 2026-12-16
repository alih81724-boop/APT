import { AppSettings, SheetConfig } from './types';

/**
 * Google Apps Script Web App connection defaults.
 * You can paste your deployed Web App URL and Secret Token here,
 * set VITE_APPS_SCRIPT_URL / VITE_APPS_SCRIPT_TOKEN in .env,
 * or configure them inside the app under Settings -> Google Sheet Connection.
 */
export const DEFAULT_APPS_SCRIPT_URL =
  (import.meta.env.VITE_APPS_SCRIPT_URL as string | undefined)?.trim() || '';

export const DEFAULT_APPS_SCRIPT_TOKEN =
  (import.meta.env.VITE_APPS_SCRIPT_TOKEN as string | undefined)?.trim() || '';

export const DEFAULT_ADMIN_EMAIL = 'alih81724@gmail.com';

export const DEFAULT_SETTINGS: AppSettings = {
  firmName: 'Arsh Prime Trading',
  owner: 'Haider Ali',
  mobile: '8279910172',
  email: 'alih81724@gmail.com',
  targetRecoveryPercent: 50,
  overdueDays: 30,
};

export const SUGGESTED_MATERIALS = [
  'Copper',
  'Copper Wire Scrap',
  'Mixed Copper Scrap',
  'Armature Scrap',
  'Motor Winding Scrap',
  'Cable Scrap',
  'Brass-Copper Mix',
];

export const EXPENSE_CATEGORIES = [
  'Transport',
  'Labour',
  'Staff Salary',
  'Electricity',
  'Furnace / Fuel',
  'Rent',
  'Packaging',
  'Maintenance',
  'Office / Misc',
];

export const EMPLOYEE_ROLES = [
  'Plant Supervisor',
  'Furnace Operator',
  'Wire Stripper / Sorter',
  'Weighbridge / Gate Operator',
  'Driver / Loader',
  'Accountant / Munshi',
  'Yard Helper / Labour',
  'Security Guard',
];

export const EMPLOYEE_DEPARTMENTS = [
  'Smelting & Recovery',
  'Sorting & Stripping',
  'Gate & Weighbridge',
  'Yard & Logistics',
  'Accounts & Admin',
  'Security',
];

export const SUGGESTED_RACKS_BOXES = [
  'Vault Rack 1 - Box 01',
  'Vault Rack 1 - Box 02',
  'Vault Rack 2 - Box 01',
  'Rack A - Box 01',
  'Rack A - Box 02',
  'Rack B - Box 01',
  'Rack B - Box 02',
  'Rack C - Bin 01',
  'Scrap Bay 1 - Crate 01',
  'Scrap Bay 2 - Crate 01',
];

const SESSION_CONFIG_KEY = 'apt_session_sheet_config';
const LINKED_SHEET_META_KEY = 'apt_linked_google_sheet_meta';

export function isConfiguredUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.includes('YOUR_SCRIPT_ID') || trimmed.includes('PASTE YOUR')) return false;
  return /^https?:\/\/.+/i.test(trimmed);
}

function loadLinkedSheetMeta(): { spreadsheetId: string; spreadsheetTitle: string } {
  try {
    const raw = localStorage.getItem(LINKED_SHEET_META_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { spreadsheetId?: string; spreadsheetTitle?: string };
      return {
        spreadsheetId: (parsed.spreadsheetId || '').trim(),
        spreadsheetTitle: (parsed.spreadsheetTitle || '').trim(),
      };
    }
  } catch {
    // Ignore localStorage errors
  }
  return { spreadsheetId: '', spreadsheetTitle: '' };
}

export function saveLinkedSheetMeta(spreadsheetId: string, spreadsheetTitle: string): void {
  try {
    if (!spreadsheetId.trim()) {
      localStorage.removeItem(LINKED_SHEET_META_KEY);
      return;
    }
    localStorage.setItem(
      LINKED_SHEET_META_KEY,
      JSON.stringify({
        spreadsheetId: spreadsheetId.trim(),
        spreadsheetTitle: spreadsheetTitle.trim(),
      })
    );
  } catch {
    // Ignore localStorage errors
  }
}

export function loadSessionSheetConfig(): SheetConfig {
  const linked = loadLinkedSheetMeta();
  try {
    const raw = sessionStorage.getItem(SESSION_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SheetConfig>;
      return {
        webAppUrl: (parsed.webAppUrl ?? DEFAULT_APPS_SCRIPT_URL).trim(),
        token: (parsed.token ?? DEFAULT_APPS_SCRIPT_TOKEN).trim(),
        spreadsheetId: (parsed.spreadsheetId ?? linked.spreadsheetId).trim(),
        spreadsheetTitle: (parsed.spreadsheetTitle ?? linked.spreadsheetTitle).trim(),
      };
    }
  } catch {
    // Ignore sessionStorage errors
  }
  return {
    webAppUrl: DEFAULT_APPS_SCRIPT_URL,
    token: DEFAULT_APPS_SCRIPT_TOKEN,
    spreadsheetId: linked.spreadsheetId,
    spreadsheetTitle: linked.spreadsheetTitle,
  };
}

export function saveSessionSheetConfig(config: SheetConfig): void {
  saveLinkedSheetMeta(config.spreadsheetId || '', config.spreadsheetTitle || '');
  try {
    sessionStorage.setItem(
      SESSION_CONFIG_KEY,
      JSON.stringify({
        webAppUrl: config.webAppUrl.trim(),
        token: config.token.trim(),
        spreadsheetId: (config.spreadsheetId || '').trim(),
        spreadsheetTitle: (config.spreadsheetTitle || '').trim(),
      })
    );
  } catch {
    // Ignore sessionStorage errors
  }
}

export function clearSessionSheetConfig(): void {
  try {
    sessionStorage.removeItem(SESSION_CONFIG_KEY);
  } catch {
    // Ignore sessionStorage errors
  }
}

export const APPS_SCRIPT_TEMPLATE = `// Paste into Google Sheets -> Extensions -> Apps Script -> Deploy as Web App (Execute as: Me, Who has access: Anyone)
const SECRET_TOKEN = "CHANGE_THIS_SECRET_TOKEN";

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  const token = (e.parameter && e.parameter.token) || "";
  if (token !== SECRET_TOKEN) return jsonOut({ error: "Unauthorized token" });
  const sheetName = (e.parameter && e.parameter.sheet) || "";
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) return jsonOut({ error: "Sheet not found: " + sheetName });
  const rows = sheet.getDataRange().getValues();
  return jsonOut({ rows: rows });
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || "{}");
    if (body.token !== SECRET_TOKEN) return jsonOut({ error: "Unauthorized token" });
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(body.sheet);
    if (!sheet) return jsonOut({ error: "Sheet not found: " + body.sheet });

    if (body.action === "add") {
      sheet.appendRow(body.row);
      return jsonOut({ ok: true, action: "add" });
    }
    if (body.action === "update") {
      const rowNum = Number(body.rowNumber);
      if (!rowNum || rowNum < 2) return jsonOut({ error: "Invalid rowNumber" });
      sheet.getRange(rowNum, 1, 1, body.row.length).setValues([body.row]);
      return jsonOut({ ok: true, action: "update", rowNumber: rowNum });
    }
    if (body.action === "delete") {
      const rowNum = Number(body.rowNumber);
      if (!rowNum || rowNum < 2) return jsonOut({ error: "Invalid rowNumber" });
      sheet.deleteRow(rowNum);
      return jsonOut({ ok: true, action: "delete", rowNumber: rowNum });
    }
    return jsonOut({ error: "Unknown action" });
  } catch (err) {
    return jsonOut({ error: String(err) });
  }
}`;
