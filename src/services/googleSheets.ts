import { PosAppState, Product } from '../types';
import { generateIndianEan13 } from '../utils/ean13';
import { roundCurrency } from '../utils/billing';

export type StoreSheetTabKey =
  | 'Products'
  | 'Bills'
  | 'Customers_Udhaar'
  | 'Retailers'
  | 'Expenses'
  | 'Purchases'
  | 'Summary';

export const ALL_STORE_SHEET_TABS: {
  key: StoreSheetTabKey;
  label: string;
  description: string;
}[] = [
  { key: 'Products', label: 'Products & Stock', description: 'Catalog, barcodes, MRP, wholesale & stock' },
  { key: 'Bills', label: 'Sales Bills', description: 'Invoices, payment modes, GST & UTR refs' },
  { key: 'Customers_Udhaar', label: 'Customers & Udhaar', description: 'Customer accounts & outstanding dues' },
  { key: 'Retailers', label: 'Wholesale Retailers', description: 'B2B wholesale tiers, credit limits & dues' },
  { key: 'Expenses', label: 'Expenses', description: 'Daily shop expenses by category' },
  { key: 'Purchases', label: 'Purchases', description: 'Supplier stock purchase invoices' },
  { key: 'Summary', label: 'Store Summary', description: 'Overview KPIs, cash register & totals' },
];

export interface DriveSpreadsheetFile {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheets: SheetTabInfo[];
}

export interface ParsedSheetProductDraft {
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
}

export class SheetsAuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'SheetsAuthError';
    this.status = status;
  }
}

/**
 * Safely quotes a Google Sheets tab title for A1 range notation (e.g., `'My Sheet'!A1:Z500`).
 */
