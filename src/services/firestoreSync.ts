import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AuditLogEntry,
  Bill,
  CalendarEvent,
  CashRegisterState,
  Customer,
  ExpenseRecord,
  NoteItem,
  Offer,
  PosAppState,
  Product,
  PurchaseRecord,
  Retailer,
  ReturnRecord,
  StaffMember,
  StockMovement,
  StoreSettings,
  Supplier,
} from '../types';

export type CloudSyncStatus =
  | 'signed_out'
  | 'connecting'
  | 'syncing'
  | 'synced'
  | 'offline_queued'
  | 'error';

export interface CloudKnownSets {
  storeExists: boolean;
  products: Set<string>;
  bills: Set<string>;
  verifiedBills: Set<string>;
  customers: Set<string>;
  retailers: Set<string>;
  suppliers: Set<string>;
  purchases: Set<string>;
  expenses: Set<string>;
  offers: Set<string>;
  stockMovements: Set<string>;
  returns: Set<string>;
  notes: Set<string>;
  calendarEvents: Set<string>;
  staff: Set<string>;
  auditLogs: Set<string>;
}

export function createEmptyCloudKnownSets(): CloudKnownSets {
  return {
    storeExists: false,
    products: new Set(),
    bills: new Set(),
    verifiedBills: new Set(),
    customers: new Set(),
    retailers: new Set(),
    suppliers: new Set(),
    purchases: new Set(),
    expenses: new Set(),
    offers: new Set(),
    stockMovements: new Set(),
    returns: new Set(),
    notes: new Set(),
    calendarEvents: new Set(),
    staff: new Set(),
    auditLogs: new Set(),
  };
}

// ==================== SANITIZERS (ALIGNED WITH FIRESTORE.RULES) ====================

function sanitizeId(raw: string): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val : val == null ? fallback : String(val);
  const trimmed = s.slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : fallback.slice(0, maxLen);
}

function nonNeg(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

function validNum(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function sanitizeBarcode(raw: string, fallbackId: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length >= 8 && digits.length <= 32) return digits;
  // Deterministic 13-digit fallback for custom/non-numeric local barcodes
  let hash = 0;
  const seed = `${raw}-${fallbackId}`;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return `890${String(hash).padStart(10, '0').slice(0, 10)}`;
}

function sanitizeYmd(raw: string): string {
  if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(raw)) return raw;
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && !(value instanceof Timestamp)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function tsToIso(val: unknown, fallback?: string): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val.length > 0) return val;
  return fallback || new Date().toISOString();
}

// ==================== PAYLOAD BUILDERS ====================

function buildStoreFields(state: PosAppState) {
  const s = state.settings;
  const printerWidth = ['58mm', '80mm', 'A4'].includes(s.printerWidth)
    ? s.printerWidth
    : '58mm';
  return {
    storeName: clampStr(s.storeName, 120, 'SHAJAHAN MINI SUPER STORE'),
    location: clampStr(s.location, 160, 'Jathigram, West Bengal, India'),
    phone: clampStr(s.phone, 40, 'Not configured'),
    gstin: clampStr(s.gstin, 40, 'Not configured'),
    fssaiNo: clampStr(s.fssaiNo, 40, 'Not configured'),
    defaultGstRate: Math.min(100, nonNeg(s.defaultGstRate)),
    printerWidth,
    receiptFooter: clampStr(s.receiptFooter, 200, ''),
    paytmUpiId: clampStr(s.paytmUpiId, 80, ''),
    sliceUpiId: clampStr(s.sliceUpiId, 80, ''),
    lowStockDefaultThreshold: nonNeg(s.lowStockDefaultThreshold),
    cashRegister: stripUndefined(state.cashRegister),
    nextInvoiceSeq: nonNeg(state.nextInvoiceSeq),
    nextPurchaseSeq: nonNeg(state.nextPurchaseSeq),
  };
}

function buildProductMutable(p: Product) {
  return {
    nameEn: clampStr(p.nameEn, 140, 'Unnamed Item'),
    nameBn: clampStr(p.nameBn, 140, ''),
    barcode: sanitizeBarcode(p.barcode, p.id),
    purchasePrice: nonNeg(p.purchasePrice),
    sellingPrice: nonNeg(p.sellingPrice),
    wholesalePrice: nonNeg(p.wholesalePrice),
    stock: nonNeg(p.stock),
    minStock: nonNeg(p.minStock),
    category: clampStr(p.category, 60, 'General'),
    unit: clampStr(p.unit, 30, 'Pcs'),
  };
}

