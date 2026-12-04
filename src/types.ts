export type Language = 'en' | 'bn';
export type ThemeMode = 'light' | 'dark';

export type StaffRole =
  | 'Super Admin'
  | 'Manager'
  | 'Cashier'
  | 'Stock Manager'
  | 'Accountant';

export type MainTab = 'home' | 'billing' | 'products' | 'scanner' | 'more';

export type SubModule =
  | 'inventory'
  | 'purchase'
  | 'suppliers'
  | 'customers'
  | 'retailers'
  | 'payments'
  | 'offers'
  | 'udhaar'
  | 'cash_expenses'
  | 'returns'
  | 'reports'
  | 'staff_audit'
  | 'notes'
  | 'calculator'
  | 'calendar'
  | 'google_sheets'
  | 'settings';

export type PaymentMode = 'Cash' | 'UPI' | 'Paytm' | 'Slice' | 'Split' | 'Udhaar';
export type UpiProvider = 'Paytm' | 'Slice';
export type PriceMode = 'retail' | 'wholesale';
export type PrinterWidth = '58mm' | '80mm' | 'A4';

export interface Product {
  id: string;
  nameEn: string;
  nameBn: string;
  barcode: string;
  purchasePrice: number;
  sellingPrice: number;
  wholesalePrice: number;
  stock: number;
  minStock: number;
  category: string;
  unit: string;
  imageData?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  productId: string;
  nameEn: string;
  nameBn: string;
  barcode: string;
  unit: string;
  qty: number;
  unitPrice: number;
  purchasePrice: number;
  itemDiscount: number; // flat INR discount on line
}

export interface AppliedOfferSummary {
  offerId: string;
  title: string;
  discountAmount: number;
}

export interface Bill {
  id: string;
  invoiceNumber: string;
  createdAt: string;
  priceMode: PriceMode;
  partyType: 'walkin' | 'customer' | 'retailer';
  partyId?: string;
  partyName: string;
  items: CartItem[];
  subtotal: number;
  itemDiscountTotal: number;
  offerDiscountTotal: number;
  appliedOffers: AppliedOfferSummary[];
  gstEnabled: boolean;
  gstRate: number;
  gstAmount: number;
  grandTotal: number;
  estimatedProfit: number;
  paymentMode: PaymentMode;
  cashPaid: number;
  onlinePaid: number;
  udhaarAdded: number;
  changeReturned: number;
  upiProvider?: UpiProvider;
  utrReference?: string;
  upiVerificationStatus?: 'Pending' | 'Verified' | 'Flagged';
  cashierRole: StaffRole;
  cashierName: string;
  returnedAmount?: number;
}

export interface LedgerEntry {
  id: string;
  date: string;
  type: 'sale' | 'purchase' | 'payment_in' | 'payment_out' | 'return' | 'adjustment';
  amount: number; // positive increases due or credit depending on party
  mode: string;
  reference: string;
  note: string;
}

export interface Customer {
  id: string;
  name: string;
  mobile: string;
  address: string;
  dueBalance: number;
  ledger: LedgerEntry[];
  createdAt: string;
}

export interface Retailer {
  id: string;
  businessName: string;
  contactName: string;
  mobile: string;
  address: string;
  priceTier: 'Standard Wholesale' | 'Bulk Tier A' | 'VIP Distributor';
  creditLimit: number;
  dueBalance: number;
  ledger: LedgerEntry[];
  createdAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  companyName: string;
  gstin: string; // Optional; leave empty / "Not configured"
  mobile: string;
  address: string;
  dueBalance: number; // Amount store owes supplier
  ledger: LedgerEntry[];
  createdAt: string;
}

export interface PurchaseItem {
  productId: string;
  productName: string;
  qty: number;
  purchaseRate: number;
  lineTotal: number;
}

