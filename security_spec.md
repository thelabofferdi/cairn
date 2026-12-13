# Security Specification — Folio Markdown Workspace

## 1. Data Invariants

1. **Strict Tenant Ownership**: Every `UserWorkspace` (`/users/{userId}`), `Folder` (`/users/{userId}/folders/{folderId}`), and `Note` (`/users/{userId}/notes/{noteId}`) belongs strictly to the authenticated user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **Immutable Ownership & Creation Time**: `ownerId` (or `uid`) and `createdAt` can never be reassigned or altered after document creation.
3. **Server-Authoritative Timestamps**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
4. **Strict Schema & Bounds**:
   - All path IDs (`userId`, `folderId`, `noteId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
   - `Note.title`: 1..200 chars; `Note.content`: 0..200,000 chars; `Note.tags`: list of at most 10 strings (each 1..32 chars if present).
   - `Folder.name`: 1..100 chars; `Folder.order`: number between 0 and 100,000.
   - Unknown/shadow keys are rejected via `hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update.
5. **Zero Cross-User Enumeration**: `list` on `/users` is completely denied; `get`/`list` on subcollections require `userId == request.auth.uid` and `resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Cross-Tenant Read**: User B attempts `get` or `list` on `/users/userA/notes`. -> `PERMISSION_DENIED`.
2. **Identity Spoofing on Create**: User A attempts to create `/users/userA/notes/n1` with `ownerId: "userB"`. -> `PERMISSION_DENIED`.
3. **Unverified Email Write**: User A with `email_verified: false` attempts to create a folder or note. -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Create**: User A creates a note with an extra field `isAdmin: true`. -> `PERMISSION_DENIED`.
5. **Shadow Field Injection on Update**: User A updates a note and injects `extraField: "hack"`. -> `PERMISSION_DENIED`.
6. **Immutable `createdAt` Tampering**: User A updates a note and changes `createdAt` to a new timestamp. -> `PERMISSION_DENIED`.
7. **Client-Forged Timestamp**: User A creates a note with `createdAt` set to a past client date instead of `request.time`. -> `PERMISSION_DENIED`.
8. **Ownership Hijack on Update**: User A updates a note and attempts to change `ownerId` to `"userB"`. -> `PERMISSION_DENIED`.
9. **Oversized Content Payload (Denial of Wallet)**: User A creates a note with `content.size() > 200000`. -> `PERMISSION_DENIED`.
10. **Unbounded Tag Array**: User A creates a note with 15 tags (`tags.size() > 10`) or an invalid non-string tag at index 0. -> `PERMISSION_DENIED`.
11. **Malformed Document ID Poisoning**: User A attempts to write to `/users/userA/notes/bad..id$123`. -> `PERMISSION_DENIED`.
12. **User Directory Scraping**: User A attempts `list` on `/users`. -> `PERMISSION_DENIED`.
