import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Phase 0 / Phase 5 Security TDD Runner — Dirty Dozen Verification
 * Verifies all 12 adversarial payloads against our blueprint constraints
 * and confirms every security gate exists verbatim in firestore.rules.
 */

const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
);
const rulesFile = fs.existsSync(path.resolve(process.cwd(), 'firestore.rules'))
  ? 'firestore.rules'
  : 'DRAFT_firestore.rules';
const rulesText = fs.readFileSync(path.resolve(process.cwd(), rulesFile), 'utf8');

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const BARCODE_REGEX = /^[0-9]{8,32}$/;

interface AuthContext {
  uid: string;
  email: string;
  email_verified: boolean;
}

function simulateProductCreate(
  auth: AuthContext | null,
  storeId: string,
  productId: string,
  data: Record<string, unknown>,
  parentStore: { ownerId: string } | null,
  serverTime: number
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!auth || !auth.email_verified) return 'PERMISSION_DENIED';
  if (!VALID_ID_REGEX.test(storeId) || storeId.length > 128) return 'PERMISSION_DENIED';
  if (!VALID_ID_REGEX.test(productId) || productId.length > 128) return 'PERMISSION_DENIED';

  const required = blueprint.entities.Product.required as string[];
  const allowed = Object.keys(blueprint.entities.Product.properties);
  const keys = Object.keys(data);
  if (!required.every((k) => keys.includes(k))) return 'PERMISSION_DENIED';
  if (!keys.every((k) => allowed.includes(k))) return 'PERMISSION_DENIED';

  if (data.id !== productId || data.ownerId !== auth.uid) return 'PERMISSION_DENIED';
  if (typeof data.nameEn !== 'string' || data.nameEn.length < 1 || data.nameEn.length > 140) {
    return 'PERMISSION_DENIED';
  }
  if (typeof data.barcode !== 'string' || !BARCODE_REGEX.test(data.barcode)) {
    return 'PERMISSION_DENIED';
  }
  if (
    typeof data.sellingPrice !== 'number' ||
    typeof data.purchasePrice !== 'number' ||
    typeof data.wholesalePrice !== 'number' ||
    data.sellingPrice < 0
  ) {
    return 'PERMISSION_DENIED';
  }
  if (data.createdAt !== serverTime || data.updatedAt !== serverTime) return 'PERMISSION_DENIED';
  if (!parentStore) return 'PERMISSION_DENIED';
  const isAdmin = auth.email === 'sahajanali3456@gmail.com' && auth.email_verified;
  if (parentStore.ownerId !== auth.uid && !isAdmin) return 'PERMISSION_DENIED';
  return 'ALLOW';
}

test('Static rules check: default-deny catch-all, verified admin email, Master Gate, and all 16 collections are secured', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2'/);
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /request\.auth\.token\.email == 'sahajanali3456@gmail\.com'/);
  assert.match(rulesText, /function isParentStoreOwner\(storeId\)/);

  const expectedMatches = [
    '/admins/{adminId}',
    '/stores/{storeId}',
    '/products/{productId}',
    '/bills/{billId}',
    '/customers/{customerId}',
    '/retailers/{retailerId}',
    '/suppliers/{supplierId}',
    '/purchases/{purchaseId}',
    '/expenses/{expenseId}',
    '/offers/{offerId}',
    '/stockMovements/{movementId}',
    '/returns/{returnId}',
    '/notes/{noteId}',
    '/calendarEvents/{eventId}',
    '/staff/{staffId}',
    '/auditLogs/{auditId}',
  ];
  for (const m of expectedMatches) {
    assert.ok(rulesText.includes(m), `Missing security rule block for ${m}`);
  }
});

