import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedState } from '../data/seedData';
import {
  buildStoreSheetRows,
  parseProductsFromSheetRows,
  previewImportDiff,
  quoteSheetTitle,
} from '../services/googleSheets';

test('quoteSheetTitle safely quotes spaces and single quotes in tab names', () => {
  assert.equal(quoteSheetTitle('Products'), "'Products'");
  assert.equal(quoteSheetTitle("Shajahan's Sales 2026"), "'Shajahan''s Sales 2026'");
});

test('buildStoreSheetRows exports structured POS headers and matching row counts', () => {
  const state = createSeedState();
  const productRows = buildStoreSheetRows(state, 'Products');
  assert.equal(productRows.length, state.products.length + 1);
  assert.equal(productRows[0][0], 'Product Name (EN)');
  assert.equal(productRows[1][2], state.products[0].barcode);

  const billRows = buildStoreSheetRows(state, 'Bills');
  assert.equal(billRows.length, state.bills.length + 1);
  assert.equal(billRows[0][0], 'Invoice No');

  const summaryRows = buildStoreSheetRows(state, 'Summary');
  assert.ok(summaryRows.some((r) => r[0] === 'Store Name' && r[1] === 'SHAJAHAN MINI SUPER STORE'));
});

test('parseProductsFromSheetRows parses flexible headers and skips blank rows', () => {
  const rows = [
    ['Product Name (EN)', 'Product Name (BN)', 'Barcode', 'Category', 'Unit', 'Purchase Cost', 'Selling Price', 'Wholesale Price', 'Stock', 'Min Stock'],
    ['Tata Salt 1kg', 'টাটা লবণ', '8904043901015', 'Spices', 'Pack', '22', '₹28', '25', '40', '10'],
    ['', '', '', '', '', '', '', '', '', ''],
    ['Loose Dal 1kg', '', '', 'Pulses', 'Kg', '110', '135', '125', '15', '5'],
  ];

  const parsed = parseProductsFromSheetRows(rows);
  assert.equal(parsed.products.length, 2);
  assert.equal(parsed.skippedRows, 1);
  assert.equal(parsed.products[0].nameEn, 'Tata Salt 1kg');
  assert.equal(parsed.products[0].sellingPrice, 28);
  assert.equal(parsed.products[0].barcode, '8904043901015');
  assert.match(parsed.products[1].barcode, /^890[0-9]{10}$/);

  const state = createSeedState();
  const diff = previewImportDiff(state.products, parsed.products);
  assert.equal(diff.toAdd + diff.toUpdate, 2);
});
