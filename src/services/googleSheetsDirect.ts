import { buildEmptySheetRows, SHEET_HEADERS } from '../data/seedData';
import { SheetName } from '../types';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export const ALL_SHEET_NAMES: SheetName[] = [
  'Purchases',
  'Sales',
  'Recovery',
  'Parties',
  'Expenses',
  'Payments',
  'Available_Stock',
  'Gate_Log',
  'Employees',
  'Salary_Ledger',
  'Capital_Investment',
  'Settings',
];

export interface ConnectedSpreadsheetInfo {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
}

interface SpreadsheetMetadata {
  spreadsheetId: string;
  spreadsheetUrl?: string;
  properties?: { title?: string };
  sheets?: Array<{
    properties?: {
      sheetId?: number;
      title?: string;
    };
  }>;
}

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return '';
}

export function buildSpreadsheetUrl(spreadsheetId: string): string {
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
}

async function sheetsFetch<T>(
  accessToken: string,
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${SHEETS_API_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (res.status === 401) {
    throw new Error('GOOGLE_AUTH_EXPIRED');
  }

  const text = await res.text();
  let json: unknown = {};
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`Unexpected Google Sheets response (HTTP ${res.status}).`);
    }
  }

  if (!res.ok) {
    const apiMsg =
      (json as { error?: { message?: string } })?.error?.message ||
      `Google Sheets request failed (HTTP ${res.status}).`;
    throw new Error(apiMsg);
  }

  return json as T;
}

async function fetchMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  return sheetsFetch<SpreadsheetMetadata>(
    accessToken,
    `/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`
  );
}

/**
 * Ensures all 6 APT tabs exist in the connected spreadsheet and writes Row 1 headers
 * to any empty tab without overwriting existing user rows.
 */
export async function ensureAptSheetStructure(
  accessToken: string,
  spreadsheetId: string
): Promise<ConnectedSpreadsheetInfo> {
  const meta = await fetchMetadata(accessToken, spreadsheetId);
  const existingNames = new Set(
    (meta.sheets || []).map((s) => (s.properties?.title || '').trim())
  );

  const missingTabs = ALL_SHEET_NAMES.filter((name) => !existingNames.has(name));
  if (missingTabs.length > 0) {
    await sheetsFetch(accessToken, `/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        requests: missingTabs.map((title) => ({
          addSheet: {
            properties: {
              title,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        })),
      }),
    });
  }

  // Check Row 1 across all tabs and populate/extend headers if missing
  const rangesParam = ALL_SHEET_NAMES.map(
    (name) => `ranges=${encodeURIComponent(`'${name}'!A1:T1`)}`
  ).join('&');
  const headerCheck = await sheetsFetch<{
    valueRanges?: Array<{ values?: unknown[][] }>;
  }>(accessToken, `/${encodeURIComponent(spreadsheetId)}/values:batchGet?${rangesParam}`);

  const headerUpdates: Array<{ range: string; values: string[][] }> = [];
  ALL_SHEET_NAMES.forEach((name, idx) => {
    const row1 = headerCheck.valueRanges?.[idx]?.values?.[0];
    if (!row1 || row1.length < SHEET_HEADERS[name].length) {
      headerUpdates.push({
        range: `'${name}'!A1`,
        values: [SHEET_HEADERS[name]],
      });
    }
  });

  if (headerUpdates.length > 0) {
    await sheetsFetch(accessToken, `/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: headerUpdates,
      }),
    });
  }

  return {
    spreadsheetId,
    title: meta.properties?.title || 'APT Google Sheet',
    spreadsheetUrl: meta.spreadsheetUrl || buildSpreadsheetUrl(spreadsheetId),
  };
}

/**
 * Creates a brand new clean 11-tab Google Sheet with Row 1 column headers
 * and default business profile settings (zero dummy data).
 */
