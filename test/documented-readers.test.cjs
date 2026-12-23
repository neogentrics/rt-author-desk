'use strict';
// The readers built from a store's column list (#67), on made-up files. Neither has been checked on a real report.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Importer } = require('../src/main/importer');
const { Library } = require('../src/main/storage/library');

const now = () => new Date('2026-12-23T12:00:00Z');
function start() {
  const library = new Library(fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-test-')), { now }).open();
  return { library, importer: new Importer(library, { locale: 'en-US', now }) };
}
const take = (importer, text, name) => { const preview = importer.preview(Buffer.from(text), name); return { preview, done: importer.accept({ previewId: preview.previewId }) }; };

const GOOGLE = ['Transaction Date', 'Id', 'Product', 'Type', 'Preorder', 'Qty', 'Primary ISBN', 'Title', 'Author', 'List Price Currency', 'List Price', 'Country of Sale', 'Publisher Revenue', 'Payment Currency', 'Payment Amount'];
const google = (...rows) => [GOOGLE, ...rows].map((r) => r.join('\t')).join('\n');
const sold = ['2026-11-02', 'GS.1', 'Single Purchase', 'Sale', 'None', '1', "'9780306406157", 'Made Up', 'A. Writer', 'USD', '4.99', 'US', '3.49', 'USD', '3.49'];

test('Google Play: each sale with its own money, a refund taken off, a held preorder left out', () => {
  const { library, importer } = start();
  const refund = ['2026-11-03', 'GS.1', 'Single Purchase', 'Refund', 'None', '-1', "'9780306406157", 'Made Up', 'A. Writer', 'USD', '4.99', 'US', '-3.49', 'USD', '-3.49'];
  const euro = ['2026-11-04', 'GS.2', 'Single Purchase', 'Sale', 'Fulfilled', '1', "'9780306406157", 'Made Up', 'A. Writer', 'EUR', '4.99', 'DE', '3.10', 'USD', '3.35'];
  const held = ['2026-11-05', 'GS.3', 'Single Purchase', 'Sale', 'Authorized', '1', "'9780306406157", 'Made Up', 'A. Writer', 'USD', '4.99', 'US', '3.49', 'USD', '3.49'];
  const { preview } = take(importer, google(sold, refund, euro, held), 'google.csv');
  assert.match(preview.notes.join(' '), /not yet been checked on a real file/);
  const lines = library.list('sale_lines');
  assert.equal(lines.length, 3);
  assert.deepEqual(lines.map((l) => `${l.currency} ${l.royalty}`).sort(), ['EUR 310', 'USD -349', 'USD 349']);
  take(importer, google(sold), 'again.csv');
  assert.equal(library.list('sale_lines').length, 3, 'the same sale does not count twice');
});

test('Google Play: a needed column that is missing is named, and nothing is read', () => {
  const { importer } = start();
  const text = google(sold).replace('Country of Sale', 'Country');
  assert.throws(() => importer.preview(Buffer.from(text), 'google.csv'), /no column called "Country of Sale"/);
});

const D2D = ['Start Date', 'End Date', 'Title ID', 'Title', 'Primary Author', 'Sales Channel', 'Sales Model', 'Retailer', 'Nation', 'Net Unit Sales', 'List Price', 'Royalty Rate', 'Publisher Share USD', 'Verified'];
const d2d = (...rows) => [D2D, ...rows].map((r) => r.join(',')).join('\n');
const row = (share, verified) => ['2026-11-01', '2026-11-30', 'T1', 'Made Up', 'A. Writer', 'D2D', 'Sale', 'Apple', 'US', '2', '4.99', '60%', share, verified];

test('Draft2Digital: an unverified line is an estimate, and a later verified copy replaces it', () => {
  const { library, importer } = start();
  const first = take(importer, d2d(row('5.00', 'No')), 'd2d.csv');
  assert.match(first.preview.notes.join(' '), /kept as an estimate \(5\.00 USD\)/);
  assert.equal(library.list('sale_lines')[0].estimate, 1);
  take(importer, d2d(row('5.99', 'Yes')), 'd2d-later.csv');
  const lines = library.list('sale_lines');
  assert.equal(lines.length, 1);
  assert.deepEqual([lines[0].royalty, lines[0].estimate], ['599', 0]);
});

test('Draft2Digital: a word the app does not know under Verified stops the import', () => {
  const { importer } = start();
  assert.throws(() => importer.preview(Buffer.from(d2d(row('5.00', 'maybe'))), 'd2d.csv'), /"Verified" says "maybe"/);
});
