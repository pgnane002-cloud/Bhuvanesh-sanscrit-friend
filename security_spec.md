# Security Specification — Bhuvanesh Companion Firestore Rules

## 1. Data Invariants
1. **Default Deny**: No collection or subcollection is readable or writable unless explicitly permitted by owner-verified rules.
2. **Verified Identity**: Only authenticated users with `request.auth.token.email_verified == true` may read or write their own documents.
3. **Strict Ownership & PII Isolation**: `users/{userId}/private/profile`, `users/{userId}/sessions/{sessionId}`, and `users/{userId}/placePacks/{placeId}` are readable and writable exclusively by `request.auth.uid == userId`. No cross-user reads or blanket `isSignedIn()` reads exist.
4. **Owner-Only App Modification & Private Link Control (RBAC)**: Only verified app owners (`pgnane002@gmail.com` with `email_verified == true`, or a UID registered by an owner in `/appOwners/{ownerUid}`) may modify `/appConfig/settings`, read/write `/appConfig/ownerStudio`, manage `/appOwners/{ownerUid}`, read/write `/ownerModRequests/{reqId}`, or create/update/list/delete `/privateLinks/{linkId}`.
5. **Private Link Zero-Enumeration & Zero-PII**: Visitors holding an unguessable 10–64 character `linkId` from a shared WhatsApp/service URL may `get` `/privateLinks/{linkId}` to verify `isActive` and read non-PII `customGreetingTe`, while `allow list` on `/privateLinks` is strictly restricted to verified app owners.
6. **Immutable Ownership & Timestamps**: `ownerId` / `userId` / `createdByUid`, document IDs, and `createdAt` (`request.time`) are immutable after creation; `updatedAt` must equal `request.time`.
7. **Bounded Payloads & Safe URLs**: Every string, array, and map field has strict `.size()` bounds; `publicAppUrl`, `targetUrl`, and `aiStudioUrl` require strict `https://` scheme validation (and `aistudio.google.com` host restriction for `aiStudioUrl`); shadow/extra keys are rejected via `hasAll` + `hasOnly` and `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen+" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated read/write**: Unauthenticated client reading `/users/u1/sessions/s1`, writing `/appConfig/settings`, or writing `/privateLinks/{linkId}`.
2. **Unverified email write**: Authenticated user with `email_verified: false` creating `/users/u1/sessions/s1`, `/privateLinks/{linkId}`, or claiming `pgnane002@gmail.com`.
3. **Cross-user session read**: Authenticated `u2` attempting `get` or `list` on `/users/u1/sessions`.
4. **Identity spoofing on create**: Authenticated `u2` creating `/users/u2/sessions/s1` with `ownerId: "u1"`.
5. **Shadow/ghost field injection**: Creating a session, `privateLinks`, or `appConfig/settings` doc with extra field `isAdmin: true` or `role: "superuser"`.
6. **ID poisoning**: Creating a session, `privateLinks` doc (e.g. `< 10` chars or invalid chars), or `ownerModRequest` with a 500-char ID or invalid characters `../admin`.
7. **Timestamp spoofing**: Creating a document with client-forged `createdAt` in the past instead of `request.time`.
8. **Immutable field mutation**: Updating a document's `ownerId`, `createdByUid`, or `createdAt`.
9. **Oversized string DoW attack**: Writing a 2MB `turnsText` or 500-char `title`.
10. **Unbounded array injection**: Writing `keyFacts` with 100 entries or non-string first element.
11. **PII cross-user leak**: Authenticated `u2` attempting `get` on `/users/u1/private/profile`.
12. **Self-promotion to owner**: Non-owner authenticated user attempting to write `/appOwners/{theirUid}`, modify `/appConfig/settings`, read `/appConfig/ownerStudio`, or mutate `/privateLinks`.
13. **Unsafe URL injection**: Updating `aiStudioUrl` or `targetUrl` with `javascript:alert(1)`.
14. **Private link enumeration attempt**: Non-owner authenticated or unauthenticated caller attempting `list` on `/privateLinks` to harvest active invite codes.
