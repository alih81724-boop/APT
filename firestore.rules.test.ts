/**
 * Firestore Security Rules Verification Spec (Dirty Dozen + Positive Paths)
 * Run against Firebase Rules Emulator (`@firebase/rules-unit-testing`) when testing locally.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  authUid: string | null;
  emailVerified: boolean;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read on ledgerRows',
    operation: 'get',
    path: 'users/userA/ledgerRows/row-1',
    authUid: null,
    emailVerified: false,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email write on workspace',
    operation: 'create',
    path: 'users/userA',
    authUid: 'userA',
    emailVerified: false,
    payload: {
      ownerId: 'userA',
      email: 'unverified@example.com',
      displayName: 'Unverified',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-user spoofed ownerId write',
    operation: 'create',
    path: 'users/userB/ledgerRows/row-1',
    authUid: 'userA',
    emailVerified: true,
    payload: {
      ownerId: 'userB',
      sheet: 'Purchases',
      seq: 1,
      cells: ['2026-12-16', 'Supplier'],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow ghost field injection',
    operation: 'create',
    path: 'users/userA/ledgerRows/row-ghost',
    authUid: 'userA',
    emailVerified: true,
    payload: {
      ownerId: 'userA',
      sheet: 'Purchases',
      seq: 1,
      cells: ['2026-12-16', 'Supplier'],
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Orphaned ledgerRow without parent workspace',
    operation: 'create',
    path: 'users/orphanUser/ledgerRows/row-1',
    authUid: 'orphanUser',
    emailVerified: true,
    payload: {
      ownerId: 'orphanUser',
      sheet: 'Sales',
      seq: 1,
      cells: ['2026-12-16', 'Buyer'],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Admin collection self-promotion',
    operation: 'create',
    path: 'admins/userA',
    authUid: 'userA',
    emailVerified: true,
    payload: { role: 'admin', email: 'attacker@example.com' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client timestamp forgery',
    operation: 'create',
    path: 'users/userA/ledgerRows/row-ts',
    authUid: 'userA',
    emailVerified: true,
    payload: {
      ownerId: 'userA',
      sheet: 'Expenses',
      seq: 1,
      cells: ['2026-12-16', 'Rent', 1000],
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Immutable ownerId tamper on update',
    operation: 'update',
    path: 'users/userA/ledgerRows/row-1',
    authUid: 'userA',
    emailVerified: true,
    payload: {
      ownerId: 'userB',
      sheet: 'Purchases',
      seq: 2,
      cells: ['2026-12-16', 'Supplier'],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Path ID poisoning exceeding 128 chars',
    operation: 'create',
    path: `users/userA/ledgerRows/${'x'.repeat(200)}`,
    authUid: 'userA',
    emailVerified: true,
    payload: {
      ownerId: 'userA',
      sheet: 'Purchases',
      seq: 1,
      cells: ['2026-12-16', 'Supplier'],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Oversized cells array (>20 items)',
    operation: 'create',
    path: 'users/userA/ledgerRows/row-big',
    authUid: 'userA',
    emailVerified: true,
    payload: {
      ownerId: 'userA',
      sheet: 'Purchases',
      seq: 1,
      cells: Array.from({ length: 25 }, (_, i) => `cell-${i}`),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Invalid sheet enum value',
    operation: 'create',
    path: 'users/userA/ledgerRows/row-bad-sheet',
    authUid: 'userA',
    emailVerified: true,
    payload: {
      ownerId: 'userA',
      sheet: 'ArbitraryTab',
      seq: 1,
      cells: ['2026-12-16', 'Val'],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Blanket users collection listing by non-admin',
    operation: 'list',
    path: 'users',
    authUid: 'userA',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
];