export function quoteSheetTitle(title: string): string {
  const escaped = title.replace(/'/g, "''");
  return `'${escaped}'`;
}

/**
 * Builds clean tabular rows for each selected POS dataset.
 */
export function buildStoreSheetRows(
  state: PosAppState,
  tab: StoreSheetTabKey
): (string | number)[][] {
  switch (tab) {
    case 'Products':
      return [
        [
          'Product Name (EN)',
          'Product Name (BN)',
          'Barcode',
          'Category',
          'Unit',
          'Purchase Cost (INR)',
          'Selling Price (INR)',
          'Wholesale Price (INR)',
          'Stock',
          'Min Stock',
        ],
        ...state.products.map((p) => [
          p.nameEn,
          p.nameBn,
          p.barcode,
          p.category,
          p.unit,
          p.purchasePrice,
          p.sellingPrice,
          p.wholesalePrice,
          p.stock,
          p.minStock,
        ]),
      ];

    case 'Bills':
      return [
        [
          'Invoice No',
          'Date & Time',
          'Price Mode',
          'Party Type',
          'Party Name',
          'Items Count',
          'Subtotal',
          'Discount',
          'GST Amount',
          'Grand Total',
          'Est. Profit',
          'Payment Mode',
          'Cash Paid',
          'Online Paid',
          'Udhaar Added',
          'UPI Provider',
          'UTR Reference',
          'UPI Status',
          'Cashier',
        ],
        ...state.bills.map((b) => [
          b.invoiceNumber,
          b.createdAt,
          b.priceMode,
          b.partyType,
          b.partyName,
          b.items.reduce((sum, i) => sum + i.qty, 0),
          b.subtotal,
          roundCurrency(b.itemDiscountTotal + b.offerDiscountTotal),
          b.gstAmount,
          b.grandTotal,
          b.estimatedProfit,
          b.paymentMode,
          b.cashPaid,
          b.onlinePaid,
          b.udhaarAdded,
          b.upiProvider || '',
          b.utrReference || '',
          b.upiVerificationStatus || 'None',
          b.cashierName,
        ]),
      ];

    case 'Customers_Udhaar':
      return [
        ['Customer Name', 'Mobile', 'Address', 'Due Balance (INR)', 'Ledger Entries', 'Created At'],
        ...state.customers.map((c) => [
          c.name,
          c.mobile,
          c.address,
          c.dueBalance,
          c.ledger.length,
          c.createdAt,
        ]),
      ];

    case 'Retailers':
      return [
        ['Business Name', 'Contact Name', 'Mobile', 'Address', 'Price Tier', 'Credit Limit (INR)', 'Due Balance (INR)'],
        ...state.retailers.map((r) => [
          r.businessName,
          r.contactName,
          r.mobile,
          r.address,
          r.priceTier,
          r.creditLimit,
          r.dueBalance,
        ]),
      ];

    case 'Expenses':
      return [
        ['Date', 'Category', 'Title', 'Amount (INR)', 'Payment Mode', 'Note'],
        ...state.expenses.map((e) => [
          e.date,
          e.category,
          e.title,
          e.amount,
          e.paymentMode,
          e.note,
        ]),
      ];

    case 'Purchases':
      return [
        ['Purchase No', 'Date', 'Supplier', 'Items Count', 'Total (INR)', 'Paid (INR)', 'Due (INR)', 'Mode', 'Notes'],
        ...state.purchases.map((p) => [
          p.purchaseNo,
          p.date,
          p.supplierName,
          p.items.reduce((sum, i) => sum + i.qty, 0),
          p.totalAmount,
          p.paidAmount,
          p.dueAmount,
          p.paymentMode,
          p.notes,
        ]),
      ];

    case 'Summary': {
      const totalSales = roundCurrency(state.bills.reduce((s, b) => s + b.grandTotal, 0));
      const totalEstProfit = roundCurrency(state.bills.reduce((s, b) => s + b.estimatedProfit, 0));
      const totalExpenses = roundCurrency(state.expenses.reduce((s, e) => s + e.amount, 0));
      const customerDue = roundCurrency(state.customers.reduce((s, c) => s + c.dueBalance, 0));
      const retailerDue = roundCurrency(state.retailers.reduce((s, r) => s + r.dueBalance, 0));
      const supplierDue = roundCurrency(state.suppliers.reduce((s, sp) => s + sp.dueBalance, 0));
      const lowStockCount = state.products.filter((p) => p.stock <= p.minStock).length;
      return [
        ['Metric', 'Value'],
        ['Store Name', state.settings.storeName],
        ['Location', state.settings.location],
        ['Synced At', new Date().toISOString()],
        ['Total Products', state.products.length],
        ['Low / Out of Stock Products', lowStockCount],
        ['Total Sales Bills', state.bills.length],
        ['Cumulative Sales (INR)', totalSales],
        ['Cumulative Profit Estimate (INR)', totalEstProfit],
        ['Total Expenses (INR)', totalExpenses],
        ['Customer Udhaar Receivable (INR)', customerDue],
        ['Retailer Udhaar Receivable (INR)', retailerDue],
        ['Supplier Payable Due (INR)', supplierDue],
        ['Opening Cash Drawer (INR)', state.cashRegister.openingCash],
        ['Cash Sales Today (INR)', state.cashRegister.cashSalesToday],
      ];
    }
  }
}

/**
 * Pure parser that converts raw 2D Google Sheet rows (first row = headers) into validated Product drafts.
 */
export function parseProductsFromSheetRows(rows: string[][]): {
  products: ParsedSheetProductDraft[];
  skippedRows: number;
  detectedHeaders: string[];
} {
  if (!rows || rows.length < 2) {
    return { products: [], skippedRows: 0, detectedHeaders: rows?.[0] || [] };
  }

  const rawHeaders = rows[0].map((h) => String(h || '').trim());
  const norm = rawHeaders.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));

  const findCol = (candidates: string[]): number => {
    for (const cand of candidates) {
      const idx = norm.findIndex((h) => h === cand || h.includes(cand));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const nameEnIdx = findCol(['productnameen', 'nameen', 'productname', 'itemname', 'product', 'name', 'title']);
  const nameBnIdx = findCol(['productnamebn', 'namebn', 'bengaliname', 'bengali']);
  const barcodeIdx = findCol(['barcode', 'ean13', 'ean', 'sku', 'code']);
  const categoryIdx = findCol(['category', 'dept', 'group']);
  const unitIdx = findCol(['unit', 'uom', 'pack']);
  const purchaseIdx = findCol(['purchasecost', 'purchaseprice', 'costprice', 'cost', 'buyprice']);
  const sellingIdx = findCol(['sellingprice', 'retailprice', 'mrp', 'price', 'rate']);
  const wholesaleIdx = findCol(['wholesaleprice', 'wholesale', 'b2bprice']);
  const stockIdx = findCol(['stock', 'quantity', 'qty', 'available']);
  const minStockIdx = findCol(['minstock', 'reorder', 'threshold', 'minqty']);

  const products: ParsedSheetProductDraft[] = [];
  let skippedRows = 0;

  const toNonNeg = (raw: unknown, fallback = 0): number => {
    const cleaned = String(raw ?? '').replace(/[₹,\s]/g, '');
    const n = Number(cleaned);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const nameEn = String(nameEnIdx >= 0 ? row[nameEnIdx] ?? '' : row[0] ?? '').trim();
    if (!nameEn) {
      skippedRows++;
      continue;
    }

    const rawBarcode = String(barcodeIdx >= 0 ? row[barcodeIdx] ?? '' : '').replace(/\D/g, '');
    const barcode = rawBarcode.length >= 8 && rawBarcode.length <= 32 ? rawBarcode : generateIndianEan13();

    const sellingPrice = toNonNeg(sellingIdx >= 0 ? row[sellingIdx] : 0, 0);
    const purchasePrice = toNonNeg(
      purchaseIdx >= 0 ? row[purchaseIdx] : sellingPrice > 0 ? roundCurrency(sellingPrice * 0.85) : 0,
      0
    );
    const wholesalePrice = toNonNeg(
      wholesaleIdx >= 0 ? row[wholesaleIdx] : sellingPrice > 0 ? roundCurrency(sellingPrice * 0.94) : 0,
      sellingPrice
    );

    products.push({
      nameEn: nameEn.slice(0, 140),
      nameBn: String(nameBnIdx >= 0 ? row[nameBnIdx] ?? '' : '').trim().slice(0, 140),
      barcode,
      category: String(categoryIdx >= 0 ? row[categoryIdx] ?? '' : '').trim().slice(0, 60) || 'General',
      unit: String(unitIdx >= 0 ? row[unitIdx] ?? '' : '').trim().slice(0, 30) || 'Pcs',
      purchasePrice,
      sellingPrice,
      wholesalePrice,
      stock: Math.floor(toNonNeg(stockIdx >= 0 ? row[stockIdx] : 0, 0)),
      minStock: Math.floor(toNonNeg(minStockIdx >= 0 ? row[minStockIdx] : 5, 5)),
    });
  }

  return { products, skippedRows, detectedHeaders: rawHeaders };
}

// ==================== CLIENT-SIDE GOOGLE DRIVE & SHEETS API CALLS ====================

async function googleApiFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });

  if (res.status === 401 || res.status === 403) {
    let detail = 'Google Sheets authorization expired or missing permissions. Please sign in with Google again.';
    try {
      const errJson = await res.json();
      if (errJson?.error?.message) detail = errJson.error.message;
    } catch {
      // ignore parse failure
    }
    throw new SheetsAuthError(detail, res.status);
  }

  if (!res.ok) {
    let detail = `Google API request failed (${res.status})`;
    try {
      const errJson = await res.json();
      if (errJson?.error?.message) detail = errJson.error.message;
    } catch {
      // ignore
    }
    throw new Error(detail);
  }

  return (await res.json()) as T;
}

