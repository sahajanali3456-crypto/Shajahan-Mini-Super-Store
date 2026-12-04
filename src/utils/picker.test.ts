import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePickedDocs, resolvePickerOrigin } from '../services/googlePicker';

test('resolvePickerOrigin returns top ancestorOrigin inside iframes and falls back to window origin', () => {
  assert.equal(
    resolvePickerOrigin({
      origin: 'https://preview.example.run.app',
      ancestorOrigins: ['https://aistudio.google.com'],
    }),
    'https://aistudio.google.com'
  );

  assert.equal(
    resolvePickerOrigin({
      origin: 'https://preview.example.run.app',
      ancestorOrigins: ['https://child.example.com', 'https://top.google.com'],
    }),
    'https://top.google.com'
  );

  assert.equal(
    resolvePickerOrigin({
      origin: 'http://localhost:3000',
      ancestorOrigins: [],
    }),
    'http://localhost:3000'
  );
});

test('normalizePickedDocs filters invalid items and derives default Google Sheets / Drive URLs', () => {
  const normalized = normalizePickedDocs([
    {
      id: 'sheet-123',
      name: 'Shajahan Inventory 2026',
      mimeType: 'application/vnd.google-apps.spreadsheet',
    },
    {
      id: 'json-456',
      name: 'shajahan-pos-backup.json',
      mimeType: 'application/json',
      url: 'https://drive.google.com/file/d/json-456/view',
    },
    { name: 'Missing ID should skip' },
  ]);

  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].url, 'https://docs.google.com/spreadsheets/d/sheet-123/edit');
  assert.equal(normalized[1].id, 'json-456');
  assert.equal(normalized[1].name, 'shajahan-pos-backup.json');
});