function buildBillCreate(uid: string, b: Bill) {
  const id = sanitizeId(b.id);
  const status =
    b.upiVerificationStatus && ['Pending', 'Verified', 'Flagged'].includes(b.upiVerificationStatus)
      ? b.upiVerificationStatus
      : 'None';
  const payload: Record<string, unknown> = {
    id,
    ownerId: uid,
    invoiceNumber: clampStr(b.invoiceNumber, 40, id),
    createdAtIso: clampStr(b.createdAt, 40, new Date().toISOString()),
    priceMode: b.priceMode === 'wholesale' ? 'wholesale' : 'retail',
    partyType: ['walkin', 'customer', 'retailer'].includes(b.partyType) ? b.partyType : 'walkin',
    partyName: clampStr(b.partyName, 120, 'Walk-in Customer'),
    items: stripUndefined(b.items.slice(0, 100)),
    subtotal: nonNeg(b.subtotal),
    itemDiscountTotal: nonNeg(b.itemDiscountTotal),
    offerDiscountTotal: nonNeg(b.offerDiscountTotal),
    appliedOffers: stripUndefined(b.appliedOffers.slice(0, 20)),
    gstEnabled: Boolean(b.gstEnabled),
    gstRate: nonNeg(b.gstRate),
    gstAmount: nonNeg(b.gstAmount),
    grandTotal: nonNeg(b.grandTotal),
    estimatedProfit: validNum(b.estimatedProfit),
    paymentMode: ['Cash', 'UPI', 'Paytm', 'Slice', 'Split', 'Udhaar'].includes(b.paymentMode)
      ? b.paymentMode
      : 'Cash',
    cashPaid: nonNeg(b.cashPaid),
    onlinePaid: nonNeg(b.onlinePaid),
    udhaarAdded: nonNeg(b.udhaarAdded),
    changeReturned: nonNeg(b.changeReturned),
    upiVerificationStatus: status,
    cashierRole: clampStr(b.cashierRole, 40, 'Cashier'),
    cashierName: clampStr(b.cashierName, 80, 'Staff'),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (b.partyId) payload.partyId = clampStr(b.partyId, 128);
  if (b.upiProvider) payload.upiProvider = clampStr(b.upiProvider, 20);
  if (b.utrReference !== undefined) payload.utrReference = clampStr(b.utrReference, 64);
  if (b.returnedAmount !== undefined) payload.returnedAmount = nonNeg(b.returnedAmount);
  return { id, payload };
}

function buildCustomerMutable(c: Customer) {
  return {
    name: clampStr(c.name, 120, 'Customer'),
    mobile: clampStr(c.mobile, 30, ''),
    address: clampStr(c.address, 200, ''),
    dueBalance: nonNeg(c.dueBalance),
    ledger: stripUndefined(c.ledger.slice(-200)),
  };
}

function buildRetailerMutable(r: Retailer) {
  const tier = ['Standard Wholesale', 'Bulk Tier A', 'VIP Distributor'].includes(r.priceTier)
    ? r.priceTier
    : 'Standard Wholesale';
  return {
    businessName: clampStr(r.businessName, 140, 'Retailer'),
    contactName: clampStr(r.contactName, 120, ''),
    mobile: clampStr(r.mobile, 30, ''),
    address: clampStr(r.address, 200, ''),
    priceTier: tier,
    creditLimit: nonNeg(r.creditLimit),
    dueBalance: nonNeg(r.dueBalance),
    ledger: stripUndefined(r.ledger.slice(-200)),
  };
}

function buildSupplierMutable(s: Supplier) {
  return {
    name: clampStr(s.name, 120, 'Supplier'),
    companyName: clampStr(s.companyName, 140, s.name || 'Company'),
    gstin: clampStr(s.gstin, 40, ''),
    mobile: clampStr(s.mobile, 30, ''),
    address: clampStr(s.address, 200, ''),
    dueBalance: nonNeg(s.dueBalance),
    ledger: stripUndefined(s.ledger.slice(-200)),
  };
}

function buildPurchaseCreate(uid: string, p: PurchaseRecord) {
  const id = sanitizeId(p.id);
  return {
    id,
    payload: {
      id,
      ownerId: uid,
      purchaseNo: clampStr(p.purchaseNo, 40, id),
      date: clampStr(p.date, 40, new Date().toISOString()),
      supplierId: clampStr(p.supplierId, 128, 'sup'),
      supplierName: clampStr(p.supplierName, 140, 'Supplier'),
      items: stripUndefined(p.items.slice(0, 100)),
      totalAmount: nonNeg(p.totalAmount),
      paidAmount: nonNeg(p.paidAmount),
      dueAmount: nonNeg(p.dueAmount),
      paymentMode: ['Cash', 'UPI', 'Credit'].includes(p.paymentMode) ? p.paymentMode : 'Cash',
      notes: clampStr(p.notes, 240, ''),
      createdAt: serverTimestamp(),
    },
  };
}

function buildExpenseCreate(uid: string, e: ExpenseRecord) {
  const id = sanitizeId(e.id);
  return {
    id,
    payload: {
      id,
      ownerId: uid,
      date: clampStr(e.date, 40, new Date().toISOString()),
      category: clampStr(e.category, 40, 'Other'),
      title: clampStr(e.title, 120, 'Expense'),
      amount: nonNeg(e.amount),
      paymentMode: e.paymentMode === 'UPI' ? 'UPI' : 'Cash',
      note: clampStr(e.note, 240, ''),
      createdAt: serverTimestamp(),
    },
  };
}

function buildOfferMutable(o: Offer) {
  const out: Record<string, unknown> = {
    title: clampStr(o.title, 120, 'Offer'),
    type: ['percentage', 'fixed', 'bogo'].includes(o.type) ? o.type : 'percentage',
    value: nonNeg(o.value),
    minBillAmount: nonNeg(o.minBillAmount),
    active: Boolean(o.active),
    description: clampStr(o.description, 240, ''),
  };
  if (o.productId) out.productId = clampStr(o.productId, 128);
  return out;
}

function buildStockMovementCreate(uid: string, m: StockMovement) {
  const id = sanitizeId(m.id);
  const validTypes = ['sale', 'purchase', 'stock_in', 'stock_out', 'damaged', 'return_good', 'return_damaged'];
  return {
    id,
    payload: {
      id,
      ownerId: uid,
      date: clampStr(m.date, 40, new Date().toISOString()),
      productId: clampStr(m.productId, 128, 'prod'),
      productName: clampStr(m.productName, 140, 'Product'),
      type: validTypes.includes(m.type) ? m.type : 'stock_in',
      quantityChange: validNum(m.quantityChange),
      previousStock: nonNeg(m.previousStock),
      newStock: nonNeg(m.newStock),
      reason: clampStr(m.reason, 200, ''),
      actorRole: clampStr(m.actorRole, 40, 'Super Admin'),
      createdAt: serverTimestamp(),
    },
  };
}

function buildReturnCreate(uid: string, r: ReturnRecord) {
  const id = sanitizeId(r.id);
  return {
    id,
    payload: {
      id,
      ownerId: uid,
      date: clampStr(r.date, 40, new Date().toISOString()),
      billId: clampStr(r.billId, 128, 'bill'),
      invoiceNumber: clampStr(r.invoiceNumber, 40, 'INV'),
      partyName: clampStr(r.partyName, 120, 'Customer'),
      items: stripUndefined(r.items.slice(0, 100)),
      totalRefund: nonNeg(r.totalRefund),
      refundMode: ['Cash', 'UPI', 'Udhaar Adjustment'].includes(r.refundMode) ? r.refundMode : 'Cash',
      reason: clampStr(r.reason, 200, ''),
      createdAt: serverTimestamp(),
    },
  };
}

function buildNoteMutable(n: NoteItem) {
  const validCats = ['Shop Task', 'Stock Order', 'Payment Follow-up', 'General'];
  return {
    title: clampStr(n.title, 140, 'Note'),
    content: clampStr(n.content, 1000, ''),
    category: validCats.includes(n.category) ? n.category : 'General',
    pinned: Boolean(n.pinned),
    completed: Boolean(n.completed),
  };
}

function buildCalendarEventMutable(ev: CalendarEvent) {
  const validTypes = ['Payment Due', 'Supplier Delivery', 'Shop Reminder', 'Tax / Bill'];
  const out: Record<string, unknown> = {
    date: sanitizeYmd(ev.date),
    time: clampStr(ev.time, 10, '09:00'),
    title: clampStr(ev.title, 140, 'Reminder'),
    type: validTypes.includes(ev.type) ? ev.type : 'Shop Reminder',
    note: clampStr(ev.note, 240, ''),
    completed: Boolean(ev.completed),
  };
  if (ev.amount !== undefined && Number.isFinite(Number(ev.amount))) {
    out.amount = nonNeg(ev.amount);
  }
  return out;
}

function buildStaffMutable(s: StaffMember) {
  const validRoles = ['Super Admin', 'Manager', 'Cashier', 'Stock Manager', 'Accountant'];
  return {
    name: clampStr(s.name, 120, 'Staff'),
    role: validRoles.includes(s.role) ? s.role : 'Cashier',
    phone: clampStr(s.phone, 40, ''),
    active: Boolean(s.active),
  };
}

function buildAuditLogCreate(uid: string, a: AuditLogEntry) {
  const id = sanitizeId(a.id);
  return {
    id,
    payload: {
      id,
      ownerId: uid,
      timestamp: clampStr(a.timestamp, 40, new Date().toISOString()),
      actorName: clampStr(a.actorName, 120, 'Staff'),
      actorRole: clampStr(a.actorRole, 40, 'Super Admin'),
      action: clampStr(a.action, 60, 'ACTION'),
      entityType: clampStr(a.entityType, 40, 'Store'),
      details: clampStr(a.details, 400, ''),
      createdAt: serverTimestamp(),
    },
  };
}

// ==================== INITIALIZATION & FULL SYNC ====================

interface PendingWrite {
  kind: 'set' | 'update' | 'delete';
  path: string;
  data?: Record<string, unknown>;
}

async function commitBatchedWrites(writes: PendingWrite[]): Promise<void> {
  const CHUNK_SIZE = 350;
  for (let i = 0; i < writes.length; i += CHUNK_SIZE) {
    const chunk = writes.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const w of chunk) {
      const ref = doc(db, w.path);
      if (w.kind === 'set' && w.data) {
        batch.set(ref, w.data);
      } else if (w.kind === 'update' && w.data) {
        batch.update(ref, w.data);
      } else if (w.kind === 'delete') {
        batch.delete(ref);
      }
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, chunk[0]?.path || null);
    }
  }
}

