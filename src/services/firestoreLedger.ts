import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { buildEmptySheetRows, SHEET_HEADERS } from '../data/seedData';
import { SheetName } from '../types';
import { auth, db, handleFirestoreError, OperationType } from './firebaseClient';

const ALL_SHEETS: SheetName[] = [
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

interface RowMeta {
  docId: string;
  seq: number;
}

// Tracks Firestore document IDs and seq numbers per (uid, sheet) so rowNumber maps cleanly
const rowMetaCache = new Map<string, RowMeta[]>();

function cacheKey(uid: string, sheet: SheetName): string {
  return `${uid}::${sheet}`;
}

function getCachedRows(uid: string, sheet: SheetName): RowMeta[] {
  return rowMetaCache.get(cacheKey(uid, sheet)) || [];
}

function setCachedRows(uid: string, sheet: SheetName, list: RowMeta[]): void {
  rowMetaCache.set(cacheKey(uid, sheet), list);
}

function sanitizeCells(row: (string | number)[]): (string | number)[] {
  const sliced = row.slice(0, 20);
  if (sliced.length === 0) {
    return ['', ''];
  }
  const normalized: (string | number)[] = sliced.map((cell, idx) => {
    if (idx === 0) {
      return String(cell ?? '').slice(0, 200);
    }
    if (typeof cell === 'number') {
      return Number.isFinite(cell) ? cell : 0;
    }
    return String(cell ?? '').slice(0, 500);
  });
  if (normalized.length < 2) {
    normalized.push('');
  }
  return normalized;
}

function generateRowId(): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `row_${Date.now()}_${rand}`;
}

export function isFirebaseCloudReady(): boolean {
  const user = auth.currentUser;
  return Boolean(user && user.uid && user.emailVerified);
}

