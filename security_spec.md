# Security Specification & Dirty Dozen Adversarial Payloads

## 1. Data Invariants
1. **Identity Ownership**: Every `UserProfile` at `/users/{userId}`, `Note` at `/notes/{noteId}`, and `InferenceLog` at `/inferenceLogs/{logId}` MUST be owned by the authenticated, email-verified user (`request.auth.uid`), with `ownerId` / `uid` immutable after creation.
2. **PII Isolation**: `/users/{userId}` contains `email` and `displayName`. Blanket `list` or cross-user `get` on `/users` is strictly denied.
3. **Referential & Path Integrity**: All document IDs (`userId`, `noteId`, `logId`) must match `^[a-zA-Z0-9_-]+$` and be <= 128 chars. When creating an `InferenceLog`, `noteId` must pass `isValidId` and if referencing a Firestore note, ownership is verified via `ownerId == request.auth.uid`.
4. **Strict Schema & Size Boundaries**: Every write validates required/allowed keys (`hasAll` + `hasOnly`), type safety, string `.size()` bounds, enum membership, and numeric bounds (`0 <= latencyMs <= 600000`, `0 <= charCount <= 200000`).
5. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time`; `createdAt` is immutable on updates.
6. **Secure List Queries**: `allow list` on `/notes` and `/inferenceLogs` explicitly checks `resource.data.ownerId == request.auth.uid`, forcing client queries to scope to the authenticated owner.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Note Read**: Unauthenticated client attempts `get(/notes/note_1)`.
2. **Cross-User Note Read**: User B attempts `get(/notes/note_owned_by_A)`.
3. **Unscoped List Query**: User A attempts `collection(db, 'notes')` without `where('ownerId', '==', uid)`.
4. **Cross-User PII Read**: User B attempts `get(/users/userA_uid)`.
5. **Users Collection Scrape**: User A attempts `list(/users)`.
6. **Identity Spoofing on Create**: User A attempts to create a Note with `ownerId: "userB_uid"`.
7. **Shadow Field Injection ("Ghost Field")**: User A creates or updates a Note with an extra `isAdmin: true` or `quotaBypass: true` field.
8. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create a Note.
9. **Owner Reassignment on Update**: User A updates their Note attempting to mutate `ownerId` or `createdAt`.
10. **Timestamp Spoofing**: User A creates a Note with a forged past/future `createdAt` instead of `serverTimestamp()` (`request.time`).
11. **Denial-of-Wallet Payload Poisoning**: User A submits a Note with a 500KB `title` or 1.5KB malformed `noteId` (`"bad/../../id"` or 200-char ID).
12. **Invalid Enum / Negative Latency Poisoning**: User A writes an `InferenceLog` with `actualSource: "hacked"` or `latencyMs: -500`.
