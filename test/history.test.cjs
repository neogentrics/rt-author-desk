'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApi } = require('../src/main/api');
const { Library } = require('../src/main/storage/library');

function desk(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ad-history-'));
  let tick = 0;
  const library = new Library(dir, { now: () => new Date(Date.UTC(2027, 0, 1, 12, tick++)) }).open();
  t.after(() => { library.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const api = createApi(library, { now: () => new Date(2027, 0, 1) });
  const ok = (name, args) => { const result = api.call(name, args); assert.ok(result.ok, result.message); return result.value; };
  return { api, ok, library };
}

test('a change is listed with what it was and what it became, and can be put back', (t) => {
  const { api, ok } = desk(t);
  const { id } = ok('saveBook', { title: 'Tidewater' });
  ok('saveBook', { id, title: 'Tide Water', notes: 'second thoughts' });
  ok('saveBook', { id, title: 'Tide Water' }); // saved with nothing different
  const { entries } = ok('bookHistory', { id });
  assert.deepEqual(entries.map((e) => e.kind), ['changed', 'added']);
  assert.deepEqual(entries[0].changes, [{ field: 'Title', from: 'Tidewater', to: 'Tide Water' }, { field: 'Notes', from: 'nothing', to: 'second thoughts' }]);
  assert.equal(entries[0].canUndo, true);
  assert.equal(entries[0].stale, false);

  ok('undoChange', { seq: entries[0].seq });
  assert.equal(ok('books')[0].title, 'Tidewater');
  const after = ok('bookHistory', { id }).entries;
  assert.equal(after[0].by, 'undo');
  assert.equal(after.find((e) => e.seq === entries[0].seq).stale, true, 'the older change no longer matches what is there');
  assert.match(api.call('undoChange', { seq: after.at(-1).seq }).message, /can't be undone/);
});

test('where a book was listed keeps each status and price, and what was removed stays in the history', (t) => {
  const { api, ok } = desk(t);
  const { id } = ok('saveBook', { title: 'Low Water' });
  const edition = ok('saveEdition', { book_id: id, format: 'ebook' });
  const listing = ok('saveListing', { edition_id: edition.id, store_id: 'store-kobo' });
  ok('saveListing', { id: listing.id, status: 'live' });
  ok('setPrice', { listingId: listing.id, marketplace: 'US', currency: 'USD', amount: '4.99', fromDate: '2027-01-02' });
  ok('setPrice', { listingId: listing.id, marketplace: 'US', currency: 'USD', amount: '3.99', fromDate: '2027-02-01' });
  ok('saveListing', { id: listing.id, status: 'pulled' });
  const wasPulled = ok('bookHistory', { id });
  assert.deepEqual(wasPulled.listed.map((r) => r.what), [
    'Listed, planned', 'Now live', 'Price in US: $4.99 from 2027-01-02', 'Price in US: $3.99 from 2027-02-01', 'Now pulled',
  ]);
  assert.ok(wasPulled.listed.every((r) => r.on === 'Ebook on Kobo'), wasPulled.listed[0].on);

  ok('removeListing', { id: listing.id });
  const gone = ok('bookHistory', { id });
  assert.equal(gone.listed.at(-1).what, 'Taken off the list');
  assert.ok(gone.entries.some((e) => e.kind === 'removed' && e.what === 'Ebook on Kobo'));
  const live = gone.entries.find((e) => e.changes.some((c) => c.to === 'live'));
  assert.equal(live.canUndo, false, 'nothing to put it back on');
  assert.match(api.call('undoChange', { seq: live.seq }).message, /Trash/);
});

test('changes made before the values were kept are still listed, by the fields that changed', (t) => {
  const { ok, library } = desk(t);
  const { id } = ok('saveBook', { title: 'Old' });
  ok('saveBook', { id, subtitle: 'A subtitle' });
  library.db.prepare('UPDATE changes SET diff = NULL').run();
  const { entries } = ok('bookHistory', { id });
  assert.deepEqual(entries[0].changes, [{ field: 'Subtitle' }]);
  assert.equal(entries[0].canUndo, false);
});

test('words in a listing\'s notes are found by search', (t) => {
  const { ok } = desk(t);
  const { id } = ok('saveBook', { title: 'One' });
  const edition = ok('saveEdition', { book_id: id, format: 'ebook' });
  ok('saveListing', { edition_id: edition.id, store_id: 'store-kobo', notes: 'waiting on the blurb' });
  const found = ok('findRecords').find((r) => r.kind === 'Listing');
  assert.equal(found.words, 'waiting on the blurb');
});