export async function ensureUserWorkspace(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        email: (user.email || '').slice(0, 200),
        displayName: (user.displayName || user.email || 'APT Operator').slice(0, 150),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadAllFromFirestore(
  user: User,
  localFallbackForInitialMigration?: Record<SheetName, unknown[][]>
): Promise<Record<SheetName, unknown[][]>> {
  await ensureUserWorkspace(user);
  const path = `users/${user.uid}/ledgerRows`;

  let docsList: Array<{
    id: string;
    sheet: SheetName;
    seq: number;
    cells: unknown[];
  }> = [];

  try {
    const q = query(
      collection(db, 'users', user.uid, 'ledgerRows'),
      where('ownerId', '==', user.uid),
      limit(1000)
    );
    const snap = await getDocs(q);

    // If cloud workspace has zero rows yet and local browser has real user rows, migrate once
    if (snap.empty && localFallbackForInitialMigration) {
      const migrated = await seedInitialRowsFromLocal(user, localFallbackForInitialMigration);
      if (migrated) {
        const snapAfter = await getDocs(q);
        docsList = snapAfter.docs.map((d) => {
          const raw = d.data() as { sheet?: SheetName; seq?: number; cells?: unknown[] };
          return {
            id: d.id,
            sheet: raw.sheet || 'Purchases',
            seq: typeof raw.seq === 'number' ? raw.seq : 0,
            cells: Array.isArray(raw.cells) ? raw.cells : [],
          };
        });
      }
    } else {
      docsList = snap.docs.map((d) => {
        const raw = d.data() as { sheet?: SheetName; seq?: number; cells?: unknown[] };
        return {
          id: d.id,
          sheet: raw.sheet || 'Purchases',
          seq: typeof raw.seq === 'number' ? raw.seq : 0,
          cells: Array.isArray(raw.cells) ? raw.cells : [],
        };
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }

  const defaults = buildEmptySheetRows();
  const result = {} as Record<SheetName, unknown[][]>;

  for (const sheet of ALL_SHEETS) {
    const sheetDocs = docsList
      .filter((d) => d.sheet === sheet)
      .sort((a, b) => a.seq - b.seq);

    setCachedRows(
      user.uid,
      sheet,
      sheetDocs.map((d) => ({ docId: d.id, seq: d.seq }))
    );

    if (sheetDocs.length === 0 && sheet === 'Settings') {
      result.Settings = defaults.Settings;
    } else {
      result[sheet] = [SHEET_HEADERS[sheet], ...sheetDocs.map((d) => d.cells)];
    }
  }

  return result;
}

async function seedInitialRowsFromLocal(
  user: User,
  localStore: Record<SheetName, unknown[][]>
): Promise<boolean> {
  const toWrite: Array<{ sheet: SheetName; seq: number; cells: (string | number)[] }> = [];
  let seqCounter = 1;

  for (const sheet of ALL_SHEETS) {
    const rows = localStore[sheet];
    if (!Array.isArray(rows) || rows.length <= 1) continue;
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (!Array.isArray(r) || r.every((c) => String(c ?? '').trim() === '')) continue;
      toWrite.push({
        sheet,
        seq: seqCounter++,
        cells: sanitizeCells(r as (string | number)[]),
      });
    }
  }

  if (toWrite.length === 0) return false;

  const path = `users/${user.uid}/ledgerRows`;
  try {
    const CHUNK = 400;
    for (let start = 0; start < toWrite.length; start += CHUNK) {
      const batch = writeBatch(db);
      const slice = toWrite.slice(start, start + CHUNK);
      for (const item of slice) {
        const docRef = doc(collection(db, 'users', user.uid, 'ledgerRows'), generateRowId());
        batch.set(docRef, {
          ownerId: user.uid,
          sheet: item.sheet,
          seq: item.seq,
          cells: item.cells,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function addRowToFirestore(
  user: User,
  sheet: SheetName,
  row: (string | number)[]
): Promise<void> {
  await ensureUserWorkspace(user);
  const existingMeta = getCachedRows(user.uid, sheet);
  const maxSeq = existingMeta.reduce((max, item) => Math.max(max, item.seq), 0);
  const nextSeq = Math.max(maxSeq + 1, Date.now() % 100000000);
  const rowId = generateRowId();
  const path = `users/${user.uid}/ledgerRows/${rowId}`;

  try {
    await setDoc(doc(db, 'users', user.uid, 'ledgerRows', rowId), {
      ownerId: user.uid,
      sheet,
      seq: nextSeq,
      cells: sanitizeCells(row),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setCachedRows(user.uid, sheet, [...existingMeta, { docId: rowId, seq: nextSeq }]);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRowInFirestore(
  user: User,
  sheet: SheetName,
  rowNumber: number,
  row: (string | number)[]
): Promise<void> {
  const existingMeta = getCachedRows(user.uid, sheet);
  const idx = rowNumber - 2; // Row 1 is header
  const target = idx >= 0 && idx < existingMeta.length ? existingMeta[idx] : undefined;

  if (!target) {
    await addRowToFirestore(user, sheet, row);
    return;
  }

  const path = `users/${user.uid}/ledgerRows/${target.docId}`;
  try {
    await updateDoc(doc(db, 'users', user.uid, 'ledgerRows', target.docId), {
      sheet,
      seq: target.seq,
      cells: sanitizeCells(row),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRowFromFirestore(
  user: User,
  sheet: SheetName,
  rowNumber: number
): Promise<void> {
  const existingMeta = getCachedRows(user.uid, sheet);
  const idx = rowNumber - 2;
  const target = idx >= 0 && idx < existingMeta.length ? existingMeta[idx] : undefined;
  if (!target) return;

  const path = `users/${user.uid}/ledgerRows/${target.docId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'ledgerRows', target.docId));
    setCachedRows(
      user.uid,
      sheet,
      existingMeta.filter((item) => item.docId !== target.docId)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearOperationalRowsInFirestore(user: User): Promise<void> {
  const path = `users/${user.uid}/ledgerRows`;
  try {
    const q = query(
      collection(db, 'users', user.uid, 'ledgerRows'),
      where('ownerId', '==', user.uid),
      limit(1000)
    );
    const snap = await getDocs(q);
    const docsToDelete = snap.docs.filter((d) => (d.data() as { sheet?: string }).sheet !== 'Settings');

    const CHUNK = 400;
    for (let start = 0; start < docsToDelete.length; start += CHUNK) {
      const batch = writeBatch(db);
      for (const docSnap of docsToDelete.slice(start, start + CHUNK)) {
        batch.delete(docSnap.ref);
      }
      await batch.commit();
    }

    for (const sheet of ALL_SHEETS) {
      if (sheet !== 'Settings') {
        setCachedRows(user.uid, sheet, []);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