export async function listGoogleSpreadsheets(
  accessToken: string,
  searchQuery = ''
): Promise<DriveSpreadsheetFile[]> {
  const escaped = searchQuery.trim().replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const qParts = [
    "mimeType='application/vnd.google-apps.spreadsheet'",
    'trashed=false',
  ];
  if (escaped) {
    qParts.push(`name contains '${escaped}'`);
  }
  const params = new URLSearchParams({
    q: qParts.join(' and '),
    fields: 'files(id,name,modifiedTime,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '25',
  });
  const data = await googleApiFetch<{ files?: DriveSpreadsheetFile[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );
  return data.files || [];
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const params = new URLSearchParams({
    fields: 'spreadsheetId,properties.title,spreadsheetUrl,sheets(properties(sheetId,title,gridProperties))',
  });
  const data = await googleApiFetch<{
    spreadsheetId: string;
    properties?: { title?: string };
    spreadsheetUrl?: string;
    sheets?: {
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }[];
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?${params.toString()}`,
    accessToken
  );

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheets: (data.sheets || []).map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title || 'Sheet',
      rowCount: s.properties?.gridProperties?.rowCount ?? 0,
      columnCount: s.properties?.gridProperties?.columnCount ?? 0,
    })),
  };
}

export async function readSheetTabValues(
  accessToken: string,
  spreadsheetId: string,
  tabTitle: string,
  cellWindow = 'A1:Z500'
): Promise<string[][]> {
  const range = `${quoteSheetTitle(tabTitle)}!${cellWindow}`;
  const data = await googleApiFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}`,
    accessToken
  );
  return data.values || [];
}

export async function createStoreSpreadsheet(
  accessToken: string,
  title: string,
  tabs: StoreSheetTabKey[]
): Promise<SpreadsheetMetadata> {
  const tabList = tabs.length > 0 ? tabs : (['Products', 'Bills', 'Summary'] as StoreSheetTabKey[]);
  const body = {
    properties: { title: title.trim() || 'SHAJAHAN MINI SUPER STORE - POS Ledger' },
    sheets: tabList.map((tabName) => ({
      properties: { title: tabName },
    })),
  };

  const created = await googleApiFetch<{
    spreadsheetId: string;
    properties?: { title?: string };
    spreadsheetUrl?: string;
    sheets?: {
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }[];
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify(body),
  });

  return {
    spreadsheetId: created.spreadsheetId,
    title: created.properties?.title || title,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    sheets: (created.sheets || []).map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title || 'Sheet',
      rowCount: s.properties?.gridProperties?.rowCount ?? 0,
      columnCount: s.properties?.gridProperties?.columnCount ?? 0,
    })),
  };
}