export async function createAptSpreadsheet(
  accessToken: string
): Promise<ConnectedSpreadsheetInfo> {
  const title = 'APT - Arsh Prime Trading Ledger';
  const created = await sheetsFetch<SpreadsheetMetadata>(accessToken, '', {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: ALL_SHEET_NAMES.map((sheetTitle) => ({
        properties: {
          title: sheetTitle,
          gridProperties: { frozenRowCount: 1 },
        },
      })),
    }),
  });

  const spreadsheetId = created.spreadsheetId;
  const rowsBySheet = buildEmptySheetRows();

  await sheetsFetch(accessToken, `/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: ALL_SHEET_NAMES.map((sheetName) => ({
        range: `'${sheetName}'!A1`,
        values: rowsBySheet[sheetName],
      })),
    }),
  });

  return {
    spreadsheetId,
    title: created.properties?.title || title,
    spreadsheetUrl: created.spreadsheetUrl || buildSpreadsheetUrl(spreadsheetId),
  };
}

const DATA_ONLY_SHEETS: SheetName[] = ALL_SHEET_NAMES.filter((name) => name !== 'Settings');

/**
 * Clears all ledger rows across the 10 operational tabs in an existing APT Google Sheet
 * and restores clean Row 1 headers while keeping the Settings tab intact.
 */
export async function clearAllDataInGoogleSheet(
  accessToken: string,
  spreadsheetId: string
): Promise<void> {
  await ensureAptSheetStructure(accessToken, spreadsheetId);

  await sheetsFetch(accessToken, `/${encodeURIComponent(spreadsheetId)}/values:batchClear`, {
    method: 'POST',
    body: JSON.stringify({
      ranges: DATA_ONLY_SHEETS.map((name) => `'${name}'!A:Z`),
    }),
  });

  await sheetsFetch(accessToken, `/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: DATA_ONLY_SHEETS.map((sheetName) => ({
        range: `'${sheetName}'!A1`,
        values: [SHEET_HEADERS[sheetName]],
      })),
    }),
  });
}

/**
 * Reads all 7 APT tabs from Google Sheets in a single batchGet call.
 * Automatically repairs missing tabs (e.g. older 6-tab sheets missing Payments) if needed.
 */
export async function readAllTabsFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string
): Promise<Record<SheetName, unknown[][]>> {
  const fetchBatch = async () => {
    const rangesParam = ALL_SHEET_NAMES.map(
      (name) => `ranges=${encodeURIComponent(`'${name}'!A:T`)}`
    ).join('&');

    return sheetsFetch<{
      valueRanges?: Array<{ values?: unknown[][] }>;
    }>(
      accessToken,
      `/${encodeURIComponent(spreadsheetId)}/values:batchGet?${rangesParam}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`
    );
  };

  let response: { valueRanges?: Array<{ values?: unknown[][] }> };
  try {
    response = await fetchBatch();
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('Unable to parse range')) {
      await ensureAptSheetStructure(accessToken, spreadsheetId);
      response = await fetchBatch();
    } else {
      throw err;
    }
  }

  const result = {} as Record<SheetName, unknown[][]>;
  ALL_SHEET_NAMES.forEach((name, idx) => {
    const rawValues = response.valueRanges?.[idx]?.values;
    result[name] = Array.isArray(rawValues) && rawValues.length > 0 ? rawValues : [SHEET_HEADERS[name]];
  });

  return result;
}

export async function appendRowToGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  sheet: SheetName,
  row: (string | number)[]
): Promise<void> {
  const range = encodeURIComponent(`'${sheet}'!A:T`);
  await sheetsFetch(
    accessToken,
    `/${encodeURIComponent(spreadsheetId)}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      body: JSON.stringify({ values: [row] }),
    }
  );
}

export async function updateRowInGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  sheet: SheetName,
  rowNumber: number,
  row: (string | number)[]
): Promise<void> {
  const range = encodeURIComponent(`'${sheet}'!A${rowNumber}`);
  await sheetsFetch(
    accessToken,
    `/${encodeURIComponent(spreadsheetId)}/values/${range}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [row] }),
    }
  );
}

export async function deleteRowFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  sheet: SheetName,
  rowNumber: number
): Promise<void> {
  const meta = await fetchMetadata(accessToken, spreadsheetId);
  const target = (meta.sheets || []).find(
    (s) => (s.properties?.title || '').trim() === sheet
  );
  const sheetId = target?.properties?.sheetId;
  if (sheetId === undefined) {
    throw new Error(`Tab "${sheet}" was not found in your Google Sheet.`);
  }

  await sheetsFetch(accessToken, `/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId,
              dimension: 'ROWS',
              startIndex: rowNumber - 1,
              endIndex: rowNumber,
            },
          },
        },
      ],
    }),
  });
}