/**
 * Checks whether `/stores/{uid}` exists in Firestore.
 * If not, creates the parent store doc first (required by Master Gate) and seeds all local records.
 * Returns true if a brand-new cloud store was bootstrapped from local state.
 */
export async function ensureCloudStoreInitialized(
  uid: string,
  localState: PosAppState,
  known: CloudKnownSets
): Promise<boolean> {
  const storePath = `stores/${uid}`;
  const storeRef = doc(db, 'stores', uid);
  let snap;
  try {
    snap = await getDoc(storeRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, storePath);
  }

  if (snap.exists()) {
    known.storeExists = true;
    return false;
  }

  // Step 1: Create parent store document FIRST so isParentStoreOwner(storeId) passes
  try {
    await setDoc(storeRef, {
      ownerId: uid,
      ...buildStoreFields(localState),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    known.storeExists = true;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, storePath);
  }

  // Step 2: Seed all subcollections in batches
  const writes: PendingWrite[] = [];

  for (const p of localState.products) {
    const id = sanitizeId(p.id);
    writes.push({
      kind: 'set',
      path: `${storePath}/products/${id}`,
      data: { id, ownerId: uid, ...buildProductMutable(p), createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    });
    known.products.add(id);
  }
  for (const b of localState.bills) {
    const { id, payload } = buildBillCreate(uid, b);
    writes.push({ kind: 'set', path: `${storePath}/bills/${id}`, data: payload });
    known.bills.add(id);
    if (b.upiVerificationStatus === 'Verified') known.verifiedBills.add(id);
  }
  for (const c of localState.customers) {
    const id = sanitizeId(c.id);
    writes.push({
      kind: 'set',
      path: `${storePath}/customers/${id}`,
      data: { id, ownerId: uid, ...buildCustomerMutable(c), createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    });
    known.customers.add(id);
  }
  for (const r of localState.retailers) {
    const id = sanitizeId(r.id);
    writes.push({
      kind: 'set',
      path: `${storePath}/retailers/${id}`,
      data: { id, ownerId: uid, ...buildRetailerMutable(r), createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    });
    known.retailers.add(id);
  }
  for (const s of localState.suppliers) {
    const id = sanitizeId(s.id);
    writes.push({
      kind: 'set',
      path: `${storePath}/suppliers/${id}`,
      data: { id, ownerId: uid, ...buildSupplierMutable(s), createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    });
    known.suppliers.add(id);
  }
  for (const pur of localState.purchases) {
    const { id, payload } = buildPurchaseCreate(uid, pur);
    writes.push({ kind: 'set', path: `${storePath}/purchases/${id}`, data: payload });
    known.purchases.add(id);
  }
  for (const exp of localState.expenses) {
    const { id, payload } = buildExpenseCreate(uid, exp);
    writes.push({ kind: 'set', path: `${storePath}/expenses/${id}`, data: payload });
    known.expenses.add(id);
  }
  for (const off of localState.offers) {
    const id = sanitizeId(off.id);
    writes.push({
      kind: 'set',
      path: `${storePath}/offers/${id}`,
      data: { id, ownerId: uid, ...buildOfferMutable(off), createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    });
    known.offers.add(id);
  }
  for (const mov of localState.stockMovements.slice(0, 150)) {
    const { id, payload } = buildStockMovementCreate(uid, mov);
    writes.push({ kind: 'set', path: `${storePath}/stockMovements/${id}`, data: payload });
    known.stockMovements.add(id);
  }
  for (const ret of localState.returns) {
    const { id, payload } = buildReturnCreate(uid, ret);
    writes.push({ kind: 'set', path: `${storePath}/returns/${id}`, data: payload });
    known.returns.add(id);
  }
  for (const note of localState.notes) {
    const id = sanitizeId(note.id);
    writes.push({
      kind: 'set',
      path: `${storePath}/notes/${id}`,
      data: { id, ownerId: uid, ...buildNoteMutable(note), createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    });
    known.notes.add(id);
  }
  for (const ev of localState.calendarEvents) {
    const id = sanitizeId(ev.id);
    writes.push({
      kind: 'set',
      path: `${storePath}/calendarEvents/${id}`,
      data: { id, ownerId: uid, ...buildCalendarEventMutable(ev), createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    });
    known.calendarEvents.add(id);
  }
  for (const st of localState.staff) {
    const id = sanitizeId(st.id);
    writes.push({
      kind: 'set',
      path: `${storePath}/staff/${id}`,
      data: { id, ownerId: uid, ...buildStaffMutable(st), createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    });
    known.staff.add(id);
  }
  for (const aud of localState.auditLogs.slice(0, 100)) {
    const { id, payload } = buildAuditLogCreate(uid, aud);
    writes.push({ kind: 'set', path: `${storePath}/auditLogs/${id}`, data: payload });
    known.auditLogs.add(id);
  }

  await commitBatchedWrites(writes);
  return true;
}

/**
 * Computes minimal diff between previous and next PosAppState and pushes only changed records
 * to Firestore, respecting immutable `createdAt`, append-only collections, and verified bill lock.
 */
export async function syncStateDiffToCloud(
  uid: string,
  prev: PosAppState,
  next: PosAppState,
  known: CloudKnownSets
): Promise<void> {
  if (!known.storeExists) {
    await ensureCloudStoreInitialized(uid, next, known);
    return;
  }

  const storePath = `stores/${uid}`;
  const writes: PendingWrite[] = [];

  // 1. Store profile, cash register, invoice/purchase counters
  if (
    prev.settings !== next.settings ||
    prev.cashRegister !== next.cashRegister ||
    prev.nextInvoiceSeq !== next.nextInvoiceSeq ||
    prev.nextPurchaseSeq !== next.nextPurchaseSeq
  ) {
    writes.push({
      kind: 'update',
      path: storePath,
      data: {
        ...buildStoreFields(next),
        updatedAt: serverTimestamp(),
      },
    });
  }

  // Helper for mutable collections with delete support
  function diffMutable<T extends { id: string }>(
    subcol: string,
    prevList: T[],
    nextList: T[],
    knownSet: Set<string>,
    buildMutable: (item: T) => Record<string, unknown>
  ) {
    if (prevList === nextList) return;
    const prevMap = new Map(prevList.map((i) => [sanitizeId(i.id), i]));
    const nextMap = new Map(nextList.map((i) => [sanitizeId(i.id), i]));

    for (const [id, item] of nextMap.entries()) {
      const old = prevMap.get(id);
      if (old === item && knownSet.has(id)) continue;
      if (knownSet.has(id)) {
        writes.push({
          kind: 'update',
          path: `${storePath}/${subcol}/${id}`,
          data: { ...buildMutable(item), updatedAt: serverTimestamp() },
        });
      } else {
        writes.push({
          kind: 'set',
          path: `${storePath}/${subcol}/${id}`,
          data: {
            id,
            ownerId: uid,
            ...buildMutable(item),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
        knownSet.add(id);
      }
    }

    for (const id of prevMap.keys()) {
      if (!nextMap.has(id) && knownSet.has(id)) {
        writes.push({ kind: 'delete', path: `${storePath}/${subcol}/${id}` });
        knownSet.delete(id);
      }
    }
  }

  diffMutable('products', prev.products, next.products, known.products, buildProductMutable);
  diffMutable('customers', prev.customers, next.customers, known.customers, buildCustomerMutable);
  diffMutable('retailers', prev.retailers, next.retailers, known.retailers, buildRetailerMutable);
  diffMutable('suppliers', prev.suppliers, next.suppliers, known.suppliers, buildSupplierMutable);
  diffMutable('offers', prev.offers, next.offers, known.offers, buildOfferMutable);
  diffMutable('notes', prev.notes, next.notes, known.notes, buildNoteMutable);
  diffMutable('calendarEvents', prev.calendarEvents, next.calendarEvents, known.calendarEvents, buildCalendarEventMutable);
  diffMutable('staff', prev.staff, next.staff, known.staff, buildStaffMutable);

  // 2. Bills (Create + UPI verification update only if not already Verified)
  if (prev.bills !== next.bills) {
    const prevMap = new Map(prev.bills.map((b) => [sanitizeId(b.id), b]));
    for (const b of next.bills) {
      const id = sanitizeId(b.id);
      const old = prevMap.get(id);
      if (!known.bills.has(id)) {
        const { payload } = buildBillCreate(uid, b);
        writes.push({ kind: 'set', path: `${storePath}/bills/${id}`, data: payload });
        known.bills.add(id);
        if (b.upiVerificationStatus === 'Verified') known.verifiedBills.add(id);
      } else if (
        old &&
        old !== b &&
        !known.verifiedBills.has(id) &&
        (old.upiVerificationStatus !== b.upiVerificationStatus || old.utrReference !== b.utrReference)
      ) {
        const updateData: Record<string, unknown> = {
          upiVerificationStatus: b.upiVerificationStatus || 'None',
          updatedAt: serverTimestamp(),
        };
        if (b.utrReference !== undefined) {
          updateData.utrReference = clampStr(b.utrReference, 64);
        }
        writes.push({
          kind: 'update',
          path: `${storePath}/bills/${id}`,
          data: updateData,
        });
        if (b.upiVerificationStatus === 'Verified') known.verifiedBills.add(id);
      }
    }
  }

  // 3. Expenses (Create + Delete; no updates)
  if (prev.expenses !== next.expenses) {
    const prevIds = new Set(prev.expenses.map((e) => sanitizeId(e.id)));
    const nextIds = new Set(next.expenses.map((e) => sanitizeId(e.id)));
    for (const exp of next.expenses) {
      const id = sanitizeId(exp.id);
      if (!known.expenses.has(id)) {
        const { payload } = buildExpenseCreate(uid, exp);
        writes.push({ kind: 'set', path: `${storePath}/expenses/${id}`, data: payload });
        known.expenses.add(id);
      }
    }
    for (const id of prevIds) {
      if (!nextIds.has(id) && known.expenses.has(id)) {
        writes.push({ kind: 'delete', path: `${storePath}/expenses/${id}` });
        known.expenses.delete(id);
      }
    }
  }

  // 4. Append-only collections (Purchases, Stock Movements, Returns, Audit Logs)
  function diffAppendOnly<T extends { id: string }>(
    subcol: string,
    prevList: T[],
    nextList: T[],
    knownSet: Set<string>,
    buildCreate: (uidVal: string, item: T) => { id: string; payload: Record<string, unknown> }
  ) {
    if (prevList === nextList) return;
    for (const item of nextList) {
      const id = sanitizeId(item.id);
      if (!knownSet.has(id)) {
        const { payload } = buildCreate(uid, item);
        writes.push({ kind: 'set', path: `${storePath}/${subcol}/${id}`, data: payload });
        knownSet.add(id);
      }
    }
  }

  diffAppendOnly('purchases', prev.purchases, next.purchases, known.purchases, buildPurchaseCreate);
  diffAppendOnly('stockMovements', prev.stockMovements, next.stockMovements, known.stockMovements, buildStockMovementCreate);
  diffAppendOnly('returns', prev.returns, next.returns, known.returns, buildReturnCreate);
  diffAppendOnly('auditLogs', prev.auditLogs, next.auditLogs, known.auditLogs, buildAuditLogCreate);

  if (writes.length > 0) {
    await commitBatchedWrites(writes);
  }
}

/**
 * Full reconciliation push (e.g., flushing offline queue after reconnecting).
 */
export async function pushFullStateToCloud(
  uid: string,
  state: PosAppState,
  known: CloudKnownSets
): Promise<void> {
  if (!known.storeExists) {
    await ensureCloudStoreInitialized(uid, state, known);
    return;
  }

  const storePath = `stores/${uid}`;
  const writes: PendingWrite[] = [
    {
      kind: 'update',
      path: storePath,
      data: {
        ...buildStoreFields(state),
        updatedAt: serverTimestamp(),
      },
    },
  ];

  const pushMutable = <T extends { id: string }>(
    subcol: string,
    items: T[],
    knownSet: Set<string>,
    buildMutable: (i: T) => Record<string, unknown>
  ) => {
    for (const item of items) {
      const id = sanitizeId(item.id);
      if (knownSet.has(id)) {
        writes.push({
          kind: 'update',
          path: `${storePath}/${subcol}/${id}`,
          data: { ...buildMutable(item), updatedAt: serverTimestamp() },
        });
      } else {
        writes.push({
          kind: 'set',
          path: `${storePath}/${subcol}/${id}`,
          data: {
            id,
            ownerId: uid,
            ...buildMutable(item),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
        knownSet.add(id);
      }
    }
  };

  pushMutable('products', state.products, known.products, buildProductMutable);
  pushMutable('customers', state.customers, known.customers, buildCustomerMutable);
  pushMutable('retailers', state.retailers, known.retailers, buildRetailerMutable);
  pushMutable('suppliers', state.suppliers, known.suppliers, buildSupplierMutable);
  pushMutable('offers', state.offers, known.offers, buildOfferMutable);
  pushMutable('notes', state.notes, known.notes, buildNoteMutable);
  pushMutable('calendarEvents', state.calendarEvents, known.calendarEvents, buildCalendarEventMutable);
  pushMutable('staff', state.staff, known.staff, buildStaffMutable);

  for (const b of state.bills) {
    const id = sanitizeId(b.id);
    if (!known.bills.has(id)) {
      const { payload } = buildBillCreate(uid, b);
      writes.push({ kind: 'set', path: `${storePath}/bills/${id}`, data: payload });
      known.bills.add(id);
    }
  }
  for (const p of state.purchases) {
    const id = sanitizeId(p.id);
    if (!known.purchases.has(id)) {
      const { payload } = buildPurchaseCreate(uid, p);
      writes.push({ kind: 'set', path: `${storePath}/purchases/${id}`, data: payload });
      known.purchases.add(id);
    }
  }
  for (const e of state.expenses) {
    const id = sanitizeId(e.id);
    if (!known.expenses.has(id)) {
      const { payload } = buildExpenseCreate(uid, e);
      writes.push({ kind: 'set', path: `${storePath}/expenses/${id}`, data: payload });
      known.expenses.add(id);
    }
  }
  for (const m of state.stockMovements.slice(0, 150)) {
    const id = sanitizeId(m.id);
    if (!known.stockMovements.has(id)) {
      const { payload } = buildStockMovementCreate(uid, m);
      writes.push({ kind: 'set', path: `${storePath}/stockMovements/${id}`, data: payload });
      known.stockMovements.add(id);
    }
  }
  for (const r of state.returns) {
    const id = sanitizeId(r.id);
    if (!known.returns.has(id)) {
      const { payload } = buildReturnCreate(uid, r);
      writes.push({ kind: 'set', path: `${storePath}/returns/${id}`, data: payload });
      known.returns.add(id);
    }
  }
  for (const a of state.auditLogs.slice(0, 100)) {
    const id = sanitizeId(a.id);
    if (!known.auditLogs.has(id)) {
      const { payload } = buildAuditLogCreate(uid, a);
      writes.push({ kind: 'set', path: `${storePath}/auditLogs/${id}`, data: payload });
      known.auditLogs.add(id);
    }
  }

  await commitBatchedWrites(writes);
}

// ==================== REAL-TIME ONSNAPSHOT SUBSCRIPTIONS ====================

export function subscribeStoreRealtime(
  uid: string,
  known: CloudKnownSets,
  onPatch: (updater: (prev: PosAppState) => PosAppState) => void,
  onSyncActivity: () => void,
  onFatalError: (err: Error) => void
): Unsubscribe {
  const unsubs: Unsubscribe[] = [];
  const storePath = `stores/${uid}`;

  const wrapErr = (op: OperationType, path: string) => (err: unknown) => {
    try {
      handleFirestoreError(err, op, path);
    } catch (thrown) {
      onFatalError(thrown instanceof Error ? thrown : new Error(String(thrown)));
    }
  };

  // Parent store document
  unsubs.push(
    onSnapshot(
      doc(db, 'stores', uid),
      (snap) => {
        if (!snap.exists()) return;
        known.storeExists = true;
        const d = snap.data();
        const settings: StoreSettings = {
          storeName: String(d.storeName || 'SHAJAHAN MINI SUPER STORE'),
          location: String(d.location || 'Jathigram, West Bengal, India'),
          phone: String(d.phone || 'Not configured'),
          gstin: String(d.gstin || 'Not configured'),
          fssaiNo: String(d.fssaiNo || 'Not configured'),
          defaultGstRate: nonNeg(d.defaultGstRate),
          printerWidth: (['58mm', '80mm', 'A4'].includes(d.printerWidth)
            ? d.printerWidth
            : '58mm') as StoreSettings['printerWidth'],
          receiptFooter: String(d.receiptFooter || ''),
          paytmUpiId: String(d.paytmUpiId || ''),
          sliceUpiId: String(d.sliceUpiId || ''),
          lowStockDefaultThreshold: nonNeg(d.lowStockDefaultThreshold),
          showLogoOnReceipt: true,
        };
        onPatch((prev) => ({
          ...prev,
          settings: {
            ...settings,
            logo: prev.settings.logo,
            showLogoOnReceipt: prev.settings.showLogoOnReceipt ?? true,
          },
          cashRegister: (d.cashRegister as CashRegisterState) || prev.cashRegister,
          nextInvoiceSeq: nonNeg(d.nextInvoiceSeq) || prev.nextInvoiceSeq,
          nextPurchaseSeq: nonNeg(d.nextPurchaseSeq) || prev.nextPurchaseSeq,
        }));
        onSyncActivity();
      },
      wrapErr(OperationType.GET, storePath)
    )
  );

  const subQuery = (subcol: string) =>
    query(collection(db, 'stores', uid, subcol), where('ownerId', '==', uid));

  // Products
  unsubs.push(
    onSnapshot(
      subQuery('products'),
      (snap) => {
        known.products.clear();
        const list: Product[] = snap.docs.map((docSnap) => {
          known.products.add(docSnap.id);
          const d = docSnap.data();
          return {
            id: String(d.id || docSnap.id),
            nameEn: String(d.nameEn || ''),
            nameBn: String(d.nameBn || ''),
            barcode: String(d.barcode || ''),
            purchasePrice: nonNeg(d.purchasePrice),
            sellingPrice: nonNeg(d.sellingPrice),
            wholesalePrice: nonNeg(d.wholesalePrice),
            stock: nonNeg(d.stock),
            minStock: nonNeg(d.minStock),
            category: String(d.category || 'General'),
            unit: String(d.unit || 'Pcs'),
            createdAt: tsToIso(d.createdAt),
            updatedAt: tsToIso(d.updatedAt),
          };
        });
        onPatch((prev) => {
          // Preserve local base64 product photos stored in IndexedDB
          const imgById = new Map(prev.products.filter((p) => p.imageData).map((p) => [p.id, p.imageData]));
          return {
            ...prev,
            products: list.map((p) => (imgById.has(p.id) ? { ...p, imageData: imgById.get(p.id) } : p)),
          };
        });
        onSyncActivity();
      },
      wrapErr(OperationType.LIST, `${storePath}/products`)
    )
  );

  // Bills
  unsubs.push(
    onSnapshot(
      subQuery('bills'),
      (snap) => {
        known.bills.clear();
        known.verifiedBills.clear();
        const list: Bill[] = snap.docs
          .map((docSnap) => {
            known.bills.add(docSnap.id);
            const d = docSnap.data();
            const status = d.upiVerificationStatus;
            if (status === 'Verified') known.verifiedBills.add(docSnap.id);
            return {
              id: String(d.id || docSnap.id),
              invoiceNumber: String(d.invoiceNumber || ''),
              createdAt: String(d.createdAtIso || tsToIso(d.createdAt)),
              priceMode: d.priceMode === 'wholesale' ? 'wholesale' : 'retail',
              partyType: d.partyType || 'walkin',
              partyId: d.partyId ? String(d.partyId) : undefined,
              partyName: String(d.partyName || 'Walk-in Customer'),
              items: Array.isArray(d.items) ? d.items : [],
              subtotal: nonNeg(d.subtotal),
              itemDiscountTotal: nonNeg(d.itemDiscountTotal),
              offerDiscountTotal: nonNeg(d.offerDiscountTotal),
              appliedOffers: Array.isArray(d.appliedOffers) ? d.appliedOffers : [],
              gstEnabled: Boolean(d.gstEnabled),
              gstRate: nonNeg(d.gstRate),
              gstAmount: nonNeg(d.gstAmount),
              grandTotal: nonNeg(d.grandTotal),
              estimatedProfit: validNum(d.estimatedProfit),
              paymentMode: d.paymentMode || 'Cash',
              cashPaid: nonNeg(d.cashPaid),
              onlinePaid: nonNeg(d.onlinePaid),
              udhaarAdded: nonNeg(d.udhaarAdded),
              changeReturned: nonNeg(d.changeReturned),
              upiProvider: d.upiProvider || undefined,
              utrReference: d.utrReference || undefined,
              upiVerificationStatus:
                status === 'Pending' || status === 'Verified' || status === 'Flagged'
                  ? status
                  : undefined,
              cashierRole: d.cashierRole || 'Cashier',
              cashierName: String(d.cashierName || 'Staff'),
              returnedAmount: d.returnedAmount !== undefined ? nonNeg(d.returnedAmount) : undefined,
            } as Bill;
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        onPatch((prev) => ({ ...prev, bills: list }));
        onSyncActivity();
      },
      wrapErr(OperationType.LIST, `${storePath}/bills`)
    )
  );

  // Customers
  unsubs.push(
    onSnapshot(
      subQuery('customers'),
      (snap) => {
        known.customers.clear();
        const list: Customer[] = snap.docs.map((docSnap) => {
          known.customers.add(docSnap.id);
          const d = docSnap.data();
          return {
            id: String(d.id || docSnap.id),
            name: String(d.name || ''),
            mobile: String(d.mobile || ''),
            address: String(d.address || ''),
            dueBalance: nonNeg(d.dueBalance),
            ledger: Array.isArray(d.ledger) ? d.ledger : [],
            createdAt: tsToIso(d.createdAt),
          };
        });
        onPatch((prev) => ({ ...prev, customers: list }));
        onSyncActivity();
      },
      wrapErr(OperationType.LIST, `${storePath}/customers`)
    )
  );

  // Retailers
  unsubs.push(
    onSnapshot(
      subQuery('retailers'),
      (snap) => {
        known.retailers.clear();
        const list: Retailer[] = snap.docs.map((docSnap) => {
          known.retailers.add(docSnap.id);
          const d = docSnap.data();
          return {
            id: String(d.id || docSnap.id),
            businessName: String(d.businessName || ''),
            contactName: String(d.contactName || ''),
            mobile: String(d.mobile || ''),
            address: String(d.address || ''),
            priceTier: d.priceTier || 'Standard Wholesale',
            creditLimit: nonNeg(d.creditLimit),
            dueBalance: nonNeg(d.dueBalance),
            ledger: Array.isArray(d.ledger) ? d.ledger : [],
            createdAt: tsToIso(d.createdAt),
          };
        });
        onPatch((prev) => ({ ...prev, retailers: list }));
        onSyncActivity();
      },
      wrapErr(OperationType.LIST, `${storePath}/retailers`)
    )
  );

  // Suppliers
  unsubs.push(
    onSnapshot(
      subQuery('suppliers'),
      (snap) => {
        known.suppliers.clear();
        const list: Supplier[] = snap.docs.map((docSnap) => {
          known.suppliers.add(docSnap.id);
          const d = docSnap.data();
          return {
            id: String(d.id || docSnap.id),
            name: String(d.name || ''),
            companyName: String(d.companyName || ''),
            gstin: String(d.gstin || ''),
            mobile: String(d.mobile || ''),
            address: String(d.address || ''),
            dueBalance: nonNeg(d.dueBalance),
            ledger: Array.isArray(d.ledger) ? d.ledger : [],
            createdAt: tsToIso(d.createdAt),
          };
        });
        onPatch((prev) => ({ ...prev, suppliers: list }));
        onSyncActivity();
      },
      wrapErr(OperationType.LIST, `${storePath}/suppliers`)
    )
  );

  // Purchases
  unsubs.push(
    onSnapshot(
      subQuery('purchases'),
      (snap) => {
        known.purchases.clear();
        const list: PurchaseRecord[] = snap.docs
          .map((docSnap) => {
            known.purchases.add(docSnap.id);
            const d = docSnap.data();
            return {
              id: String(d.id || docSnap.id),
              purchaseNo: String(d.purchaseNo || ''),
              date: String(d.date || tsToIso(d.createdAt)),
              supplierId: String(d.supplierId || ''),
              supplierName: String(d.supplierName || ''),
              items: Array.isArray(d.items) ? d.items : [],
              totalAmount: nonNeg(d.totalAmount),
              paidAmount: nonNeg(d.paidAmount),
              dueAmount: nonNeg(d.dueAmount),
              paymentMode: d.paymentMode || 'Cash',
              notes: String(d.notes || ''),
            } as PurchaseRecord;
          })
          .sort((a, b) => b.date.localeCompare(a.date));
        onPatch((prev) => ({ ...prev, purchases: list }));
        onSyncActivity();
      },
      wrapErr(OperationType.LIST, `${storePath}/purchases`)
    )
  );

  // Expenses
  unsubs.push(
    onSnapshot(
      subQuery('expenses'),
      (snap) => {
        known.expenses.clear();
        const list: ExpenseRecord[] = snap.docs
          .map((docSnap) => {
            known.expenses.add(docSnap.id);
            const d = docSnap.data();
            return {
              id: String(d.id || docSnap.id),
              date: String(d.date || tsToIso(d.createdAt)),
              category: d.category || 'Other',
              title: String(d.title || ''),
              amount: nonNeg(d.amount),
              paymentMode: d.paymentMode || 'Cash',
              note: String(d.note || ''),
            } as ExpenseRecord;
          })
          .sort((a, b) => b.date.localeCompare(a.date));
        onPatch((prev) => ({ ...prev, expenses: list }));
        onSyncActivity();
      },
      wrapErr(OperationType.LIST, `${storePath}/expenses`)
    )
  );

  // Offers
  unsubs.push(
    onSnapshot(
      subQuery('offers'),
      (snap) => {
        known.offers.clear();
        const list: Offer[] = snap.docs.map((docSnap) => {
          known.offers.add(docSnap.id);
          const d = docSnap.data();
          return {
            id: String(d.id || docSnap.id),
            title: String(d.title || ''),
            type: d.type || 'percentage',
            value: nonNeg(d.value),
            minBillAmount: nonNeg(d.minBillAmount),
            productId: d.productId ? String(d.productId) : undefined,
            active: Boolean(d.active),
            description: String(d.description || ''),
          };
        });
        onPatch((prev) => ({ ...prev, offers: list }));
        onSyncActivity();
      },
      wrapErr(OperationType.LIST, `${storePath}/offers`)
    )
  );

  // Stock Movements
  unsubs.push(
    onSnapshot(
      subQuery('stockMovements'),
      (snap) => {
        known.stockMovements.clear();
        const list: StockMovement[] = snap.docs
          .map((docSnap) => {
            known.stockMovements.add(docSnap.id);
            const d = docSnap.data();
            return {
              id: String(d.id || docSnap.id),
              date: String(d.date || tsToIso(d.createdAt)),
              productId: String(d.productId || ''),
              productName: String(d.productName || ''),
              type: d.type || 'stock_in',
              quantityChange: validNum(d.quantityChange),
              previousStock: nonNeg(d.previousStock),
              newStock: nonNeg(d.newStock),
              reason: String(d.reason || ''),
              actorRole: d.actorRole || 'Super Admin',
            } as StockMovement;
          })
          .sort((a, b) => b.date.localeCompare(a.date));
        onPatch((prev) => ({ ...prev, stockMovements: list }));
        onSyncActivity();
      },
      wrapErr(OperationType.LIST, `${storePath}/stockMovements`)
    )
  );

  // Returns
  unsubs.push(
    onSnapshot(
      subQuery('returns'),
      (snap) => {
        known.returns.clear();
        const list: ReturnRecord[] = snap.docs
          .map((docSnap) => {
            known.returns.add(docSnap.id);
            const d = docSnap.data();
            return {
              id: String(d.id || docSnap.id),
              date: String(d.date || tsToIso(d.createdAt)),
              billId: String(d.billId || ''),
              invoiceNumber: String(d.invoiceNumber || ''),
              partyName: String(d.partyName || ''),
              items: Array.isArray(d.items) ? d.items : [],
              totalRefund: nonNeg(d.totalRefund),
              refundMode: d.refundMode || 'Cash',
              reason: String(d.reason || ''),
            } as ReturnRecord;
          })
          .sort((a, b) => b.date.localeCompare(a.date));
        onPatch((prev) => ({ ...prev, returns: list }));
        onSyncActivity();
      },
      wrapErr(OperationType.LIST, `${storePath}/returns`)
    )
  );

  // Notes
  unsubs.push(
    onSnapshot(
      subQuery('notes'),
      (snap) => {
        known.notes.clear();
        const list: NoteItem[] = snap.docs
          .map((docSnap) => {
            known.notes.add(docSnap.id);
            const d = docSnap.data();
            return {
              id: String(d.id || docSnap.id),
              title: String(d.title || ''),
              content: String(d.content || ''),
              category: d.category || 'General',
              pinned: Boolean(d.pinned),
              completed: Boolean(d.completed),
              createdAt: tsToIso(d.createdAt),
              updatedAt: tsToIso(d.updatedAt),
            } as NoteItem;
          })
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        onPatch((prev) => ({ ...prev, notes: list }));
        onSyncActivity();
      },
      wrapErr(OperationType.LIST, `${storePath}/notes`)
    )
  );

  // Calendar Events
  unsubs.push(
    onSnapshot(
      subQuery('calendarEvents'),
      (snap) => {
        known.calendarEvents.clear();
        const list: CalendarEvent[] = snap.docs.map((docSnap) => {
          known.calendarEvents.add(docSnap.id);
          const d = docSnap.data();
          return {
            id: String(d.id || docSnap.id),
            date: String(d.date || ''),
            time: String(d.time || '09:00'),
            title: String(d.title || ''),
            type: d.type || 'Shop Reminder',
            amount: d.amount !== undefined ? nonNeg(d.amount) : undefined,
            note: String(d.note || ''),
            completed: Boolean(d.completed),
          };
        });
        onPatch((prev) => ({ ...prev, calendarEvents: list }));
        onSyncActivity();
      },
      wrapErr(OperationType.LIST, `${storePath}/calendarEvents`)
    )
  );

  // Staff
  unsubs.push(
    onSnapshot(
      subQuery('staff'),
      (snap) => {
        known.staff.clear();
        const list: StaffMember[] = snap.docs.map((docSnap) => {
          known.staff.add(docSnap.id);
          const d = docSnap.data();
          return {
            id: String(d.id || docSnap.id),
            name: String(d.name || ''),
            role: d.role || 'Cashier',
            phone: String(d.phone || ''),
            active: Boolean(d.active),
          };
        });
        onPatch((prev) => ({ ...prev, staff: list }));
        onSyncActivity();
      },
      wrapErr(OperationType.LIST, `${storePath}/staff`)
    )
  );

  // Audit Logs
  unsubs.push(
    onSnapshot(
      subQuery('auditLogs'),
      (snap) => {
        known.auditLogs.clear();
        const list: AuditLogEntry[] = snap.docs
          .map((docSnap) => {
            known.auditLogs.add(docSnap.id);
            const d = docSnap.data();
            return {
              id: String(d.id || docSnap.id),
              timestamp: String(d.timestamp || tsToIso(d.createdAt)),
              actorName: String(d.actorName || ''),
              actorRole: d.actorRole || 'Super Admin',
              action: String(d.action || ''),
              entityType: String(d.entityType || ''),
              details: String(d.details || ''),
            } as AuditLogEntry;
          })
          .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
        onPatch((prev) => ({ ...prev, auditLogs: list }));
        onSyncActivity();
      },
      wrapErr(OperationType.LIST, `${storePath}/auditLogs`)
    )
  );

  return () => {
    for (const u of unsubs) u();
  };
}

// Re-export helpers for direct delete if needed
export { deleteDoc, updateDoc };
