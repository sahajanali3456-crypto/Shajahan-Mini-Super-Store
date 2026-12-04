import { AppliedOfferSummary, CartItem, Offer } from '../types';

export interface CartTotals {
  subtotal: number;
  itemDiscountTotal: number;
  offerDiscountTotal: number;
  appliedOffers: AppliedOfferSummary[];
  taxableAmount: number;
  gstAmount: number;
  grandTotal: number;
  estimatedProfit: number;
  totalQty: number;
}

export function roundCurrency(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

/**
 * Calculates complete retail/wholesale POS bill totals including item discounts,
 * auto-applied active offers (percentage, fixed, BOGO), optional GST, and profit estimate.
 */
export function calculateCartTotals(
  items: CartItem[],
  offers: Offer[],
  gstEnabled: boolean,
  gstRate: number
): CartTotals {
  let subtotal = 0;
  let itemDiscountTotal = 0;
  let costTotal = 0;
  let totalQty = 0;

  for (const item of items) {
    const qty = Math.max(0, item.qty);
    const gross = qty * item.unitPrice;
    const disc = Math.min(gross, Math.max(0, item.itemDiscount));
    subtotal += gross;
    itemDiscountTotal += disc;
    costTotal += qty * item.purchasePrice;
    totalQty += qty;
  }

  subtotal = roundCurrency(subtotal);
  itemDiscountTotal = roundCurrency(itemDiscountTotal);
  const afterItemDiscount = Math.max(0, roundCurrency(subtotal - itemDiscountTotal));

  const appliedOffers: AppliedOfferSummary[] = [];
  let offerDiscountTotal = 0;

  const activeOffers = offers.filter((o) => o.active);
  for (const offer of activeOffers) {
    if (afterItemDiscount < offer.minBillAmount) continue;

    if (offer.type === 'bogo') {
      // BOGO: For matching product (or any item if productId not set), every 2 units gets 1 free (or value-based free qty)
      const eligibleItems = offer.productId
        ? items.filter((it) => it.productId === offer.productId)
        : items;
      let bogoSavings = 0;
      for (const it of eligibleItems) {
        const freeUnits = Math.floor(it.qty / 2);
        if (freeUnits > 0) {
          bogoSavings += freeUnits * it.unitPrice;
        }
      }
      bogoSavings = roundCurrency(bogoSavings);
      if (bogoSavings > 0) {
        appliedOffers.push({
          offerId: offer.id,
          title: offer.title,
          discountAmount: bogoSavings,
        });
        offerDiscountTotal += bogoSavings;
      }
    } else if (offer.type === 'percentage') {
      const pct = Math.min(100, Math.max(0, offer.value));
      const disc = roundCurrency((afterItemDiscount * pct) / 100);
      if (disc > 0) {
        appliedOffers.push({
          offerId: offer.id,
          title: offer.title,
          discountAmount: disc,
        });
        offerDiscountTotal += disc;
      }
    } else if (offer.type === 'fixed') {
      const disc = roundCurrency(Math.max(0, offer.value));
      if (disc > 0) {
        appliedOffers.push({
          offerId: offer.id,
          title: offer.title,
          discountAmount: disc,
        });
        offerDiscountTotal += disc;
      }
    }
  }

  offerDiscountTotal = Math.min(afterItemDiscount, roundCurrency(offerDiscountTotal));
  const taxableAmount = Math.max(0, roundCurrency(afterItemDiscount - offerDiscountTotal));
  const safeGstRate = gstEnabled ? Math.max(0, gstRate) : 0;
  const gstAmount = gstEnabled ? roundCurrency((taxableAmount * safeGstRate) / 100) : 0;
  const grandTotal = roundCurrency(taxableAmount + gstAmount);
  const estimatedProfit = roundCurrency(taxableAmount - costTotal);

  return {
    subtotal,
    itemDiscountTotal,
    offerDiscountTotal,
    appliedOffers,
    taxableAmount,
    gstAmount,
    grandTotal,
    estimatedProfit,
    totalQty,
  };
}

export interface SplitCalculation {
  cashPaid: number;
  onlinePaid: number;
  changeToReturn: number;
  remainingBalance: number;
}

/**
 * Bidirectional Split Payment: When cashier edits Cash Paid, automatically
 * calculates remaining Online/UPI amount (and Change if Cash > Total).
 */
export function calculateSplitFromCash(grandTotal: number, cashInput: number): SplitCalculation {
  const total = Math.max(0, roundCurrency(grandTotal));
  const cash = Math.max(0, roundCurrency(Number.isFinite(cashInput) ? cashInput : 0));

  if (cash >= total) {
    return {
      cashPaid: cash,
      onlinePaid: 0,
      changeToReturn: roundCurrency(cash - total),
      remainingBalance: 0,
    };
  }

  return {
    cashPaid: cash,
    onlinePaid: roundCurrency(total - cash),
    changeToReturn: 0,
    remainingBalance: 0,
  };
}

/**
 * Bidirectional Split Payment: When cashier edits Online/UPI Paid, automatically
 * calculates remaining Cash amount (and Change if Online > Total).
 */
export function calculateSplitFromOnline(grandTotal: number, onlineInput: number): SplitCalculation {
  const total = Math.max(0, roundCurrency(grandTotal));
  const online = Math.max(0, roundCurrency(Number.isFinite(onlineInput) ? onlineInput : 0));

  if (online >= total) {
    return {
      cashPaid: 0,
      onlinePaid: online,
      changeToReturn: roundCurrency(online - total),
      remainingBalance: 0,
    };
  }

  return {
    cashPaid: roundCurrency(total - online),
    onlinePaid: online,
    changeToReturn: 0,
    remainingBalance: 0,
  };
}

/**
 * Computes change to return for pure Cash payment.
 */
export function calculateCashChange(grandTotal: number, cashReceived: number): number {
  const total = Math.max(0, roundCurrency(grandTotal));
  const received = Math.max(0, roundCurrency(cashReceived));
  return received > total ? roundCurrency(received - total) : 0;
}

/**
 * Formats INR currency cleanly with ₹ symbol and Indian number grouping.
 */
export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${sign}₹${formatted}`;
}

/**
 * Generates and downloads a UTF-8 CSV file safely.
 */
export function exportToCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
