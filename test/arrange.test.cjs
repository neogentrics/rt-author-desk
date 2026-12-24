'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { columnOrder, compareCells, filterBooks, sortKey } = require('../src/shared/arrange');
const { search } = require('../src/shared/palette');
const { createApi } = require('../src/main/api');
const { Library } = require('../src/main/storage/library');

test('money, counts and dates sort by their value, words by the alphabet, and blanks go last', () => {
  assert.equal(sortKey('$1,234.50'), 1234.5);
  assert.equal(sortKey('1.234,50 \u20ac'), 1234.5);
  assert.equal(sortKey('-$3.00'), -3);
  assert.equal(sortKey('May 1, 2027'), 20270501);
  assert.equal(sortKey('1 May 2027'), 20270501);
  assert.equal(sortKey(''), null);
  assert.equal(sortKey('A Made-up Book 2'), 'A Made-up Book 2');
  assert.deepEqual(['$10.00', '', '$9.00'].sort((a, b) => compareCells(a, b)), ['$9.00', '$10.00', '']);
  assert.deepEqual(['b', '', 'a'].sort((a, b) => compareCells(a, b, 'descending')), ['b', 'a', '']);
  assert.ok(compareCells('December 1, 2026', 'January 5, 2027') < 0);
});

test('kept columns keep their order, and a new one joins at the end', () => {
  assert.deepEqual(columnOrder(['A', 'B', 'C']), [0, 1, 2]);
  assert.deepEqual(columnOrder(['A', 'B', 'C'], ['C', 'Gone', 'A']), [2, 0, 1]);
});

test('a filter narrows by words, status, format and what is missing', () => {
  const books = [
    { title: 'One', series_name: 'Tides', business_status: 'live', formats: ['ebook'], needs: ['isbn'], clash_count: 0 },
    { title: 'Two', business_status: 'planned', formats: [], needs: ['cover', 'isbn'], clash_count: 1 },
  ];
  const titles = (filter) => filterBooks(books, filter).map((b) => b.title);
  assert.deepEqual(titles({ text: 'tid' }), ['One']);
  assert.deepEqual(titles({ status: 'planned', needs: 'cover' }), ['Two']);
  assert.deepEqual(titles({ format: 'ebook' }), ['One']);
  assert.deepEqual(titles({ needs: 'clash' }), ['Two']);
  assert.deepEqual(titles({}), ['One', 'Two']);
});

test('a view is saved once for a name, and records are found by their words', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ad-arrange-'));
  const library = new Library(dir).open();
  t.after(() => { library.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const api = createApi(library, { now: () => new Date(2027, 0, 1) });
  const ok = (name, args) => { const result = api.call(name, args); assert.ok(result.ok, result.message); return result.value; };
  ok('saveView', { name: 'Live', filter: { status: 'live' } });
  ok('saveView', { name: 'live', filter: { status: 'live', format: 'ebook', nonsense: 'x' } });
  assert.deepEqual(ok('savedViews').map((v) => v.filter), [{ status: 'live', format: 'ebook' }]);
  assert.match(api.call('saveView', { name: 'All', filter: {} }).message, /whole list/);
  ok('removeView', { id: ok('savedViews')[0].id });
  assert.equal(ok('savedViews').length, 0);

  const book = ok('saveBook', { title: 'One', notes: 'the lighthouse draft' }).id;
  const edition = ok('saveEdition', { book_id: book, format: 'ebook' }).id;
  ok('addIsbn', { number: '9780306406157', editionId: edition });
  assert.deepEqual(ok('books')[0].needs, ['cover', 'files', 'date']);
  const records = ok('findRecords');
  const found = (query) => search(records, query).map((r) => r.item.kind);
  assert.ok(found('9780306406157').includes('ISBN'));
  assert.ok(found('978-0306-40').includes('ISBN'));
  assert.ok(found('lighthouse').includes('Book notes'));
});