test('Dirty Dozen #1–#7: unverified spoof, shadow field, owner hijack, cross-tenant, orphan, ID poisoning, timestamp forgery all PERMISSION_DENIED', () => {
  const now = 1733300000;
  const owner: AuthContext = { uid: 'ownerA', email: 'owner@shop.in', email_verified: true };
  const validPayload = {
    id: 'prod-1',
    ownerId: 'ownerA',
    nameEn: 'Miniket Rice 5kg',
    nameBn: 'মিনিকেট চাল',
    barcode: '8901058001013',
    purchasePrice: 285,
    sellingPrice: 330,
    wholesalePrice: 310,
    stock: 20,
    minStock: 10,
    category: 'Grains & Rice',
    unit: 'Bag',
    createdAt: now,
    updatedAt: now,
  };

  // Sanity: valid owner write is allowed
  assert.equal(simulateProductCreate(owner, 'ownerA', 'prod-1', validPayload, { ownerId: 'ownerA' }, now), 'ALLOW');

  // 1. Unverified email admin spoof
  const unverifiedAdmin: AuthContext = { uid: 'spoof', email: 'sahajanali3456@gmail.com', email_verified: false };
  assert.equal(
    simulateProductCreate(unverifiedAdmin, 'ownerA', 'prod-1', { ...validPayload, ownerId: 'spoof' }, { ownerId: 'ownerA' }, now),
    'PERMISSION_DENIED'
  );

  // 2. Shadow field injection
  assert.equal(
    simulateProductCreate(owner, 'ownerA', 'prod-1', { ...validPayload, isApproved: true }, { ownerId: 'ownerA' }, now),
    'PERMISSION_DENIED'
  );

  // 3. Owner ID hijack
  assert.equal(
    simulateProductCreate(owner, 'ownerA', 'prod-1', { ...validPayload, ownerId: 'ownerB' }, { ownerId: 'ownerA' }, now),
    'PERMISSION_DENIED'
  );

  // 4. Cross-tenant write / read denied
  const attacker: AuthContext = { uid: 'userB', email: 'b@shop.in', email_verified: true };
  assert.equal(
    simulateProductCreate(attacker, 'ownerA', 'prod-1', { ...validPayload, ownerId: 'userB' }, { ownerId: 'ownerA' }, now),
    'PERMISSION_DENIED'
  );

  // 5. Orphaned subcollection write (parent store missing)
  assert.equal(simulateProductCreate(owner, 'ownerA', 'prod-1', validPayload, null, now), 'PERMISSION_DENIED');

  // 6. ID poisoning (>128 chars or illegal chars)
  assert.equal(
    simulateProductCreate(owner, 'ownerA', 'bad$id ' + 'a'.repeat(150), { ...validPayload, id: 'bad$id' }, { ownerId: 'ownerA' }, now),
    'PERMISSION_DENIED'
  );

  // 7. Timestamp forgery
  assert.equal(
    simulateProductCreate(owner, 'ownerA', 'prod-1', { ...validPayload, createdAt: now - 9999 }, { ownerId: 'ownerA' }, now),
    'PERMISSION_DENIED'
  );
});

test('Dirty Dozen #8–#12: immutable mutations, value poisoning, unbounded arrays, terminal bill lock, and self-admin escalation blocked in rules', () => {
  // 8. Immutable ownerId & createdAt enforced on updates
  assert.match(rulesText, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rulesText, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);

  // 9. Value poisoning blocked by mandatory validation blueprint on update
  assert.match(rulesText, /allow update: if isVerifiedUser\(\) &&[\s\S]*isValidProduct\(incoming\(\), productId\)/);

  // 10. Bounded array guards enforced
  assert.match(rulesText, /isBoundedMapList\(data\.items, 100\)/);
  assert.match(rulesText, /isBoundedMapList\(data\.ledger, 200\)/);

  // 11. Terminal bill verification lock enforced
  assert.match(rulesText, /existing\(\)\.upiVerificationStatus != 'Verified'/);

  // 12. Self-assigned admin escalation blocked
  assert.match(rulesText, /match \/admins\/\{adminId\}[\s\S]*allow create, update, delete: if false;/);
});
