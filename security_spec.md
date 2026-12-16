# Security Specification — APT (Arsh Prime Trading) Firestore Backend

## 1. Data Invariants
1. **Parent-Child Workspace Gate**: Every ledger row in `/users/{userId}/ledgerRows/{rowId}` MUST belong to an existing parent workspace `/users/{userId}` whose `ownerId` matches `request.auth.uid` (or a verified admin).
2. **Verified Identity & Anti-Spoofing**: All write operations require `request.auth != null && request.auth.token.email_verified == true`. `ownerId` in incoming documents MUST match `userId` and `request.auth.uid`, and is immutable after creation.
3. **Strict Key & Type Blueprints**: Both `UserWorkspace` and `LedgerRow` enforce `hasAll` and `hasOnly` on create, `affectedKeys().hasOnly(...)` on update, and `isValid*()` on both create and update.
4. **Server Temporal Integrity**: `createdAt` and `updatedAt` MUST equal `request.time` on creation, `createdAt` is immutable on update, and `updatedAt` MUST equal `request.time` on update.
5. **Bounded Arrays & Strings**: `sheet` is constrained to the 11 known APT tab enums (`<= 32` chars), `cells` is bounded to `2..20` elements with `cells[0]` typed as a string (`<= 200` chars), and all path IDs must match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars).
6. **PII & Query Isolation**: `/users/{userId}` (containing `email`) restricts `get` strictly to the owner or verified admin, and `list` evaluates `resource.data.ownerId == request.auth.uid || isAdmin()`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Reading or writing `/users/{uid}/ledgerRows/{rowId}` with `request.auth == null`.
2. **Unverified Email Write**: Creating a `UserWorkspace` or `LedgerRow` with `email_verified: false`.
3. **Cross-User Spoofed OwnerId**: User A writing to `/users/userB/ledgerRows/row1` or setting `ownerId: "userB"`.
4. **Ghost / Shadow Field Injection**: Creating or updating a `LedgerRow` with an extra field such as `isAdmin: true` or `shadow: 1`.
5. **Orphaned Subcollection Write**: Creating `/users/userA/ledgerRows/row1` when parent `/users/userA` does not exist.
6. **Admin Self-Promotion**: Writing to `/admins/{uid}` from a client SDK.
7. **Client Timestamp Forgery**: Setting `createdAt` or `updatedAt` to a past/future timestamp instead of `request.time`.
8. **Immutable Field Tampering**: Attempting to modify `ownerId` or `createdAt` during an `update`.
9. **Path ID Poisoning**: Creating a document with ID `bad/../../id` or a 300-character junk ID.
10. **Unbounded Array / List Attack**: Sending `cells` with 25 elements or 0 elements or non-string `cells[0]`.
11. **Invalid Sheet Tab Injection**: Setting `sheet: "HackedTab"` outside the 11 allowed enum tabs.
12. **Blanket User List Scraping**: Non-admin attempting to list `/users` without matching `ownerId == request.auth.uid`.
