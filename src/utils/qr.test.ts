import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeScannedPayload, buildFlexibleUpiUri } from './qr';
import { Product } from '../types';

const sampleProducts: Product[] = [
  {
    id: 'prod-1',
    nameEn: 'Miniket Rice 5kg',
    nameBn: 'মিনিকেট চাল ৫ কেজি',
    barcode: '8901058001016',
    purchasePrice: 285,
    sellingPrice: 330,
    wholesalePrice: 310,
    stock: 42,
    minStock: 10,
    category: 'Grains & Rice',
    unit: 'Bag',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

test('analyzeScannedPayload matches store product by exact barcode and structured QR', () => {
  const exact = analyzeScannedPayload('8901058001016', sampleProducts);
  assert.equal(exact.matchedProduct?.id, 'prod-1');
  assert.equal(exact.isGeneralQr, false);

  const prefixed = analyzeScannedPayload('PRODUCT:8901058001016', sampleProducts);
  assert.equal(prefixed.matchedProduct?.id, 'prod-1');

  const jsonQr = analyzeScannedPayload(JSON.stringify({ barcode: '8901058001016' }), sampleProducts);
  assert.equal(jsonQr.matchedProduct?.id, 'prod-1');
});

test('analyzeScannedPayload identifies unregistered barcodes vs general QR payloads', () => {
  const unknownBarcode = analyzeScannedPayload('8901234567890', sampleProducts);
  assert.equal(unknownBarcode.matchedProduct, null);
  assert.equal(unknownBarcode.isGeneralQr, false);
  assert.equal(unknownBarcode.extractedBarcode, '8901234567890');

  const upi = analyzeScannedPayload('upi://pay?pa=6294195418@ptsbi&pn=SHAJAHAN', sampleProducts);
  assert.equal(upi.isGeneralQr, true);
  assert.equal(upi.qrKind, 'upi');

  const phone = analyzeScannedPayload('+91 98321 45670', sampleProducts);
  assert.equal(phone.isGeneralQr, true);
  assert.equal(phone.qrKind, 'phone');

  const text = analyzeScannedPayload('Diwali Offer 10% Off on all rice bags', sampleProducts);
  assert.equal(text.isGeneralQr, true);
  assert.equal(text.qrKind, 'text');
});

test('buildFlexibleUpiUri builds open-amount and fixed-amount Paytm/Slice QR URIs', () => {
  const openUpi = buildFlexibleUpiUri({ provider: 'Paytm' });
  assert.ok(openUpi.startsWith('upi://pay?'));
  assert.ok(openUpi.includes('pa=6294195418%40ptsbi'));
  assert.ok(!openUpi.includes('am='));

  const fixedSlice = buildFlexibleUpiUri({
    provider: 'Slice',
    amount: 250.5,
    note: 'Counter Payment',
  });
  assert.ok(fixedSlice.includes('pa=s7152854891%40slc'));
  assert.ok(fixedSlice.includes('am=250.50'));
  assert.ok(fixedSlice.includes('tn=Counter+Payment'));
});
