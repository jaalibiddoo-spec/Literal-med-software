# Security Specification — Qubee & Fidel Studio

## 1. Data Invariants
1. All private user records (`/users/{userId}/projects/{projectId}`, `/users/{userId}/books/{bookId}`, `/users/{userId}/books/{bookId}/chapters/{chapterId}`, `/users/{userId}/daily_checkpoints/{dateKey}`, `/users/{userId}/daily_checkpoints/{dateKey}/chapters/{chapterId}`, `/users/{userId}/lexicon/{entryId}`) must strictly match `request.auth.uid == userId`, `incoming().ownerId == request.auth.uid`, and `request.auth.token.email_verified == true`.
2. Every document ID (`userId`, `projectId`, `bookId`, `dateKey`, `chapterId`, `entryId`, `shareId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
3. All subcollection chapter docs (`/books/{bookId}/chapters/{chapterId}` and `/daily_checkpoints/{dateKey}/chapters/{chapterId}`) enforce Master Gate parent verification via `exists()` + `get()` ensuring the parent document exists and belongs to `request.auth.uid`, and `parentId` matches the parent path variable (`bookId` or `dateKey`).
4. No shadow/unlisted keys (`hasOnly`) or over-sized payloads (strings bounded, `segments <= 250`, `chapters <= 40`, `plannedChapters <= 120`, `sections <= 40`, `characterCast <= 25`, `contentBlocks <= 150`).
5. `ownerId`, `createdAt`, `dateKey`, and `parentId` are immutable once created; `createdAt` must equal `request.time` on create and `updatedAt` must equal `request.time` on create and update.
6. Daily checkpoints enforce terminal state locking: once `existing().status == 'completed'`, updates to that checkpoint document are rejected.
7. Public shares (`/public_shares/{shareId}`) never store PII (`email`, `phone`, `address`) and can only be created, modified, or deleted by their verified `ownerId`. Private/unpublished shares (`isPublic == false`) are readable only by their `ownerId`.

## 2. Dirty Dozen Adversarial Payloads
1. **Unauthenticated Write to User Project**: `auth: null`, create `/users/u1/projects/p1` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: `auth: { uid: 'u1', token: { email_verified: false } }`, create `/users/u1/daily_checkpoints/2026-12-18` -> `PERMISSION_DENIED`.
3. **Cross-User Path Spoofing**: `auth: { uid: 'u2', token: { email_verified: true } }`, write `/users/u1/daily_checkpoints/2026-12-18` -> `PERMISSION_DENIED`.
4. **OwnerId Hijack**: `auth: { uid: 'u1', token: { email_verified: true } }`, create `/users/u1/books/b1/chapters/ch_1` with `ownerId: 'u2'` -> `PERMISSION_DENIED`.
5. **Orphaned Chapter Subcollection Write**: `auth: { uid: 'u1', token: { email_verified: true } }`, create `/users/u1/daily_checkpoints/missing_date/chapters/ch_1` -> `PERMISSION_DENIED`.
6. **Shadow / Ghost Field Injection**: `create` with extra field `isAdmin: true` or `verified: true` -> `PERMISSION_DENIED`.
7. **Document ID Poisoning**: `create` at `/users/u1/daily_checkpoints/bad$date` -> `PERMISSION_DENIED`.
8. **Unbounded String / Denial of Wallet**: `create` `UserBook` with 10,000-char `title` -> `PERMISSION_DENIED`.
9. **Terminal Checkpoint State Mutation**: `update` `/users/u1/daily_checkpoints/2026-12-18` when `existing().status == 'completed'` -> `PERMISSION_DENIED`.
10. **Immutable Field Tampering on Update**: `update` changing `ownerId`, `createdAt`, `dateKey`, or `parentId` -> `PERMISSION_DENIED`.
11. **Public Share Unauthorized Edit**: `u2` updates `/public_shares/s1` owned by `u1` -> `PERMISSION_DENIED`.
12. **Blanket Private List Scrape**: `u2` lists `/users/u1/daily_checkpoints` or reads private `/public_shares/s_private` (`isPublic: false`) -> `PERMISSION_DENIED`.