export async function syncStoreTabsToSpreadsheet(
  accessToken: string,
  spreadsheetId: string,
  state: PosAppState,
  selectedTabs: StoreSheetTabKey[]
): Promise<{ updatedTabs: string[]; totalRowsWritten: number }> {
  if (selectedTabs.length === 0) {
    return { updatedTabs: [], totalRowsWritten: 0 };
  }

  // 1. Fetch actual spreadsheet metadata (never assume tab names!)
  const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
  const existingTitles = new Set(meta.sheets.map((s) => s.title));
  const missingTabs = selectedTabs.filter((t) => !existingTitles.has(t));

  // 2. Create any missing tabs via batchUpdate
  if (missingTabs.length > 0) {
    await googleApiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTabs.map((title) => ({
            addSheet: { properties: { title } },
          })),
        }),
      }
    );
  }

  // 3. Clear target tabs so stale old rows don't remain below shorter datasets
  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: selectedTabs.map((tab) => `${quoteSheetTitle(tab)}!A1:Z2000`),
      }),
    }
  );

  // 4. Write structured POS rows via values:batchUpdate
  let totalRowsWritten = 0;
  const dataPayload = selectedTabs.map((tab) => {
    const values = buildStoreSheetRows(state, tab);
    totalRowsWritten += values.length;
    return {
      range: `${quoteSheetTitle(tab)}!A1`,
      majorDimension: 'ROWS',
      values,
    };
  });

  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: dataPayload,
      }),
    }
  );

  return { updatedTabs: [...selectedTabs], totalRowsWritten };
}

export function previewImportDiff(
  existingProducts: Product[],
  drafts: ParsedSheetProductDraft[]
): { toAdd: number; toUpdate: number } {
  const byBarcode = new Set(existingProducts.map((p) => p.barcode));
  let toAdd = 0;
  let toUpdate = 0;
  for (const d of drafts) {
    if (byBarcode.has(d.barcode)) toUpdate++;
    else toAdd++;
  }
  return { toAdd, toUpdate };
}
