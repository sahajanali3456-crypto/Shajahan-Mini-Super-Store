# Firestore Security Specification — Shajahan Mini Super Store POS

## 1. Data Invariants (Master Source of Truth)
1. **Store Ownership Gate**: `/stores/{storeId}` is the Master Source of Truth where `storeId == ownerId`. Every subcollection (`/products`, `/bills`, `/customers`, `/retailers`, `/suppliers`, `/purchases`, `/expenses`, `/offers`, `/stockMovements`, `/returns`, `/notes`, `/calendarEvents`, `/staff`, `/auditLogs`) MUST verify parent store existence and ownership (`get(/databases/$(database)/documents/stores/$(storeId)).data.ownerId == request.auth.uid`) on single-document operations.
2. **Verified Identity & Anti-Spoofing**: Every authenticated read/write requires `request.auth != null && request.auth.token.email_verified == true`. Bootstrapped admin access (`sahajanali3456@gmail.com`) MUST check `request.auth.token.email_verified == true`.
3. **PII Isolation**: `/customers`, `/retailers`, `/suppliers`, and `/staff` store mobile numbers and addresses. Blanket `isSignedIn()` reads are strictly prohibited; only the verified store owner or verified admin can read or list them.
4. **Strict Keys & Immutable Audit Trail**: `auditLogs`, `stockMovements`, `purchases`, and `returns` are append-only (no client `update` or `delete` by non-admins). All `create` writes enforce `hasAll` + `hasOnly` + `createdAt == request.time`. All `update` writes enforce `isValid[Entity](incoming())`, preserve immutable `ownerId` and `createdAt`, validate `updatedAt == request.time`, and restrict mutations via `affectedKeys().hasOnly(...)`.
5. **Terminal State Locking on Bills**: Once a Bill's `upiVerificationStatus` is marked `'Verified'`, non-admins cannot tamper with the bill's `upiVerificationStatus` or financial fields.
6. **Zero Cost-Explosion List Queries**: Every `allow list` validates `resource.data.ownerId == request.auth.uid || isBootstrappedAdmin()` directly without `get()` or `exists()` lookups.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unverified Email Admin Spoof**: Attacker signs in with `email: "sahajanali3456@gmail.com"` and `email_verified: false` attempting `get` on `/stores/{storeId}/customers/cust-1`.
2. **Shadow Field Injection on Product Create**: Authenticated store owner sends a valid product plus ghost field `"isApproved": true` to `/stores/{uid}/products/prod-shadow`.
3. **Owner ID Hijack (Identity Spoofing)**: Authenticated user A (`uid: "userA"`) attempts to create a product under `/stores/userA/products/p1` with `ownerId: "userB"`.
4. **Cross-Tenant PII Read**: Authenticated user B attempts `get` on `/stores/userA/customers/cust-1` to read customer phone & address.
5. **Orphaned Subcollection Write**: Authenticated user attempts to create `/stores/nonexistent-store/products/p1` when parent `/stores/nonexistent-store` does not exist.
6. **ID Poisoning Attack**: Attacker submits a 200-character invalid document ID containing `$` / spaces (`bad$id...`) to `/stores/{uid}/products/{badId}`.
7. **Timestamp Forgery**: Authenticated owner creates a product with a client-supplied past timestamp (`createdAt != request.time`).
8. **Immutable Field Mutation**: Authenticated owner updates `/stores/{uid}/products/prod-1` attempting to mutate `ownerId` or `createdAt`.
9. **Value Poisoning on Update**: Authenticated owner updates `/stores/{uid}/products/prod-1` sending `sellingPrice: "free"` (wrong type) or `nameEn` > 140 chars.
10. **Unbounded Array / Resource Exhaustion**: Authenticated owner creates a Bill with `items.size() > 100` or `nameEn.size() > 140`.
11. **Terminal Bill Verification Tampering**: Non-admin attempts to modify `grandTotal` or revert `upiVerificationStatus` after a bill is already `Verified`.
12. **Self-Assigned Admin Escalation**: Authenticated user attempts to write their own UID to `/admins/{uid}` with `role: "Super Admin"`.
