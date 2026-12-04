import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateEan13CheckDigit,
  encodeEan13Modules,
  generateIndianEan13,
  isValidEan13,
} from './ean13';
import { buildUpiUri, PAYTM_UPI_ID, SLICE_UPI_ID } from './upi';
import {
  calculateCartTotals,
  calculateCashChange,
  calculateSplitFromCash,
  calculateSplitFromOnline,
} from './billing';
import { CartItem, Offer } from '../types';

test('EAN-13 check digit calculation matches GS1 standard', () => {
  // Known valid EAN-13: 8901058851427 -> first 12 = 890105885142
  // Let's verify standard known EAN-13: 4006381333931 (check digit 1)
  assert.equal(calculateEan13CheckDigit('400638133393'), '1');
  assert.equal(isValidEan13('4006381333931'), true);
  assert.equal(isValidEan13('4006381333932'), false);
});

test('generateIndianEan13 produces valid 13-digit 890-prefixed barcode', () => {
  const generated = generateIndianEan13(123456789);
  assert.equal(generated.length, 13);
  assert.equal(generated.startsWith('890'), true);
  assert.equal(isValidEan13(generated), true);
});

test('encodeEan13Modules outputs exact 95-module sequence with start/center/end guards', () => {
  const code = generateIndianEan13(987654321);
  const encoded = encodeEan13Modules(code);
  assert.ok(encoded);
  assert.equal(encoded.valid, true);
  assert.equal(encoded.modules.length, 95);
  assert.equal(encoded.modules.slice(0, 3), '101');
  assert.equal(encoded.modules.slice(45, 50), '01010');
  assert.equal(encoded.modules.slice(92, 95), '101');
});

test('UPI URI builds exact Paytm and Slice deep links with amount and invoice note', () => {
  const paytmUri = buildUpiUri({
    provider: 'Paytm',
    amount: 275.5,
    invoiceNumber: 'INV-1007',
  });
  assert.ok(paytmUri.startsWith('upi://pay?'));
  assert.ok(paytmUri.includes(encodeURIComponent(PAYTM_UPI_ID)));
  assert.ok(paytmUri.includes('am=275.50'));
  assert.ok(paytmUri.includes('cu=INR'));
  assert.ok(paytmUri.includes('INV-1007'));

  const sliceUri = buildUpiUri({
    provider: 'Slice',
    amount: 99,
    invoiceNumber: 'INV-1008',
  });
  assert.ok(sliceUri.includes(encodeURIComponent(SLICE_UPI_ID)));
  assert.ok(sliceUri.includes('am=99.00'));
});

test('Bidirectional split payment calculates Online from Cash and Cash from Online', () => {
  // Total 100, Cash 75 -> Online 25
  const fromCash = calculateSplitFromCash(100, 75);
  assert.equal(fromCash.cashPaid, 75);
  assert.equal(fromCash.onlinePaid, 25);
  assert.equal(fromCash.changeToReturn, 0);

  // Overpaid Cash: Total 100, Cash 150 -> Online 0, Change 50
  const overCash = calculateSplitFromCash(100, 150);
  assert.equal(overCash.cashPaid, 150);
  assert.equal(overCash.onlinePaid, 0);
  assert.equal(overCash.changeToReturn, 50);

  // Total 100, Online 40 -> Cash 60
  const fromOnline = calculateSplitFromOnline(100, 40);
  assert.equal(fromOnline.onlinePaid, 40);
  assert.equal(fromOnline.cashPaid, 60);
  assert.equal(fromOnline.changeToReturn, 0);
});

test('Cart totals apply item discounts, percentage/BOGO offers, GST, and profit estimate accurately', () => {
  const items: CartItem[] = [
    {
      productId: 'p1',
      nameEn: 'Miniket Rice 5kg',
      nameBn: 'মিনিকেট চাল',
      barcode: '8901058001014',
      unit: 'Bag',
      qty: 2,
      unitPrice: 300,
      purchasePrice: 250,
      itemDiscount: 20,
    },
    {
      productId: 'p2',
      nameEn: 'Maggi',
      nameBn: 'ম্যাগি',
      barcode: '8901058851427',
      unit: 'Pack',
      qty: 2,
      unitPrice: 15,
      purchasePrice: 12,
      itemDiscount: 0,
    },
  ];

  const offers: Offer[] = [
    {
      id: 'o1',
      title: '10% off above 500',
      type: 'percentage',
      value: 10,
      minBillAmount: 500,
      active: true,
      description: '',
    },
    {
      id: 'o2',
      title: 'Maggi BOGO',
      type: 'bogo',
      value: 1,
      minBillAmount: 0,
      productId: 'p2',
      active: true,
      description: '',
    },
  ];

  // Subtotal: 600 + 30 = 630. Item discount: 20 -> afterItem = 610
  // 10% offer on 610 = 61. Maggi BOGO (qty 2 -> 1 free * 15) = 15. Offer total = 76
  // Taxable: 610 - 76 = 534. GST 5% = 26.70. Grand total = 560.70.
  // Cost: 500 + 24 = 524. Profit est: 534 - 524 = 10
  const totals = calculateCartTotals(items, offers, true, 5);
  assert.equal(totals.subtotal, 630);
  assert.equal(totals.itemDiscountTotal, 20);
  assert.equal(totals.offerDiscountTotal, 76);
  assert.equal(totals.taxableAmount, 534);
  assert.equal(totals.gstAmount, 26.7);
  assert.equal(totals.grandTotal, 560.7);
  assert.equal(totals.estimatedProfit, 10);
  assert.equal(calculateCashChange(560.7, 600), 39.3);
});