export interface PurchaseRecord {
  id: string;
  purchaseNo: string;
  date: string;
  supplierId: string;
  supplierName: string;
  items: PurchaseItem[];
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  paymentMode: 'Cash' | 'UPI' | 'Credit';
  notes: string;
}

export interface ExpenseRecord {
  id: string;
  date: string;
  category: 'Electricity' | 'Rent' | 'Staff Salary' | 'Transport' | 'Packaging' | 'Tea & Snacks' | 'Maintenance' | 'Other';
  title: string;
  amount: number;
  paymentMode: 'Cash' | 'UPI';
  note: string;
}

export interface CashRegisterState {
  date: string;
  openingCash: number;
  cashSalesToday: number;
  cashUdhaarCollected: number;
  cashExpensesToday: number;
  cashPurchasesToday: number;
  cashRefundsToday: number;
  closingCountedCash?: number;
  closedAt?: string;
}

export interface Offer {
  id: string;
  title: string;
  type: 'percentage' | 'fixed' | 'bogo';
  value: number; // % or flat INR or buy-N-get-1 (for BOGO value=1 means buy 2 get 1 free or buy 1 get 1)
  minBillAmount: number;
  productId?: string; // optional product-specific offer (esp. for BOGO)
  active: boolean;
  description: string;
}

export interface StockMovement {
  id: string;
  date: string;
  productId: string;
  productName: string;
  type: 'sale' | 'purchase' | 'stock_in' | 'stock_out' | 'damaged' | 'return_good' | 'return_damaged';
  quantityChange: number;
  previousStock: number;
  newStock: number;
  reason: string;
  actorRole: StaffRole;
}

export interface ReturnRecord {
  id: string;
  date: string;
  billId: string;
  invoiceNumber: string;
  partyName: string;
  items: {
    productId: string;
    productName: string;
    qty: number;
    refundUnitPrice: number;
    condition: 'good' | 'damaged';
  }[];
  totalRefund: number;
  refundMode: 'Cash' | 'UPI' | 'Udhaar Adjustment';
  reason: string;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  category: 'Shop Task' | 'Stock Order' | 'Payment Follow-up' | 'General';
  pinned: boolean;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarEvent {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  title: string;
  type: 'Payment Due' | 'Supplier Delivery' | 'Shop Reminder' | 'Tax / Bill';
  amount?: number;
  note: string;
  completed: boolean;
}

export interface StaffMember {
  id: string;
  name: string;
  role: StaffRole;
  phone: string;
  active: boolean;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: StaffRole;
  action: string;
  entityType: string;
  details: string;
}

export interface SyncQueueItem {
  id: string;
  timestamp: string;
  action: string;
  summary: string;
  status: 'pending' | 'synced';
}

export interface StoreSettings {
  storeName: string;
  location: string;
  phone: string; // "Not configured" if blank
  gstin: string; // "Not configured" if blank
  fssaiNo: string; // "Not configured" if blank
  defaultGstRate: number;
  printerWidth: PrinterWidth;
  receiptFooter: string;
  paytmUpiId: string;
  sliceUpiId: string;
  lowStockDefaultThreshold: number;
  logo?: string; // Base64 Data URL (resized <= 256x256) stored offline in IndexedDB
  showLogoOnReceipt: boolean;
}

export interface PosAppState {
  products: Product[];
  bills: Bill[];
  customers: Customer[];
  retailers: Retailer[];
  suppliers: Supplier[];
  purchases: PurchaseRecord[];
  expenses: ExpenseRecord[];
  cashRegister: CashRegisterState;
  offers: Offer[];
  stockMovements: StockMovement[];
  returns: ReturnRecord[];
  notes: NoteItem[];
  calendarEvents: CalendarEvent[];
  staff: StaffMember[];
  auditLogs: AuditLogEntry[];
  syncQueue: SyncQueueItem[];
  settings: StoreSettings;
  nextInvoiceSeq: number;
  nextPurchaseSeq: number;
}
