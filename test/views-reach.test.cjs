'use strict';
// The book page and Clashes, with a distributor switched on (#56).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createApi } = require('../src/main/api');
const { Library } = require('../src/main/storage/library');

test('a switched-on channel shows as expected, a locked place gets its own column, and a second feed is a clash', () => {
  const now = () => new Date('2026-12-23T12:00:00Z');
  const library = new Library(fs.mkdtempSync(path.join(os.tmpdir(), 'rt-author-desk-test-')), { now }).open();
  const api = createApi(library, { now });
  const ok = (name, args) => { const got = api.call(name, args); assert.ok(got.ok, got.error); return got.value; };
  const book = ok('saveBook', { title: 'Made Up' });
  const edition = ok('saveEdition', { book_id: book.id, format: 'paperback' });
  ok('saveListing', { edition_id: edition.id, store_id: 'store-ingramspark', status: 'live', reaches: 'store-kdp,place-walmart' });
  const page = ok('book', { id: book.id });
  assert.deepEqual(page.grid.places.map((p) => p.name), ['Walmart']);
  assert.deepEqual(page.grid.rows[0].via['store-kdp'].map((f) => f.name), ['IngramSpark']);
  assert.ok(page.editions[0].channels['store-ingramspark'].length > 0);
  assert.ok(!ok('clashes').some((c) => c.kind === 'overlapping-routes'));
  ok('saveListing', { edition_id: edition.id, store_id: 'store-kdp', status: 'live' });
  const clash = ok('clashes').find((c) => c.kind === 'overlapping-routes');
  assert.match(clash.title, /can reach Amazon two ways/);
  assert.deepEqual(ok('names').reach.map((r) => r.name), ['Amazon', 'Walmart']);
  library.close();
});
